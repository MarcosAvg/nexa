-- Revoca los QR temporales vigentes cuando la persona deja de estar activa
-- (baja o bloqueo).
create or replace function "public"."revoke_qrs_on_personnel_status"()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
    if (new.status is distinct from old.status and new.status <> 'active')
       or (new.baja_at is not null and old.baja_at is null)
    then
        update public.temporary_access_qrs
           set status = 'revoked',
               revoked_at = now(),
               revoked_reason = 'person_inactive'
         where person_id = new.id
           and status = 'active';
    end if;
    return new;
end;
$function$;
