import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(({mode}) => {
  let distDir: string;
  return {
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'offline-synthetic-no-remote-fonts',
        apply: 'build',
        transformIndexHtml(html) {
          if (mode !== 'offline-synthetic') {
            return html;
          }
          return html.replace(
            /<link\b(?=[^>]*\bhref=["']https:\/\/fonts\.(?:googleapis|gstatic)\.com)[^>]*>\s*/gi,
            ''
          );
        },
      },
      // Copies src/assets into the build output so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        configResolved(config) {
          distDir = path.resolve(config.root, config.build.outDir);
        },
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    define: mode === 'offline-synthetic'
      ? {'import.meta.env.VITE_GOOGLE_MAPS_API_KEY': JSON.stringify('')}
      : {},
    resolve: {
      alias: [
        {find: '@', replacement: path.resolve(import.meta.dirname, '.')},
        ...(mode === 'offline-synthetic'
          ? [{
              find: '../../firebase-applet-config.json',
              replacement: path.resolve(import.meta.dirname, 'firebase-applet-config.offline-synthetic.json'),
            }]
          : []),
      ],
    },
    build: {
      // Ensure full JS compatibility from iPhone 7 (iOS 15.8 / Safari 15) through newest iOS & Android browsers
      target: ['es2020', 'safari15'],
    },
    server: {
      allowedHosts: true as const,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
