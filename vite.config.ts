import { defineConfig } from 'vite';

// base './' => aynı build hem GitHub Pages alt yolunda (/repo-adi/) hem de özel alan adında (kök) çalışır.
export default defineConfig({
  base: './',
  build: {
    target: 'es2020',
    outDir: 'dist',
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        manualChunks(id: string) {
          if (id.includes('node_modules/three')) return 'three';
          if (id.includes('node_modules/@supabase')) return 'supabase';
          return undefined;
        },
      },
    },
  },
  server: { host: true },
});
