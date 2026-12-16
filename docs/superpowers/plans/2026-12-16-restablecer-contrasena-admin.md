# Restablecer Contraseña por Administrador — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Permitir que un administrador activo asigne una contraseña definitiva a cualquier usuario desde Configuración → Usuarios.

**Architecture:** Edge Function `set-user-password` valida que el llamador sea admin activo y llama a `auth.admin.updateUserById` con service_role. El frontend agrega validación compartida, método en `profileService` y un modal con campos de contraseña/confirmación.

**Tech Stack:** Svelte 5, TypeScript, Supabase Edge Functions (Deno), Vitest.

**Spec:** `docs/superpowers/specs/2026-12-15-restablecer-contrasena-admin-design.md`

## Global Constraints

- Contraseña mínimo 8 caracteres y máximo 72 bytes (bcrypt).
- La contraseña nunca se persiste en tablas públicas, logs ni auditoría.
- Solo administradores activos; validado en servidor.
- Sin migraciones de base de datos. No se cierran sesiones activas existentes.

## Review Focus

- Contraseña con caracteres multibyte que supera 72 bytes aunque tenga menos de 72 caracteres: debe rechazarse en cliente y servidor.
- Usuario no administrador o administrador inactivo invocando la función directamente: debe recibir 403.
- Contraseña ausente o demasiado corta enviada directamente a la función: debe recibir 400.
- Error de Supabase Auth (usuario inexistente): debe propagarse como error legible al modal.
- La auditoría no debe incluir la contraseña en `details`.

---

### Task 1: Utilidad de validación de contraseña

**Files:**
- Create: `src/lib/utils/password.ts`
- Test: `tests/unit/password.test.ts`

**Interfaces:**
- Produces: `PASSWORD_MIN_LENGTH = 8`, `PASSWORD_MAX_BYTES = 72`, `validateNewPassword(password: string, confirmation: string): string | null`.

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from 'vitest';
import { validateNewPassword } from '../../src/lib/utils/password';

describe('validateNewPassword', () => {
    it('rechaza contraseña vacía', () => {
        expect(validateNewPassword('', '')).toBe('Ingresa la nueva contraseña');
    });
    it('rechaza contraseña menor a 8 caracteres', () => {
        expect(validateNewPassword('1234567', '1234567')).toBe(
            'La contraseña debe tener al menos 8 caracteres',
        );
    });
    it('rechaza más de 72 bytes aunque tenga menos de 72 caracteres', () => {
        const p = 'ñ'.repeat(40);
        expect(validateNewPassword(p, p)).toBe('La contraseña no puede exceder 72 bytes');
    });
    it('rechaza confirmación distinta', () => {
        expect(validateNewPassword('Password1', 'Password2')).toBe('Las contraseñas no coinciden');
    });
    it('acepta contraseña válida', () => {
        expect(validateNewPassword('Password1', 'Password1')).toBeNull();
    });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/password.test.ts`
Expected: FAIL because module does not exist.

- [ ] **Step 3: Implement `src/lib/utils/password.ts`**

Exporta las constantes y `validateNewPassword`, usando `new TextEncoder().encode(password).length` para medir bytes.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/password.test.ts`
Expected: PASS.

### Task 2: Edge Function `set-user-password`

**Files:**
- Create: `supabase/functions/set-user-password/index.ts`

**Interfaces:**
- Consumes: headers `Authorization` del usuario autenticado.
- Produces: POST JSON `{ user_id: string, password: string }` → `{ ok: true }` o `{ error: string }`.

- [ ] **Step 1: Crear la función siguiendo el patrón de `invite-user`**

Validaciones: método/OPTIONS, JWT con `caller.auth.getUser()`, perfil `role === 'admin' && is_active !== false`, `user_id` string no vacío, `password` string, longitud ≥ 8 y bytes ≤ 72. Luego `admin.auth.admin.updateUserById(user_id, { password })`. No registrar la contraseña.

- [ ] **Step 2: Verificar tipos/compilación**

Run: `npm run check`
Expected: sin errores nuevos.

### Task 3: Servicio y auditoría

**Files:**
- Modify: `src/lib/services/profiles.ts`
- Modify: `src/lib/constants/history.ts`

**Interfaces:**
- Produces: `profileService.resetPassword(userId: string, password: string): Promise<void>`.
- History action: `RESET_PASSWORD` (nombre `'Restablecimiento de Contraseña'`, color `blue`, incluido en `FILTERED_ACTIONS`).

- [ ] **Step 1: Implementar `resetPassword`**

Invoca `supabase.functions.invoke('set-user-password', { body: { user_id: userId, password } })`, lanza si `error` o `data.error`, y registra `HistoryService.log('SYSTEM', userId, 'RESET_PASSWORD', { message: 'Contraseña restablecida por administrador', entityName: ... })` sin la contraseña.

- [ ] **Step 2: Agregar `RESET_PASSWORD` a `ACTION_NAMES`, `FILTERED_ACTIONS` y `ACTION_COLORS`**

- [ ] **Step 3: Ejecutar verificación**

Run: `npm run check`
Expected: sin errores nuevos.

### Task 4: Interfaz en Gestión de Usuarios

**Files:**
- Modify: `src/lib/components/catalogs/UserManagementSection.svelte`

**Interfaces:**
- Consumes: `validateNewPassword`, `profileService.resetPassword`.

- [ ] **Step 1: Agregar estados y handlers**

Estados: `isResetOpen`, `resetTarget`, `resetPassword`, `resetConfirm`, `isResetting`. Abrir modal desde acción; limpiar campos al cerrar/éxito. Validar con `validateNewPassword` y mostrar `toast.error` si falla. Al confirmar, pedir confirmación con `confirm.open` y ejecutar `profileService.resetPassword`; en éxito cerrar modal y mostrar toast.

- [ ] **Step 2: Agregar acciones y modal**

Acción "Restablecer contraseña" con icono `KeyRound` en escritorio y móvil. Modal con nombre/correo, aviso de que la contraseña anterior dejará de funcionar y será definitiva, campos `type="password"` con `autocomplete="new-password"`, y botón con estado `loading`.

- [ ] **Step 3: Verificar**

Run: `npm run check && npm run lint`
Expected: sin errores.

### Task 5: Verificación final

- [ ] **Step 1: Ejecutar tests unitarios y build**

Run: `npm run test:unit && npm run build`
Expected: todos los tests pasan y el build termina correctamente.

- [ ] **Step 2: Revisar diff**

Confirmar que ninguna contraseña aparezca en logs/auditoría y que los cambios coincidan con el spec.
