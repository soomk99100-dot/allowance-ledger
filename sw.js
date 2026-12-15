/* 용돈기입장 서비스 워커 — 오프라인에서도 앱이 열리도록 캐시 우선 전략 사용 */
const CACHE_NAME = "allowance-ledger-v1";
const CORE_ASSETS = [
  "./",
  "./index.html",
  "./manifest.json",
  "./icon-192.png",
  "./icon-512.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      // 하나가 실패해도 나머지는 캐시되도록 개별 요청으로 넣습니다.
      await Promise.all(
        CORE_ASSETS.map((url) =>
          cache.add(new Request(url, { cache: "reload" })).catch(() => {})
        )
      );
      await self.skipWaiting();
    })()
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)));
      await self.clients.claim();
    })()
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // 페이지 이동 요청: 캐시에 있으면 바로, 없으면 네트워크 후 캐시 저장
  if (req.mode === "navigate") {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE_NAME);
        const cached = (await cache.match("./index.html")) || (await cache.match("./"));
        const network = fetch(req)
          .then((res) => {
            if (res && res.ok) cache.put("./index.html", res.clone());
            return res;
          })
          .catch(() => null);
        return cached || (await network) || new Response("오프라인 상태예요.", {
          status: 503,
          headers: { "Content-Type": "text/plain; charset=utf-8" },
        });
      })()
    );
    return;
  }

  // 그 외 정적 자원: 캐시 우선, 실패하면 네트워크
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(req, { ignoreSearch: true });
      if (cached) {
        // 백그라운드에서 조용히 최신본으로 갱신
        fetch(req)
          .then((res) => {
            if (res && res.ok) cache.put(req, res.clone());
          })
          .catch(() => {});
        return cached;
      }
      try {
        const res = await fetch(req);
        if (res && res.ok && res.type === "basic") cache.put(req, res.clone());
        return res;
      } catch (e) {
        return new Response("", { status: 504, statusText: "Offline" });
      }
    })()
  );
});
