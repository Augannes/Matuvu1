/*
 * MATUVU test version — service worker.
 * Every request to /api/… (fetch, images, downloads) is answered by the MATUVU backend running in the page's
 * Web Worker, instead of the network: GitHub Pages only serves static files.
 */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
self.addEventListener("message", (event) => {
  if (event.data === "claim") event.waitUntil(self.clients.claim());
});

// The interface calls /api/… at the origin root; /<site>/api/… is accepted too (same backend).
const SCOPE = new URL(self.registration.scope).pathname; // e.g. /Matuvu1/
function apiPath(url) {
  if (url.origin !== self.location.origin) return null;
  if (url.pathname.startsWith("/api/")) return url.pathname;
  if (SCOPE !== "/" && url.pathname.startsWith(SCOPE + "api/")) return url.pathname.slice(SCOPE.length - 1);
  return null;
}

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  const path = apiPath(url);
  if (path) event.respondWith(answer(event, url.origin + path + url.search));
});

const unavailable = () => new Response(JSON.stringify({ detail: "network.unreachable" }),
  { status: 503, headers: { "content-type": "application/json" } });

// Only one tab runs the backend (the most recently opened one, see loader.js). A tab that does not
// answers { status: 0 } and the next tab is tried. Navigations (a file opened in a new tab) have no
// client of their own yet and are answered by an open MATUVU tab.
async function answer(event, apiUrl) {
  const req = event.request;
  const body = req.method === "GET" || req.method === "HEAD" ? null : await req.arrayBuffer();
  const own = event.clientId ? await self.clients.get(event.clientId) : null;
  const others = (await self.clients.matchAll({ type: "window" })).filter((c) => c.id !== own?.id);
  for (const client of own ? [own, ...others] : others) {
    const data = await ask(client, req, apiUrl, body && body.slice(0));
    if (!data) return unavailable();
    if (data.status === 0) continue;
    const empty = data.status === 204 || data.status === 304 || req.method === "HEAD";
    return new Response(empty ? null : data.body, { status: data.status, headers: data.headers });
  }
  return unavailable();
}

function ask(client, req, apiUrl, body) {
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => resolve(null), 120000);
    channel.port1.onmessage = ({ data }) => { clearTimeout(timer); resolve(data); };
    client.postMessage({ type: "api", method: req.method, url: apiUrl, headers: [...req.headers], body },
      body ? [channel.port2, body] : [channel.port2]);
  });
}
