import { supabase } from '../supabase';
import { withErrorHandlingSafe } from '../utils';
import { HistoryService } from './history';
import { personnelService } from './personnel';
import { cardlessRegistryService } from './cardlessRegistry';
import { generateQrToken, validateQrScan, buildQrRegistryPayload } from '../utils/qrAccess';
import { networkStore } from '../stores/network.svelte';
import { moduleState } from '../stores/module.svelte';
import type { CardlessRegistry, Person, TemporaryAccessQr } from '../types';

const SELECT_WITH_RELATIONS = `
    *,
    personnel!person_id(first_name, last_name, employee_no, status),
    access_media_types!media_type_id(name, key),
    profiles!created_by(full_name)
`;

function one<T>(value: T | T[] | null | undefined): T | null {
    if (Array.isArray(value)) return value[0] ?? null;
    return value ?? null;
}

function mapQr(row: any): TemporaryAccessQr {
    const person = one<any>(row.personnel);
    const mediaType = one<any>(row.access_media_types);
    const creator = one<any>(row.profiles);

    return {
        id: row.id,
        token: row.token,
        person_id: row.person_id,
        media_type_id: row.media_type_id,
        reason: row.reason,
        status: row.status === 'revoked' ? 'revoked' : 'active',
        created_by: row.created_by ?? null,
        created_at: row.created_at,
        revoked_by: row.revoked_by ?? null,
        revoked_at: row.revoked_at ?? null,
        revoked_reason: row.revoked_reason ?? null,
        personName: person ? `${person.first_name} ${person.last_name}` : undefined,
        employeeNo: person?.employee_no ?? null,
        personStatus: person?.status ?? null,
        mediaTypeName: mediaType?.name ?? undefined,
        mediaTypeKey: mediaType?.key ?? undefined,
        createdByName: creator?.full_name ?? undefined,
    };
}

export type QrScanResolution = {
    qr: TemporaryAccessQr;
    person: Person;
    blockReason: ReturnType<typeof validateQrScan>;
};

async function currentUserId(): Promise<string> {
    const {
        data: { user },
    } = await supabase.auth.getUser();
    if (!user) throw new Error('No autenticado');
    return user.id;
}

