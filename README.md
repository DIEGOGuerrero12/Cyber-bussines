# Yoltlalli

Plataforma para descubrir, organizar y dar seguimiento a acciones ambientales en Hidalgo. React + TypeScript + Tailwind + Vite, con Supabase (auth, base de datos y storage) y mapas Leaflet/OpenStreetMap limitados al estado de Hidalgo.

## Puesta en marcha

1. Crea `.env` con `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
2. En Supabase › SQL Editor ejecuta, en orden, los archivos de `supabase/migrations/` del `001` al `006` (tablas, RLS, bucket `event-images`, contorno de Hidalgo, recordatorios push, avisos de comunidad y el modelo proyecto → jornada → medición con datos de demostración). La `004` y la `005` solo hacen falta si usarás recordatorios y avisos.
3. `npm install` y `npm run dev`.

Para desarrollo, en Supabase › Authentication › Providers › Email puedes desactivar «Confirm email» y registrarte sin verificar el correo. Añade la URL de la app (p. ej. `http://localhost:5173`) en Authentication › URL Configuration para los enlaces de recuperación.

`npm run build` comprueba los tipos y genera `dist/`.

## PWA y recordatorios en el celular

La instalación y el service worker se habilitan en la versión de producción. Prueba la versión local con `npm run build` y `npm run preview`. Para probar desde el celular, sirve `dist/` por HTTPS. En Android puedes instalar desde el botón de la portada o el menú del navegador. En iPhone o iPad con iOS o iPadOS 16.4 o posterior, abre el sitio en Safari, toca **Compartir → Agregar a pantalla de inicio** y abre Yoltlalli desde su icono.

El aviso sin conexión se muestra después de la primera visita. Las consultas a Supabase y los mapas requieren internet. Después de iniciar sesión, abre **Avisos** en el menú superior del celular o desde la campana en escritorio. Activa las notificaciones en ese dispositivo. En el mismo panel puedes activar los avisos de la comunidad para publicaciones nuevas, comentarios en tus publicaciones y likes en tus comentarios. Los avisos push aparecen en el centro de notificaciones del celular. Al cerrar sesión desde la app se desactiva el recordatorio en ese dispositivo.

### Configurar el envío push

1. Aplica `supabase/migrations/004_push_reminders.sql` y `supabase/migrations/005_community_notifications.sql` en orden en el proyecto donde ya aplicaste las migraciones anteriores.
2. Genera un par VAPID con `npx web-push@3.6.7 generate-vapid-keys`. Pon la clave pública en `VITE_WEB_PUSH_PUBLIC_KEY` en el entorno de compilación y vuelve a compilar el frontend.
3. En los secretos de Edge Functions de Supabase define `WEB_PUSH_PUBLIC_KEY` con la misma clave, `WEB_PUSH_PRIVATE_KEY` con la clave privada, `WEB_PUSH_SUBJECT` con un correo de contacto en formato `mailto:correo@dominio.mx` y `PUSH_CRON_SECRET` con un valor aleatorio largo. Conserva los valores privados en Supabase y en Vault.
4. Despliega la función en el proyecto vinculado con `supabase functions deploy send-event-reminders --no-verify-jwt`. Esta función autentica las llamadas con el secreto del programador.
5. Habilita `pg_cron` y `pg_net`. Guarda la URL base del proyecto y el mismo valor de `PUSH_CRON_SECRET` en Supabase Vault como `yoltlalli_project_url` y `yoltlalli_push_cron_secret`. Programa un trabajo SQL como este.

```sql
select cron.schedule('yoltlalli-event-reminders', '*/10 * * * *', $job$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'yoltlalli_project_url')
      || '/functions/v1/send-event-reminders',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-push-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'yoltlalli_push_cron_secret')
    ),
    body := '{}'::jsonb
  );
$job$);
```

En el celular, entra a **Avisos → Activar notificaciones** y toca **Mostrar notificación de prueba**. La app genera esta prueba en el dispositivo para comprobar el permiso y la presentación en el centro de notificaciones.

