-- QR de acceso temporal (sustituye temporalmente a un medio como KONE) +
-- vínculo opcional desde cardless_registry + revocación automática.

create table if not exists public.temporary_access_qrs (
  id uuid not null default gen_random_uuid(),
  token text not null,
  person_id uuid not null,
  media_type_id uuid not null,
  reason text not null,
  status text not null default 'active',
  created_by uuid,
  created_at timestamp with time zone not null default now(),
  revoked_by uuid,
  revoked_at timestamp with time zone,
  revoked_reason text,
  constraint temporary_access_qrs_pkey primary key (id),
  constraint temporary_access_qrs_token_key unique (token),
  constraint temporary_access_qrs_status_check check (status in ('active', 'revoked')),
  constraint temporary_access_qrs_person_id_fkey foreign key (person_id) references public.personnel(id) on delete cascade,
  constraint temporary_access_qrs_media_type_id_fkey foreign key (media_type_id) references public.access_media_types(id),
  constraint temporary_access_qrs_created_by_fkey foreign key (created_by) references public.profiles(id) on delete set null,
  constraint temporary_access_qrs_revoked_by_fkey foreign key (revoked_by) references public.profiles(id) on delete set null
);

alter table public.temporary_access_qrs enable row level security;

create index if not exists idx_temporary_access_qrs_person_id on public.temporary_access_qrs using btree (person_id);
create index if not exists idx_temporary_access_qrs_media_type_id on public.temporary_access_qrs using btree (media_type_id);
create index if not exists idx_temporary_access_qrs_status on public.temporary_access_qrs using btree (status);
create index if not exists idx_temporary_access_qrs_created_by on public.temporary_access_qrs using btree (created_by);
create index if not exists idx_temporary_access_qrs_revoked_by on public.temporary_access_qrs using btree (revoked_by);

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'temporary_access_qrs'
      and policyname = 'Temporary QRs viewable by operators'
  ) then
    create policy "Temporary QRs viewable by operators"
      on public.temporary_access_qrs for select to authenticated
      using ((exists ( select 1 from public.profiles
        where ((profiles.id = ( select auth.uid() as uid)) and (profiles.role = any (array['admin'::public.app_role, 'operator'::public.app_role]))))));
  end if;
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'temporary_access_qrs'
      and policyname = 'Temporary QRs insertable by operators'
  ) then
    create policy "Temporary QRs insertable by operators"
      on public.temporary_access_qrs for insert to authenticated
      with check ((exists ( select 1 from public.profiles
        where ((profiles.id = ( select auth.uid() as uid)) and (profiles.role = any (array['admin'::public.app_role, 'operator'::public.app_role]))))));
  end if;
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'temporary_access_qrs'
      and policyname = 'Temporary QRs updatable by operators'
  ) then
    create policy "Temporary QRs updatable by operators"
      on public.temporary_access_qrs for update to authenticated
      using ((exists ( select 1 from public.profiles
        where ((profiles.id = ( select auth.uid() as uid)) and (profiles.role = any (array['admin'::public.app_role, 'operator'::public.app_role]))))))
      with check ((exists ( select 1 from public.profiles
        where ((profiles.id = ( select auth.uid() as uid)) and (profiles.role = any (array['admin'::public.app_role, 'operator'::public.app_role]))))));
  end if;
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'temporary_access_qrs'
      and policyname = 'Active users only'
  ) then
    create policy "Active users only" on public.temporary_access_qrs as restrictive for all to public using (public.current_user_is_active());
  end if;
end $$;

grant select, insert, update on table public.temporary_access_qrs to "authenticated", "postgres", "service_role";

comment on table public.temporary_access_qrs is 'QR de acceso temporal que sustituye a un medio de acceso (p. ej. KONE). El token es opaco y se revoca al asignar/reemplazar tarjeta, al causar baja o manualmente.';
comment on column public.temporary_access_qrs.revoked_reason is 'manual | card_assigned | person_inactive';

alter table public.cardless_registry
  add column if not exists temporary_access_qr_id uuid;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'cardless_registry_temporary_access_qr_id_fkey'
      and conrelid = 'public.cardless_registry'::regclass
  ) then
    alter table public.cardless_registry
      add constraint cardless_registry_temporary_access_qr_id_fkey
      foreign key (temporary_access_qr_id) references public.temporary_access_qrs(id) on delete set null;
  end if;
end $$;

create index if not exists idx_cardless_registry_temporary_access_qr_id
  on public.cardless_registry using btree (temporary_access_qr_id);

create or replace function public.revoke_qrs_on_access_media_assignment()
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
