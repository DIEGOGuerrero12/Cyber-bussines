-- Confirma a las cuentas que se registraron cuando «Confirm email» estaba activo
-- y por eso no podían iniciar sesión («Email not confirmed»).
update auth.users
set email_confirmed_at = now()
where email_confirmed_at is null;
