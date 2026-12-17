-- Triggers de revocación automática de QR temporales.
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
