export const VALID_ROLES = ['viewer', 'operator', 'admin'] as const;
export type ManagedRole = (typeof VALID_ROLES)[number];

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_BYTES = 72;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type ValidationResult<T> = { ok: true; value: T } | { ok: false; error: string };

export type CreateUserInput = {
    email: string;
    full_name: string;
    role: ManagedRole;
    password: string;
};

export function validateCreateUserInput(raw: unknown): ValidationResult<CreateUserInput> {
    const input = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : '';
    const fullName = typeof input.full_name === 'string' ? input.full_name.trim() : '';
    const role = input.role;
    const password = input.password;

    if (!EMAIL_PATTERN.test(email)) {
        return { ok: false, error: 'Correo inválido' };
    }
    if (typeof role !== 'string' || !VALID_ROLES.includes(role as ManagedRole)) {
        return { ok: false, error: 'Rol inválido' };
    }
    if (typeof password !== 'string' || password.length === 0) {
        return { ok: false, error: 'Ingresa la contraseña inicial' };
    }
    if (password.length < PASSWORD_MIN_LENGTH) {
        return {
            ok: false,
            error: `La contraseña debe tener al menos ${PASSWORD_MIN_LENGTH} caracteres`,
        };
    }
    if (new TextEncoder().encode(password).length > PASSWORD_MAX_BYTES) {
        return { ok: false, error: `La contraseña no puede exceder ${PASSWORD_MAX_BYTES} bytes` };
    }

    return {
        ok: true,
        value: {
            email,
            full_name: fullName,
            role: role as ManagedRole,
            password,
        },
    };
}

export type DeleteUserCheckInput = {
    callerId: string;
    targetId: string;
    targetRole: string | null;
    targetIsActive: boolean;
    activeAdminCount: number;
};

export type DeleteUserCheck = { status: 400 | 404; error: string };

export function validateDeleteUserTarget(input: DeleteUserCheckInput): DeleteUserCheck | null {
    if (input.targetRole === null) {
        return { status: 404, error: 'Usuario no encontrado' };
    }
    if (input.callerId === input.targetId) {
        return { status: 400, error: 'No puedes eliminar tu propia cuenta' };
    }
    if (input.targetRole === 'admin' && input.targetIsActive && input.activeAdminCount <= 1) {
        return { status: 400, error: 'No se puede eliminar al último administrador activo' };
    }
    return null;
}

export function mapCreateUserError(error: unknown): string {
    const message = error instanceof Error ? error.message : 'Error al crear usuario';
    if (/already (?:been )?registered|already exists/i.test(message)) {
        return 'Ya existe una cuenta con este correo';
    }
    return message;
}
