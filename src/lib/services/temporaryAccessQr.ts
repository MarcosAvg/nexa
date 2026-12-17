import { supabase } from '../supabase';
import { withErrorHandlingSafe } from '../utils';
import { HistoryService } from './history';
import { personnelService } from './personnel';
import { cardlessRegistryService } from './cardlessRegistry';
import { generateQrToken, validateQrScan, buildQrRegistryPayload } from '../utils/qrAccess';
import { networkStore } from '../stores/network.svelte';
import { moduleState } from '../stores/module.svelte';
import { catalogState } from '../stores/catalogs.svelte';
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
        created_by: row.created_by ?? null,
        created_at: row.created_at,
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

function resolveCatalogId(items: { id: string | number; name: string }[], name?: string | null) {
    if (!name || name === 'N/A') return null;
    const found = items.find((item) => item.name === name);
    if (!found) return null;
    const n = Number(found.id);
    return Number.isFinite(n) ? n : null;
}

export const temporaryAccessQrService = {
    /** Crea el único QR vigente de la persona para un medio de acceso. */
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

                const { data: existing, error: existingError } = await supabase
                    .from('temporary_access_qrs')
                    .select('id')
                    .eq('person_id', data.person_id)
                    .maybeSingle();
                if (existingError) throw existingError;
                if (existing) {
                    throw new Error('La persona ya tiene un QR vigente. Revócalo antes de generar otro.');
                }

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

    /** Revoca eliminando el QR; después se puede generar uno nuevo. */
    async revoke(
        qr: Pick<TemporaryAccessQr, 'id' | 'person_id' | 'personName'>,
    ): Promise<TemporaryAccessQr | null> {
        return withErrorHandlingSafe(
            async () => {
                if (!networkStore.isOnline) {
                    throw new Error('Sin conexión a internet');
                }
                const { error } = await supabase.from('temporary_access_qrs').delete().eq('id', qr.id);
                if (error) throw error;

                try {
                    await HistoryService.log('PERSONNEL', qr.person_id, 'REVOKE_TEMPORARY_QR', {
                        message: 'QR temporal revocado y eliminado',
                        entityName: qr.personName ?? 'Personal',
                        qr_id: qr.id,
                    });
                } catch {
                    // no bloquear la revocación
                }

                return qr as TemporaryAccessQr;
            },
            'Revocar QR temporal',
            null,
        );
    },

    /**
     * Resuelve un token escaneado: obtiene el QR, la persona y el bloqueo (si
     * existe). Devuelve null si el token no corresponde a ningún QR vigente.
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
                        qrStatus: 'active',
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
                    throw new Error('El QR temporal ya no existe o fue revocado.');
                }
                const freshPerson = await personnelService.fetchById(freshQr.person_id);
                if (!freshPerson) {
                    throw new Error('No se encontró a la persona del QR.');
                }

                const blockReason = validateQrScan({
                    qrStatus: 'active',
                    personStatus: freshPerson.status_raw,
                });
                if (blockReason === 'person_inactive') {
                    throw new Error('La persona no está activa; no se puede registrar el acceso.');
                }

                // Respaldo: si el mapeo no trajo IDs, resolver por nombre contra catálogos.
                const personForPayload: Person = {
                    ...freshPerson,
                    building_id:
                        freshPerson.building_id ??
                        resolveCatalogId(catalogState.buildings, freshPerson.building),
                    dependency_id:
                        freshPerson.dependency_id ??
                        resolveCatalogId(catalogState.dependencies, freshPerson.dependency),
                };

                const configuredMediaKeys = moduleState.moduleMediaKeys('registro_sin_tarjeta');
                const payload = buildQrRegistryPayload({
                    qr: freshQr,
                    person: personForPayload,
                    configuredMediaKeys,
                });
                return cardlessRegistryService.create(payload);
            },
            'Registrar acceso por QR',
            null,
        );
    },
};
