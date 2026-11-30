import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    lib: {
      entry: 'src/heat-pump-3d-card.ts',
      formats: ['es'],
      fileName: () => 'heat-pump-3d-card.js',
    },
    outDir: 'dist',
    target: 'es2022',
  },
});