export const temporaryAccessQrService = {
    /** Crea un QR temporal vigente para una persona y un medio de acceso. */
    async create(data: {
        person_id: string;
        media_type_id: string;
        reason: string;
    }): Promise<TemporaryAccessQr | null> {
        return withErrorHandlingSafe(
            async () => {
                if (!networkStore.isOnline) {
                    throw new Error('Sin conexión a internet');
                }
                const userId = await currentUserId();
                const token = generateQrToken();
                const { data: result, error } = await supabase
                    .from('temporary_access_qrs')
                    .insert({
                        person_id: data.person_id,
                        media_type_id: data.media_type_id,
                        reason: data.reason,
                        token,
                        created_by: userId,
                    })
                    .select(SELECT_WITH_RELATIONS)
                    .single();
                if (error) throw error;
                const mapped = mapQr(result);

                try {
                    await HistoryService.log('PERSONNEL', data.person_id, 'GENERATE_TEMPORARY_QR', {
                        message: `QR temporal generado (${mapped.mediaTypeName ?? 'medio'})`,
                        entityName: mapped.personName ?? 'Personal',
                        qr_id: mapped.id,
                        reason: mapped.reason,
                    });
                } catch {
                    // El registro de historial no debe bloquear la generación.
                }

                return mapped;
            },
            'Generar QR temporal',
            null,
        );
    },

    async fetchByPerson(personId: string): Promise<TemporaryAccessQr[]> {
        return withErrorHandlingSafe(
            async () => {
                const { data, error } = await supabase
                    .from('temporary_access_qrs')
                    .select(SELECT_WITH_RELATIONS)
                    .eq('person_id', personId)
                    .order('created_at', { ascending: false });
                if (error) throw error;
                return (data ?? []).map(mapQr);
            },
            'Cargar QRs de la persona',
            [],
        );
    },

    async fetchAll(): Promise<TemporaryAccessQr[]> {
        return withErrorHandlingSafe(
            async () => {
                const { data, error } = await supabase
                    .from('temporary_access_qrs')
                    .select(SELECT_WITH_RELATIONS)
                    .order('created_at', { ascending: false })
                    .limit(300);
                if (error) throw error;
                return (data ?? []).map(mapQr);
            },
            'Cargar QRs temporales',
            [],
        );
    },

    async fetchByToken(token: string): Promise<TemporaryAccessQr | null> {
        return withErrorHandlingSafe(
            async () => {
                const { data, error } = await supabase
                    .from('temporary_access_qrs')
                    .select(SELECT_WITH_RELATIONS)
                    .eq('token', token)
                    .maybeSingle();
                if (error) throw error;
                return data ? mapQr(data) : null;
            },
            'Buscar QR temporal',
            null,
        );
    },

    async revoke(
        qr: Pick<TemporaryAccessQr, 'id' | 'person_id' | 'personName'>,
        reason: string = 'manual',
    ): Promise<TemporaryAccessQr | null> {
        return withErrorHandlingSafe(
            async () => {
                if (!networkStore.isOnline) {
                    throw new Error('Sin conexión a internet');
                }
                const userId = await currentUserId();
                const { data: result, error } = await supabase
                    .from('temporary_access_qrs')
                    .update({
                        status: 'revoked',
                        revoked_by: userId,
                        revoked_at: new Date().toISOString(),
                        revoked_reason: reason,
                    })
                    .eq('id', qr.id)
                    .eq('status', 'active')
                    .select(SELECT_WITH_RELATIONS)
                    .maybeSingle();
                if (error) throw error;
                if (!result) return null;
                const mapped = mapQr(result);

                try {
                    await HistoryService.log('PERSONNEL', qr.person_id, 'REVOKE_TEMPORARY_QR', {
                        message: 'QR temporal revocado manualmente',
                        entityName: mapped.personName ?? qr.personName ?? 'Personal',
                        qr_id: qr.id,
                    });
                } catch {
                    // no bloquear la revocación
                }

                return mapped;
            },
            'Revocar QR temporal',
            null,
        );
    },

    /**
     * Resuelve un token escaneado: obtiene el QR, la persona y el bloqueo (si
     * existe). Devuelve null si el token no corresponde a ningún QR.
     */
    async resolveToken(token: string): Promise<QrScanResolution | null> {
        return withErrorHandlingSafe(
            async () => {
                const qr = await temporaryAccessQrService.fetchByToken(token);
                if (!qr) return null;

                const person = await personnelService.fetchById(qr.person_id);
                if (!person) return null;

                return {
                    qr,
                    person,
                    blockReason: validateQrScan({
                        qrStatus: qr.status,
                        personStatus: person.status_raw,
                    }),
                };
            },
            'Validar QR temporal',
            null,
        );
    },

    /** Crea el registro en cardless_registry a partir de un QR vigente. */
    async createRegistryFromQr(qr: TemporaryAccessQr, _person: Person): Promise<CardlessRegistry | null> {
        return withErrorHandlingSafe(
            async () => {
                // Revalidar contra la base al confirmar: el QR pudo revocarse
                // o la persona pudo cambiar de estado después de la vista previa.
                const freshQr = await temporaryAccessQrService.fetchByToken(qr.token);
                if (!freshQr) {
                    throw new Error('El QR temporal ya no existe.');
                }
                const freshPerson = await personnelService.fetchById(freshQr.person_id);
                if (!freshPerson) {
                    throw new Error('No se encontró a la persona del QR.');
                }

                const blockReason = validateQrScan({
                    qrStatus: freshQr.status,
                    personStatus: freshPerson.status_raw,
                });
                if (blockReason === 'revoked') {
                    throw new Error('Este QR temporal está revocado y ya no puede utilizarse.');
                }
                if (blockReason === 'person_inactive') {
                    throw new Error('La persona no está activa; no se puede registrar el acceso.');
                }

                const configuredMediaKeys = moduleState.moduleMediaKeys('registro_sin_tarjeta');
                const payload = buildQrRegistryPayload({
                    qr: freshQr,
                    person: freshPerson,
                    configuredMediaKeys,
                });
                return cardlessRegistryService.create(payload);
            },
            'Registrar acceso por QR',
            null,
        );
    },
};
