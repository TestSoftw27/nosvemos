# Configurar Supabase

1. **SQL Editor > New query**: pegá todo `esquema.sql` y tocá **Run** (una sola vez). Debe terminar sin errores.
2. **Authentication > Sign In / Providers**: habilitá el registro de usuarios y el proveedor **Email**;
   desactivá **Confirm email**; contraseña mínima de 8 caracteres. Guardá.
3. Probá la app con dos cuentas en dos celulares (o una ventana normal y otra de incógnito).

## Ubicación y cercanía
Después de `esquema.sql`, ejecutá una sola vez `ubicacion.sql` en **SQL Editor > New query > Run**.
Luego recargá la app. Quienes estaban visibles deben volver a activarse.

## Chat
Ejecutá una sola vez `chat.sql` en **SQL Editor** y recargá la app.

## Chats en tiempo real
Ejecutá una sola vez `chat2.sql` en **SQL Editor**, después de `chat.sql`, y recargá la app.
Agrega la lista con no leídos, "escribiendo…" y la entrega al instante.

La app usa canales públicos de Realtime con nombres secretos. En la configuración de Realtime del panel, la opción **Allow public access** tiene que estar activada; si está desactivada, los chats igual funcionan, consultando cada pocos segundos y sin "escribiendo…".
Realtime tiene límites de uso según el plan: revisalos en el panel.

## Fotos
Ejecutá una sola vez `fotos.sql` en **SQL Editor**, después de `esquema.sql` y `ubicacion.sql`.
Si alguna vez ejecutás `ubicacion.sql` después, la foto deja de ser obligatoria: avisá antes.

## Revisión de fotos con selfie
Ejecutá una sola vez `verificacion.sql`, después de `fotos.sql`.

Para revisar (en lo posible, a diario):
1. **Table Editor > verificaciones**: filas con `estado` = `pendiente`. Mirá el `gesto` y copiá `selfie`.
2. En **fotos**, buscá la fila con el mismo `id` y copiá `datos`.
3. Abrí `revisar.html` de la app y pegá ambas. Comprobá que sea la misma persona y que haga el gesto.
4. Cambiá `estado` a `aprobada` o `rechazada` y guardá. La selfie se borra sola.
Antes de decidir, actualizá la tabla: si la persona cambió de foto, el pedido desaparece.
No descargues, captures ni compartas las imágenes. Ante dudas, rechazá.

## Moderación
- Ver fotos: **Table Editor > fotos**; copiá el valor de `datos` en la barra del navegador.
- Quitar una foto: borrá su fila (la persona queda oculta).
- Denuncias: **Table Editor > denuncias** (revisar a diario).
- Eliminar una cuenta: **Authentication > Users**. Quien tenga la contraseña no podrá volver a usarla,
  pero puede registrarse con otro correo.
- Pausar registros: desactivá el registro de usuarios en Authentication.

Nunca publiques la secret key, la `service_role` ni la contraseña de la base.
