/*
 * MATUVU test version — page loader.
 * 1. registers the service worker that answers /api/… requests,
 * 2. starts the Web Worker that runs the MATUVU backend (Pyodide),
 * 3. relays requests between the two, then starts the normal MATUVU interface,
 * 4. shows the "test version" banner (demo accounts, reset).
 */
const BUILD = "__BUILD__";
const ROOT = new URL("../", import.meta.url); // site root, e.g. https://user.github.io/Matuvu1/
const CREDS = { admin: "admin@demo.matuvu", client: "client@demo.matuvu", password: "demo-matuvu-2026" };
const COLORS = { wine: "#793B4C", dark: "#592735", ink: "#222222", gold: "#C8A57A", ivory: "#FAF7F2" };

const overlay = document.createElement("div");
overlay.id = "matuvu-boot";
overlay.setAttribute("role", "status");
overlay.style.cssText = `position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;
  background:linear-gradient(135deg,${COLORS.dark},${COLORS.wine});color:${COLORS.ivory};font-family:Inter,system-ui,sans-serif;padding:24px`;
overlay.innerHTML = `<div style="max-width:440px;text-align:center">
  <div style="font:800 34px/1 'Plus Jakarta Sans',system-ui,sans-serif;letter-spacing:-.5px">MATUVU</div>
  <div style="margin-top:6px;color:${COLORS.gold};font-weight:600;letter-spacing:.12em;font-size:12px;text-transform:uppercase">Version de test en ligne</div>
  <div style="margin:28px auto 14px;width:42px;height:42px;border-radius:50%;border:4px solid rgba(255,255,255,.25);border-top-color:${COLORS.gold};animation:mtv-spin 1s linear infinite"></div>
  <div id="matuvu-boot-text" style="font-size:15px">Démarrage…</div>
  <div style="margin-top:18px;font-size:12.5px;opacity:.75;line-height:1.5">Le premier chargement télécharge environ 25 Mo, puis le navigateur les garde en cache.
  Toutes les données restent dans ce navigateur.</div></div>
  <style>@keyframes mtv-spin{to{transform:rotate(360deg)}}</style>`;
document.body.appendChild(overlay);
const say = (t) => { const el = document.getElementById("matuvu-boot-text"); if (el) el.textContent = t; };
function fail(text) {
  overlay.querySelector("div[style*='animation']")?.remove();
  say("");
  const box = document.createElement("div");
  box.style.cssText = "margin-top:8px;font-size:14px;line-height:1.5";
  box.textContent = text;
  overlay.firstElementChild.appendChild(box);
}

function setCsrfCookie(value) {
  const path = ROOT.pathname;
  document.cookie = value === null
    ? `matuvu_csrf=; path=${path}; max-age=0; SameSite=Lax`
    : `matuvu_csrf=${encodeURIComponent(value)}; path=${path}; SameSite=Lax`;
}

async function resetData(worker) {
  if (!confirm("Effacer toutes les données de cette version de test et repartir des données de démonstration ?")) return;
  worker.terminate();
  setCsrfCookie(null);
  await new Promise((resolve) => {
    const req = indexedDB.deleteDatabase("/data");
    req.onsuccess = req.onerror = req.onblocked = () => resolve();
  });
  location.href = ROOT.href;
}

function banner(worker) {
  const saved = localStorage.getItem("matuvu.test.banner");
  const open = saved ? saved !== "closed" : innerWidth >= 640; // folded by default on phones
  const el = document.createElement("aside");
  el.setAttribute("aria-label", "Version de test");
  el.style.cssText = `position:fixed;left:12px;bottom:12px;z-index:9998;max-width:min(380px,calc(100vw - 24px));
    font:13px/1.45 Inter,system-ui,sans-serif;color:${COLORS.ink};`;
  const render = (expanded) => {
    localStorage.setItem("matuvu.test.banner", expanded ? "open" : "closed");
    el.innerHTML = expanded
      ? `<div style="background:#fff;border:1px solid ${COLORS.gold};border-left:5px solid ${COLORS.wine};border-radius:14px;padding:12px 14px;box-shadow:0 8px 30px rgba(0,0,0,.18)">
          <div style="display:flex;justify-content:space-between;gap:8px;align-items:start">
            <strong style="color:${COLORS.wine}">Version de test</strong>
            <button type="button" data-act="close" aria-label="Réduire" style="border:0;background:none;font-size:18px;line-height:1;cursor:pointer;color:#777">×</button>
          </div>
          <div style="margin-top:4px">Données fictives, stockées uniquement dans ce navigateur. Paiements simulés.</div>
          <div style="margin-top:8px;font-size:12.5px">Administration : <code>${CREDS.admin}</code><br>Client : <code>${CREDS.client}</code><br>Mot de passe : <code>${CREDS.password}</code></div>
          <div style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap">
            <a href="${ROOT.href}connexion" data-act="login" style="background:${COLORS.wine};color:#fff;border-radius:999px;padding:6px 12px;text-decoration:none;font-weight:600">Se connecter</a>
            <button type="button" data-act="reset" style="border:1px solid #ccc;background:#fff;border-radius:999px;padding:6px 12px;cursor:pointer">Réinitialiser les données</button>
          </div></div>`
      : `<button type="button" data-act="open" style="background:${COLORS.wine};color:#fff;border:0;border-radius:999px;padding:8px 14px;font-weight:600;cursor:pointer;box-shadow:0 6px 20px rgba(0,0,0,.2)">Version de test</button>`;
  };
  el.addEventListener("click", (e) => {
    const act = e.target.closest("[data-act]")?.dataset.act;
    if (act === "close") render(false);
    else if (act === "open") render(true);
    else if (act === "reset") resetData(worker);
    else if (act === "login") { // client-side navigation: no reload, no restart of the backend
      e.preventDefault();
      history.pushState({}, "", `${ROOT.pathname}connexion`);
      dispatchEvent(new PopStateEvent("popstate"));
    }
  });
  render(open);
  document.body.appendChild(el);
}

