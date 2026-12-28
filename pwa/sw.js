// オフラインでも遊べるように、ゲームのファイルを端末に保存する Service Worker。
// __FILES__ と __VERSION__ は、ビルド時に vite.config.ts が埋める。
const FILES = __FILES__;
// 同じドメインにある別のページの保存データに触れないよう、名前の先頭で見分ける
const PREFIX = 'castella-poipoi-';
const CACHE = PREFIX + '__VERSION__';
/** 電波が弱いとき、最新版をあきらめて保存版で始めるまでの時間 */
const TIMEOUT_MS = 3000;

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // 1つでも取れなければ失敗にして、中途半端な版を残さない
    await cache.addAll(FILES.map((url) => new Request(url, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(PREFIX) && key !== CACHE) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  e.respondWith(request.mode === 'navigate' ? openPage(request) : loadFile(request));
});

/** ページは最新版を優先し、つながらなければ保存版を開く */
async function openPage(request) {
  const cache = await caches.open(CACHE);
  try {
    const res = await fetch(request.url, { cache: 'no-cache', signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (res.status < 500) return res;
  } catch {
    // 圏外・時間切れ
  }
  return (await cache.match('./index.html')) ?? fetch(request);
}

/** 素材は名前に版が入っているので、保存版をそのまま使う */
async function loadFile(request) {
  const cache = await caches.open(CACHE);
  return (await cache.match(request)) ?? fetch(request);
}
