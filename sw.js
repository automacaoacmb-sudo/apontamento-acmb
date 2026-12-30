// Guarda o app no celular para abrir sem internet. Mudou qualquer arquivo: aumente a VERSAO aqui e no app.js.
importScripts('./config.js'); // GUARDA: o app real e o de teste não se misturam no mesmo celular
const VERSAO = GUARDA + '-1.2.1', ARQUIVOS = ['./', './index.html', './estilo.css', './config.js', './app.js', './manifest.webmanifest', './icon-192.png', './icon-512.png', './icon-maskable-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(VERSAO).then(c => c.addAll(ARQUIVOS.map(a => new Request(a, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith(GUARDA + '-') && k !== VERSAO).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return; // a planilha é sempre pela internet
  e.respondWith(caches.open(VERSAO).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r || fetch(e.request)));
});
