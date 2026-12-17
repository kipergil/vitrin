import react from '@vitejs/plugin-react';
import path from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  root: path.resolve(__dirname, 'client'),
  // Only VITE_* variables reach the browser. Server secrets never carry that prefix.
  envDir: __dirname,
  plugins: [react()],
  resolve: {
    alias: { '@': path.resolve(__dirname, 'client/src'), '@shared': path.resolve(__dirname, 'shared') },
  },
  build: { outDir: path.resolve(__dirname, 'dist/public'), emptyOutDir: true },
});
