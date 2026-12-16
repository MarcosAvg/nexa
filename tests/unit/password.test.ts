import { describe, expect, it } from 'vitest';
import { validateNewPassword } from '../../src/lib/utils/password';

describe('validateNewPassword', () => {
    it('rechaza contraseña vacía', () => {
        expect(validateNewPassword('', '')).toBe('Ingresa la nueva contraseña');
    });

    it('rechaza contraseña menor a 8 caracteres', () => {
        expect(validateNewPassword('1234567', '1234567')).toBe(
            'La contraseña debe tener al menos 8 caracteres',
        );
    });

    it('rechaza más de 72 bytes aunque tenga menos de 72 caracteres', () => {
        const password = 'ñ'.repeat(40);
        expect(validateNewPassword(password, password)).toBe(
            'La contraseña no puede exceder 72 bytes',
        );
    });

    it('rechaza confirmación distinta', () => {
        expect(validateNewPassword('Password1', 'Password2')).toBe(
            'Las contraseñas no coinciden',
        );
    });

    it('acepta contraseña válida', () => {
        expect(validateNewPassword('Password1', 'Password1')).toBeNull();
    });
});
