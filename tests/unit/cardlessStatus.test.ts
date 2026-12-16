import { describe, it, expect } from 'vitest';
import {
    cardlessStatusPresentation,
    detectCardlessCardStatus,
    resolveCardlessRegistryStatus,
    responsivaSnapshotFromStatus,
    type CardlessCardInput,
} from '../../src/lib/utils/cardlessStatus';

function card(overrides: Partial<CardlessCardInput> = {}): CardlessCardInput {
    return {
        media_key: 'kone',
        status: 'active',
        programming_status: 'done',
        responsiva_status: 'unsigned',
        requires_responsiva: true,
        ...overrides,
    };
}

describe('utils/cardlessStatus', () => {
    it('devuelve sin_tarjeta cuando la persona no tiene tarjetas', () => {
        expect(detectCardlessCardStatus([], ['kone'])).toBe('sin_tarjeta');
        expect(detectCardlessCardStatus(null, ['kone'])).toBe('sin_tarjeta');
    });

    it('no confunde una tarjeta sin media_key con una tarjeta del medio configurado', () => {
        expect(detectCardlessCardStatus([card({ media_key: '' })], ['kone'])).toBe('sin_tarjeta');
    });

    it('ignora tarjetas de medios no configurados', () => {
        expect(detectCardlessCardStatus([card({ media_key: 'p2000' })], ['kone'])).toBe('sin_tarjeta');
    });

    it('sin medios configurados considera cualquier medio', () => {
        expect(detectCardlessCardStatus([card({ media_key: 'p2000' })], [])).toBe('pendiente_recoger');
    });

    it('marca pendiente_recoger cuando la tarjeta está lista pero falta la responsiva', () => {
        expect(detectCardlessCardStatus([card()], ['kone'])).toBe('pendiente_recoger');
    });

    it('marca en_proceso cuando la tarjeta aún no está programada', () => {
        expect(detectCardlessCardStatus([card({ programming_status: 'pending' })], ['kone'])).toBe(
            'en_proceso',
        );
    });

    it('no marca entregada si la responsiva está firmada pero falta programar', () => {
        expect(
            detectCardlessCardStatus(
                [card({ programming_status: 'pending', responsiva_status: 'signed' })],
                ['kone'],
            ),
        ).toBe('en_proceso');
    });

    it('marca entregada cuando la responsiva está firmada o es legacy', () => {
        expect(detectCardlessCardStatus([card({ responsiva_status: 'signed' })], ['kone'])).toBe('entregada');
        expect(detectCardlessCardStatus([card({ responsiva_status: 'legacy' })], ['kone'])).toBe('entregada');
    });

    it('marca entregada si el medio no requiere responsiva y ya está programado', () => {
        expect(detectCardlessCardStatus([card({ requires_responsiva: false })], ['kone'])).toBe('entregada');
    });

    it('distingue tarjeta bloqueada o inactiva cuando no hay una tarjeta activa', () => {
        expect(detectCardlessCardStatus([card({ status: 'blocked' })], ['kone'])).toBe('bloqueada');
        expect(detectCardlessCardStatus([card({ status: 'inactive' })], ['kone'])).toBe('inactiva');
    });

    it('prioriza la tarjeta activa sobre una tarjeta vieja inactiva', () => {
        const cards = [
            card({ status: 'inactive', responsiva_status: 'unsigned' }),
            card({ status: 'active', responsiva_status: 'signed' }),
        ];
        expect(detectCardlessCardStatus(cards, ['kone'])).toBe('entregada');
    });

    it('con varias tarjetas activas prioriza la que requiere atención', () => {
        const delivered = card({ media_key: 'kone', responsiva_status: 'signed' });
        const pending = card({ media_key: 'p2000', responsiva_status: 'unsigned' });
        const inProcess = card({ media_key: 'accesspro', programming_status: 'pending' });

        expect(detectCardlessCardStatus([delivered, pending], ['kone', 'p2000'])).toBe('pendiente_recoger');
        expect(detectCardlessCardStatus([delivered, inProcess], ['kone', 'accesspro'])).toBe('en_proceso');
        expect(
            detectCardlessCardStatus([delivered, pending, inProcess], ['kone', 'p2000', 'accesspro']),
        ).toBe('pendiente_recoger');
    });

    it('mapea el snapshot histórico de responsiva a partir del estatus', () => {
        expect(responsivaSnapshotFromStatus('sin_tarjeta')).toBeNull();
        expect(responsivaSnapshotFromStatus('entregada')).toBe(false);
        expect(responsivaSnapshotFromStatus('pendiente_recoger')).toBe(true);
        expect(responsivaSnapshotFromStatus('en_proceso')).toBe(true);
        expect(responsivaSnapshotFromStatus('bloqueada')).toBe(true);
        expect(responsivaSnapshotFromStatus('inactiva')).toBe(true);
    });
});

