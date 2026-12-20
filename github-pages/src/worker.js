/*
 * MATUVU test version — Web Worker running the real MATUVU backend with Pyodide (Python in WebAssembly).
 *
 * Receives HTTP requests (relayed by the service worker through the page), runs them through the
 * FastAPI app (bridge.py) one at a time, and returns the responses. Data lives in /data, an IndexedDB
 * folder of this browser: it survives reloads and never leaves the visitor's computer.
 */
/* global importScripts, loadPyodide */
importScripts("pyodide/pyodide.js");

const PACKAGES = ["fastapi", "pydantic", "sqlalchemy", "sqlite3", "pillow", "argon2-cffi", "charset-normalizer",
  "jinja2", "idna"];
const quiet = { messageCallback: () => {} };
let py = null;
let handle = null;
const jar = new Map(); // cookies set by the backend (the session cookie is HttpOnly: it stays here)
let queue = Promise.resolve();
let syncTimer = null;

const status = (text) => self.postMessage({ type: "status", text });

function syncfs(populate) {
  return new Promise((resolve, reject) => py.FS.syncfs(populate, (err) => (err ? reject(err) : resolve())));
}
function scheduleSync() {
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => { queue = queue.then(() => syncfs(false)).catch(() => {}); }, 250);
}
function saveJar() {
  py.FS.writeFile("/data/cookies.json", JSON.stringify([...jar]));
}

async function boot() {
  status("Chargement de Python…");
  py = await loadPyodide({ indexURL: new URL("pyodide/", self.location).href });
  const manifest = await (await fetch("manifest.json", { cache: "no-cache" })).json();
  status("Chargement des bibliothèques…");
  await py.loadPackage(PACKAGES, quiet);
  await py.loadPackage(manifest.wheels.map((w) => new URL(`wheels/${w}`, self.location).href), quiet);
  status("Ouverture des données du navigateur…");
  py.FS.mkdirTree("/data");
  py.FS.mount(py.FS.filesystems.IDBFS, {}, "/data");
  await syncfs(true);
  try {
    JSON.parse(py.FS.readFile("/data/cookies.json", { encoding: "utf8" })).forEach(([k, v]) => jar.set(k, v));
  } catch { /* first visit */ }
  const app = new Uint8Array(await (await fetch(manifest.app)).arrayBuffer());
  py.FS.mkdirTree("/app");
  py.unpackArchive(app, "zip", { extractDir: "/app" });
  status("Démarrage de MATUVU (première visite : création des données de démonstration)…");
  await py.runPythonAsync(await (await fetch("bridge.py", { cache: "no-cache" })).text());
  handle = py.globals.get("handle");
  await syncfs(false);
  if (jar.has("matuvu_csrf")) self.postMessage({ type: "cookie", name: "matuvu_csrf", value: jar.get("matuvu_csrf") });
}

function applySetCookie(header) {
  const [pair, ...attrs] = header.split(";");
  const eq = pair.indexOf("=");
  const name = pair.slice(0, eq).trim();
  const value = pair.slice(eq + 1).trim();
  const expired = attrs.some((a) => {
    const [k, v = ""] = a.trim().split("=");
    return (k.toLowerCase() === "max-age" && Number(v) <= 0) ||
      (k.toLowerCase() === "expires" && new Date(v).getTime() < Date.now());
  }) || value === "" || value === '""';
  if (expired) jar.delete(name); else jar.set(name, value);
  if (name === "matuvu_csrf") self.postMessage({ type: "cookie", name, value: expired ? null : value });
}

async function run(msg) {
  const url = new URL(msg.url);
  const headers = msg.headers.filter(([k]) => !["cookie", "host", "origin"].includes(k.toLowerCase()));
  headers.push(["host", url.host]);
  if (jar.size) headers.push(["cookie", [...jar].map(([k, v]) => `${k}=${v}`).join("; ")]);
  const body = msg.body ? new Uint8Array(msg.body) : undefined; // undefined -> None (null would be JsNull)
  const pyHeaders = py.toPy(headers);
  let result;
  try {
    result = await handle(msg.method, decodeURIComponent(url.pathname), url.search.slice(1), pyHeaders, body);
  } finally {
    pyHeaders.destroy();
  }
  const [code, rawHeaders, data] = result;
  const out = [];
  let cookiesChanged = false;
  for (const [k, v] of rawHeaders) {
    if (k.toLowerCase() === "set-cookie") { applySetCookie(v); cookiesChanged = true; } else out.push([k, v]);
  }
  if (cookiesChanged) saveJar();
  // A change (POST/PUT/PATCH/DELETE, login, logout) is written to IndexedDB before the page gets the answer,
  // so leaving or reloading the page right after never loses it. Reads only schedule a deferred sync.
  if (cookiesChanged || !["GET", "HEAD", "OPTIONS"].includes(msg.method.toUpperCase())) {
    clearTimeout(syncTimer);
    await syncfs(false);
  } else scheduleSync();
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  return { status: code, headers: out, body: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) };
}

const ready = boot().then(
  () => self.postMessage({ type: "ready" }),
  (err) => { self.postMessage({ type: "error", text: String(err && err.message || err).slice(-1500) }); throw err; },
);

self.onmessage = ({ data }) => {
  if (data.type !== "api") return;
  // One request at a time: the backend uses synchronous SQLite sessions.
  queue = queue.then(async () => {
    let reply;
    try {
      await ready;
      reply = await run(data);
    } catch (err) {
      const text = JSON.stringify({ detail: "server.error", message: String(err && err.message || err).slice(-500) });
      const buf = new TextEncoder().encode(text);
      reply = { status: 500, headers: [["content-type", "application/json"]], body: buf.buffer };
    }
    self.postMessage({ type: "api-reply", id: data.id, ...reply }, [reply.body]);
  });
};
