-- Registro sin tarjeta: estado explícito de la tarjeta al momento del registro.
-- Permite distinguir "sin tarjeta del medio" de un registro legacy sin snapshot.
-- Null = persona no vinculada o registro legacy sin estado guardado.

alter table public.cardless_registry
  add column if not exists card_status_at_registration text;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'cardless_registry_card_status_check'
      and conrelid = 'public.cardless_registry'::regclass
  ) then
    alter table public.cardless_registry
      add constraint cardless_registry_card_status_check
      check (
        card_status_at_registration is null
        or card_status_at_registration in (
          'sin_tarjeta',
          'en_proceso',
          'pendiente_recoger',
          'entregada',
          'bloqueada',
          'inactiva'
        )
      );
  end if;
end $$;

comment on column public.cardless_registry.card_status_at_registration is
  'Estado de la tarjeta del medio configurado al momento del registro. NULL = persona no vinculada o registro legacy sin estado guardado.';