async function start() {
  if (!("serviceWorker" in navigator) || !window.indexedDB || !window.Worker || typeof WebAssembly !== "object") {
    fail("Ce navigateur ne permet pas d'exécuter la version de test (service worker, IndexedDB ou WebAssembly indisponible, " +
      "par exemple en navigation privée). Utilisez une version récente de Chrome, Edge ou Firefox en navigation normale.");
    return;
  }
  // Service worker: answers /api/… requests.
  const reg = await navigator.serviceWorker.register(`${ROOT.href}sw.js?v=${BUILD}`, { scope: ROOT.pathname });
  await navigator.serviceWorker.ready;
  if (!navigator.serviceWorker.controller) {
    const claimed = new Promise((r) => navigator.serviceWorker.addEventListener("controllerchange", r, { once: true }));
    (reg.active || reg.waiting || reg.installing)?.postMessage("claim");
    await Promise.race([claimed, new Promise((r) => setTimeout(r, 4000))]);
    if (!navigator.serviceWorker.controller) { location.reload(); return; }
  }

  // One backend at a time: two tabs would each keep their own copy of the database and overwrite each other.
  // The tab opened last takes over; the other one stops and offers to take over again.
  let active = true;
  let worker = null;
  const pending = new Map();
  if (navigator.locks) {
    await new Promise((granted) => {
      navigator.locks.request("matuvu-backend", { steal: true }, () => { granted(); return new Promise(() => {}); })
        .catch(() => { active = false; stopped(); });
    });
  }
  function stopped() {
    worker?.terminate();
    for (const port of pending.values()) port.postMessage({ status: 0 });
    pending.clear();
    document.getElementById("matuvu-boot")?.remove();
    const el = document.createElement("div");
    el.style.cssText = `position:fixed;inset:0;z-index:10000;display:flex;align-items:center;justify-content:center;padding:24px;
      background:rgba(34,34,34,.72);font:15px/1.5 Inter,system-ui,sans-serif`;
    el.innerHTML = `<div style="max-width:420px;background:#fff;border-radius:16px;padding:22px;text-align:center;color:${COLORS.ink}">
      <strong style="color:${COLORS.wine};font-size:17px">MATUVU est ouvert dans un autre onglet</strong>
      <p style="margin:10px 0 16px">La version de test ne fonctionne que dans un onglet à la fois, pour ne pas mélanger les données.</p>
      <button type="button" style="background:${COLORS.wine};color:#fff;border:0;border-radius:999px;padding:8px 18px;font-weight:600;cursor:pointer">Reprendre ici</button></div>`;
    el.querySelector("button").onclick = () => location.reload();
    document.body.appendChild(el);
  }

  // Backend worker.
  worker = new Worker(`${ROOT.href}web/worker.js?v=${BUILD}`);
  let seq = 0;
  const ready = new Promise((resolve, reject) => {
    worker.onmessage = ({ data }) => {
      if (data.type === "api-reply") {
        const port = pending.get(data.id);
        pending.delete(data.id);
        port?.postMessage(data, [data.body]);
      } else if (data.type === "cookie") setCsrfCookie(data.value);
      else if (data.type === "status") say(data.text);
      else if (data.type === "ready") resolve();
      else if (data.type === "error") reject(new Error(data.text));
    };
    worker.onerror = (e) => reject(new Error(e.message || "worker error"));
  });
  navigator.serviceWorker.onmessage = (ev) => {
    if (ev.data?.type !== "api") return;
    if (!active) { ev.ports[0].postMessage({ status: 0 }); return; }
    const id = ++seq;
    pending.set(id, ev.ports[0]);
    worker.postMessage({ ...ev.data, id }, ev.data.body ? [ev.data.body] : []);
  };
  navigator.serviceWorker.startMessages();

  try {
    await ready;
  } catch (err) {
    console.error(err);
    fail("Le démarrage a échoué. Rechargez la page ; si le problème persiste, cliquez ici pour réinitialiser les données.");
    overlay.addEventListener("click", () => resetData(worker), { once: true });
    return;
  }
  say("Ouverture de l'interface…");
  const appSrc = document.querySelector("script[data-app]").dataset.app;
  await import(appSrc);
  banner(worker);
  setTimeout(() => overlay.remove(), 300);
}

start().catch((err) => { console.error(err); fail(`Erreur : ${err.message}`); });
