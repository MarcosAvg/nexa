import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.98.0';
import { mapCreateUserError, validateCreateUserInput } from '../_shared/user-admin.ts';

/**
 * create-user — Crea una cuenta confirmada con contraseña inicial.
 *
 * Solo administradores activos. Usa `auth.admin.createUser` con service_role
 * y `email_confirm: true` para que el usuario pueda iniciar sesión de
 * inmediato, sin invitación por correo. La contraseña no se persiste ni se
 * registra en logs.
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
            return json({ error: 'Solo un administrador activo puede crear usuarios' }, 403);
        }

        const validation = validateCreateUserInput(await req.json());
        if (!validation.ok) {
            return json({ error: validation.error }, 400);
        }
        const input = validation.value;

        const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
        const { data: created, error: createError } = await admin.auth.admin.createUser({
            email: input.email,
            password: input.password,
            email_confirm: true,
            user_metadata: { full_name: input.full_name },
        });
        if (createError) throw createError;
        if (!created.user) throw new Error('No se pudo crear la cuenta');

        if (input.role !== 'viewer') {
            const { error: roleError } = await admin
                .from('profiles')
                .update({ role: input.role })
                .eq('id', created.user.id);
            if (roleError) {
                // Evita dejar una cuenta creada con un rol distinto al solicitado.
                await admin.auth.admin.deleteUser(created.user.id);
                throw roleError;
            }
        }

        return json({ ok: true, id: created.user.id }, 200);
    } catch (e) {
        return json({ error: mapCreateUserError(e) }, 400);
    }
});
