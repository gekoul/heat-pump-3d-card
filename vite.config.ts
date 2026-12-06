import { defineConfig } from 'vite';

export default defineConfig(({ mode }) => ({
  assetsInclude: ['**/*.glb'],
  build: {
    lib: {
      entry: 'src/heat-pump-3d-card.ts',
      formats: ['es'],
      fileName: () => mode === 'preview' ? 'heat-pump-3d-card-preview.js' : 'heat-pump-3d-card.js',
    },
    // HACS can install the entire card from one release asset.
    rolldownOptions: { output: { codeSplitting: false } },
    outDir: mode === 'preview' ? 'dist/preview' : 'dist',
    target: 'es2022',
  },
}));