Para comprobar el envío desde Supabase, regístrate a un evento activo que empiece en las próximas 24 horas. Deja la sesión iniciada, cierra la app, espera la ejecución de Cron y abre la notificación para comprobar que lleva al evento. Revisa también que una segunda ejecución omita una entrega que ya quedó marcada como enviada. El horario se calcula en `America/Mexico_City`.

Ejecuta `npm test` con Node 22.18 o posterior para probar el manejo sin conexión y los enlaces de notificación sin depender de Supabase.


## Modelo de datos

**Proyecto** (lugar y objetivo que se mantienen) → **lotes** → **jornadas** (actividad con fecha, cupo e inscritos) → **mediciones** (lo observado en una visita, con método y evidencia). Una medición nace «reportada»; solo un administrador puede dejarla «verificada», y **solo las verificadas cuentan en los indicadores públicos** (la superficie se cuenta una vez por lote y la supervivencia usa la última revisión de cada lote). Los proyectos de demostración se identifican y se excluyen.

### Administrador
Nadie puede volverse administrador desde la app. Desde el SQL Editor:

```sql
update public.profiles set role = 'admin'
where id = (select id from auth.users where email = 'tu-correo@ejemplo.com');
```

Las cuentas nuevas de empresa o institución quedan «en verificación» hasta que un administrador las apruebe en `#/admin`.

## EcoAsistente (IA)
Las cantidades se calculan en el navegador (`src/eco/plan.ts`, con pruebas en `tests/eco.test.mjs`); la IA (Groq) solo explica el plan. La llave **no** va en el frontend: vive como secreto de una Edge Function.

```sh
supabase secrets set GROQ_API_KEY=tu_llave
supabase functions deploy eco-asistente
```

Sin la función desplegada el asistente sigue calculando y muestra un aviso en lugar de la explicación. El catálogo de especies es un **borrador pendiente de validación técnica**.

## Pruebas
`npm test` (sin red) y, contra tu Supabase: `node --env-file=.env scripts/e2e.mjs` y `node --env-file=.env scripts/e2e-projects.mjs`.

## Planes y modelo de negocio
Los planes (Comunidad, Empresa, Institución) están documentados en [docs/PLANES.md](docs/PLANES.md) y en la página `#/planes`.
Son **solo documentación**: en la aplicación no hay cobro ni límites y cualquier cuenta tiene todos los beneficios.

## Pruebas de punta a punta (contra tu Supabase)
`scripts/e2e.mjs`, `e2e-projects.mjs`, `e2e-needs.mjs`, `e2e-moderation.mjs`, `e2e-reports.mjs` y `e2e-queries.mjs`.
Las que necesitan administrador reciben `E2E_ADMIN_EMAIL` y `E2E_ADMIN_PASSWORD`. La migración `010` agrega check-in por QR, grupos, reportes con folio y perfil público.

## IA en la plataforma
Toda la IA (Groq) pasa por funciones de Supabase que exigen sesión y guardan la llave como secreto:

```sh
supabase secrets set GROQ_API_KEY=tu_llave
supabase functions deploy eco-asistente
supabase functions deploy ia-asistente
```

| Dónde | Qué hace |
|---|---|
| Crear jornada (paso 3) | **EcoAsistente**: cantidades calculadas en código; la IA solo las explica |
| `#/reportar` | **Completar con IA** (título, tema, tipo, urgencia y apoyos), **dictado por voz** y aviso de reportes parecidos |
| Reporte de impacto | **Resumen ejecutivo** con IA; se descarta si menciona una cifra que no está en los datos verificados |
| Comentarios y seguimiento | **Revisar con IA** marca lo que conviene moderar (nunca oculta nada) |
| Bandeja del administrador | **Priorizar con IA** los reportes pendientes |
| `#/eventos` y resumen | **Asistente de ayuda** (cómo participar, qué llevar, qué jornada te conviene) |
| `#/necesidades` (organizaciones) | **Recomendaciones** por reglas explicables (zona, apoyos que ya ofreciste, urgencia): no usa IA |

Reglas: la IA solo **sugiere** y la persona decide; no inventa cifras (se validan); no recibe contactos ni datos personales; todo lo que devuelve se valida contra catálogos antes de mostrarse. Pruebas: `node --env-file=.env scripts/e2e-ia.mjs` (usa Groq real).
