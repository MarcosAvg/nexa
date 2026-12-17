import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.98.0';
import { validateDeleteUserTarget } from '../_shared/user-admin.ts';

/**
 * delete-user — Elimina definitivamente una cuenta de autenticación.
 *
 * Solo administradores activos. Usa `auth.admin.deleteUser` con service_role;
 * el perfil se elimina en cascada. Impide eliminar la propia cuenta y al
 * último administrador activo.
 */

const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function json(body: unknown, status: number): Response {
    return new Response(JSON.stringify(body), {
        status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
}

serve(async (req: Request) => {
    if (req.method === 'OPTIONS') {
        return new Response('ok', { headers: corsHeaders });
    }

    try {
        const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
        const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
        const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
        const authHeader = req.headers.get('Authorization') ?? '';

        const caller = createClient(supabaseUrl, anonKey, {
            global: { headers: { Authorization: authHeader } },
            auth: { persistSession: false },
        });
        const {
            data: { user },
        } = await caller.auth.getUser();
        if (!user) return json({ error: 'No autorizado' }, 401);

        const { data: profile } = await caller
            .from('profiles')
            .select('role,is_active')
            .eq('id', user.id)
            .single();
        if (!profile || profile.role !== 'admin' || profile.is_active === false) {
            return json({ error: 'Solo un administrador activo puede eliminar usuarios' }, 403);
        }

        const body = await req.json();
        const userId = body?.user_id;
        if (!userId || typeof userId !== 'string') {
            return json({ error: 'Usuario inválido' }, 400);
        }

        const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });

        const { data: target, error: targetError } = await admin
            .from('profiles')
            .select('role,is_active')
            .eq('id', userId)
            .maybeSingle();
        if (targetError) throw targetError;

        let activeAdminCount = 0;
        if (target && target.role === 'admin' && target.is_active !== false) {
            const { count, error: countError } = await admin
                .from('profiles')
                .select('id', { count: 'exact', head: true })
                .eq('role', 'admin')
                .eq('is_active', true);
            if (countError) throw countError;
            activeAdminCount = count ?? 0;
        }

        const restriction = validateDeleteUserTarget({
            callerId: user.id,
            targetId: userId,
            targetRole: target ? target.role : null,
            targetIsActive: target?.is_active !== false,
            activeAdminCount,
        });
        if (restriction) {
            return json({ error: restriction.error }, restriction.status);
        }

        const { error: deleteError } = await admin.auth.admin.deleteUser(userId);
        if (deleteError) throw deleteError;

        return json({ ok: true }, 200);
    } catch (e) {
        return json({ error: e instanceof Error ? e.message : 'Error al eliminar usuario' }, 400);
    }
});
