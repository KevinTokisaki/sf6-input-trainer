import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

const isSingleFile = process.env.SINGLE_FILE === 'true';

/**
 * Strips external PWA manifest / icon links when building the standalone single-file HTML
 * so opening via file:// on PC produces zero 404 console errors.
 */
function stripExternalPwaLinksForSingleFile(): Plugin {
  return {
    name: 'strip-external-pwa-links',
    transformIndexHtml(html) {
      return html
        .replace(/<link[^>]*rel="manifest"[^>]*>\s*/g, '')
        .replace(/<link[^>]*rel="icon"[^>]*>\s*/g, '')
        .replace(/<link[^>]*rel="apple-touch-icon"[^>]*>\s*/g, '');
    },
  };
}

export default defineConfig({
  base: './',
  publicDir: isSingleFile ? false : 'public',
  define: {
    __SINGLE_FILE__: JSON.stringify(isSingleFile),
  },
  plugins: [
    react(),
    tailwindcss(),
    ...(isSingleFile
      ? [stripExternalPwaLinksForSingleFile(), viteSingleFile({ removeViteModuleLoader: true })]
      : []),
  ],
  build: {
    target: 'es2022',
    outDir: 'dist',
    assetsInlineLimit: isSingleFile ? 100000000 : 4096,
  },
});
