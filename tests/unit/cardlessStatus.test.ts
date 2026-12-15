import { describe, it, expect } from 'vitest';
import {
    detectCardlessCardStatus,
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
