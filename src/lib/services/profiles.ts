import { supabase } from '../supabase';
import { HistoryService } from './history';
import { withErrorHandling, withErrorHandlingSafe } from '../utils';

async function extractFunctionError(error: unknown): Promise<Error> {
    const context = (error as any)?.context;
    if (context && typeof context.clone === 'function') {
        try {
            const body = await context.clone().json();
            if (body && typeof body.error === 'string') return new Error(body.error);
        } catch {
            // Sin cuerpo JSON legible; se usa el error original.
        }
    }
    if (error instanceof Error) return error;
    return new Error('Error al invocar la función');
}

async function invokeUserFunction(name: string, body: Record<string, unknown>) {
    const { data, error } = await supabase.functions.invoke(name, { body });
    if (error) throw await extractFunctionError(error);
    if (data && (data as any).error) throw new Error((data as any).error);
    return data;
}

export const profileService = {
    async fetchAll() {
        return withErrorHandlingSafe(
            async () => {
                const { data, error } = await supabase.from('profiles').select('*').order('email');
                if (error) throw error;
                return data || [];
            },
            'Fetch Profiles',
            [],
        );
    },
    /**
     * Invita un usuario por email con rol preasignado vía Edge Function
     * `invite-user` (solo admins). Lanza si el servidor lo rechaza.
     */
    async inviteUser(email: string, full_name: string, role: string) {
        return withErrorHandling(async () => {
            const { data, error } = await supabase.functions.invoke('invite-user', {
                body: { email, full_name, role },
            });
            if (error) throw error;
            if (data && (data as any).error) throw new Error((data as any).error);
            await HistoryService.log('SYSTEM', (data as any)?.id ?? email, 'INVITE_USER', {
                message: `Invitación enviada a ${email} (${role})`,
                entityName: `Invitación (${email}) — ${role}`,
            });
            return data;
        }, 'Invite User');
    },
    /**
     * Crea una cuenta confirmada directamente, sin invitación por correo, vía
     * Edge Function `create-user` (solo admins activos). La contraseña no se
     * guarda ni se registra en auditoría.
     */
    async createUser(email: string, fullName: string, role: string, password: string) {
        return withErrorHandling(async () => {
            const data = await invokeUserFunction('create-user', {
                email,
                full_name: fullName,
                role,
                password,
            });
            await HistoryService.log('SYSTEM', (data as any)?.id ?? email, 'CREATE_USER', {
                message: `Usuario creado con rol ${role}`,
                entityName: `Creación (${email}) — ${role}`,
            });
            return data;
        }, 'Create User');
    },
    /**
     * Elimina definitivamente una cuenta vía Edge Function `delete-user`
     * (solo admins activos). El servidor bloquea la propia cuenta y al último
     * administrador activo.
     */
    async deleteUser(userId: string, targetLabel?: string) {
        return withErrorHandling(async () => {
            const data = await invokeUserFunction('delete-user', { user_id: userId });
            await HistoryService.log('SYSTEM', userId, 'DELETE_USER', {
                message: 'Usuario eliminado definitivamente',
                entityName: `Usuario eliminado (${targetLabel || userId})`,
            });
            return data;
        }, 'Delete User');
    },
    /**
     * Restablece la contraseña de un usuario vía Edge Function
     * `set-user-password` (solo admins activos). La contraseña no se guarda ni
     * se registra en auditoría.
     */
    async resetPassword(userId: string, password: string) {
        return withErrorHandling(async () => {
            const { data, error } = await supabase.functions.invoke('set-user-password', {
                body: { user_id: userId, password },
            });
            if (error) throw error;
            if (data && (data as any).error) throw new Error((data as any).error);
            await HistoryService.log('SYSTEM', userId, 'RESET_PASSWORD', {
                message: 'Contraseña restablecida por administrador',
                entityName: `Usuario (${userId.slice(0, 8)}...)`,
            });
        }, 'Reset Password');
    },
    async setActive(userId: string, active: boolean) {
        return withErrorHandling(async () => {
            const { error } = await supabase.rpc('set_user_active', {
                target_id: userId,
                active,
            });
            if (error) throw error;
            await HistoryService.log('SYSTEM', userId, active ? 'ACTIVATE_USER' : 'DEACTIVATE_USER', {
                message: active ? 'Usuario activado' : 'Usuario desactivado',
                entityName: `Usuario (${userId.slice(0, 8)}...)`,
            });
        }, 'Update User Active');
    },
    /**
     * Cambia rol (+ nombre opcional) vía RPC `set_user_role` (SECURITY
     * DEFINER), que impide quedarse sin administradores. Toda la escritura
     * va por el RPC: el cliente no emite UPDATEs directos sobre profiles.
     * Lanza si el servidor lo rechaza.
     */
    async updateRole(userId: string, role: string, fullName?: string) {
        return withErrorHandling(async () => {
            const { error } = await supabase.rpc('set_user_role', {
                target_id: userId,
                new_role: role,
                p_full_name: fullName?.trim() ? fullName.trim() : null,
            });
            if (error) throw error;
            await HistoryService.log('SYSTEM', userId, 'UPDATE_ROLE', {
                message: `Rol actualizado a ${role}`,
                entityName: `Usuario (${userId.slice(0, 8)}...) — ${role}`,
            });
        }, 'Update Role');
    },
};
