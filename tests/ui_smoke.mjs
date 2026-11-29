// Test de fumée de l'interface dans Chrome sans interface, au format iPhone (390×844).
// Prérequis : serveur local lancé (npm run serve) et Google Chrome installé.
// Usage : node tests/ui_smoke.mjs [dossier_captures]
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const BASE = process.env.BASE || "http://localhost:8765/";
const OUT = process.argv[2] || join(tmpdir(), "tqc-shots");
mkdirSync(OUT, { recursive: true });
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const port = 9333;
const chrome = spawn(CHROME, ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), "tqc-chrome-"))}`, "--no-first-run", "--hide-scrollbars", "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let ws, id = 0;
const pending = new Map();
const errors = [];
function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const i = ++id;
    pending.set(i, { resolve, reject });
    ws.send(JSON.stringify({ id: i, method, params }));
  });
}
async function evaluate(expr) {
  const r = await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
}
async function shot(name, full = false) {
  if (full) {
    const h = await evaluate("document.documentElement.scrollHeight");
    await send("Emulation.setDeviceMetricsOverride", { width: 390, height: Math.min(h, 6000), deviceScaleFactor: 2, mobile: true });
  }
  const { data } = await send("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(OUT, name + ".png"), Buffer.from(data, "base64"));
  if (full) await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
}
const click = (sel) => evaluate(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) throw new Error("absent: ${sel.replace(/"/g, "'")}"); el.click(); return true; })()`);
const text = () => evaluate("document.getElementById('app').textContent");
const check = (cond, msg) => { if (!cond) throw new Error("ÉCHEC : " + msg); console.log("ok -", msg); };

