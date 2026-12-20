/*
 * MATUVU end-to-end browser tests (Playwright library, Chromium).
 *
 * Starts the real application (launcher.py) on a free local port with a throw-away data folder,
 * then drives the UI like a user: setup wizard -> admin order flow -> public pages -> client space.
 *
 *   node tests/e2e/e2e.js                      (uses .venv python, or $PYTHON)
 *   SCREENSHOTS=dir node tests/e2e/e2e.js      (also saves screenshots)
 *   MATUVU_EXE=path/to/MATUVU(.exe) node tests/e2e/e2e.js   (tests a PyInstaller build instead of the sources)
 *
 * Requires: frontend built (frontend/dist), `npm i playwright` (or a global Playwright) and Chromium.
 */
const { spawn } = require("child_process");
const fs = require("fs");
const net = require("net");
const os = require("os");
const path = require("path");
const { chromium } = require("playwright");

const ROOT = path.resolve(__dirname, "..", "..");
const PY = process.env.PYTHON || [path.join(ROOT, ".venv", "bin", "python"), path.join(ROOT, ".venv", "Scripts", "python.exe")]
  .find((p) => fs.existsSync(p)) || "python";
const SHOTS = process.env.SCREENSHOTS;
const ADMIN = { email: "admin@matuvu-e2e.ht", password: "E2e-Admin-Password-2026" };

const results = [];
async function test(name, fn) {
  const t0 = Date.now();
  try { await fn(); results.push({ name, ok: true, ms: Date.now() - t0 }); console.log(`  PASS  ${name}`); }
  catch (e) { results.push({ name, ok: false, error: e.message.split("\n")[0] }); console.log(`  FAIL  ${name}\n        ${e.message.split("\n")[0]}`); }
}
function assert(cond, msg) { if (!cond) throw new Error(msg); }

function freePort() {
  return new Promise((res) => { const s = net.createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => res(p)); }); });
}
async function waitHealth(base, ms = 60000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try { const r = await fetch(base + "/api/health"); if (r.ok) return; } catch { /* not yet */ }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error("server did not start");
}

