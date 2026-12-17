# QR de acceso temporal — plan de implementación

**Spec:** `docs/superpowers/specs/2026-12-17-qr-acceso-temporal-design.md`

## Tareas

- [x] 1. Utilidades puras de token/enlace/validación/payload (`qrAccess.ts`) con pruebas.
- [x] 2. Generación de imagen PNG (`qrImage.ts`) y decodificación de cámara con respaldo jsQR; pruebas de imagen.
- [x] 3. Esquema/migración: tabla `temporary_access_qrs`, RLS, vínculo en `cardless_registry`, triggers de revocación.
- [x] 4. Servicio `temporaryAccessQr.ts`: crear, listar, buscar por token, revocar y registrar desde QR revalidando vigencia.
- [x] 5. Modal de generación/descarga/PDF/envío y lista por persona en el expediente.
- [x] 6. Modal de escaneo con cámara/token, vista previa y confirmación en Sin tarjeta.
- [x] 7. Modal de lista global con revocación manual en Sin tarjeta.
- [x] 8. Integración en `PersonDetailsPanel.svelte` y `RegistroSinTarjetaView.svelte` (incluye token por URL).
- [x] 9. Verificación: `npm run test:unit`, `npm run check`, `npm run build`.
- [x] 10. Ajustes: cámara visible y persistente en Sin tarjeta, corrección de
  `dependency_id`/IDs en el registro por QR, un solo QR por persona con eliminación
  al revocar (`20261217000002_temporary_access_qr_single.sql`).

## Nota de despliegue

Aplicar `supabase/migrations/20261217000001_temporary_access_qrs.sql` (o
`npm run db:setup` / `supabase db push` según el entorno) antes de usar la función.
