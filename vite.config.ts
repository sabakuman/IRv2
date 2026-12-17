import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(() => {
  return {
    plugins: [react()],
    // No API keys are put into the browser bundle: AI runs on the server through Core42 Compass.
    server: {
      host: true, 
      port: 3000,
    },
    build: {
      outDir: 'dist',
      sourcemap: false
    }
  };
});