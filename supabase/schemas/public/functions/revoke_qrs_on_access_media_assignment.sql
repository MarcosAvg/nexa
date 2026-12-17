-- Revoca los QR temporales vigentes cuando se asigna o reemplaza una tarjeta
-- del mismo medio a una persona (evento de asignación, no de estatus).
create or replace function "public"."revoke_qrs_on_access_media_assignment"()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
    if new.person_id is not null then
        if tg_op = 'INSERT' or old.person_id is distinct from new.person_id then
            update public.temporary_access_qrs
               set status = 'revoked',
                   revoked_at = now(),
                   revoked_reason = 'card_assigned'
             where person_id = new.person_id
               and media_type_id = new.media_type_id
               and status = 'active';
        end if;
    end if;
    return new;
end;
$function$;
