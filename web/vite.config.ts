import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { fileURLToPath } from 'node:url'

// The component catalog and API contract types live with the Edge Functions
// (supabase/functions/_shared) so the frontend and backend share one source.
const shared = fileURLToPath(new URL('../supabase/functions/_shared', import.meta.url))

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { '@shared': shared } },
  server: { fs: { allow: ['..'] } },
})
