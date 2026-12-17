/**
 * qrAccess.ts — Utilidades puras para los QR de acceso temporal.
 *
 * El QR solo transporta un token opaco (sin datos personales). Estas funciones
 * generan el token, construyen/interpretan el enlace de la app y arman el
 * payload de `cardless_registry` a partir de la persona y el QR.
 */
import {
    detectCardlessCardStatus,
    responsivaSnapshotFromStatus,
    type CardlessCardInput,
} from './cardlessStatus';

const QR_TOKEN_RE = /^[A-Za-z0-9_-]{40,128}$/;

import type { VisitVerificationFields } from './visitQr';

export type QrScanBlockReason = 'revoked' | 'person_inactive';

export const QR_SCAN_COOLDOWN_MS = 60_000;

export type QrScanFeedbackSource = 'internal' | 'external' | 'unknown';

export type QrScanFeedbackFields = {
    personName?: string;
    employeeNo?: string | null;
    dependency?: string | null;
    building?: string | null;
    floor?: string | null;
    reason?: string | null;
    mediaName?: string | null;
    cardStatusLabel?: string | null;
};

export type QrScanFeedback = {
    status: 'success' | 'cooldown' | 'error' | 'invalid' | 'accepted' | 'rejected';
    source?: QrScanFeedbackSource;
    title: string;
    message?: string;
    fields?: QrScanFeedbackFields;
    visit?: VisitVerificationFields;
    retryAfterSeconds?: number;
};

/** Milisegundos restantes de cooldown para una persona; 0 si ya puede registrarse. */
export function cooldownRemaining(
    lastRegisteredAt: number | null | undefined,
    now: number,
    cooldownMs: number = QR_SCAN_COOLDOWN_MS,
): number {
    if (!lastRegisteredAt || !Number.isFinite(lastRegisteredAt)) return 0;
    const elapsed = now - lastRegisteredAt;
    if (elapsed >= cooldownMs) return 0;
    return Math.max(0, cooldownMs - Math.max(0, elapsed));
}

export type QrRegistrySource = {
    id: string;
    reason: string;
    media_type_id: string;
};

export type QrRegistryPerson = {
    id: string;
    first_name: string;
    last_name: string;
    employee_no?: string | null;
    building_id?: number | null;
    dependency_id?: number | null;
    floor?: string | null;
    status_raw?: string | null;
    cards: CardlessCardInput[];
};

export type QrRegistryPayload = {
    person_id: string;
    first_name: string;
    last_name: string;
    employee_no: string | null;
    building_id: number | null;
    dependency_id: number | null;
    floor: string | null;
    reason: string;
    media_type_id: string;
    card_status_at_registration: ReturnType<typeof detectCardlessCardStatus>;
    responsiva_status_at_registration: boolean | null;
    temporary_access_qr_id: string;
};

function toBase64Url(bytes: Uint8Array): string {
    let binary = '';
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

/** Genera un token aleatorio de 32 bytes en base64url (43 caracteres). */
export function generateQrToken(): string {
    const bytes = new Uint8Array(32);
    globalThis.crypto.getRandomValues(bytes);
    return toBase64Url(bytes);
}

export function isValidQrToken(value: string): boolean {
    return QR_TOKEN_RE.test(value);
}

/** URL que abre el módulo Sin tarjeta con el token listo para escanear. */
export function buildQrAppUrl(token: string, origin?: string): string {
    const base = (origin ?? (typeof window !== 'undefined' ? window.location.origin : '')).replace(/\/$/, '');
    return `${base}/#/registro-sin-tarjeta?qr=${encodeURIComponent(token)}`;
}

/**
 * Acepta un token crudo o una URL de la app que lo contenga en `?qr=`.
 * Devuelve `null` si el valor no contiene un token válido.
 */
export function parseQrToken(raw: string): string | null {
    const value = (raw ?? '').trim();
    if (!value) return null;
    if (isValidQrToken(value)) return value;

    const match = value.match(/[?&]qr=([^&#\s]+)/);
    if (!match) return null;

    let decoded: string;
    try {
        decoded = decodeURIComponent(match[1]);
    } catch {
        return null;
    }
    return isValidQrToken(decoded) ? decoded : null;
}

export function validateQrScan({
    qrStatus,
    personStatus,
}: {
    qrStatus: string | null | undefined;
    personStatus: string | null | undefined;
}): QrScanBlockReason | null {
    if (qrStatus !== 'active') return 'revoked';
    if (personStatus && personStatus !== 'active') return 'person_inactive';
    return null;
}

export function buildQrRegistryPayload({
    qr,
    person,
    configuredMediaKeys,
}: {
    qr: QrRegistrySource;
    person: QrRegistryPerson;
    configuredMediaKeys: string[];
}): QrRegistryPayload {
    const cardStatus = detectCardlessCardStatus(person.cards, configuredMediaKeys);
    return {
        person_id: person.id,
        first_name: person.first_name,
        last_name: person.last_name,
        employee_no: person.employee_no || null,
        building_id: person.building_id ?? null,
        dependency_id: person.dependency_id ?? null,
        floor: person.floor ?? null,
        reason: qr.reason,
        media_type_id: qr.media_type_id,
        card_status_at_registration: cardStatus,
        responsiva_status_at_registration: responsivaSnapshotFromStatus(cardStatus),
        temporary_access_qr_id: qr.id,
    };
}
