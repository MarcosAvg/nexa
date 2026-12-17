export interface Enlace {
    id: string;
    person_id: string;
    extension: string | null;
    created_at: string;
    building?: string;
    floor?: string;
    personnel?: Person;
}

export interface Person {
    id: string;
    first_name: string;
    last_name: string;
    employee_no: string;
    // Estado en base de datos
    status_raw: string;
    // Estado mostrado (calculado)
    status: string;
    name: string; // Calculado: first_name + last_name
    building: string;
    building_id?: number | null;
    dependency: string;
    dependency_id?: number | null;
    schedule: {
        days: string;
        entry: string;
        exit: string;
    } | null;
    cards: Card[];
    /** Pisos asignados agrupados por tipo de medio concreto (instancia por edificio). */
    floors: FloorGroup[];
    specialAccesses: string[];
    email?: string | null;
    area?: string;
    position?: string;
    floor?: string;
    photo_url?: string | null;
}

/** Pisos asignados para un tipo de medio concreto (instancia por edificio). */
export interface FloorGroup {
    mediaTypeId: string;
    mediaKey: string;
    mediaName: string;
    floors: string[];
}

export interface Card {
    id: string;
    folio: string;
    type: string;
    status: string;
    person_id: string | null;
    programming_status: string | null;
    responsiva_status: string | null;
    has_floors?: boolean;
    requires_responsiva?: boolean;
    /** Key estable del tipo de medio (`access_media_types.key`). */
    media_key?: string;
    // Propiedades calculadas/combinadas
    personName?: string;
    personStatus?: string;
    personnel?: {
        first_name: string;
        last_name: string;
        status?: string;
    };
}

export interface Ticket {
    id: number;
    title: string;
    description: string;
    type: 'Programación' | 'Firma Responsiva' | 'Cobro' | 'Bloqueo' | 'Otro' | string;
    priority: 'Alta' | 'Media' | 'Baja' | string;
    status: 'Pendiente' | 'En Proceso' | 'Completado' | 'pending' | 'completed';
    created_at: string;
    person_id: string | null;
    access_media_id: string | null;
    payload: any;

    // Propiedades de join (retornadas por Supabase en queries con select anidado)
    cards?: { id: string; folio: string; type: string };

    // Propiedades calculadas/combinadas
    personName?: string;
    cardType?: string;
    cardFolio?: string;
    personnel?: {
        first_name: string;
        last_name: string;
        status?: string;
        created_at?: string;
        dependency_id?: string;
    };

    // Propiedades enriquecidas por ticketService
    movementType?: string;
    assignmentDate?: string;
}

export interface UserProfile {
    id: string;
    role: 'admin' | 'operator' | 'viewer';
    full_name: string;
    email: string;
    avatar_url?: string;
    is_active: boolean;
}

export interface CatalogItem {
    id: string; // or number depending on DB
    name: string;
    /** Posición personalizada para las listas desplegables. */
    sort_order?: number;
    [key: string]: any;
}

/** Stock disponible de un tipo de medio (inventario sin asignar). */
export interface MediaStockEntry {
    mediaTypeId: string;
    name: string;
    stock: number;
}

/** Cobertura de un tipo de medio entre su población elegible. */
export interface CoverageEntry {
    mediaTypeId: string;
    name: string;
    /** Personas elegibles: operativos radicados en los edificios asignados al medio. */
    total: number;
    /** Elegibles que tienen el medio activo. */
    con: number;
    /** Elegibles que no lo tienen (`total - con`). */
    sin: number;
    /** Nombres de los edificios asignados al medio. */
    buildings: string[];
}

export interface DashboardStats {
    activePersonnel: number;
    stock: MediaStockEntry[];
}

