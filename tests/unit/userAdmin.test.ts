import { describe, expect, it } from 'vitest';
import {
    validateCreateUserInput,
    validateDeleteUserTarget,
    mapCreateUserError,
} from '../../supabase/functions/_shared/user-admin';

describe('validateCreateUserInput', () => {
    const valid = {
        email: '  PERSONA@Ejemplo.com ',
        full_name: '  Ana Pérez ',
        role: 'operator',
        password: 'Password1',
    };

    it('normaliza correo, nombre y rol cuando la entrada es válida', () => {
        expect(validateCreateUserInput(valid)).toEqual({
            ok: true,
            value: {
                email: 'persona@ejemplo.com',
                full_name: 'Ana Pérez',
                role: 'operator',
                password: 'Password1',
            },
        });
    });

    it('permite nombre vacío', () => {
        expect(validateCreateUserInput({ ...valid, full_name: '' })).toMatchObject({ ok: true });
    });

    it('rechaza correo inválido', () => {
        expect(validateCreateUserInput({ ...valid, email: 'no-es-correo' })).toEqual({
            ok: false,
            error: 'Correo inválido',
        });
    });

    it('rechaza rol inválido', () => {
        expect(validateCreateUserInput({ ...valid, role: 'superadmin' })).toEqual({
            ok: false,
            error: 'Rol inválido',
        });
    });

    it('rechaza contraseña ausente', () => {
        expect(validateCreateUserInput({ ...valid, password: undefined })).toEqual({
            ok: false,
            error: 'Ingresa la contraseña inicial',
        });
    });

    it('rechaza contraseña corta', () => {
        expect(validateCreateUserInput({ ...valid, password: '1234567' })).toEqual({
            ok: false,
            error: 'La contraseña debe tener al menos 8 caracteres',
        });
    });

    it('rechaza contraseña de más de 72 bytes', () => {
        expect(validateCreateUserInput({ ...valid, password: 'ñ'.repeat(40) })).toEqual({
            ok: false,
            error: 'La contraseña no puede exceder 72 bytes',
        });
    });
});

describe('validateDeleteUserTarget', () => {
    const base = {
        callerId: 'caller-1',
        targetId: 'target-1',
        targetRole: 'viewer',
        targetIsActive: true,
        activeAdminCount: 2,
    };

    it('permite eliminar a otro usuario', () => {
        expect(validateDeleteUserTarget(base)).toBeNull();
    });

    it('rechaza eliminar la propia cuenta', () => {
        expect(validateDeleteUserTarget({ ...base, targetId: 'caller-1' })).toEqual({
            status: 400,
            error: 'No puedes eliminar tu propia cuenta',
        });
    });

    it('rechaza eliminar al último administrador activo', () => {
        expect(
            validateDeleteUserTarget({
                ...base,
                targetId: 'admin-2',
                targetRole: 'admin',
                activeAdminCount: 1,
            }),
        ).toEqual({
            status: 400,
            error: 'No se puede eliminar al último administrador activo',
        });
    });

    it('permite eliminar a un administrador si queda otro activo', () => {
        expect(
            validateDeleteUserTarget({
                ...base,
                targetRole: 'admin',
                activeAdminCount: 2,
            }),
        ).toBeNull();
    });

    it('permite eliminar a un administrador inactivo aunque sea el único admin activo restante', () => {
        expect(
            validateDeleteUserTarget({
                ...base,
                targetRole: 'admin',
                targetIsActive: false,
                activeAdminCount: 1,
            }),
        ).toBeNull();
    });

    it('devuelve 404 si el perfil objetivo no existe', () => {
        expect(validateDeleteUserTarget({ ...base, targetRole: null })).toEqual({
            status: 404,
            error: 'Usuario no encontrado',
        });
    });
});

describe('mapCreateUserError', () => {
    it('traduce correo duplicado a un mensaje claro', () => {
        expect(
            mapCreateUserError(new Error('A user with this email address has already been registered')),
        ).toBe('Ya existe una cuenta con este correo');
    });

    it('conserva otros mensajes de error', () => {
        expect(mapCreateUserError(new Error('Database error'))).toBe('Database error');
    });
});
