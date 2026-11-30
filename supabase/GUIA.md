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

## Fotos
Ejecutá una sola vez `fotos.sql` en **SQL Editor**, después de `esquema.sql` y `ubicacion.sql`.
Si alguna vez ejecutás `ubicacion.sql` después, la foto deja de ser obligatoria: avisá antes.

## Moderación
- Ver fotos: **Table Editor > fotos**; copiá el valor de `datos` en la barra del navegador.
- Quitar una foto: borrá su fila (la persona queda oculta).
- Denuncias: **Table Editor > denuncias** (revisar a diario).
- Eliminar una cuenta: **Authentication > Users**. Quien tenga la contraseña no podrá volver a usarla,
  pero puede registrarse con otro correo.
- Pausar registros: desactivá el registro de usuarios en Authentication.

Nunca publiques la secret key, la `service_role` ni la contraseña de la base.
