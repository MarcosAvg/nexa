import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
    invoke: vi.fn(),
    log: vi.fn(),
}));

vi.mock('../../src/lib/supabase', () => ({
    supabase: { functions: { invoke: mocks.invoke } },
}));

vi.mock('../../src/lib/services/history', () => ({
    HistoryService: { log: mocks.log },
}));

vi.mock('../../src/lib/utils', () => ({
    withErrorHandling: async (fn: () => Promise<unknown>) => fn(),
    withErrorHandlingSafe: async (fn: () => Promise<unknown>) => fn(),
}));

import { profileService } from '../../src/lib/services/profiles';

describe('profileService.createUser', () => {
    beforeEach(() => {
        mocks.invoke.mockReset();
        mocks.log.mockReset();
    });

    it('invoca create-user con los datos indicados y registra auditoría sin contraseña', async () => {
        mocks.invoke.mockResolvedValue({ data: { ok: true, id: 'nuevo-id' }, error: null });

        await profileService.createUser('ana@ejemplo.com', 'Ana Pérez', 'operator', 'Password1');

        expect(mocks.invoke).toHaveBeenCalledWith('create-user', {
            body: {
                email: 'ana@ejemplo.com',
                full_name: 'Ana Pérez',
                role: 'operator',
                password: 'Password1',
            },
        });
        expect(mocks.log).toHaveBeenCalledWith(
            'SYSTEM',
            'nuevo-id',
            'CREATE_USER',
            expect.objectContaining({ entityName: expect.stringContaining('ana@ejemplo.com') }),
        );
        expect(JSON.stringify(mocks.log.mock.calls)).not.toContain('Password1');
    });

    it('propaga el error devuelto por la función sin registrar auditoría', async () => {
        mocks.invoke.mockResolvedValue({ data: { error: 'Correo inválido' }, error: null });

        await expect(profileService.createUser('mal', 'Ana', 'viewer', 'Password1')).rejects.toThrow(
            'Correo inválido',
        );
        expect(mocks.log).not.toHaveBeenCalled();
    });

    it('extrae el mensaje del cuerpo cuando la función responde con error HTTP', async () => {
        mocks.invoke.mockResolvedValue({
            data: null,
            error: {
                context: {
                    clone: () => ({
                        json: async () => ({ error: 'Ya existe una cuenta con este correo' }),
                    }),
                },
            },
        });

        await expect(
            profileService.createUser('ana@ejemplo.com', 'Ana', 'viewer', 'Password1'),
        ).rejects.toThrow('Ya existe una cuenta con este correo');
        expect(mocks.log).not.toHaveBeenCalled();
    });
});

describe('profileService.deleteUser', () => {
    beforeEach(() => {
        mocks.invoke.mockReset();
        mocks.log.mockReset();
    });

    it('invoca delete-user y registra la auditoría con la etiqueta del usuario', async () => {
        mocks.invoke.mockResolvedValue({ data: { ok: true }, error: null });

        await profileService.deleteUser('usuario-id', 'Ana Pérez — ana@ejemplo.com');

        expect(mocks.invoke).toHaveBeenCalledWith('delete-user', {
            body: { user_id: 'usuario-id' },
        });
        expect(mocks.log).toHaveBeenCalledWith(
            'SYSTEM',
            'usuario-id',
            'DELETE_USER',
            expect.objectContaining({
                entityName: expect.stringContaining('ana@ejemplo.com'),
            }),
        );
    });

    it('propaga el error devuelto por la función sin registrar auditoría', async () => {
        mocks.invoke.mockResolvedValue({
            data: { error: 'No puedes eliminar tu propia cuenta' },
            error: null,
        });

        await expect(profileService.deleteUser('usuario-id')).rejects.toThrow(
            'No puedes eliminar tu propia cuenta',
        );
        expect(mocks.log).not.toHaveBeenCalled();
    });
});