try {
  let target;
  for (let i = 0; i < 40 && !target; i++) {
    await sleep(250);
    try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === "page"); } catch { /* Chrome démarre */ }
  }
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  ws.onmessage = (m) => {
    const msg = JSON.parse(m.data);
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id).resolve(msg.result || {}); pending.delete(msg.id); }
    if (msg.method === "Runtime.exceptionThrown") errors.push(msg.params.exceptionDetails.exception?.description);
    if (msg.method === "Runtime.consoleAPICalled" && msg.params.type === "error") errors.push(msg.params.args.map((a) => a.value || a.description).join(" "));
    if (msg.method === "Log.entryAdded" && msg.params.entry.level === "error") errors.push(msg.params.entry.text + " " + (msg.params.entry.url || ""));
  };
  await send("Runtime.enable"); await send("Log.enable"); await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await send("Page.navigate", { url: BASE + "#/flex" });
  await sleep(1500);

  // Quick Flex
  check((await text()).includes("Top 3"), "Flex : top 3 affiché");
  await shot("01-flex");
  const before = await evaluate("[...document.querySelectorAll('.comp-card h3')].map(h => h.textContent).join('|')");
  await click('[data-act="dir"][data-v="AP"]');
  const afterAP = await evaluate("[...document.querySelectorAll('.comp-card h3')].map(h => h.textContent).join('|')");
  check(before !== afterAP, "Flex : la direction AP change le top 3");
  await click('[data-act="comp+"][data-v="Needlessly Large Rod"]');
  await click('[data-act="comp+"][data-v="Tear of the Goddess"]');
  check((await text()).includes("Objets"), "Flex : composants pris en compte");
  await shot("02-flex-ap", true);
  check(await evaluate("document.documentElement.scrollWidth <= 390"), "Flex : pas de défilement horizontal");

  // Fiche compo
  await click(".comp-card");
  await sleep(300);
  check(await evaluate("location.hash.startsWith('#/comp/')"), "2 clics : fiche compo ouverte");
  check(await evaluate("document.querySelectorAll('.hex.filled').length >= 7"), "Fiche : plateau hexagonal rempli");
  await shot("03-comp", true);
  check(await evaluate("document.documentElement.scrollWidth <= 390"), "Fiche : pas de défilement horizontal");
  await click('[data-act="clvl"][data-v="5"]');
  check(await evaluate("document.querySelectorAll('.hex.filled').length === 5"), "Fiche : plateau niveau 5 = 5 unités");
  await click('[data-act="clvl"][data-v="early"]');
  await click('[data-act="fav"]');
  check(await evaluate("document.querySelector('.fav').classList.contains('on')"), "Fiche : favori");

  // Coach Roll/Level
  await send("Page.navigate", { url: BASE + "#/coach" }); await sleep(800);
  await click('[data-act="ui"][data-v="roll"]');
  await click('[data-act="set"][data-f="stage"][data-v="4-2"]');
  await click('[data-act="set"][data-f="state"][data-v="stable"]');
  const act1 = await evaluate("document.querySelector('.decision .act')?.textContent");
  await click('[data-act="set"][data-f="hp"][data-v="20"]');
  const act2 = await evaluate("document.querySelector('.decision .act')?.textContent");
  check(act1 && act2 && act1 !== act2, `Roll/Level : décision change avec les PV (${act1} → ${act2})`);
  await shot("04-roll");

  // Transition
  await click('[data-act="ui"][data-v="transition"]');
  await click('details[data-key="openChamps"] summary');
  await click('[data-act="champ"][data-v="ziggs"]'); await click('[data-act="champ"][data-v="ziggs"]');
  await click('[data-act="champ"][data-v="kobuko"]');
  await click('[data-act="champ"][data-v="sett"]');
  const t = await text();
  check(t.includes("ACHÈTE") && (t.includes("VENDS") || t.includes("EN ATTENDANT")), "Transition : acheter / vendre ou garder en attendant");
  await shot("05-transition", true);

  // Contesté
  await send("Page.navigate", { url: BASE + "#/pivot/goth-baddie" }); await sleep(800);
  check((await text()).includes("Pivots depuis Goth Baddie"), "Contesté : pivots affichés");
  await shot("06-pivot", true);

  // Déblocages
  await send("Page.navigate", { url: BASE + "#/unlocks" }); await sleep(800);
  check(await evaluate("document.querySelectorAll('.unlock').length === 36"), "Unlock : 36 champions");
  await click('[data-act="unlock"]');
  check(await evaluate("document.querySelectorAll('.unlock.done').length === 1"), "Unlock : case cochée");
  await shot("07-unlocks");

  // Augments
  await send("Page.navigate", { url: BASE + "#/aug/light-up-the-sky" }); await sleep(800);
  const at = await text();
  check(at.includes("Ionic Spark"), "Augment Light Up the Sky → Ionic Spark");
  await shot("08-aug", true);
  await send("Page.navigate", { url: BASE + "#/plus" }); await sleep(600);
  await click('[data-act="ui"][data-v="diamond"]');
  await click('[data-act="place"][data-v="3"]');
  await click('[data-act="add-entry"]');
  check((await text()).includes("100 %") || (await text()).includes("Top 4"), "Diamond : partie enregistrée");
  await shot("09-diamond", true);

  // Audit P0 : scénarios de ranked
  await evaluate("localStorage.clear(); location.hash = '#/coach'");
  await send("Page.reload"); await sleep(1200);
  await click('[data-act="ui"][data-v="roll"]');
  await click('[data-act="set"][data-f="stage"][data-v="4-2"]');
  await click('[data-act="set"][data-f="state"][data-v="lose"]');
  await click('[data-act="set"][data-f="style"][data-v="fast9"]');
  await click('[data-act="set"][data-f="gold"][data-v="0"]');
  const a0 = await evaluate("document.querySelector('.decision .act').textContent");
  const k0 = await evaluate("document.querySelector('.decision').textContent");
  check(a0 === "SAVE GOLD" && !/Garde au moins 40/.test(k0), `P0.1 : 4-2 Fast 9 0 or → ${a0}, sans « garde 40 »`);
  await shot("11-p0-zero-gold");
  await send("Page.navigate", { url: BASE + "#/comp/ionic-spazz" }); await sleep(800);
  await click('[data-act="use-comp"]'); await sleep(500);
  await click('[data-act="set"][data-f="stage"][data-v="3-2"]');
  let tt = await text();
  check(/À PRÉPARER/.test(tt) && /pour Jinx/.test(tt) === /ÉQUIPE/.test(tt), "P0.2 : Jinx dans « À préparer » avec un porteur");
  check(!(await evaluate("[...document.querySelectorAll('.tag.buy')].some(t => t.parentElement.textContent.includes('Jinx'))")), "P0.2 : Jinx pas dans ACHÈTE");
  await shot("12-p0-jinx", true);
  await send("Page.navigate", { url: BASE + "#/unlocks" }); await sleep(600);
  await click('[data-act="unlock"][data-v="jinx"]');
  await send("Page.navigate", { url: BASE + "#/coach" }); await sleep(800);
  tt = await text();
  check(!/Jinx3 objets/.test(tt) && !(await evaluate("[...document.querySelectorAll('.tag.lock')].some(t => t.parentElement.textContent.includes('Jinx'))")), "P0.2 : cocher Jinx actualise le Coach");
  await send("Page.navigate", { url: BASE + "#/comp/goth-baddie" }); await sleep(800);
  await click('[data-act="clvl"][data-v="quest"]');
  tt = await text();
  check(/8\/8 traits non uniques sans Smeech/.test(tt) && /Gragas/.test(tt), "P0.3 : plateau de quête Smeech (Gragas, 8/8)");
  check(await evaluate("document.querySelectorAll('.hex.filled').length === 9"), "P0.3 : 9 unités sur le plateau de quête");
  await shot("13-p0-smeech", true);

  // Persistance + hors ligne
  await send("Page.navigate", { url: BASE + "#/comps" }); await sleep(1500);
  check(await evaluate("navigator.serviceWorker.controller !== null || navigator.serviceWorker.ready.then(() => true)"), "Service Worker actif");
  await sleep(2500);
  const cached = await evaluate("caches.open('tqc-v3').then(c => c.keys()).then(k => k.length)");
  check(cached > 150, `Cache hors ligne rempli (${cached} fichiers)`);
  await send("Network.enable");
  await send("Network.emulateNetworkConditions", { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await send("Page.reload"); await sleep(1500);
  check((await text()).includes("compositions"), "Hors ligne : l'appli se recharge");
  check(await evaluate("[...document.images].filter(i => i.complete && i.naturalWidth === 0).length === 0"), "Hors ligne : portraits affichés");
  await shot("10-offline");
  check(errors.length === 0, "Aucune erreur console" + (errors.length ? " : " + errors.join(" / ") : ""));
  console.log("\nCaptures :", OUT);
} catch (e) {
  console.error(e.message);
  if (errors.length) console.error("Erreurs console :", errors);
  process.exitCode = 1;
} finally {
  try { ws?.close(); } catch { /* */ }
  chrome.kill();
}
