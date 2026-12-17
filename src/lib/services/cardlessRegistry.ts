import { supabase } from '../supabase';
import { withErrorHandling, withErrorHandlingSafe } from '../utils';
import type { CardlessRegistry } from '../types';
import type { CardlessRegistryExportFilters } from '../utils';
import { networkStore } from '../stores/network.svelte';
import { moduleState } from '../stores/module.svelte';
import {
    detectCardlessCardStatus,
    isCardlessCardStatus,
    resolveCardlessRegistryStatus,
    type CardlessCardInput,
    type CardlessCardStatus,
} from '../utils/cardlessStatus';

const REASONS = [
    'No se le ha entregado',
    'Nuevo ingreso (trámite pendiente)',
    'Credencial en proceso de emisión',
    'Reposición en proceso',
    'Olvidada en casa',
    'Olvidada en el área de trabajo',
    'Extraviada',
    'Robada',
    'Dañada',
    'Desmagnetizada / No funciona',
    'En resguardo de Enlace Administrativo',
    'Bloqueada por Seguridad',
    'Olvidada en otro sitio',
    'No la porta',
    'Cambio de área o nivel de acceso',
    'Otro',
] as const;

export type CardlessRegistryReason = (typeof REASONS)[number];

export type CardlessRegistryFilters = {
    startDate?: string;
    endDate?: string;
    reason?: string[];
    search?: string;
    dependencyId?: string[];
};

export type CardlessRegistryInput = {
    person_id?: string | null;
    first_name?: string | null;
    last_name?: string | null;
    employee_no?: string | null;
    building_id?: number | null;
    dependency_id?: number | null;
    floor?: string | null;
    reason: string;
    comments?: string | null;
    recorded_at?: string;
    media_type_id?: string | null;
    temporary_access_qr_id?: string | null;
    /** Estado explícito de la tarjeta al momento del registro. */
    card_status_at_registration?: CardlessCardStatus | null;
    /**
     * Snapshot booleano histórico.
     * true  = tenía tarjeta del medio configurado pero no entregada.
     * false = tenía tarjeta del medio configurado y ya entregada.
     * null  = sin tarjeta del medio o registro legacy desconocido.
     */
    responsiva_status_at_registration?: boolean | null;
};

const SELECT_WITH_RELATIONS = `
    *,
    personnel!person_id(first_name, last_name, employee_no),
    buildings!building_id(name),
    dependencies!dependency_id(name),
    profiles!recorded_by(full_name)
`;

/** Medios configurados para Sin Tarjeta (keys de `access_media_types`). */
function getConfiguredMediaKeys(): string[] {
    return moduleState.moduleMediaKeys('registro_sin_tarjeta');
}

type AccessMediaStatusRow = {
    person_id: string | null;
    status: string | null;
    programming_status: string | null;
    responsiva_status: string | null;
    access_media_types?:
        | { key?: string | null; requires_responsiva?: boolean | null }
        | { key?: string | null; requires_responsiva?: boolean | null }[]
        | null;
};

/**
 * Calcula el estado actual de la tarjeta para registros legacy (sin snapshot ni
 * estado guardado) usando la misma lógica canónica del formulario.
 */
async function fetchLiveCardStatusMap(
    personIds: string[],
    mediaKeys: string[],
): Promise<Map<string, CardlessCardStatus>> {
    const unique = [...new Set(personIds.filter(Boolean))];
    const result = new Map<string, CardlessCardStatus>();
    if (unique.length === 0) return result;

    const cardsByPerson = new Map<string, CardlessCardInput[]>();
    const CHUNK_SIZE = 150;
    for (let i = 0; i < unique.length; i += CHUNK_SIZE) {
        const chunk = unique.slice(i, i + CHUNK_SIZE);
        const { data, error } = await supabase
            .from('access_media')
            .select(
                'person_id, status, programming_status, responsiva_status, access_media_types(key, requires_responsiva)',
            )
            .in('person_id', chunk);

        if (error || !data) continue;

        for (const row of data as AccessMediaStatusRow[]) {
            if (!row.person_id) continue;
            const mediaType = Array.isArray(row.access_media_types)
                ? row.access_media_types[0]
                : row.access_media_types;
            const cards = cardsByPerson.get(row.person_id) ?? [];
            cards.push({
                media_key: mediaType?.key ?? '',
                status: row.status,
                programming_status: row.programming_status,
                responsiva_status: row.responsiva_status,
                requires_responsiva: mediaType?.requires_responsiva,
            });
            cardsByPerson.set(row.person_id, cards);
        }
    }

    for (const id of unique) {
        const cards = cardsByPerson.get(id);
        result.set(id, cards ? detectCardlessCardStatus(cards, mediaKeys) : 'sin_tarjeta');
    }
    return result;
}

