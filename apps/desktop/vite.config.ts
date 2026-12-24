import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({ define: { __NEBULA_VERSION__: JSON.stringify(JSON.parse(readFileSync('package.json', 'utf8')).version) }, root: 'apps/desktop', plugins: [react()], base: './', build: { outDir: 'dist/renderer', emptyOutDir: true }, server: { strictPort: true } });
