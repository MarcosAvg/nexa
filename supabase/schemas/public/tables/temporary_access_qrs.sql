create table "public"."temporary_access_qrs" (
  "id"             uuid                     not null default gen_random_uuid(),
  "token"          text                     not null,
  "person_id"      uuid                     not null,
  "media_type_id"  uuid                     not null,
  "reason"         text                     not null,
  "created_by"     uuid,
  "created_at"     timestamp with time zone not null default now(),
  constraint "temporary_access_qrs_pkey" primary key ("id"),
  constraint "temporary_access_qrs_token_key" unique ("token"),
  constraint "temporary_access_qrs_person_id_key" unique ("person_id"),
  constraint "temporary_access_qrs_person_id_fkey" foreign key (person_id) references public.personnel(id) on delete cascade,
  constraint "temporary_access_qrs_media_type_id_fkey" foreign key (media_type_id) references public.access_media_types(id),
  constraint "temporary_access_qrs_created_by_fkey" foreign key (created_by) references public.profiles(id) on delete set null
);

alter table "public"."temporary_access_qrs" enable row level security;

create index idx_temporary_access_qrs_media_type_id on public.temporary_access_qrs using btree (media_type_id);
create index idx_temporary_access_qrs_created_by on public.temporary_access_qrs using btree (created_by);

create policy "Temporary QRs viewable by operators"
  on "public"."temporary_access_qrs"
  for select
  to authenticated
  using ((exists ( select 1
   from public.profiles
  where ((profiles.id = ( select auth.uid() as uid)) and (profiles.role = any (array['admin'::public.app_role, 'operator'::public.app_role]))))));

create policy "Temporary QRs insertable by operators"
  on "public"."temporary_access_qrs"
  for insert
  to authenticated
  with check ((exists ( select 1
   from public.profiles
  where ((profiles.id = ( select auth.uid() as uid)) and (profiles.role = any (array['admin'::public.app_role, 'operator'::public.app_role]))))));

create policy "Temporary QRs deletable by operators"
  on "public"."temporary_access_qrs"
  for delete
  to authenticated
  using ((exists ( select 1
   from public.profiles
  where ((profiles.id = ( select auth.uid() as uid)) and (profiles.role = any (array['admin'::public.app_role, 'operator'::public.app_role]))))));

grant select, insert, delete on table "public"."temporary_access_qrs" to "authenticated", "postgres", "service_role";

comment on table "public"."temporary_access_qrs" is 'QR de acceso temporal vigente que sustituye a un medio de acceso (p. ej. KONE). Solo existe uno por persona; al revocarse o al asignar/reemplazar tarjeta se elimina.';

create policy "Active users only" on "public"."temporary_access_qrs" as restrictive for all to public using (public.current_user_is_active());
