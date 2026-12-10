# Alta de cuentas desde Equipo — Reporte (Sonnet)

Rama `alta-cuentas-2026-12-10` sobre `main` 6959116. Sin merge ni push. Nada se corrió contra producción.

## Commits
- b2cb5d7 migración `20261217_01_alta_cuentas.sql` + verificadores
- eca8fa0 API/motor + pruebas de rutas
- (siguiente) test: el rol se revisa antes de validar
- 6981aa8 UI: Dar de alta, acciones por miembro, primer ingreso, cambiar contraseña, guardia de cuenta
- (último) este reporte

## Por punto del prompt
1. Migración: columnas `debe_cambiar_password` (false) y `activo` (true) NOT NULL; existentes quedan false/true. Cierre de escritura en `perfiles_organizacion` en 3 capas: se borran políticas no-SELECT para authenticated/anon/public (hoy solo existe `po_select`), REVOKE de INSERT/UPDATE/DELETE/TRUNCATE, y trigger `trg_proteger_perfiles_organizacion` que rechaza cambios de rol/activo/debe_cambiar_password/org/usuario hechos con rol authenticated/anon. Solo el API (service role) las cambia.
2. API en `motor/cuentas_permisos.ts`: `altaCuentaEquipo`, `restablecerPasswordMiembro`, `cambiarEstadoActivoMiembro`, `cambiarPasswordPropio`, `decidirAccesoPorPerfil`; rutas en `index.ts`: `POST /equipo/alta`, `/equipo/:id/restablecer-password`, `/equipo/:id/desactivar`, `/equipo/:id/reactivar`, `POST /cuenta/password`; `GET /equipo` devuelve `activo` y `debe_cambiar_password`.
   - Permisos: solo admin/propietario (el rol se revisa ANTES de validar o consultar cuentas, para que un `usuario` no pueda sondear correos); admin no toca propietario (403 `propietario_protegido`); nadie se desactiva a sí mismo (400); último admin/propietario activo no se desactiva (409 `ultimo_admin`).
   - Alta: valida correo (dominios inventados ok), rol admin/usuario (propietario 403), área del catálogo o null, contraseña >= 8, nombre. Correo con cuenta 409 `correo_con_cuenta` (también si `createUser` responde `email_exists`). Invitación vía `crearInvitacionSegura` -> `createUser(email_confirm:true, user_metadata:{nombre})` -> update de perfil (área + bandera). Si falla: borra invitación y, si ya se creó, cuenta y perfil. Si ni eso se pudo deshacer responde `alta_incompleta` (no finge éxito).
   - Restablecer: pone bandera y luego `updateUserById`; si auth falla revierte la bandera. No permite restablecerse a uno mismo (usa "Cambiar contraseña"); decisión mía, el prompt no lo decía.
   - Desactivar: `activo=false` y luego `ban_duration:'876000h'` (si el ban falla revierte). Reactivar: `ban_duration:'none'` y luego `activo=true`. No se borra nada.
   - `/cuenta/password`: verifica `actual` con `signInWithPassword` en cliente anónimo aparte (400 `password_actual_incorrecta`), nueva >= 8 y distinta, cambia y pone bandera false.
   - Contraseñas: no se guardan en tablas, los logs de estas rutas solo llevan código/status (nunca el error completo ni el cuerpo), errores con mensajes fijos.
3. Pantallas: tarjeta "Dar de alta" (nombre, correo, rol, área, contraseña temporal, botón Generar de 10 caracteres sin 0/O/o/1/l/I, aviso de éxito pedido); en la lista etiquetas "Debe cambiar contraseña" / "Desactivada" (gris), botones "Restablecer contraseña" y "Desactivar"/"Reactivar" con diálogo de confirmación; pantalla `PrimerIngresoPassword` no saltable (por perfil o por 403 `debe_cambiar_password`); "Cambiar contraseña" en el modal de perfil; cuenta desactivada cierra sesión y el login muestra "Tu cuenta está desactivada. Habla con el administrador." Guardia global en `utils/cuentaGuardia.ts` que envuelve `fetch` hacia el API y emite eventos.
   - Invitación duplicada pendiente en el alta da 409 `invitacion_duplicada` con texto para cancelarla primero.

