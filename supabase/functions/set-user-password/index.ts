import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.98.0';

/**
 * set-user-password — Asigna una contraseña definitiva a un usuario.
 *
 * Solo administradores activos. Usa `auth.admin.updateUserById` con
 * service_role; la contraseña no se persiste ni se registra en logs.
 */

const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const PASSWORD_MIN_LENGTH = 8;
const PASSWORD_MAX_BYTES = 72;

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
            return json(
                { error: 'Solo un administrador activo puede restablecer contraseñas' },
                403,
            );
        }

        const { user_id, password } = await req.json();
        if (!user_id || typeof user_id !== 'string') {
            return json({ error: 'Usuario inválido' }, 400);
        }
        if (!password || typeof password !== 'string') {
            return json({ error: 'Ingresa la nueva contraseña' }, 400);
        }
        if (password.length < PASSWORD_MIN_LENGTH) {
            return json(
                { error: `La contraseña debe tener al menos ${PASSWORD_MIN_LENGTH} caracteres` },
                400,
            );
        }
        if (new TextEncoder().encode(password).length > PASSWORD_MAX_BYTES) {
            return json(
                { error: `La contraseña no puede exceder ${PASSWORD_MAX_BYTES} bytes` },
                400,
            );
        }

        const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
        const { error: updateError } = await admin.auth.admin.updateUserById(user_id, {
            password,
        });
        if (updateError) throw updateError;

        return json({ ok: true }, 200);
    } catch (e) {
        return json(
            { error: e instanceof Error ? e.message : 'Error al restablecer contraseña' },
            400,
        );
    }
});
