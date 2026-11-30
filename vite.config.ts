import { defineConfig } from 'vite'
import tailwindcss from '@tailwindcss/vite'

// Las variables de Supabase usan el prefijo NEXT_PUBLIC_ (solo se exponen las públicas).
export default defineConfig({ plugins: [tailwindcss()], envPrefix: ['VITE_', 'NEXT_PUBLIC_'] })