export interface DashboardMetrics {
    totalPersonnel: number;
    statusCounts: {
        activo: number;
        parcial: number;
        en_proceso: number;
        media_otro_edificio: number;
        media_otro_edificio_pendiente: number;
        sin_acceso: number;
        bloqueado: number;
        baja: number;
    };
    /** Cobertura por tipo de medio activo. */
    cardCoverage: CoverageEntry[];
    operativos: number;
    /** Personal que no está operando (complemento de operativos). */
    noActivos: number;
    topDependencies: { name: string; sort_order?: number | null; total: number; activos: number }[];
    topBuildings: { name: string; sort_order?: number | null; total: number }[];
    /** Personas por piso y edificio (según radicación: edificio + piso base). */
    buildingFloors: {
        buildingId: number;
        name: string;
        sort_order?: number | null;
        floors: {
            id: number;
            label: string;
            sort_order: number | null;
            people: number;
        }[];
    }[];
    dataQuality: {
        sinEmail: number;
        sinSchedule: number;
        sinPosition: number;
        sinArea: number;
        total: number;
    };
}

/** Delta de crecimiento de plantilla en un rango de fechas. */
export interface GrowthDelta {
    /** Plantilla al inicio del rango. */
    initial: number;
    /** Plantilla al final del rango. */
    final: number;
    /** Diferencia (final - initial). */
    increment: number;
    /** Porcentaje de incremento (null si initial = 0). */
    percent: number | null;
}

/** Crecimiento por categoría (dependencia o edificio). */
export interface GrowthCategory extends GrowthDelta {
    id: number;
    name: string;
    sort_order?: number | null;
}

/** Crecimiento por dependencia, incluyendo los edificios donde tiene personal. */
export interface GrowthDependency extends GrowthCategory {
    buildings?: string[];
}

/** Crecimiento por piso, agrupado bajo su edificio. */
export interface GrowthFloor extends GrowthDelta {
    buildingId: number;
    buildingName: string;
    buildingSort?: number | null;
    floorId: number;
    label: string;
    floorSort?: number | null;
}

/** Crecimiento de personal devuelto por get_dashboard_growth. */
export interface DashboardGrowth {
    startDate: string | null;
    endDate: string | null;
    minCreatedAt: string | null;
    totals: GrowthDelta;
    byDependency: GrowthDependency[];
    byBuilding: GrowthCategory[];
    byFloor: GrowthFloor[];
}

/** A single log entry from the history_logs table */
export interface HistoryLog {
    id: number;
    timestamp: string;
    entity_type: string;
    entity_id: string | null;
    entity_name: string | null;
    action: string;
    details: Record<string, unknown>;
    performed_by: string | null;
    /** Id de flujo: agrupa los registros de una misma operación. */
    flow_id?: string | null;
    /** Nombre del usuario que ejecutó la acción (resuelto desde profiles). */
    performed_by_name?: string;
}

export interface CardlessRegistry {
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
    media_type_id?: string | null;
    temporary_access_qr_id?: string | null;
    /**
     * Estado explícito de la tarjeta al momento del registro (registros nuevos).
     * null = persona sin vínculo o registro legacy sin estado guardado.
     */
    card_status_at_registration: import('../utils/cardlessStatus').CardlessCardStatus | null;
    /**
     * Snapshot histórico booleano: true = tarjeta no entregada, false = entregada,
     * null = sin tarjeta del medio o registro legacy unknown.
     */
    responsiva_status_at_registration: boolean | null;
    // Propiedades calculadas/combinadas
    personName?: string;
    buildingName?: string;
    dependencyName?: string;
    recordedByName?: string;
    /** Estado resuelto por el servicio para mostrar en UI/exportaciones. */
    cardStatus?: import('../utils/cardlessStatus').CardlessCardStatus | null;
    /** true cuando el estado proviene de una consulta en vivo (registro legacy). */
    cardStatusIsLive?: boolean;
    /** @deprecated Usar `cardStatus`; se conserva para compatibilidad de formatos. */
    pendingResponsiva?: boolean;
}

export type TemporaryAccessQrStatus = 'active' | 'revoked';

