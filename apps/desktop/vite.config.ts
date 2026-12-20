import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({ root: 'apps/desktop', plugins: [react()], base: './', build: { outDir: 'dist/renderer', emptyOutDir: true }, server: { strictPort: true } });