describe('cardlessStatus / resolución de estado de un registro', () => {
    it('devuelve null cuando la persona no está vinculada', () => {
        expect(
            resolveCardlessRegistryStatus({
                linked: false,
                storedStatus: 'entregada',
                liveStatus: 'entregada',
            }),
        ).toBeNull();
    });

    it('prioriza el estado explícito guardado sobre el snapshot legacy y el estado en vivo', () => {
        expect(
            resolveCardlessRegistryStatus({
                linked: true,
                storedStatus: 'sin_tarjeta',
                legacySnapshot: false,
                liveStatus: 'entregada',
            }),
        ).toBe('sin_tarjeta');
    });

    it('ignora un estado guardado inválido y usa el siguiente criterio disponible', () => {
        expect(
            resolveCardlessRegistryStatus({
                linked: true,
                storedStatus: 'valor-desconocido',
                legacySnapshot: true,
            }),
        ).toBe('pendiente_recoger');
    });

    it('interpreta el snapshot booleano histórico como pendiente o entregada', () => {
        expect(
            resolveCardlessRegistryStatus({ linked: true, legacySnapshot: true }),
        ).toBe('pendiente_recoger');
        expect(
            resolveCardlessRegistryStatus({ linked: true, legacySnapshot: false }),
        ).toBe('entregada');
    });

    it('usa el estado en vivo para registros legacy sin snapshot', () => {
        expect(
            resolveCardlessRegistryStatus({ linked: true, liveStatus: 'en_proceso' }),
        ).toBe('en_proceso');
        expect(
            resolveCardlessRegistryStatus({ linked: true, liveStatus: 'sin_tarjeta' }),
        ).toBe('sin_tarjeta');
    });

    it('no marca entregada a una persona vinculada sin tarjetas ni snapshot', () => {
        expect(resolveCardlessRegistryStatus({ linked: true })).toBe('sin_tarjeta');
    });
});

describe('cardlessStatus / presentación para UI y exportaciones', () => {
    it('presenta cada estado con la etiqueta y tono correspondientes', () => {
        expect(cardlessStatusPresentation('sin_tarjeta')).toMatchObject({
            label: 'Sin tarjeta del medio',
            tone: 'slate',
        });
        expect(cardlessStatusPresentation('en_proceso')).toMatchObject({
            label: 'En proceso',
            tone: 'sky',
        });
        expect(cardlessStatusPresentation('pendiente_recoger')).toMatchObject({
            label: 'Pendiente de recoger',
            tone: 'rose',
        });
        expect(cardlessStatusPresentation('entregada')).toMatchObject({
            label: 'Entregada',
            tone: 'emerald',
        });
        expect(cardlessStatusPresentation('bloqueada')).toMatchObject({
            label: 'Bloqueada',
            tone: 'rose',
        });
        expect(cardlessStatusPresentation('inactiva')).toMatchObject({
            label: 'Inactiva',
            tone: 'slate',
        });
    });

    it('presenta un guion cuando no hay estado', () => {
        expect(cardlessStatusPresentation(null).label).toBe('—');
        expect(cardlessStatusPresentation(undefined).tone).toBe('slate');
    });
});