export interface TemporaryAccessQr {
    id: string;
    token: string;
    person_id: string;
    media_type_id: string;
    reason: string;
    status: TemporaryAccessQrStatus;
    created_by: string | null;
    created_at: string;
    revoked_by: string | null;
    revoked_at: string | null;
    revoked_reason: string | null;
    // Propiedades de join / calculadas
    personName?: string;
    employeeNo?: string | null;
    personStatus?: string | null;
    mediaTypeName?: string;
    mediaTypeKey?: string;
    createdByName?: string;
}

export interface AccessMediaType {
    id: string;
    key: string;
    name: string;
    requires_programming: boolean;
    requires_responsiva: boolean;
    has_floors: boolean;
    active: boolean;
    sort_order: number | null;
    created_at: string;
}

export interface AccessMedia {
    id: string;
    media_type_id: string;
    identifier: string | null;
    status: string;
    person_id: string | null;
    programming_status: string;
    responsiva_status: string;
    created_at: string;
    updated_at: string;
    // Propiedades de join
    access_media_types?: AccessMediaType;
    personnel?: {
        first_name: string;
        last_name: string;
        status?: string;
    };
    // Propiedades calculadas/combinadas
    personName?: string;
    personStatus?: string;
}

export interface AccessAssignment {
    id: string;
    person_id: string;
    media_type_id: string;
    access_media_id: string | null;
    assigned_at: string;
    revoked_at: string | null;
    status: string;
}

export interface AccessAssignmentPermission {
    id: number;
    assignment_id: string;
    resource_type: string;
    permission: string;
    building_id?: number | null;
    floor_id?: number | null;
    special_access_id?: number | null;
}

/** Campos personales que pueden actualizarse explícitamente al vincular un registro. */
export type LinkablePersonnelField =
    | 'first_name'
    | 'last_name'
    | 'employee_no'
    | 'dependency_id'
    | 'building_id'
    | 'floor'
    | 'area'
    | 'position'
    | 'schedule_id'
    | 'entry_time'
    | 'exit_time'
    | 'email';

/** Valores del Excel para los campos personales seleccionados en un vínculo. */
export type LinkPersonalUpdates = Partial<Record<LinkablePersonnelField, string>>;

/** Resultado de vincular un registro importado a una persona existente. */
export interface LinkLegacyResult {
    updatedFields: LinkablePersonnelField[];
    assignedFolios: { type: string; folio: string }[];
}

/** Solicitud de folio detectada en una fila importada. */
export interface ImportedFolioRequest {
    rowKey: string;
    rowNumber: number;
    mediaTypeId: string;
    mediaKey: string;
    mediaName: string;
    folio: string;
}

/** Estado conocido de un folio solicitado durante la importación. */
export type ImportedFolioStatus = 'nuevo' | 'disponible' | 'ya_asignado' | 'ocupado' | 'duplicado_interno';

/** Propiedad actual de un folio solicitado. */
export interface ImportedFolioOwnership {
    mediaTypeId: string;
    mediaKey: string;
    mediaName: string;
    identifier: string;
    status: string | null;
    mediaId: string | null;
    ownerId: string | null;
    ownerName: string | null;
    ownerEmployee: string | null;
}

/** Resolución elegida para un folio ocupado por otra persona. */
export type ImportedFolioResolution = 'omitir' | 'ticket';

export interface Floor {
    id: number;
    label: string;
    sort_order: number | null;
}

export interface DocumentTemplate {
    id: string;
    key: string;
    name: string;
    document_type: string;
    version: number;
    active: boolean;
    content: string | null;
    created_at: string;
}

export interface SignedDocument {
    id: string;
    person_id: string | null;
    access_media_id: string | null;
    template_id: string | null;
    document_type: string;
    content: Record<string, unknown> | null;
    signature: string;
    legal_hash: string | null;
    legal_snapshot: string | null;
    created_at: string;
    // Propiedades de join
    document_templates?: DocumentTemplate;
    access_media?: AccessMedia;
}