(async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "matuvu-e2e-"));
  const port = await freePort();
  const BASE = `http://127.0.0.1:${port}`;
  const cmd = process.env.MATUVU_EXE ? [process.env.MATUVU_EXE] : [PY, path.join(ROOT, "launcher.py")];
  const server = spawn(cmd[0], [...cmd.slice(1), "--no-browser", "--port", String(port)], {
    cwd: ROOT, env: { ...process.env, MATUVU_HOME: home, PYTHONIOENCODING: "utf-8" }, stdio: ["ignore", "pipe", "pipe"],
  });
  let log = ""; server.stdout.on("data", (d) => (log += d)); server.stderr.on("data", (d) => (log += d));
  const browser = await chromium.launch();
  const errors = [];
  const external = new Set();
  const watch = (page) => {
    page.on("request", (r) => { const u = new URL(r.url()); if (!["127.0.0.1", "localhost"].includes(u.hostname) && u.protocol.startsWith("http")) external.add(u.host); });
    page.on("pageerror", (e) => errors.push("pageerror " + e.message));
    page.on("console", (m) => { if (m.type() === "error") errors.push("console " + m.text()); });
  };
  const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}.png`) }); };
  try {
    await waitHealth(BASE);
    console.log(`MATUVU e2e — ${BASE} — ${process.env.MATUVU_EXE ? "build: " + path.basename(process.env.MATUVU_EXE) : "sources"} (data: ${home})`);
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } });
    const page = await ctx.newPage(); watch(page);

    await test("first launch redirects to the setup wizard and creates the administrator", async () => {
      await page.goto(BASE + "/");
      await page.waitForURL("**/configuration");
      await page.getByLabel("Entreprise").fill("MATUVU");
      await page.getByLabel("Ville").fill("Port-au-Prince");
      await page.getByLabel("Téléphone").fill("+509 3700 0000");
      await page.getByRole("button", { name: "Suivant" }).click();
      await page.getByRole("button", { name: "Suivant" }).click();
      await page.getByLabel("Nom complet").fill("Admin E2E");
      await page.getByLabel("E-mail").first().fill(ADMIN.email);
      await page.getByLabel(/^Mot de passe/).first().fill(ADMIN.password);
      await page.getByLabel("Confirmer le mot de passe").fill(ADMIN.password);
      await page.getByRole("button", { name: "Suivant" }).click();
      await page.getByRole("button", { name: "Terminer la configuration" }).click();
      await page.waitForURL("**/admin**", { timeout: 20000 });
      await shot(page, "e2e-dashboard");
    });

    await test("admin creates a client", async () => {
      await page.goto(BASE + "/admin/clients");
      await page.getByRole("button", { name: "Ajouter" }).click();
      await page.getByLabel("Nom complet").fill("Marie E2E");
      await page.getByLabel("Téléphone").fill("+509 3111 2222");
      await page.getByRole("dialog").getByRole("button", { name: "Enregistrer" }).click();
      await page.getByText("Marie E2E").first().waitFor();
    });

    await test("quote preview computes 8 477,50 HTG for 50 USD / 1,5 lb (particulier)", async () => {
      await page.goto(BASE + "/admin/devis/nouveau");
      await page.getByPlaceholder("Rechercher un client").fill("Marie");
      const sel = page.getByPlaceholder("Rechercher un client").locator("xpath=following-sibling::select");
      await sel.locator("option", { hasText: "Marie E2E" }).waitFor({ state: "attached" });
      await sel.selectOption({ label: (await sel.locator("option", { hasText: "Marie E2E" }).first().innerText()).trim() });
      await page.getByLabel("Description").fill("Sac à main cuir");
      await page.getByLabel("Prix unitaire").fill("50");
      await page.getByLabel("Poids unitaire (lb)").fill("1,5");
      await page.getByText("8\u202f477,50 HTG").first().waitFor({ timeout: 5000 });
    });

    await test("quote saved, sent, accepted -> order", async () => {
      await page.getByRole("button", { name: "Créer le devis" }).click();
      await page.waitForURL(/\/admin\/devis\/\d+$/);
      await page.getByRole("button", { name: "Envoyer au client" }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Confirmer" }).click();
      await page.getByRole("button", { name: "Accepter (créer la commande)" }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Confirmer" }).click();
      await page.waitForURL(/\/admin\/commandes\/\d+$/);
    });

    await test("payment recorded (prefilled balance) -> order paid", async () => {
      await page.getByRole("button", { name: "Enregistrer un paiement" }).first().click();
      const amount = page.getByRole("dialog").getByLabel("Montant");
      await page.waitForFunction((el) => el && el.value !== "", await amount.elementHandle());
      assert((await amount.inputValue()) === "8477,50", "amount not prefilled with the balance");
      await page.getByRole("dialog").getByLabel("Mode de paiement").selectOption("moncash");
      await page.getByRole("dialog").getByLabel("Référence").fill("MC-123456");
      await page.getByRole("dialog").getByRole("button", { name: "Enregistrer" }).click();
      await page.getByRole("button", { name: "Marquer comme achetée" }).waitFor();
    });

    await test("purchase recorded and invoice PDF downloaded", async () => {
      await page.getByRole("button", { name: "Marquer comme achetée" }).click();
      await page.getByLabel("Référence commande fournisseur").fill("AMZ-998877");
      await page.getByRole("dialog").getByRole("button", { name: "Enregistrer" }).click();
      await page.getByText("Passer à « Expédiée »").waitFor();
      const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Facture" }).click()]);
      const file = await dl.path();
      assert(fs.readFileSync(file).subarray(0, 4).toString() === "%PDF", "invoice is not a PDF");
      await shot(page, "e2e-order");
    });

    await test("data and session survive a browser reload", async () => {
      await page.goto(BASE + "/admin/clients");
      await page.reload();
      await page.getByText("Marie E2E").first().waitFor();
      assert(!page.url().includes("connexion"), "session lost after reload");
    });

    const pub = await (await browser.newContext({ viewport: { width: 1366, height: 900 } })).newPage(); watch(pub);
    await test("public pages render without untranslated keys", async () => {
      for (const p of ["/", "/a-propos", "/services", "/catalogue", "/boutique", "/devis", "/suivi", "/tarifs", "/faq", "/contact", "/connexion", "/inscription"]) {
        await pub.goto(BASE + p); await pub.waitForLoadState("networkidle");
        const keys = (await pub.locator("body").innerText()).match(/\b(common|fields|nav|home|errors|status)\.[a-z_.]+/g);
        assert(!keys, `untranslated keys on ${p}: ${keys}`);
      }
    });

    await test("public quote request is stored with a number", async () => {
      await pub.goto(BASE + "/devis");
      await pub.getByLabel("Nom complet").fill("Paul Demande");
      await pub.getByLabel(/Téléphone/).fill("+509 3222 4444");
      await pub.getByLabel("Article souhaité").fill("Chaussures de sport");
      await pub.getByRole("button", { name: "Envoyer ma demande" }).click();
      await pub.getByText(/DEM-\d{4}-\d{5}/).waitFor();
    });

    await test("contact form is stored", async () => {
      await pub.goto(BASE + "/contact");
      await pub.getByLabel("Nom complet").fill("Jean Contact");
      await pub.getByLabel("Objet").fill("Question");
      await pub.getByLabel(/^Message/).fill("Bonjour, ceci est un test.");
      await pub.getByRole("button", { name: "Envoyer", exact: true }).click();
      await pub.getByText("Message envoyé").waitFor();
      await page.goto(BASE + "/admin/messages");
      await page.getByText("Jean Contact").first().waitFor();
    });

    await test("client registers and reaches the client space", async () => {
      await pub.goto(BASE + "/inscription");
      await pub.getByLabel("Nom complet").fill("Client Inscrit");
      await pub.getByLabel("E-mail").fill("client@matuvu-e2e.ht");
      await pub.getByLabel(/^Téléphone/).fill("+509 3555 6666");
      await pub.getByLabel(/^Mot de passe/).fill("Client-Password-2026");
      await pub.getByLabel("Confirmer le mot de passe").fill("Client-Password-2026");
      await pub.getByRole("button", { name: "Créer un compte" }).last().click();
      await pub.waitForURL(/espace-client/);
      await pub.getByText("Bonjour Client Inscrit").waitFor();
      await pub.goto(BASE + "/admin");
      await pub.waitForURL(/espace-client/); // a client cannot open the admin area
    });

    await test("language switch to English and Creole", async () => {
      const ctx2 = await browser.newContext();
      await ctx2.addInitScript(() => localStorage.setItem("matuvu.lang", "en"));
      const p2 = await ctx2.newPage(); await p2.goto(BASE + "/"); await p2.getByText("Request a quote").first().waitFor();
      await ctx2.addInitScript(() => localStorage.setItem("matuvu.lang", "ht"));
      await p2.goto(BASE + "/"); await p2.getByText("Mande yon devi").first().waitFor();
    });

    await test("mobile layout has no horizontal overflow", async () => {
      const m = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
      for (const p of ["/", "/tarifs", "/devis", "/boutique"]) {
        await m.goto(BASE + p); await m.waitForLoadState("networkidle");
        const w = await m.evaluate(() => document.documentElement.scrollWidth);
        assert(w <= 390, `${p} overflows: ${w}px`);
      }
    });

    await test("works offline: no request to any Internet host", async () => {
      assert(external.size === 0, "external hosts contacted: " + [...external].join(", "));
    });

    await test("no JavaScript errors in the browser console", async () => {
      assert(errors.length === 0, errors.slice(0, 3).join(" | "));
    });
  } catch (e) {
    console.error("E2E aborted:", e.message);
    results.push({ name: "e2e harness", ok: false, error: e.message });
  } finally {
    await browser.close();
    server.kill("SIGINT");
    await new Promise((r) => setTimeout(r, 1500));
    if (server.exitCode === null) server.kill();
    const failed = results.filter((r) => !r.ok);
    console.log(`\n${results.length - failed.length} passed, ${failed.length} failed`);
    if (failed.length) console.log(log.split("\n").slice(-20).join("\n"));
    fs.rmSync(home, { recursive: true, force: true });
    process.exit(failed.length ? 1 : 0);
  }
})();
