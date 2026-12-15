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

export type CardlessCardStatus =
    'sin_tarjeta' | 'bloqueada' | 'inactiva' | 'en_proceso' | 'pendiente_recoger' | 'entregada';

type ActiveCardStatus = Extract<CardlessCardStatus, 'en_proceso' | 'pendiente_recoger' | 'entregada'>;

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
