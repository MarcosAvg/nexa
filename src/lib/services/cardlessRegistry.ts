import { supabase } from '../supabase';
import { withErrorHandling, withErrorHandlingSafe, resolveMediaTypeIds } from '../utils';
import type { CardlessRegistry } from '../types';
import type { CardlessRegistryExportFilters } from '../utils';
import { networkStore } from '../stores/network.svelte';
import { moduleState } from '../stores/module.svelte';
import { catalogState } from '../stores/catalogs.svelte';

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
    /**
     * Snapshot of the card delivery status at the moment of registration.
     * true  = had a card of the configured media but it was not delivered yet.
     * false = had a card of the configured media and it was already delivered.
     * null  = no card of the configured media, or pre-migration unknown record.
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

/**
 * Medios configurados para Sin Tarjeta (ids de `access_media_types`).
 * `null` = sin filtro (todos los medios): preserva el comportamiento anterior
 * cuando no hay configuración o el catálogo aún no cargó.
 */
function getConfiguredMediaTypeIds(): string[] | null {
    const keys = moduleState.moduleMediaKeys('registro_sin_tarjeta');
    if (keys.length === 0) return null;
    const ids = resolveMediaTypeIds(
        keys,
        (catalogState.mediaTypes ?? []).map((m: any) => ({ key: m.key, id: m.id })),
    );
    return ids.length > 0 ? ids : null;
}

/**
 * Returns the set of person IDs that have at least one pending "Firma Responsiva"
 * ticket linked to a card requiring a responsiva, limitado a los medios dados.
 */
async function fetchPendingResponsivaSet(
    personIds: string[],
    mediaTypeIds?: string[] | null,
): Promise<Set<string>> {
    const unique = [...new Set(personIds.filter(Boolean))];
    if (unique.length === 0) return new Set();

    const { data, error } = await supabase
        .from('tickets')
        .select(
            'person_id, access_media!access_media_id(media_type_id, access_media_types(requires_responsiva))',
        )
        .eq('type', 'Firma Responsiva')
        .eq('status', 'pending')
        .in('person_id', unique);

    if (error || !data) return new Set();

    return new Set(
        (
            data as {
                person_id: string;
                access_media?:
                    | {
                          media_type_id?: string | null;
                          access_media_types?: { requires_responsiva?: boolean | null } | null;
                      }[]
                    | null;
            }[]
        )
            .filter((t) =>
                (t.access_media ?? []).some?.(
                    (c) =>
                        c.access_media_types?.requires_responsiva === true &&
                        (!mediaTypeIds ||
                            mediaTypeIds.length === 0 ||
                            (c.media_type_id != null && mediaTypeIds.includes(String(c.media_type_id)))),
                ),
            )
            .map((t) => t.person_id),
    );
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
        responsiva_status_at_registration: r.responsiva_status_at_registration ?? null,
        personName,
        buildingName: r.buildings?.name || undefined,
        dependencyName: r.dependencies?.name || undefined,
        recordedByName: r.profiles?.full_name || undefined,
    };
};

async function enrichWithResponsiva(
    registries: CardlessRegistry[],
    mediaTypeIds?: string[] | null,
): Promise<CardlessRegistry[]> {
    // Medios configurados en Configuración → Módulos; por defecto (undefined)
    // se resuelven aquí. `null` explícito = todos (sin filtro).
    const filterIds = mediaTypeIds === undefined ? getConfiguredMediaTypeIds() : mediaTypeIds;
    // Solo consultar estado actual de ticket para registros sin snapshot almacenado
    // (i.e. pre-migration records where responsiva_status_at_registration is null).
    const legacyIds = registries
        .filter((r) => r.person_id && r.responsiva_status_at_registration === null)
        .map((r) => r.person_id as string);

    let pendingSet = new Set<string>();
    if (legacyIds.length > 0) {
        pendingSet = await fetchPendingResponsivaSet(legacyIds, filterIds);
    }

    return registries.map((r) => {
        // Si el snapshot ya está almacenado, usarlo directamente.
        if (r.responsiva_status_at_registration !== null) {
            return { ...r, pendingResponsiva: r.responsiva_status_at_registration ?? false };
        }
        // Registro heredado: recurrir a consulta en vivo.
        return {
            ...r,
            pendingResponsiva: r.person_id ? pendingSet.has(r.person_id) : false,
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

    async exportToExcel(
        registries: CardlessRegistry[],
        filters?: CardlessRegistryExportFilters,
    ): Promise<void> {
        return withErrorHandling(async () => {
            const { exportCardlessRegistryToExcel } = await import('../utils/xlsxExport');
            await exportCardlessRegistryToExcel(registries, filters);
        }, 'Export Registry');
    },
};
