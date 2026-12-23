import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { buildVersion, precacheList, serviceWorkerSource } from './pwa/serviceWorker';

/** Public files that belong to the installable app shell (not part of the JS bundle). */
const STATIC_SHELL_FILES = ['./manifest.webmanifest', './logo-graph.svg', './icons/graph-192.png', './icons/graph-512.png', './icons/graph-apple-180.png'];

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

/** Opens the connection to Supabase while the app's code is still loading. */
function preconnectPlugin(url: string | undefined): Plugin {
  return {
    name: 'fintrack-preconnect',
    transformIndexHtml: () => (url && URL.canParse(url) ? [{ tag: 'link', attrs: { rel: 'preconnect', href: new URL(url).origin, crossorigin: '' }, injectTo: 'head-prepend' }] : []),
  };
}

/** Its full path, without the slash Windows drive letters get in a URL. */
const noRealtime = decodeURIComponent(new URL('./src/lib/noRealtime.ts', import.meta.url).pathname).replace(/^\/(?=[A-Za-z]:)/, '');

// `base: './'` keeps asset URLs relative so the build also works from a sub-path.
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [react(), preconnectPlugin(loadEnv(mode, '.', 'VITE_').VITE_SUPABASE_URL), serviceWorkerPlugin()],
  // The app has no live channels: supabase-js gets a stand-in instead of the websocket client it always loads.
  resolve: { alias: { '@supabase/realtime-js': noRealtime } },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (/[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/.test(id)) return 'react';
          if (/[\\/]node_modules[\\/]@supabase[\\/]/.test(id)) return 'supabase';
          return undefined;
        },
      },
    },
  },
}));
