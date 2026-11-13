declare const __BUILD__: string;

interface SWEvent extends Event {
  waitUntil(p: Promise<unknown>): void;
}
interface FetchEv extends SWEvent {
  request: Request;
  respondWith(r: Promise<Response> | Response): void;
}
interface Scope {
  addEventListener(type: 'install' | 'activate', l: (e: SWEvent) => void): void;
  addEventListener(type: 'fetch', l: (e: FetchEv) => void): void;
  skipWaiting(): Promise<void>;
  clients: { claim(): Promise<void> };
}
const sw = self as unknown as Scope;
const CACHE = `workout-${__BUILD__}`;
const SHELL = ['./', 'index.html', 'app.js', 'style.css', 'manifest.webmanifest', 'icon.svg'];

sw.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => sw.skipWaiting()));
});
sw.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => sw.clients.claim()),
  );
});
sw.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request).then((hit) => hit ?? fetch(e.request)));
});
