import { createHash } from 'node:crypto';
import type { Plugin } from 'vite';
export function offlinePlugin(): Plugin {
  return { name: 'personal-life-offline', enforce: 'post', generateBundle(_options, bundle) {
    const base = '/Personal-APP/';
    const files = [...new Set(['','index.html','manifest.webmanifest','app-icon.svg', ...Object.keys(bundle).filter(name => !name.endsWith('.map'))].map(name => base + name))];
    const version = createHash('sha256').update(Object.values(bundle).map(item => item.type === 'chunk' ? item.code : String(item.source)).join('')).digest('hex').slice(0, 16);
    this.emitFile({ type: 'asset', fileName: 'sw.js', source: `
const CACHE = 'personal-life-public-${version}';
const FILES = ${JSON.stringify(files)};
self.addEventListener('install', event => event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', event => event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('personal-life-public-') && key !== CACHE).map(key => caches.delete(key)))).then(() => self.clients.claim())));
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  if (!FILES.includes(url.pathname)) return;
  event.respondWith(caches.open(CACHE).then(async cache => {
    const saved = await cache.match(url.pathname);
    return saved || fetch(event.request);
  }));
});
` });
    this.emitFile({ type: 'asset', fileName: 'manifest.webmanifest', source: JSON.stringify({ name: '日常之間・個人工作與生活', short_name: '日常之間', lang: 'zh-Hant', start_url: './', scope: './', display: 'standalone', background_color: '#0B0E24', theme_color: '#0B0E24', icons: [{ src: './app-icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }] }) });
    this.emitFile({ type: 'asset', fileName: 'app-icon.svg', source: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 192 192"><rect width="192" height="192" rx="44" fill="#1C1F45"/><path d="M96 145V82m0 28C48 111 45 60 45 60s51-4 51 50Zm0-18c0-48 51-52 51-52s6 51-51 52Z" fill="none" stroke="white" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/></svg>' });
  } };
}
