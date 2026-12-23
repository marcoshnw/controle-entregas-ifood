import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    target: 'esnext',
    modulePreload: false,
    rollupOptions: {
      output: {
        manualChunks: (id) => {
          // Não separar os módulos do Capacitor em chunks separados
          // Eles serão carregados dinamicamente pelo código
          if (id.includes('@capacitor') || id.includes('@aparajita')) {
            return 'capacitor';
          }
        }
      }
    }
  }
});
