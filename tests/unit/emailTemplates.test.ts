import { describe, it, expect } from 'vitest';
import {
    DEFAULT_QR_EMAIL_TEMPLATE,
    DEFAULT_RESPONSIVA_EMAIL_TEMPLATE,
    renderEmailTemplate,
    normalizeEmailTemplate,
} from '../../src/lib/utils/emailTemplates';

describe('utils/emailTemplates', () => {
    it('sustituye los marcadores con los valores dados', () => {
        const result = renderEmailTemplate(DEFAULT_QR_EMAIL_TEMPLATE, {
            nombre: 'Ana Pérez',
            motivo: 'No se le ha entregado',
            medio: 'KONE',
            empleado: '123',
            dependencia: 'TI',
            fecha: '17/12/2026',
            organizacion: 'Nexa',
        });
        expect(result.subject).toBe('Acceso temporal QR - Ana Pérez - No se le ha entregado');
        expect(result.body).toContain('Estimado/a Ana Pérez');
        expect(result.body).toContain('• Motivo: No se le ha entregado');
        expect(result.body).toContain('(KONE)');
        expect(result.body).toContain('Control de Accesos - Nexa');
    });

    it('sustituye el salto de transacción vacío en la responsiva', () => {
        const result = renderEmailTemplate(DEFAULT_RESPONSIVA_EMAIL_TEMPLATE, {
            nombre: 'Luis',
            folio: 'F-1',
            tipo: 'KONE',
            empleado: '9',
            dependencia: 'RH',
            fecha: '01/01/2026',
            transaccion: '• ID Transacción: ABC',
            organizacion: 'Nexa',
        });
        expect(result.subject).toBe('Responsiva de Acceso - Folio F-1 - Luis');
        expect(result.body).toContain('• ID Transacción: ABC');
    });

    it('deja intactos los marcadores desconocidos', () => {
        const result = renderEmailTemplate(
            { subject: 'Hola {nombre}', body: 'Valor {otro}' },
            { nombre: 'Ana' },
        );
        expect(result.subject).toBe('Hola Ana');
        expect(result.body).toBe('Valor {otro}');
    });

    it('usa la plantilla por defecto cuando el valor guardado es inválido', () => {
        expect(normalizeEmailTemplate(null, DEFAULT_QR_EMAIL_TEMPLATE)).toEqual(DEFAULT_QR_EMAIL_TEMPLATE);
        expect(normalizeEmailTemplate({ subject: '', body: '' }, DEFAULT_QR_EMAIL_TEMPLATE)).toEqual(
            DEFAULT_QR_EMAIL_TEMPLATE,
        );
        expect(
            normalizeEmailTemplate({ subject: 'Asunto', body: 'Cuerpo' }, DEFAULT_QR_EMAIL_TEMPLATE),
        ).toEqual({ subject: 'Asunto', body: 'Cuerpo' });
    });
});
