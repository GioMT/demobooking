import { defineConfig } from 'vite';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

export default defineConfig({
  root: '.', // Project root
  publicDir: 'public', // Static assets (css/, js/, assets/) get copied to dist/
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        admin: resolve(__dirname, 'admin.html'),
        superadmin: resolve(__dirname, 'superadmin.html'),
        login: resolve(__dirname, 'login.html')
      }
    }
  }
});
