export type EmailTemplate = {
    subject: string;
    body: string;
};

export const DEFAULT_QR_EMAIL_TEMPLATE: EmailTemplate = {
    subject: 'Acceso temporal QR - {nombre} - {motivo}',
    body: `Estimado/a {nombre},

Se adjunta tu Credencial de Acceso Temporal en formato QR, que sustituye temporalmente tu tarjeta de acceso ({medio}).

Detalles:
• Motivo: {motivo}
• No. Empleado: {empleado}
• Dependencia: {dependencia}
• Fecha de emisión: {fecha}

Presenta el código QR como imagen o en el archivo PDF al personal de Seguridad en el módulo "Sin Tarjeta". El código es personal y puede ser revocado en cualquier momento.

Atentamente,
Control de Accesos - {organizacion}`,
};

export const DEFAULT_RESPONSIVA_EMAIL_TEMPLATE: EmailTemplate = {
    subject: 'Responsiva de Acceso - Folio {folio} - {nombre}',
    body: `Estimado/a {nombre},

Se adjunta la Carta Responsiva de Entrega de Acceso correspondiente a su equipo/tarjeta.

Detalles del documento:
• Tipo de acceso: {tipo}
• Folio: {folio}
• No. Empleado: {empleado}
• Dependencia: {dependencia}
• Fecha de emisión: {fecha}
{transaccion}

Por favor, conserve este documento para sus registros. Este archivo cuenta con una firma digital y sello de integridad para su validación legal.

Atentamente,
Control de Accesos - {organizacion}`,
};

export const QR_EMAIL_PLACEHOLDERS = [
    '{nombre}',
    '{motivo}',
    '{medio}',
    '{empleado}',
    '{dependencia}',
    '{fecha}',
    '{organizacion}',
] as const;

export const RESPONSIVA_EMAIL_PLACEHOLDERS = [
    '{nombre}',
    '{folio}',
    '{tipo}',
    '{empleado}',
    '{dependencia}',
    '{fecha}',
    '{transaccion}',
    '{organizacion}',
] as const;

/** Sustituye los marcadores `{clave}` conocidos por sus valores. */
export function renderEmailTemplate(
    template: EmailTemplate,
    variables: Record<string, string | null | undefined>,
): EmailTemplate {
    const replace = (text: string) =>
        text.replace(/\{(\w+)\}/g, (match, key: string) => {
            if (key in variables) return String(variables[key] ?? '');
            return match;
        });

    return {
        subject: replace(template.subject || ''),
        body: replace(template.body || ''),
    };
}

/** Normaliza una plantilla guardada en BD; usa el valor por defecto si falta. */
export function normalizeEmailTemplate(value: unknown, fallback: EmailTemplate): EmailTemplate {
    if (!value || typeof value !== 'object') return { ...fallback };
    const raw = value as Partial<EmailTemplate>;
    return {
        subject: typeof raw.subject === 'string' && raw.subject.trim() ? raw.subject : fallback.subject,
        body: typeof raw.body === 'string' && raw.body.trim() ? raw.body : fallback.body,
    };
}
