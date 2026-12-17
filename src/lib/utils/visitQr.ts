/**
 * visitQr.ts — Parser y mapeo para QR externos de verificación de visitas
 * de Mi Oficina (mioficina.nl.gob.mx). Es de solo lectura: no crea registros
 * en Nexa.
 */

export const VISIT_VERIFICATION_HOST = 'mioficina.nl.gob.mx';
export const VISIT_VERIFICATION_API_BASE = 'https://mioficina.nl.gob.mx/ws/api/RegistroVisitas/Verificar/';

const VISIT_PATH_RE = /^\/web\/RegistroVisitas\/VerificarVisita\/([A-Za-z0-9_-]+)\/?$/;

export type VisitVerificationFields = {
    visitorName?: string | null;
    entity?: string | null;
    reason?: string | null;
    location?: string | null;
    floor?: string | null;
    date?: string | null;
    time?: string | null;
    folio?: string | null;
    companions?: number | null;
    registeredBy?: string | null;
};

export type VisitVerificationResult = {
    status: 'accepted' | 'rejected' | 'not_found' | 'invalid_response';
    fields: VisitVerificationFields;
    message?: string;
};

/** Extrae el folio de un QR de verificación de Mi Oficina; null si no coincide. */
export function parseVisitQr(raw: string): string | null {
    const value = (raw ?? '').trim();
    if (!value) return null;

    let url: URL;
    try {
        url = new URL(value);
    } catch {
        return null;
    }

    if (url.protocol !== 'https:') return null;
    if (url.hostname.toLowerCase() !== VISIT_VERIFICATION_HOST) return null;

    const match = url.pathname.match(VISIT_PATH_RE);
    if (!match) return null;

    try {
        return decodeURIComponent(match[1]);
    } catch {
        return match[1];
    }
}

function toText(value: unknown): string | null {
    if (value === null || value === undefined) return null;
    const text = String(value).trim();
    return text ? text : null;
}

function normalizeDate(value: unknown): string | null {
    const text = toText(value);
    if (!text) return null;
    const datePart = text.slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(datePart) ? datePart : text;
}

function normalizeTime(value: unknown): string | null {
    const text = toText(value);
    if (!text) return null;
    return text.length >= 5 ? text.slice(0, 5) : text;
}

function normalizeCompanions(value: unknown): number | null {
    if (value === null || value === undefined || value === '') return null;
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
}

/** Mapea la respuesta del API externo a un resultado de verificación. */
export function mapVisitVerificationResponse(payload: unknown, folio: string): VisitVerificationResult {
    if (!Array.isArray(payload)) {
        return {
            status: 'invalid_response',
            fields: { folio },
            message: 'El servicio externo devolvió una respuesta inesperada.',
        };
    }

    if (payload.length === 0) {
        return {
            status: 'not_found',
            fields: { folio },
        };
    }

    const record = payload[0] as Record<string, unknown> | null;
    if (!record || typeof record !== 'object') {
        return {
            status: 'invalid_response',
            fields: { folio },
            message: 'El servicio externo devolvió una respuesta inesperada.',
        };
    }

    const fields: VisitVerificationFields = {
        visitorName: toText(record.nombreUsuario),
        entity: toText(record.nombre),
        reason: toText(record.motivoVisita),
        location: toText(record.ubicacion),
        floor: toText(record.piso),
        date: normalizeDate(record.fecha),
        time: normalizeTime(record.hora),
        folio: toText(record.folio) ?? folio,
        companions: normalizeCompanions(record.acompanantes),
        registeredBy: toText(record.registra),
    };

    const valid =
        record.valido === true || record.valido === 1 || record.valido === '1' || record.valido === 'true';

    return {
        status: valid ? 'accepted' : 'rejected',
        fields,
    };
}
