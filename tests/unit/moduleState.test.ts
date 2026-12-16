import { describe, it, expect, vi } from 'vitest';

vi.mock('../../src/lib/supabase', () => ({ supabase: {} }));

import { ModuleState } from '../../src/lib/stores/module.svelte';

describe('stores/module — moduleMediaKeys', () => {
    it('usa el default de KONE cuando no hay configuración guardada', () => {
        const state = new ModuleState();
        expect(state.moduleMediaKeys('registro_sin_tarjeta')).toEqual(['kone']);
    });

    it('migra la configuración legacy de un solo medio (mediaKey)', () => {
        const state = new ModuleState();
        state.state = { registro_sin_tarjeta: { mediaKey: 'p2000' } };
        expect(state.moduleMediaKeys('registro_sin_tarjeta')).toEqual(['p2000']);
    });

    it('respeta una selección múltiple de medios', () => {
        const state = new ModuleState();
        state.state = { registro_sin_tarjeta: { mediaKeys: ['p2000', 'accesspro'] } };
        expect(state.moduleMediaKeys('registro_sin_tarjeta')).toEqual(['p2000', 'accesspro']);
    });

    it('no cae silenciosamente a KONE cuando la lista guardada está vacía', () => {
        const state = new ModuleState();
        state.state = { registro_sin_tarjeta: { mediaKeys: [] } };
        expect(state.moduleMediaKeys('registro_sin_tarjeta')).toEqual([]);
    });
});
