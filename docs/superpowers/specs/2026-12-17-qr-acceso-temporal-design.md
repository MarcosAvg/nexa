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
- **Un solo QR vigente por persona:** al revocarlo se **elimina** (no se conserva
  un registro revocado) y después se puede generar uno nuevo. Existe un índice
  único por `person_id`.
- **Revocación:** manual por un operador/admin; automática (eliminación) al asignar
  o reemplazar una tarjeta del mismo medio a la persona, o cuando causa baja o es
  bloqueada.
- **Token:** el QR contiene una URL de la app con un token opaco aleatorio
  (`#/registro-sin-tarjeta?qr=<token>`); no contiene datos personales.
- **Envío:** se reutiliza el patrón de responsivas: imagen PNG + PDF, con mensaje;
  en móvil se comparte con archivos (`navigator.share`) y como respaldo se descargan
  los archivos y se abre `mailto:`.

## Modelo de datos

- `temporary_access_qrs`: `id`, `token` único, `person_id` único, `media_type_id`,
  `reason`, `created_by`, `created_at`.
- `cardless_registry.temporary_access_qr_id`: vínculo opcional al QR que originó el
  registro (`ON DELETE SET NULL`).
- Triggers: `access_media` (asignación/reemplazo) y `personnel` (baja/bloqueo)
  eliminan el QR vigente.
- RLS: solo admin/operador pueden listar, generar y eliminar QRs.

## Flujos de UI

- **Expediente de persona → QR Temporal:** si no existe QR vigente permite elegir
  medio configurado en Sin tarjeta y motivo; si ya existe muestra solo ese QR con
  descargar (PNG/PDF), enviar y revocar.
- **Sin tarjeta → Escáner visible:** la cámara se activa automáticamente al entrar
  al módulo y se muestra en pantalla con marco guía; al detectar un QR pausa la
  lectura, muestra la vista previa y confirma la creación del registro. Incluye
  entrada manual del token como respaldo.
- **Sin tarjeta → QR Temporales:** lista global de QRs vigentes con eliminación
  manual.
- El registro por QR toma todos los datos de la persona (incluida dependencia y
  edificio, con respaldo por nombre contra catálogos).
- Enlace del QR abierto en la app abre Sin tarjeta y valida el token automáticamente.

## No cubierto

- Integración con controladoras físicas/tornos.
- Envío de correo automático desde servidor (se mantiene flujo cliente compartir/mailto).
