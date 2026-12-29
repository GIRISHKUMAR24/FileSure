import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// `base: './'` keeps the built asset URLs relative, so the same build works
// from a Vercel domain, a sub-path, or a plain static host.
export default defineConfig({
  plugins: [react()],
  base: './',
})
