import { createHash } from 'node:crypto';
import type { Plugin } from 'vite';
export function offlinePlugin(): Plugin {
  return { name: 'personal-life-offline', enforce: 'post', generateBundle(_options, bundle) {
    const base = '/Personal-APP/';
    // Keep the entry names observed in previously cached app shells usable during an update.
    // These aliases are static assets only; no user records are touched.
    const compatibility: string[] = [];
    const entry = Object.values(bundle).find(item => item.type === 'chunk' && item.isEntry);
    const stylesheet = Object.values(bundle).find(item => item.type === 'asset' && item.fileName.startsWith('assets/') && item.fileName.endsWith('.css'));
    const oldEntries = ['assets/index--bCXbiV9.js', 'assets/index-Ds6NcpQT.js', 'assets/index-RNL8mnD9.js', 'assets/index-GKSleXWp.js', 'assets/index-Ct-eiqUx.js', 'assets/index-C87avovh.js'];
    const oldStyles = ['assets/index-DDzN5nhH.css', 'assets/index-CPHrydO8.css', 'assets/index-5C1PZBjz.css', 'assets/index-Dj0H8ohW.css', 'assets/index-DiSRElgG.css', 'assets/index-BKF6n6JW.css'];
    if (entry) for (const oldEntry of oldEntries) {
      if (bundle[oldEntry]) continue;
      this.emitFile({ type: 'asset', fileName: oldEntry, source: 'import ' + JSON.stringify('./' + entry.fileName.split('/').pop()) + ';\n' });
      compatibility.push(oldEntry);
    }
    if (stylesheet?.type === 'asset') for (const oldStyle of oldStyles) {
      if (bundle[oldStyle]) continue;
      this.emitFile({ type: 'asset', fileName: oldStyle, source: stylesheet.source });
      compatibility.push(oldStyle);
    }
    // A fresh entry URL lets Safari bypass older app shells without changing the origin or user data.
    const shell = bundle['index.html'];
    if (shell?.type === 'asset') {
      this.emitFile({ type: 'asset', fileName: 'refresh.html', source: shell.source });
    }
    const extraEntry = shell?.type === 'asset' ? ['refresh.html'] : [];
    const files = [...new Set(['','index.html','manifest.webmanifest','app-icon.svg', ...Object.keys(bundle).filter(name => !name.endsWith('.map')), ...compatibility, ...extraEntry].map(name => base + name))];
    const version = createHash('sha256').update('network-first-shell-v3').update(Object.values(bundle).map(item => item.type === 'chunk' ? item.code : String(item.source)).join('')).digest('hex').slice(0, 16);
    this.emitFile({ type: 'asset', fileName: 'sw.js', source: `
const CACHE = 'personal-life-public-${version}';
const BASE = ${JSON.stringify(base)};
const FILES = ${JSON.stringify(files)};
const ALIASES = ${JSON.stringify(compatibility.map(name => base + name))};
self.addEventListener('install', event => event.waitUntil(
  caches.open(CACHE).then(cache => cache.addAll(FILES.map(url => new Request(url, {cache: 'reload'})))).then(() => self.skipWaiting())
));
self.addEventListener('activate', event => event.waitUntil(
  caches.keys().then(keys => {
    // Keep up to two previous static caches for tabs opened before a deployment.
    const previous = keys.filter(key => key.startsWith('personal-life-public-') && key !== CACHE);
    return Promise.all(previous.slice(0, -2).map(key => caches.delete(key)));
  }).then(() => self.clients.claim())
));
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  if (event.request.mode === 'navigate' && (url.pathname === BASE || url.pathname === BASE + 'index.html' || url.pathname === BASE + 'refresh.html')) {
    // Online navigations must fetch the latest HTML, never an indefinitely cached index.
    // Offline navigations use this release's complete, matching app shell.
    event.respondWith((async () => {
      try {
        const response = await fetch(event.request, { cache: 'no-store' });
        if (response.ok) return response;
      } catch { /* offline: fall back to the precached shell */ }
      const cache = await caches.open(CACHE);
      return await cache.match(BASE + 'index.html') || await cache.match(BASE) ||
        new Response('目前無法載入日常之間，請連線後重新整理。', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    })());
    return;
  }
  if (!FILES.includes(url.pathname) && !url.pathname.startsWith(BASE + 'assets/')) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    // Compatibility names can change contents between releases. Keep them network-first.
    if (ALIASES.includes(url.pathname)) {
      try {
        const response = await fetch(event.request, { cache: 'no-store' });
        if (response.ok) return response;
      } catch { /* offline */ }
    }
    const saved = await cache.match(url.pathname);
    if (saved) return saved;
    try {
      const response = await fetch(event.request);
      if (response.ok) return response;
      return await caches.match(url.pathname) || response;
    } catch (error) {
      const previous = await caches.match(url.pathname);
      if (previous) return previous;
      throw error;
    }
  })());
});
` });
    this.emitFile({ type: 'asset', fileName: 'manifest.webmanifest', source: JSON.stringify({ name: '日常之間・個人工作與生活', short_name: '日常之間', lang: 'zh-Hant', start_url: './', scope: './', display: 'standalone', background_color: '#0B0E24', theme_color: '#0B0E24', icons: [{ src: './app-icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }] }) });
    this.emitFile({ type: 'asset', fileName: 'app-icon.svg', source: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 192 192"><rect width="192" height="192" rx="44" fill="#1C1F45"/><path d="M96 145V82m0 28C48 111 45 60 45 60s51-4 51 50Zm0-18c0-48 51-52 51-52s6 51-51 52Z" fill="none" stroke="white" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/></svg>' });
  } };
}
