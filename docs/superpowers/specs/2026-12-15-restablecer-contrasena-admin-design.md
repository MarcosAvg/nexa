# Restablecer contraseña de usuarios desde administración

## Intención

Permitir que un administrador activo asigne una contraseña nueva (definitiva) a
cualquier usuario desde **Configuración → Usuarios**, para atender a usuarios que
olvidaron su contraseña sin depender de correos de recuperación.

## Alcance

- **Sí:** acción "Restablecer contraseña" por usuario, contraseña escrita por el
  administrador, confirmación previa, validación y registro en auditoría.
- **No:** mostrar la contraseña actual (Supabase solo guarda su hash), correos de
  recuperación, cambio obligatorio en el siguiente inicio de sesión, historial de
  contraseñas, cierre de sesiones activas existentes.

## Restricciones

- La contraseña nunca se persiste en tablas públicas ni se registra en auditoría.
- Solo un administrador activo puede ejecutar el restablecimiento; el servidor lo
  valida, no solo la interfaz.
- Se usa la API oficial de Supabase Auth (`auth.admin.updateUserById`) con la
  clave de servicio desde una Edge Function, nunca desde el cliente.

## Enfoque elegido

Nueva Edge Function `supabase/functions/set-user-password/index.ts`, siguiendo el
patrón de `invite-user`: valida el JWT del llamador, comprueba en `profiles` que
sea `admin` y `is_active !== false`, y luego llama a
`admin.auth.admin.updateUserById(user_id, { password })`.

El cliente invoca la función mediante `profileService.resetPassword(userId, password)`.
La contraseña se captura en un modal (campo + confirmación), con mínimo 8
caracteres y máximo 72 bytes (límite de bcrypt). Al confirmar, se pide confirmación
previa explicando que la contraseña anterior dejará de funcionar. No hay cambios
de esquema ni migraciones.

## Interfaz

En `UserManagementSection.svelte` se agrega la acción "Restablecer contraseña"
(escritorio y móvil). Abre un modal con nombre/correo del usuario, campos de
contraseña y confirmación, y botón "Restablecer contraseña". Al terminar, se
limpian los campos, se cierra el modal y se muestra un aviso de éxito. Los
errores se muestran con `handleError`.

## Auditoría y verificación

- `HistoryService.log('SYSTEM', userId, 'RESET_PASSWORD', ...)` sin incluir la
  contraseña.
- Verificación: `npm run check` y `npm run lint`.
- Prueba manual: admin restablece contraseña de un usuario de prueba y ese
  usuario inicia sesión con la nueva; un usuario no admin no puede invocar la
  función.
