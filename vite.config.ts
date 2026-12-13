import { defineConfig, type Plugin } from 'vite';

// Her build için benzersiz kimlik: istemci /version.json ile karşılaştırıp eski pakette kalmaz.
const BUILD_ID = Date.now().toString(36);
const versionFile = (): Plugin => ({
  name: 'version-json',
  generateBundle() { this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ id: BUILD_ID }) }); },
});

// base './' => aynı build hem GitHub Pages alt yolunda (/repo-adi/) hem de özel alan adında (kök) çalışır.
export default defineConfig(({ command }) => ({
  base: './',
  plugins: [versionFile()],
  define: { __BUILD_ID__: JSON.stringify(command === 'build' ? BUILD_ID : 'dev') },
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
}));
