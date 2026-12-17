import { describe, expect, it } from 'vitest';
import { validateCreateUserForm } from '../../src/lib/utils/userManagement';

const valid = {
    fullName: 'Ana Pérez',
    email: 'ana@ejemplo.com',
    role: 'operator',
    password: 'Password1',
    confirmPassword: 'Password1',
};

describe('validateCreateUserForm', () => {
    it('acepta datos válidos', () => {
        expect(validateCreateUserForm(valid)).toBeNull();
    });

    it('exige correo', () => {
        expect(validateCreateUserForm({ ...valid, email: '   ' })).toBe('Ingresa el correo');
    });

    it('rechaza correo con formato inválido', () => {
        expect(validateCreateUserForm({ ...valid, email: 'ana' })).toBe('Correo inválido');
    });

    it('rechaza rol inválido', () => {
        expect(validateCreateUserForm({ ...valid, role: 'root' })).toBe('Rol inválido');
    });

    it('valida la contraseña con las reglas existentes', () => {
        expect(validateCreateUserForm({ ...valid, password: '1234567', confirmPassword: '1234567' })).toBe(
            'La contraseña debe tener al menos 8 caracteres',
        );
    });

    it('rechaza confirmación distinta', () => {
        expect(validateCreateUserForm({ ...valid, confirmPassword: 'Otra1234' })).toBe(
            'Las contraseñas no coinciden',
        );
    });
});
