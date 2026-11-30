# Yoltlalli

Plataforma para descubrir, organizar y dar seguimiento a acciones ambientales en Hidalgo. React + TypeScript + Tailwind + Vite, con Supabase (auth, base de datos y storage) y mapas Leaflet/OpenStreetMap limitados al estado de Hidalgo.

## Puesta en marcha

1. Crea `.env` con `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
2. En Supabase › SQL Editor ejecuta `supabase/migrations/001_yoltlalli_schema.sql` (tablas, RLS, bucket `event-images` y 3 eventos de ejemplo).
3. `npm install` y `npm run dev`.

Para desarrollo, en Supabase › Authentication › Providers › Email puedes desactivar «Confirm email» y registrarte sin verificar el correo. Añade la URL de la app (p. ej. `http://localhost:5173`) en Authentication › URL Configuration para los enlaces de recuperación.

`npm run build` comprueba los tipos y genera `dist/`.
