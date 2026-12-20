/*
 * Browser test of the GitHub Pages test version (github-pages/dist), served like GitHub Pages does:
 * static files under /<base>/, unknown paths answered by 404.html with status 404.
 *
 *   node github-pages/tests/pages-e2e.js [--base /Matuvu1/] [--dist github-pages/dist]
 *   node github-pages/tests/pages-e2e.js --url https://augannes.github.io/Matuvu1/   (tests the published site)
 *   SCREENSHOTS=dir node github-pages/tests/pages-e2e.js
 *
 * Requires Playwright (library) and Chromium.
 */
const fs = require("fs");
const http = require("http");
const path = require("path");
const { chromium } = require("playwright");

const arg = (name, def) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : def; };
const REMOTE = arg("--url", null);
const BASE_PATH = REMOTE ? new URL(REMOTE).pathname.replace(/\/?$/, "/") : arg("--base", "/Matuvu1/");
const DIST = path.resolve(arg("--dist", path.join(__dirname, "..", "dist")));
const SHOTS = process.env.SCREENSHOTS;
const ADMIN = "admin@demo.matuvu", CLIENT = "client@demo.matuvu", PASSWORD = "demo-matuvu-2026";
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css",
  ".json": "application/json", ".wasm": "application/wasm", ".svg": "image/svg+xml", ".zip": "application/zip",
  ".whl": "application/zip", ".py": "text/plain; charset=utf-8", ".png": "image/png", ".woff2": "font/woff2" };

const results = [];
let onFail = async () => {};
async function test(name, fn) {
  const t0 = Date.now();
  try { await fn(); results.push({ name, ok: true }); console.log(`  PASS  ${name} (${((Date.now() - t0) / 1000).toFixed(1)} s)`); }
  catch (e) { results.push({ name, ok: false }); await onFail(name).catch(() => {}); console.log(`  FAIL  ${name}\n        ${e.message.split("\n")[0]}`); }
}
function assert(cond, msg) { if (!cond) throw new Error(msg); }

function serve() {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, "http://x");
    let rel = decodeURIComponent(url.pathname);
    let file = null;
    if (rel.startsWith(BASE_PATH)) {
      rel = rel.slice(BASE_PATH.length);
      const p = path.join(DIST, rel);
      if (p.startsWith(DIST)) {
        if (fs.existsSync(p) && fs.statSync(p).isFile()) file = p;
        else if (fs.existsSync(path.join(p, "index.html"))) file = path.join(p, "index.html");
      }
    }
    const status = file ? 200 : 404;
    file = file || path.join(DIST, "404.html");
    res.writeHead(status, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream" });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((r) => server.listen(0, "127.0.0.1", () => r(server)));
}

