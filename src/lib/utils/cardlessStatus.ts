/**
 * cardlessStatus.ts — Detección pura del estado de la tarjeta para el módulo
 * "Registro sin tarjeta".
 *
 * Se alinea con la definición canónica de tarjeta lista del sistema:
 * activa + programada + responsiva firmada/legacy (o medio sin responsiva).
 */
import { isMediaAllowed } from './mediaKeys';

export type CardlessCardInput = {
    media_key?: string | null;
    status?: string | null;
    programming_status?: string | null;
    responsiva_status?: string | null;
    requires_responsiva?: boolean | null;
};

export const CARDLESS_CARD_STATUSES = [
    'sin_tarjeta',
    'en_proceso',
    'pendiente_recoger',
    'entregada',
    'bloqueada',
    'inactiva',
] as const;

export type CardlessCardStatus = (typeof CARDLESS_CARD_STATUSES)[number];

export type CardlessStatusTone = 'rose' | 'sky' | 'emerald' | 'slate';

export type CardlessStatusPresentation = {
    label: string;
    tone: CardlessStatusTone;
    title: string;
};

type ActiveCardStatus = Extract<CardlessCardStatus, 'en_proceso' | 'pendiente_recoger' | 'entregada'>;

export function isCardlessCardStatus(value: unknown): value is CardlessCardStatus {
    return (
        typeof value === 'string' &&
        (CARDLESS_CARD_STATUSES as readonly string[]).includes(value)
    );
}

function classifyActiveCard(card: CardlessCardInput): ActiveCardStatus {
    if (card.programming_status !== 'done') return 'en_proceso';

    const requiresResponsiva = card.requires_responsiva !== false;
    const responsivaReady = card.responsiva_status === 'signed' || card.responsiva_status === 'legacy';
    if (requiresResponsiva && !responsivaReady) return 'pendiente_recoger';

    return 'entregada';
}

/**
 * Determina el estatus de la tarjeta de una persona considerando únicamente
 * los medios configurados. Si hay varias tarjetas activas, prioriza la que
 * requiere atención (recoger > en proceso > entregada).
 */
export function detectCardlessCardStatus(
    cards: CardlessCardInput[] | null | undefined,
    configuredMediaKeys: string[] | null | undefined,
): CardlessCardStatus {
    const matching = (cards ?? []).filter((card) =>
        isMediaAllowed(card.media_key, configuredMediaKeys ?? []),
    );
    if (matching.length === 0) return 'sin_tarjeta';

    const active = matching.filter((card) => card.status === 'active');
    if (active.length > 0) {
        const states = active.map(classifyActiveCard);
        if (states.includes('pendiente_recoger')) return 'pendiente_recoger';
        if (states.includes('en_proceso')) return 'en_proceso';
        return 'entregada';
    }

    if (matching.some((card) => card.status === 'blocked')) return 'bloqueada';
    return 'inactiva';
}

/** Convierte el estatus a los tres valores históricos del snapshot. */
export function responsivaSnapshotFromStatus(status: CardlessCardStatus): boolean | null {
    if (status === 'sin_tarjeta') return null;
    if (status === 'entregada') return false;
    return true;
}

export type CardlessRegistryStatusResolution = {
    linked: boolean;
    /** Estado explícito guardado en `card_status_at_registration`. */
    storedStatus?: string | null;
    /** Snapshot booleano histórico (`responsiva_status_at_registration`). */
    legacySnapshot?: boolean | null;
    /** Estado en vivo calculado por el servicio para registros legacy. */
    liveStatus?: CardlessCardStatus | null;
};

/**
 * Resuelve el estado que debe mostrarse para un registro del módulo.
 *
 * Prioridad:
 *  1. Estado explícito guardado (registros nuevos).
 *  2. Snapshot booleano histórico (true = no entregada, false = entregada).
 *  3. Estado en vivo (registros legacy sin snapshot).
 *  4. Sin tarjeta del medio configurado (nunca "entregada" por descarte).
 */
export function resolveCardlessRegistryStatus({
    linked,
    storedStatus,
    legacySnapshot,
    liveStatus,
}: CardlessRegistryStatusResolution): CardlessCardStatus | null {
    if (!linked) return null;
    if (isCardlessCardStatus(storedStatus)) return storedStatus;
    if (legacySnapshot === true) return 'pendiente_recoger';
    if (legacySnapshot === false) return 'entregada';
    if (liveStatus) return liveStatus;
    return 'sin_tarjeta';
}

const STATUS_PRESENTATION: Record<CardlessCardStatus, CardlessStatusPresentation> = {
    sin_tarjeta: {
        label: 'Sin tarjeta del medio',
        tone: 'slate',
        title: 'La persona no tiene tarjeta del medio configurado',
    },
    en_proceso: {
        label: 'En proceso',
        tone: 'sky',
        title: 'Tarjeta en proceso',
    },
    pendiente_recoger: {
        label: 'Pendiente de recoger',
        tone: 'rose',
        title: 'Tarjeta pendiente de recoger',
    },
    entregada: {
        label: 'Entregada',
        tone: 'emerald',
        title: 'Tarjeta entregada',
    },
    bloqueada: {
        label: 'Bloqueada',
        tone: 'rose',
        title: 'Tarjeta bloqueada',
    },
    inactiva: {
        label: 'Inactiva',
        tone: 'slate',
        title: 'Tarjeta inactiva',
    },
};

/** Etiqueta y tono compartidos por tabla, formulario y exportaciones. */
export function cardlessStatusPresentation(
    status: CardlessCardStatus | null | undefined,
): CardlessStatusPresentation {
    if (!status) {
        return { label: '—', tone: 'slate', title: '' };
    }
    return STATUS_PRESENTATION[status];
}