## Excepciones del middleware
- Con `debe_cambiar_password = true`: solo `POST /cuenta/password` (ruta exacta, con o sin prefijo `/make-server-feea4382`). El front no necesita más: lee su propio perfil directo de Supabase (RLS `po_select`), no por el API.
- Con `activo = false`: ninguna (ni `/cuenta/password`).
- El middleware lee el perfil con `select('*')` para que un API desplegado antes de la migración no rompa a todos; aun así el SQL debe correrse antes del Rebuild.

## Pruebas y gate
- `alta_cuentas_rutas.test.ts` (29 pruebas, mock de GoTrue y PostgREST con formas y errores reales: 422 `email_exists`, 500 `unexpected_failure`; el trigger on_auth_user_created simulado), +3 en `motor/cuentas_permisos.test.ts`, +4 de util (`passwordTemporal`, `cuentaGuardia`). Hallazgo: auth-js real valida UUID en `updateUserById/deleteUser`, y los ids de prueba son UUID.
- Prueba de que ninguna respuesta, log ni escritura a tabla contiene la contraseña (5 escenarios, con fallas simuladas).
- Gate `node scripts/verificar.mjs --limpio`: 11/11, 832 pruebas pasan (183 de rutas), tsc 42 (baseline 55), build OK.

## Mutantes (aplicado -> prueba que cayó -> revertido)
1. Quitar borrado compensatorio de la cuenta -> cayeron "falla después de crear la cuenta..." y "alta_incompleta..." -> revertido.
2. Quitar chequeo de rol en `/equipo/alta`: solo el chequeo explícito -> cayó "el rol se revisa ANTES de validar..." (primero sobrevivía porque `crearInvitacionSegura` repite el chequeo; agregué esa prueba). Quitando también el de `crearInvitacionSegura` -> cayeron además "usuario recibe 403..." y la prueba de motor de `crearInvitacionSegura` -> revertido.
3a. Quitar la excepción de `/cuenta/password` -> cayeron 3 (middleware, cambio con actual correcta, unitaria) -> revertido. 3b. Bandera que deja pasar todo -> cayeron 3 -> revertido.
4. No verificar `actual` -> cayó "actual incorrecta -> 400" -> revertido.

## Migración y verificadores (Postgres local, base `sub_alta`)
- Migración corrida 2 veces sin error. `docs/cuentas/verificacion_alta_cuentas.sql` (solo lectura) termina en fila `OK`.
- `docs/cuentas/verificacion_alta_cuentas_rls.sql` (con ROLLBACK): con rol `authenticated` el UPDATE de rol/activo/debe_cambiar_password, INSERT y DELETE son rechazados (capa REVOKE); concediendo UPDATE y una política permisiva de prueba, el trigger sigue rechazando esas columnas; `service_role` sí las cambia. Resultado `VERIFICACION_ALTA_CUENTAS_RLS_OK`.

## No hecho / pendientes
- Capturas (`COORDINACION/EVIDENCIA/`): NO se pudieron generar. Armé un arnés temporal con Supabase/API simulados, pero el panel del navegador estaba oculto y no renderizó; lo eliminé (no quedó nada en el repo). Falta capturar las 5 pantallas con usuarios de prueba.
- La UI no se probó visualmente ni con interacción real; solo tsc, build y pruebas.
- El último-admin solo es alcanzable en el motor (con actor ya excluido por middleware y por la regla de no auto-desactivarse); probado a nivel motor.
- `/cuenta/password` no tiene límite de intentos propio (depende del de GoTrue en `signInWithPassword`).
- Orden de despliegue: SQL `20261217_01` primero, luego Rebuild de api y web.
