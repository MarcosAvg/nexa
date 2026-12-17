import {
    VISIT_VERIFICATION_API_BASE,
    mapVisitVerificationResponse,
    type VisitVerificationResult,
} from '../utils/visitQr';

const REQUEST_TIMEOUT_MS = 12_000;

/**
 * Consulta el servicio externo de Mi Oficina para verificar una visita.
 * Es de solo lectura: no escribe en Supabase ni genera registros en Nexa.
 */
export async function verifyExternalVisit(folio: string): Promise<VisitVerificationResult> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    const cleanFolio = (folio ?? '').trim();

    try {
        const response = await fetch(`${VISIT_VERIFICATION_API_BASE}${encodeURIComponent(cleanFolio)}`, {
            method: 'GET',
            headers: { Accept: 'application/json' },
            signal: controller.signal,
        });

        if (!response.ok) {
            return {
                status: 'invalid_response',
                fields: { folio: cleanFolio },
                message: `El servicio externo respondió con error (${response.status}).`,
            };
        }

        let payload: unknown;
        try {
            payload = await response.json();
        } catch {
            return {
                status: 'invalid_response',
                fields: { folio: cleanFolio },
                message: 'El servicio externo devolvió una respuesta que no se pudo leer.',
            };
        }

        return mapVisitVerificationResponse(payload, cleanFolio);
    } catch (error: any) {
        const timedOut = error?.name === 'AbortError';
        return {
            status: 'invalid_response',
            fields: { folio: cleanFolio },
            message: timedOut
                ? 'El servicio externo tardó demasiado en responder.'
                : 'No se pudo consultar el servicio externo. Verifica tu conexión.',
        };
    } finally {
        clearTimeout(timeout);
    }
}
