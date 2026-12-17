import { describe, it, expect } from 'vitest';
import {
    buildQrAppUrl,
    parseQrToken,
    generateQrToken,
    validateQrScan,
    buildQrRegistryPayload,
    cooldownRemaining,
} from '../../src/lib/utils/qrAccess';
import type { CardlessCardInput } from '../../src/lib/utils/cardlessStatus';

const QR = {
    id: 'qr-1',
    reason: 'No se le ha entregado',
    media_type_id: 'media-kone',
};

const PERSON = {
    id: 'person-1',
    first_name: 'Ana',
    last_name: 'Pérez',
    employee_no: '123',
    building_id: 2,
    dependency_id: 5,
    floor: 'Piso 3',
    status_raw: 'active',
    cards: [] as CardlessCardInput[],
};

function card(overrides: Partial<CardlessCardInput> = {}): CardlessCardInput {
    return {
        media_key: 'kone',
        status: 'active',
        programming_status: 'done',
        responsiva_status: 'signed',
        requires_responsiva: true,
        ...overrides,
    };
}

describe('utils/qrAccess / token', () => {
    it('genera tokens opacos únicos con caracteres seguros para URL', () => {
        const a = generateQrToken();
        const b = generateQrToken();
        expect(a).not.toBe(b);
        expect(a).toMatch(/^[A-Za-z0-9_-]{40,}$/);
    });

    it('construye una URL de la app hacia el módulo Sin tarjeta', () => {
        const url = buildQrAppUrl('token_123', 'https://nexa.example');
        expect(url).toBe('https://nexa.example/#/registro-sin-tarjeta?qr=token_123');
    });

    it('extrae el token desde un enlace de la app', () => {
        const token = 'A'.repeat(43);
        const url = buildQrAppUrl(token, 'https://nexa.example');
        expect(parseQrToken(url)).toBe(token);
    });

    it('acepta un token crudo', () => {
        const token = 'B'.repeat(43);
        expect(parseQrToken(`  ${token}  `)).toBe(token);
    });

    it('rechaza valores vacíos, cortos o con caracteres inválidos', () => {
        expect(parseQrToken('')).toBeNull();
        expect(parseQrToken('corto')).toBeNull();
        expect(parseQrToken('https://nexa.example/#/registro-sin-tarjeta?qr=abc')).toBeNull();
        expect(parseQrToken('x'.repeat(40) + '!')).toBeNull();
    });
});

describe('utils/qrAccess / validación de escaneo', () => {
    it('permite un QR vigente de una persona activa', () => {
        expect(validateQrScan({ qrStatus: 'active', personStatus: 'active' })).toBeNull();
    });

    it('rechaza un QR revocado', () => {
        expect(validateQrScan({ qrStatus: 'revoked', personStatus: 'active' })).toBe('revoked');
    });

    it('rechaza una persona inactiva o bloqueada', () => {
        expect(validateQrScan({ qrStatus: 'active', personStatus: 'inactive' })).toBe('person_inactive');
        expect(validateQrScan({ qrStatus: 'active', personStatus: 'blocked' })).toBe('person_inactive');
    });
});

describe('utils/qrAccess / cooldown', () => {
    it('no aplica cooldown si no hay registro previo', () => {
        expect(cooldownRemaining(null, 100_000)).toBe(0);
    });

    it('bloquea durante un minuto desde el registro', () => {
        expect(cooldownRemaining(100_000, 100_000)).toBe(60_000);
        expect(cooldownRemaining(100_000, 129_500)).toBe(30_500);
        expect(cooldownRemaining(100_000, 160_000)).toBe(0);
        expect(cooldownRemaining(100_000, 200_000)).toBe(0);
    });
});

describe('utils/qrAccess / payload de registro', () => {
    it('copia los datos de la persona, el motivo y el medio del QR', () => {
        const payload = buildQrRegistryPayload({
            qr: QR,
            person: PERSON,
            configuredMediaKeys: ['kone'],
        });
        expect(payload).toMatchObject({
            person_id: 'person-1',
            first_name: 'Ana',
            last_name: 'Pérez',
            employee_no: '123',
            building_id: 2,
            dependency_id: 5,
            floor: 'Piso 3',
            reason: 'No se le ha entregado',
            media_type_id: 'media-kone',
            temporary_access_qr_id: 'qr-1',
        });
    });

    it('calcula el estatus de la tarjeta al momento del escaneo', () => {
        const sinTarjeta = buildQrRegistryPayload({
            qr: QR,
            person: PERSON,
            configuredMediaKeys: ['kone'],
        });
        expect(sinTarjeta.card_status_at_registration).toBe('sin_tarjeta');
        expect(sinTarjeta.responsiva_status_at_registration).toBeNull();

        const enProceso = buildQrRegistryPayload({
            qr: QR,
            person: { ...PERSON, cards: [card({ programming_status: 'pending' })] },
            configuredMediaKeys: ['kone'],
        });
        expect(enProceso.card_status_at_registration).toBe('en_proceso');
        expect(enProceso.responsiva_status_at_registration).toBe(true);

        const entregada = buildQrRegistryPayload({
            qr: QR,
            person: { ...PERSON, cards: [card()] },
            configuredMediaKeys: ['kone'],
        });
        expect(entregada.card_status_at_registration).toBe('entregada');
        expect(entregada.responsiva_status_at_registration).toBe(false);
    });

    it('funciona aunque la tarjeta ya figure activa y lista (no bloquea el registro)', () => {
        const payload = buildQrRegistryPayload({
            qr: QR,
            person: { ...PERSON, cards: [card()] },
            configuredMediaKeys: ['kone'],
        });
        expect(payload.person_id).toBe('person-1');
    });
});
