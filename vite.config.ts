import { defineConfig } from 'vite';

export default defineConfig({
  assetsInclude: ['**/*.glb'],
  build: {
    lib: {
      entry: 'src/heat-pump-3d-card.ts',
      formats: ['es'],
      fileName: () => 'heat-pump-3d-card.js',
    },
    // HACS can install the entire card from one release asset.
    rolldownOptions: { output: { codeSplitting: false } },
    outDir: 'dist',
    target: 'es2022',
  },
});