(async () => {
  if (!REMOTE && !fs.existsSync(path.join(DIST, "web", "manifest.json"))) { console.error(`no build in ${DIST} (run github-pages/build.py)`); process.exit(2); }
  const server = REMOTE ? null : await serve();
  const ORIGIN = REMOTE ? new URL(REMOTE).origin : `http://127.0.0.1:${server.address().port}`;
  const SITE = ORIGIN + BASE_PATH;
  console.log(`MATUVU GitHub Pages test version — ${SITE}`);
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, acceptDownloads: true });
  const errors = [], external = new Set();
  ctx.on("request", (r) => { const u = new URL(r.url()); if (u.protocol.startsWith("http") && u.host !== new URL(ORIGIN).host) external.add(u.host); });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push("pageerror " + e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/404 \(Not Found\)/.test(m.text())) errors.push("console " + m.text()); });
  const shot = async (name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}.png`) }); };
  onFail = async (name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `FAIL-${name.slice(0, 20).replace(/\W+/g, "_")}.png`) }); };
  const booted = () => page.waitForSelector("#matuvu-boot", { state: "detached", timeout: 120000 });
  const login = async (email) => {
    await page.goto(SITE + "connexion"); await booted();
    await page.getByLabel("E-mail").fill(email);
    await page.getByLabel("Mot de passe").fill(PASSWORD);
    await page.getByRole("button", { name: "Se connecter" }).click();
  };

  try {
    await test("first visit: backend starts in the browser and the home page shows", async () => {
      const t0 = Date.now();
      await page.goto(SITE); await booted();
      await page.getByRole("complementary", { name: "Version de test" }).waitFor();
      console.log(`        boot ${((Date.now() - t0) / 1000).toFixed(1)} s`);
      const meta = await page.evaluate(async (b) => (await fetch(b + "api/meta")).json(), BASE_PATH);
      assert(meta && meta.version, "api/meta did not answer");
      await shot("pages-home");
    });

    await test("deep link (404.html) loads the app", async () => {
      await page.goto(SITE + "tarifs"); await booted();
      assert(page.url().endsWith("/tarifs"), "url changed: " + page.url());
      await page.getByRole("heading").first().waitFor();
    });

    await test("admin logs in with the demo account and sees demo data", async () => {
      await login(ADMIN);
      await page.waitForURL("**/admin**", { timeout: 30000 });
      await page.goto(SITE + "admin/clients"); await booted();
      await page.locator("table tbody tr").first().waitFor({ timeout: 30000 });
      await shot("pages-admin-clients");
    });

    await test("admin creates a client (written to the in-browser database)", async () => {
      await page.getByRole("button", { name: "Ajouter" }).click();
      await page.getByLabel("Nom complet").fill("Client Pages Test");
      await page.getByLabel("Téléphone").fill("+509 3999 0000");
      await page.getByRole("dialog").getByRole("button", { name: "Enregistrer" }).click();
      await page.getByText("Client Pages Test").first().waitFor();
    });

    await test("data and session survive a reload", async () => {
      await page.waitForTimeout(800); // IndexedDB sync is debounced
      await page.reload(); await booted();
      assert(!page.url().includes("connexion"), "session lost after reload");
      await page.getByText("Client Pages Test").first().waitFor({ timeout: 30000 });
    });

    await test("quote → order → payment → invoice PDF download", async () => {
      await page.goto(SITE + "admin/devis/nouveau"); await booted();
      await page.getByPlaceholder("Rechercher un client").fill("Client Pages");
      const sel = page.getByPlaceholder("Rechercher un client").locator("xpath=following-sibling::select");
      await sel.locator("option", { hasText: "Client Pages Test" }).waitFor({ state: "attached" });
      await sel.selectOption({ label: await sel.locator("option", { hasText: "Client Pages Test" }).first().textContent() });
      await page.getByLabel("Description").fill("Sac à main cuir");
      await page.getByLabel("Prix unitaire").fill("50");
      await page.getByLabel("Poids unitaire (lb)").fill("1,5");
      await page.getByText("8\u202f477,50 HTG").first().waitFor({ timeout: 10000 });
      await page.getByRole("button", { name: "Créer le devis" }).click();
      await page.waitForURL(/\/admin\/devis\/\d+$/);
      await page.getByRole("button", { name: "Envoyer au client" }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Confirmer" }).click();
      await page.getByRole("button", { name: "Accepter (créer la commande)" }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Confirmer" }).click();
      await page.waitForURL(/\/admin\/commandes\/\d+$/);
      await page.getByRole("button", { name: "Enregistrer un paiement" }).first().click();
      const amount = page.getByRole("dialog").getByLabel("Montant");
      await page.waitForFunction((el) => el && el.value !== "", await amount.elementHandle());
      await page.getByRole("dialog").getByLabel("Mode de paiement").selectOption("moncash");
      await page.getByRole("dialog").getByLabel("Référence").fill("MC-PAGES-1");
      await page.getByRole("dialog").getByRole("button", { name: "Enregistrer" }).click();
      await page.getByRole("button", { name: "Marquer comme achetée" }).waitFor();
      const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Facture" }).click()]);
      const buf = fs.readFileSync(await dl.path());
      assert(buf.subarray(0, 5).toString() === "%PDF-", "invoice is not a PDF");
      console.log(`        invoice ${dl.suggestedFilename()} ${buf.length} bytes`);
      await shot("pages-order");
    });

    await test("client logs in with the demo account", async () => {
      await page.evaluate((b) => fetch(b + "api/auth/logout", { method: "POST",
        headers: { "X-CSRF-Token": decodeURIComponent((document.cookie.match(/matuvu_csrf=([^;]+)/) || [])[1] || "") } }), BASE_PATH);
      await login(CLIENT);
      await page.waitForURL("**/espace-client**", { timeout: 30000 });
      await page.getByRole("heading", { name: /Nadège Pierre/ }).waitFor();
      await page.getByText("Chargement...").waitFor({ state: "detached", timeout: 30000 });
      await shot("pages-client");
    });

    await test("an API link opened in a new tab is answered by the open MATUVU tab", async () => {
      const tab = await ctx.newPage();
      const res = await tab.goto(SITE + "api/meta");
      assert(res.status() === 200, "status " + res.status());
      assert((await res.json()).version, "no JSON from the backend");
      await tab.close();
    });

    await test("a second MATUVU tab takes over; the first one can take back", async () => {
      const tab = await ctx.newPage();
      await tab.goto(SITE + "espace-client");
      await tab.waitForSelector("#matuvu-boot", { state: "detached", timeout: 120000 });
      await tab.getByRole("heading", { name: /Nadège Pierre/ }).waitFor({ timeout: 30000 });
      await page.getByText("MATUVU est ouvert dans un autre onglet").waitFor({ timeout: 10000 });
      await page.getByRole("button", { name: "Reprendre ici" }).click();
      await booted();
      await page.getByRole("heading", { name: /Nadège Pierre/ }).waitFor({ timeout: 30000 });
      await tab.getByText("MATUVU est ouvert dans un autre onglet").waitFor({ timeout: 10000 });
      await tab.close();
    });

    await test("reset erases the browser data", async () => {
      page.once("dialog", (d) => d.accept());
      const banner = page.getByRole("complementary", { name: "Version de test" });
      if (await banner.getByRole("button", { name: "Réinitialiser les données" }).count() === 0) await banner.getByRole("button").click();
      await banner.getByRole("button", { name: "Réinitialiser les données" }).click();
      await page.waitForURL(SITE); await booted();
      await login(ADMIN);
      await page.waitForURL("**/admin**", { timeout: 30000 });
      await page.goto(SITE + "admin/clients"); await booted();
      await page.locator("table tbody tr").first().waitFor({ timeout: 30000 });
      assert(await page.getByText("Client Pages Test").count() === 0, "data still present after reset");
    });

    await test("no request leaves the site and no page error", async () => {
      assert(external.size === 0, "external hosts: " + [...external].join(", "));
      assert(errors.length === 0, errors.slice(0, 3).join(" | "));
    });
  } finally {
    await browser.close();
    server?.close();
  }
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})();