interface RegistryRow {
    id: number;
    person_id: string | null;
    first_name: string | null;
    last_name: string | null;
    employee_no: string | null;
    building_id: number | null;
    dependency_id: number | null;
    floor: string | null;
    reason: string;
    comments: string | null;
    recorded_at: string;
    recorded_by: string;
    media_type_id: string | null;
    temporary_access_qr_id?: string | null;
    card_status_at_registration?: string | null;
    responsiva_status_at_registration: boolean | null;
    personnel?: { first_name: string; last_name: string; employee_no: string } | null;
    buildings?: { name: string } | null;
    dependencies?: { name: string } | null;
    profiles?: { full_name: string } | null;
}

const mapCardlessRegistryRecord = (r: RegistryRow): CardlessRegistry => {
    const personName = r.personnel
        ? `${r.personnel.first_name} ${r.personnel.last_name}`
        : [r.first_name, r.last_name].filter(Boolean).join(' ') || undefined;

    return {
        id: r.id,
        person_id: r.person_id,
        first_name: r.first_name ?? r.personnel?.first_name ?? null,
        last_name: r.last_name ?? r.personnel?.last_name ?? null,
        employee_no: r.employee_no ?? r.personnel?.employee_no ?? null,
        building_id: r.building_id,
        dependency_id: r.dependency_id,
        floor: r.floor,
        reason: r.reason,
        comments: r.comments,
        recorded_at: r.recorded_at,
        recorded_by: r.recorded_by,
        media_type_id: r.media_type_id ?? null,
        temporary_access_qr_id: r.temporary_access_qr_id ?? null,
        card_status_at_registration: isCardlessCardStatus(r.card_status_at_registration)
            ? r.card_status_at_registration
            : null,
        responsiva_status_at_registration: r.responsiva_status_at_registration ?? null,
        personName,
        buildingName: r.buildings?.name || undefined,
        dependencyName: r.dependencies?.name || undefined,
        recordedByName: r.profiles?.full_name || undefined,
    };
};

async function enrichWithResponsiva(registries: CardlessRegistry[]): Promise<CardlessRegistry[]> {
    const configuredMediaKeys = getConfiguredMediaKeys();
    const legacyIds = registries
        .filter(
            (r) =>
                r.person_id &&
                !isCardlessCardStatus(r.card_status_at_registration) &&
                r.responsiva_status_at_registration === null,
        )
        .map((r) => r.person_id as string);

    const liveStatusById = await fetchLiveCardStatusMap(legacyIds, configuredMediaKeys);

    return registries.map((r) => {
        const linked = !!r.person_id;
        const liveStatus = linked ? (liveStatusById.get(r.person_id as string) ?? 'sin_tarjeta') : null;
        const hasStoredStatus = isCardlessCardStatus(r.card_status_at_registration);
        const hasLegacySnapshot = r.responsiva_status_at_registration !== null;
        const cardStatus = resolveCardlessRegistryStatus({
            linked,
            storedStatus: r.card_status_at_registration,
            legacySnapshot: r.responsiva_status_at_registration,
            liveStatus,
        });
        const cardStatusIsLive = linked && !hasStoredStatus && !hasLegacySnapshot;
        const pendingResponsiva =
            cardStatus !== null && cardStatus !== 'entregada' && cardStatus !== 'sin_tarjeta';

        return {
            ...r,
            cardStatus,
            cardStatusIsLive,
            pendingResponsiva,
        };
    });
}

/** Interfaz para un query builder encadenable tipo Supabase PostgrestFilterBuilder */
interface FilterQuery<T> {
    gte(col: string, val: string): T;
    lte(col: string, val: string): T;
    eq(col: string, val: string | number): T;
    in(col: string, vals: (string | number)[]): T;
    or(filter: string): T;
}

