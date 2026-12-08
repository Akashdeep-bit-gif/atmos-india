import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const shared = {
  host: '0.0.0.0',
  port: 5173,
  strictPort: true,
  allowedHosts: true,
  proxy: {
    '/api': {
      target: 'http://127.0.0.1:5000',
      changeOrigin: true,
    },
  },
};

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  server: shared,
  preview: shared,
});