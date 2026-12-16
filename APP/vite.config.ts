import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { offlinePlugin } from './scripts/offline-plugin';
export default defineConfig({base:'/Personal-APP/',plugins:[react(),offlinePlugin()],build:{outDir:'dist'}});
