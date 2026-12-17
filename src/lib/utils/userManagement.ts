import { validateNewPassword } from './password';

const VALID_ROLES = ['viewer', 'operator', 'admin'];
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type CreateUserFormValues = {
    fullName: string;
    email: string;
    role: string;
    password: string;
    confirmPassword: string;
};

/**
 * Valida el formulario de creación directa de usuarios antes de llamar al
 * servidor. Devuelve un mensaje de error o `null` si es válido.
 */
export function validateCreateUserForm(values: CreateUserFormValues): string | null {
    const email = values.email.trim();
    if (!email) return 'Ingresa el correo';
    if (!EMAIL_PATTERN.test(email)) return 'Correo inválido';
    if (!VALID_ROLES.includes(values.role)) return 'Rol inválido';
    return validateNewPassword(values.password, values.confirmPassword);
}
