import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { buildVersion, precacheList, serviceWorkerSource } from './pwa/serviceWorker';

/** Public files that belong to the installable app shell (not part of the JS bundle). */
const STATIC_SHELL_FILES = ['./manifest.webmanifest', './favicon.svg', './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png'];

/**
 * Emits dist/sw.js with the exact list of built files and a version derived from them (reused
 * from GymTrack): every build is a new worker version and the app offers "Update available".
 */
function serviceWorkerPlugin(): Plugin {
  return {
    name: 'fintrack-service-worker',
    apply: 'build',
    generateBundle(_options, bundle) {
      const precache = precacheList(Object.keys(bundle), STATIC_SHELL_FILES);
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: serviceWorkerSource(buildVersion(precache), precache) });
    },
  };
}

// `base: './'` keeps asset URLs relative so the build also works from a sub-path.
export default defineConfig({
  base: './',
  plugins: [react(), serviceWorkerPlugin()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (/[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/.test(id)) return 'react';
          if (/[\\/]node_modules[\\/]@supabase[\\/]/.test(id)) return 'supabase';
          if (/[\\/]node_modules[\\/]lucide-react[\\/]/.test(id)) return 'icons';
          return undefined;
        },
      },
    },
  },
});
