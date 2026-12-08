import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// In development, /api requests are proxied to the backend so cookies stay same-origin.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      // 127.0.0.1 instead of "localhost": on some Windows setups localhost resolves to IPv6 (::1)
      // while the backend is only listening on IPv4, which makes every API call fail.
      '/api': { target: 'http://127.0.0.1:4000', changeOrigin: true },
    },
  },
});