function applyFilters<T extends FilterQuery<T>>(query: T, filters: CardlessRegistryFilters): T {
    const start = filters.startDate;
    const end = filters.endDate;

    if (start && end && start > end) {
        throw new Error('La fecha de inicio no puede ser posterior a la fecha fin');
    }

    if (start) {
        query = query.gte('recorded_at', `${start}T00:00:00`);
    }

    // Incluir el día completo de fecha fin (date input es YYYY-MM-DD)
    if (end) {
        query = query.lte('recorded_at', `${end}T23:59:59.999`);
    }

    if (filters.reason && filters.reason.length > 0) {
        query = query.in('reason', filters.reason);
    }

    if (filters.search && filters.search.trim()) {
        const term = `%${filters.search.trim()}%`;
        query = query.or(`first_name.ilike.${term},last_name.ilike.${term},employee_no.ilike.${term}`);
    }

    if (filters.dependencyId && filters.dependencyId.length > 0) {
        query = query.in('dependency_id', filters.dependencyId);
    }

    return query;
}

export const cardlessRegistryService = {
    REASONS: [...REASONS],

    async fetchAll(
        page: number = 1,
        limit: number = 50,
        filters: CardlessRegistryFilters = {},
    ): Promise<{ data: CardlessRegistry[]; count: number }> {
        return withErrorHandling(async () => {
            if (!networkStore.isOnline) {
                return { data: [], count: 0 };
            }

            await moduleState.loadFromServer();

            let query = supabase.from('cardless_registry').select(SELECT_WITH_RELATIONS, { count: 'exact' });

            query = applyFilters(query, filters);

            const from = (page - 1) * limit;
            const to = from + limit - 1;

            const { data, error, count } = await query
                .order('recorded_at', { ascending: false })
                .range(from, to);

            if (error) throw error;

            return {
                data: data ? await enrichWithResponsiva(data.map(mapCardlessRegistryRecord)) : [],
                count: count || 0,
            };
        }, 'Fetch Registry');
    },

    /** Todas las filas que cumplen filtros (para exportar). */
    async fetchAllMatching(filters: CardlessRegistryFilters = {}): Promise<CardlessRegistry[]> {
        const pageSize = 1000;
        let page = 1;
        let all: CardlessRegistry[] = [];
        let total = Infinity;

        while (all.length < total) {
            const { data, count } = await this.fetchAll(page, pageSize, filters);
            total = count;
            all = all.concat(data);
            if (data.length === 0) break;
            page++;
        }

        return all;
    },

    async create(data: CardlessRegistryInput): Promise<CardlessRegistry | null> {
        return withErrorHandlingSafe(
            async () => {
                if (!networkStore.isOnline) {
                    throw new Error('Sin conexión a internet');
                }

                const {
                    data: { user },
                } = await supabase.auth.getUser();
                if (!user) throw new Error('No autenticado');

                const { data: result, error } = await supabase
                    .from('cardless_registry')
                    .insert({
                        ...data,
                        recorded_by: user.id,
                    })
                    .select(SELECT_WITH_RELATIONS)
                    .single();

                if (error) throw error;

                const mapped = mapCardlessRegistryRecord(result);

                return mapped;
            },
            'Create Registry',
            null,
        );
    },

    async update(id: number, data: Partial<CardlessRegistryInput>): Promise<CardlessRegistry | null> {
        return withErrorHandlingSafe(
            async () => {
                if (!networkStore.isOnline) {
                    throw new Error('Sin conexión a internet');
                }

                const { data: result, error } = await supabase
                    .from('cardless_registry')
                    .update(data)
                    .eq('id', id)
                    .select(SELECT_WITH_RELATIONS)
                    .single();

                if (error) throw error;

                const mapped = mapCardlessRegistryRecord(result);

                return mapped;
            },
            'Update Registry',
            null,
        );
    },

    async delete(id: number): Promise<boolean> {
        return withErrorHandlingSafe(
            async () => {
                if (!networkStore.isOnline) {
                    throw new Error('Sin conexión a internet');
                }

                const { error } = await supabase.from('cardless_registry').delete().eq('id', id);

                if (error) throw error;

                return true;
            },
            'Delete Registry',
            false,
        );
    },

    configuredMediaKeys(): string[] {
        return getConfiguredMediaKeys();
    },

    async exportToExcel(
        registries: CardlessRegistry[],
        filters?: CardlessRegistryExportFilters,
    ): Promise<void> {
        return withErrorHandling(async () => {
            const { exportCardlessRegistryToExcel } = await import('../utils/xlsxExport');
            await exportCardlessRegistryToExcel(
                registries,
                filters,
                false,
                getConfiguredMediaKeys(),
            );
        }, 'Export Registry');
    },
};
