-- Un solo QR vigente por persona: se elimina al revocarlo y no se conservan
-- registros revocados. Se simplifican columnas de estado y se agrega índice único.

delete from public.temporary_access_qrs
 where status is distinct from 'active';

delete from public.temporary_access_qrs a
 using public.temporary_access_qrs b
 where a.person_id = b.person_id
   and (a.created_at < b.created_at or (a.created_at = b.created_at and a.id < b.id));

drop index if exists idx_temporary_access_qrs_status;
drop index if exists idx_temporary_access_qrs_revoked_by;

alter table public.temporary_access_qrs
  drop constraint if exists temporary_access_qrs_status_check;

alter table public.temporary_access_qrs
  drop column if exists status,
  drop column if exists revoked_by,
  drop column if exists revoked_at,
  drop column if exists revoked_reason;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'temporary_access_qrs_person_id_key'
      and conrelid = 'public.temporary_access_qrs'::regclass
  ) then
    alter table public.temporary_access_qrs
      add constraint temporary_access_qrs_person_id_key unique (person_id);
  end if;
end $$;

drop policy if exists "Temporary QRs updatable by operators" on public.temporary_access_qrs;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'temporary_access_qrs'
      and policyname = 'Temporary QRs deletable by operators'
  ) then
    create policy "Temporary QRs deletable by operators"
      on public.temporary_access_qrs for delete to authenticated
      using ((exists ( select 1 from public.profiles
        where ((profiles.id = ( select auth.uid() as uid)) and (profiles.role = any (array['admin'::public.app_role, 'operator'::public.app_role]))))));
  end if;
end $$;

revoke update on table public.temporary_access_qrs from "authenticated";
grant select, insert, delete on table public.temporary_access_qrs to "authenticated", "postgres", "service_role";

comment on table public.temporary_access_qrs is 'QR de acceso temporal vigente que sustituye a un medio de acceso (p. ej. KONE). Solo existe uno por persona; al revocarse o al asignar/reemplazar tarjeta se elimina.';

create or replace function public.revoke_qrs_on_access_media_assignment()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
    if new.person_id is not null then
        if tg_op = 'INSERT' or old.person_id is distinct from new.person_id then
            delete from public.temporary_access_qrs
             where person_id = new.person_id
               and media_type_id = new.media_type_id;
        end if;
    end if;
    return new;
end;
$function$;

create or replace function public.revoke_qrs_on_personnel_status()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
    if (new.status is distinct from old.status and new.status <> 'active')
       or (new.baja_at is not null and old.baja_at is null)
    then
        delete from public.temporary_access_qrs
         where person_id = new.id;
    end if;
    return new;
end;
$function$;

drop trigger if exists trg_revoke_qr_on_access_media on public.access_media;
create trigger trg_revoke_qr_on_access_media
after insert or update of person_id
on public.access_media
for each row
execute function public.revoke_qrs_on_access_media_assignment();

drop trigger if exists trg_revoke_qr_on_personnel_status on public.personnel;
create trigger trg_revoke_qr_on_personnel_status
after update of status, baja_at
on public.personnel
for each row
execute function public.revoke_qrs_on_personnel_status();
