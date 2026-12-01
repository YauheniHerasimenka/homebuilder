import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // На GitHub Pages сайт лежит в подпапке /<имя-репозитория>/ — её передаёт сборка (BASE_PATH).
  // Локально (npm run dev) — корень.
  base: process.env.BASE_PATH ?? '/',
});
