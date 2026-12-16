export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_BYTES = 72;

/**
 * Valida una contraseña nueva y su confirmación antes de enviarla al servidor.
 * Devuelve un mensaje de error o `null` si es válida.
 */
export function validateNewPassword(password: string, confirmation: string): string | null {
    if (!password) return 'Ingresa la nueva contraseña';
    if (password.length < PASSWORD_MIN_LENGTH) {
        return `La contraseña debe tener al menos ${PASSWORD_MIN_LENGTH} caracteres`;
    }
    if (new TextEncoder().encode(password).length > PASSWORD_MAX_BYTES) {
        return `La contraseña no puede exceder ${PASSWORD_MAX_BYTES} bytes`;
    }
    if (password !== confirmation) return 'Las contraseñas no coinciden';
    return null;
}
