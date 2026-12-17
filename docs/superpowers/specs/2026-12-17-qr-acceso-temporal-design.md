# QR de acceso temporal — diseño

**Fecha:** 2026-12-17
**Estado:** aprobado e implementado

## Intención

Permitir que una persona cuente con un QR que sustituya temporalmente a una tarjeta
de acceso (por ejemplo KONE) cuando no puede usarla. El QR se escanea dentro del
módulo **Sin tarjeta** y genera automáticamente un registro en `cardless_registry`
con los datos de la persona y el motivo configurado al emitirlo.

El QR no interactúa con KONE ni con tornos: es la constancia del acceso temporal
en Nexa.

## Decisiones

- **Permanencia:** el QR no caduca por fecha. Se mantiene vigente hasta revocarse.
- **Estatus de tarjeta:** no se puede confiar en `access_media.status` para saber si
  una tarjeta funciona (una tarjeta activa, programada y firmada puede fallar). Por
  eso el QR se puede generar aunque la persona tenga tarjeta activa y su vigencia no
  depende del estatus.
- **Revocación:**
  - manual por un operador/admin;
  - automática al asignar o reemplazar una tarjeta del mismo medio a la persona;
  - automática cuando la persona causa baja o es bloqueada.
  Se revoca (no se borra) para conservar trazabilidad.
- **Token:** el QR contiene una URL de la app con un token opaco aleatorio
  (`#/registro-sin-tarjeta?qr=<token>`); no contiene datos personales.
- **Envío:** se reutiliza el patrón de responsivas: imagen PNG + PDF, con mensaje;
  en móvil se comparte con archivos (`navigator.share`) y como respaldo se descargan
  los archivos y se abre `mailto:`.

## Modelo de datos

- `temporary_access_qrs`: `id`, `token` único, `person_id`, `media_type_id`, `reason`,
  `status` (`active`/`revoked`), `created_by`, `created_at`, `revoked_by`,
  `revoked_at`, `revoked_reason`.
- `cardless_registry.temporary_access_qr_id`: vínculo opcional al QR que originó el
  registro.
- Triggers: `access_media` (asignación/reemplazo) y `personnel` (baja/bloqueo).
- RLS: solo admin/operador pueden listar, generar y revocar QRs.

## Flujos de UI

- **Expediente de persona → QR Temporal:** seleccionar medio configurado en Sin
  tarjeta y motivo; generar; ver, descargar (PNG/PDF), enviar o revocar; historial
  de QRs de la persona.
- **Sin tarjeta → Escanear QR:** cámara con `BarcodeDetector` y respaldo `jsQR`
  (o pegar token); valida vigencia y persona; muestra vista previa y confirma la
  creación del registro.
- **Sin tarjeta → QR Temporales:** lista global con revocación manual.
- Enlace del QR abierto en la app abre Sin tarjeta y valida el token automáticamente.

## No cubierto

- Integración con controladoras físicas/tornos.
- Envío de correo automático desde servidor (se mantiene flujo cliente compartir/mailto).
