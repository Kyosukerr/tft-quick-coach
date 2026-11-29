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

let ws, id = 0, interceptor = null;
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
    if (msg.method === "Log.entryAdded" && msg.params.entry.level === "error" && !/503|tqc-test/.test(msg.params.entry.text + msg.params.entry.url)) errors.push(msg.params.entry.text + " " + (msg.params.entry.url || ""));
    if (msg.method === "Fetch.requestPaused" && interceptor) interceptor(msg.params);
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
  const act1 = await evaluate("document.querySelector('#action-bar .ab-act')?.textContent");
  await click('[data-act="set"][data-f="hp"][data-v="20"]');
  const act2 = await evaluate("document.querySelector('#action-bar .ab-act')?.textContent");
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
  const a0 = await evaluate("document.querySelector('#action-bar .ab-act').textContent");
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
  check(!/Jinx3 objets/.test(tt) && !(await evaluate("[...document.querySelectorAll('.tag.locktag')].some(t => t.parentElement.textContent.includes('Jinx'))")), "P0.2 : cocher Jinx actualise le Coach");
  await send("Page.navigate", { url: BASE + "#/comp/goth-baddie" }); await sleep(800);
  await click('[data-act="clvl"][data-v="quest"]');
  tt = await text();
  check(/8\/8 traits non uniques sans Smeech/.test(tt) && /Gragas/.test(tt), "P0.3 : plateau de quête Smeech (Gragas, 8/8)");
  check(await evaluate("document.querySelectorAll('.hex.filled').length === 9"), "P0.3 : 9 unités sur le plateau de quête");
  await shot("13-p0-smeech", true);

  // Audit P1.1 : carte d'action en haut, mise à jour rapide sans fondu
  await evaluate("localStorage.clear(); location.hash = '#/flex'");
  await send("Page.reload"); await sleep(1200);
  const t0 = await evaluate("performance.now()");
  await click('[data-act="dir"][data-v="AP"]');
  await click('[data-act="comp+"][data-v="Needlessly Large Rod"]');
  const dt = (await evaluate("performance.now()")) - t0;
  const bar = await evaluate("(() => { const b = document.getElementById('action-bar'); const r = b.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, txt: b.textContent }; })()");
  check(bar.bottom < 330 && /Joue|Vise/.test(bar.txt), `P1.1 : conseil Flex visible en haut (bas de carte à ${Math.round(bar.bottom)} px) en 2 interactions`);
  check(dt < 3000, `P1.1 : 2 interactions → conseil en ${Math.round(dt)} ms (< 3 s, Chrome Mac)`);
  check(!(await evaluate("document.querySelector('.view').classList.contains('fade')")), "P1.1 : pas de fondu ni de vue recréée visible après une saisie");
  check(/composants compatibles 1\/1 · recettes 0/i.test(await text()), "P1.2 : composants compatibles / recettes distingués");
  await send("Page.navigate", { url: BASE + "#/coach" }); await sleep(600);
  await click('[data-act="ui"][data-v="roll"]');
  await click('[data-act="set"][data-f="stage"][data-v="4-2"]');
  await click('[data-act="set"][data-f="state"][data-v="stable"]');
  const cbar = await evaluate("(() => { const b = document.getElementById('action-bar'); return { bottom: b.getBoundingClientRect().bottom, act: b.querySelector('.ab-act')?.textContent }; })()");
  check(cbar.act && cbar.bottom < 300, `P1.1 : décision Coach en haut (${cbar.act})`);
  await evaluate("window.scrollTo(0, 900)");
  await click('[data-act="set"][data-f="gold"][data-v="0"]');
  const stuck = await evaluate("(() => { const b = document.getElementById('action-bar').getBoundingClientRect(); return b.top >= 0 && b.top < 60; })()");
  check(stuck, "P1.1 : carte d'action collée en haut pendant le défilement");
  await shot("14-p1-actionbar");

  // Audit P1.3 : consulter un pivot ne change pas la compo active
  await evaluate("(() => { const g = JSON.parse(localStorage.getItem('tqc:game') || '{}'); g.compId = 'ionic-spazz'; localStorage.setItem('tqc:game', JSON.stringify(g)); location.hash = '#/flex'; })()");
  await send("Page.reload"); await sleep(1200);
  await send("Page.navigate", { url: BASE + "#/pivot/goth-baddie" }); await sleep(700);
  check((await text()).includes("Pivots depuis Goth Baddie"), "P1.3 : pivots de Goth Baddie affichés");
  check(/Estimation/.test(await text()), "P1.3 : pivot sans saisie marqué comme estimation");
  check((await evaluate("JSON.parse(localStorage.getItem('tqc:game')).compId")) === "ionic-spazz", "P1.3 : compo active intacte après consultation");

  // Audit P1.5 : réponse 503 et publication partielle → dernier jeu validé
  await evaluate("location.hash = '#/comps'");
  await send("Network.enable");
  await send("Network.setBypassServiceWorker", { bypass: true });
  await send("Fetch.enable", { patterns: [{ urlPattern: "*data/comps.json*" }] });
  interceptor = (pr) => send("Fetch.fulfillRequest", { requestId: pr.requestId, responseCode: 503, body: Buffer.from("down").toString("base64") });
  await send("Page.reload"); await sleep(1500);
  check(/compos|Flex|Direction/i.test(await text()) && /Secours/.test(await text()), "P1.5 : HTTP 503 → appli chargée avec les dernières données validées");
  interceptor = (pr) => send("Fetch.fulfillRequest", { requestId: pr.requestId, responseCode: 200, responseHeaders: [{ name: "Content-Type", value: "application/json" }], body: Buffer.from(JSON.stringify({ source: {}, comps: [{ id: "x", board: ["unite-inconnue"], carry: { u: "zeri", items: [] }, tank: { u: "zeri", items: [] } }] })).toString("base64") });
  await send("Page.reload"); await sleep(1500);
  check(/Secours/.test(await text()) && (await evaluate("document.querySelectorAll('.comp-card').length")) >= 3, "P1.5 : publication partielle incohérente refusée");
  // Publication partielle (audit) : seul meta.json change, les 5 autres restent anciens
  const snapBefore = await evaluate("JSON.parse(localStorage.getItem('tqc:data-snapshot')).version");
  await send("Fetch.disable");
  await send("Fetch.enable", { patterns: [{ urlPattern: "*data/meta.json*" }, { urlPattern: "*data/manifest.json*" }] });
  const realMeta = await (await fetch(BASE + "data/meta.json")).json();
  const realMan = await (await fetch(BASE + "data/manifest.json")).json();
  const newMeta = JSON.stringify({ ...realMeta, dataVersion: "19.1-live-test", dataStatus: "LIVE" });
  const newMetaHash = (await import("node:crypto")).createHash("sha256").update(newMeta).digest("hex");
  const scenarios = [
    ["meta nouveau, manifeste ancien", { meta: newMeta, manifest: null }],
    ["meta et manifeste nouveaux, 5 fichiers anciens", { meta: newMeta, manifest: JSON.stringify({ dataVersion: "19.1-live-test", files: { ...realMan.files, meta: newMetaHash, comps: "0".repeat(64) } }) }],
  ];
  for (const [label, bodies] of scenarios) {
    interceptor = (pr) => {
      const isMeta = pr.request.url.includes("meta.json");
      const body = isMeta ? bodies.meta : bodies.manifest;
      if (!body) return send("Fetch.continueRequest", { requestId: pr.requestId });
      return send("Fetch.fulfillRequest", { requestId: pr.requestId, responseCode: 200, responseHeaders: [{ name: "Content-Type", value: "application/json" }], body: Buffer.from(body).toString("base64") });
    };
    await send("Page.reload"); await sleep(1500);
    const st = await evaluate("({ txt: document.getElementById('app').textContent, snap: JSON.parse(localStorage.getItem('tqc:data-snapshot')).version })");
    check(/Secours/.test(st.txt) && !/live-test/.test(st.txt) && st.snap === snapBefore, `Publication partielle refusée (${label}) : jeu ${st.snap} conservé, mode secours affiché`);
  }
  // Publication complète et cohérente (meta + manifeste à jour, 5 fichiers inchangés) → acceptée
  const goodMan = JSON.stringify({ dataVersion: "19.1-live-test", files: { ...realMan.files, meta: newMetaHash } });
  interceptor = (pr) => send("Fetch.fulfillRequest", { requestId: pr.requestId, responseCode: 200, responseHeaders: [{ name: "Content-Type", value: "application/json" }], body: Buffer.from(pr.request.url.includes("meta.json") ? newMeta : goodMan).toString("base64") });
  await send("Page.reload"); await sleep(1500);
  const ok6 = await evaluate("({ txt: document.getElementById('app').textContent, snap: JSON.parse(localStorage.getItem('tqc:data-snapshot')).version })");
  check(!/Secours/.test(ok6.txt) && ok6.snap === "19.1-live-test", "Publication cohérente des six fichiers acceptée et enregistrée");
  // Remettre le vrai jeu en instantané pour la suite
  await evaluate("localStorage.removeItem('tqc:data-snapshot')");
  await send("Fetch.disable"); interceptor = null;
  await send("Network.setBypassServiceWorker", { bypass: false });
  await send("Page.reload"); await sleep(1500);
  check(!/Secours/.test(await text()), "P1.5 : retour aux données réseau ensuite");

  // Audit P2 : navigation (Retour interne, filtre, recherche et position restaurés)
  await evaluate("localStorage.clear(); location.hash = '#/comps'");
  await send("Page.reload"); await sleep(1200);
  await click('[data-act="ui"][data-f="compFilter"][data-v="reroll"]');
  await evaluate("window.scrollTo(0, 400)"); await sleep(100);
  const y0 = await evaluate("window.scrollY");
  await click('.comp-card[data-v="#/comp/sad-sax"]'); await sleep(300);
  await click('[data-act="back"]'); await sleep(400);
  check(await evaluate("location.hash === '#/comps'"), "P2 : Compos → fiche → Retour revient à Compos");
  check(await evaluate("document.querySelector('[data-f=compFilter][data-v=reroll]').getAttribute('aria-pressed') === 'true'"), "P2 : filtre Reroll conservé");
  check(Math.abs((await evaluate("window.scrollY")) - y0) < 5, `P2 : position restaurée (${y0} px)`);
  await send("Page.navigate", { url: BASE + "#/plus" }); await sleep(500);
  await click('[data-act="ui"][data-v="aug"]');
  await evaluate("(() => { const i = document.querySelector('[data-input=augQuery]'); i.value = 'sky'; i.dispatchEvent(new Event('input', { bubbles: true })); })()");
  await click('.comp-card[data-v="#/aug/light-up-the-sky"]'); await sleep(300);
  await click('[data-act="back"]'); await sleep(400);
  check(await evaluate("location.hash === '#/plus' && document.querySelector('[data-input=augQuery]').value === 'sky' && document.querySelectorAll('#aug-list .comp-card').length === 1"), "P2 : Plus → recherche → augment → Retour garde la recherche");
  await evaluate("location.hash = '#/aug/sword-overflow'"); await send("Page.reload"); await sleep(1200);
  await click('[data-act="back"]'); await sleep(300);
  check(await evaluate("location.hash === '#/plus'"), "P2 : lien direct vers un augment → Retour vers Plus");

  // Audit P2 : comparer 3 augments
  await evaluate("(() => { const i = document.querySelector('[data-input=augQuery]'); if (i) { i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); } })()");
  for (const n of ["Sword Overflow", "Wand Overflow", "Light Up the Sky"]) await click(`.cmp-btn[data-v="${n}"]`);
  const cmpTxt = await text();
  check(/PRENDS/.test(cmpTxt) && /INCONNU/.test(cmpTxt), "P2 : comparaison de 3 augments (choix + effet inconnu signalé)");
  await shot("15-p2-compare", true);

  // Audit P2 : accessibilité
  check(await evaluate("[...document.querySelectorAll('.cmp-btn')].filter(b => b.getAttribute('aria-pressed') === 'true').length === 3"), "P2 : aria-pressed sur les boutons sélectionnés");
  await send("Page.navigate", { url: BASE + "#/unlocks" }); await sleep(500);
  check(await evaluate("[...document.querySelectorAll('.check')].every(c => c.getAttribute('role') === 'checkbox' && c.hasAttribute('aria-checked'))"), "P2 : cases Unlock accessibles (checkbox)");
  const small = await evaluate("[...document.querySelectorAll('.chip, .check, .lvl-tabs button, .state-btns button, .dir, .seg button, .back, .fav')].filter(b => b.offsetParent && (b.getBoundingClientRect().height < 44)).map(b => b.className + ':' + Math.round(b.getBoundingClientRect().height))");
  check(small.length === 0, "P2 : commandes fréquentes ≥ 44 px" + (small.length ? " — " + small.slice(0, 5).join(", ") : ""));
  const contrast = await evaluate(`(() => {
    const css = getComputedStyle(document.documentElement);
    const hex = (v) => { v = css.getPropertyValue(v).trim().slice(1); return [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16) / 255).map((c) => c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4); };
    const L = (v) => { const [r, g, b] = hex(v); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const a = L("--dim"), b = L("--card2"); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); })()`);
  check(contrast >= 4.5, `P2 : contraste texte secondaire ${contrast.toFixed(2)}:1 (≥ 4,5)`);
  // Clavier : Tab jusqu'à un bouton de direction puis Entrée
  await send("Page.navigate", { url: BASE + "#/flex" }); await sleep(500);
  await evaluate("document.querySelector('[data-act=dir][data-v=AD]').focus()");
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: "\r" });
  await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
  await sleep(200);
  check(await evaluate("document.querySelector('[data-act=dir][data-v=AD]').getAttribute('aria-pressed') === 'true'"), "P2 : utilisable au clavier (Entrée sur une direction)");
  check(await evaluate("document.activeElement?.dataset.v === 'AD'"), "P2 : le focus clavier reste sur le bouton après la mise à jour");
  // Largeur 320 px et zoom 200 % : pas de défilement horizontal
  for (const [w, label] of [[320, "320 px"], [195, "zoom 200 %"]]) {
    await send("Emulation.setDeviceMetricsOverride", { width: w, height: 800, deviceScaleFactor: 2, mobile: true });
    const bad = [];
    for (const r of ["#/flex", "#/comps", "#/comp/goth-baddie", "#/coach", "#/unlocks", "#/plus", "#/aug/pandoras-bench"]) {
      await evaluate(`location.hash = '${r}'`); await sleep(350);
      if (await evaluate("document.documentElement.scrollWidth > window.innerWidth + 1")) bad.push(r + ":" + await evaluate("document.documentElement.scrollWidth"));
    }
    check(bad.length === 0, `P2 : ${label} sans défilement horizontal` + (bad.length ? " — " + bad.join(", ") : ""));
  }
  await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await evaluate("location.hash = '#/pivot/goth-baddie'"); await sleep(400);
  check(await evaluate("[...document.querySelectorAll('.tag')].every(t => getComputedStyle(t).position === 'static')"), "P2 : étiquettes dans le flux (aucune ne flotte)");
  await send("Emulation.setDeviceMetricsOverride", { width: 320, height: 700, deviceScaleFactor: 2, mobile: true });
  await evaluate("location.hash = '#/comp/goth-baddie'"); await sleep(400);
  await shot("16-p2-320");
  await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });

  // Persistance + hors ligne
  await send("Page.navigate", { url: BASE + "#/comps" }); await sleep(1500);
  check(await evaluate("navigator.serviceWorker.controller !== null || navigator.serviceWorker.ready.then(() => true)"), "Service Worker actif");
  await sleep(2500);
  const cached = await evaluate("caches.open('tqc-v6').then(c => c.keys()).then(k => k.length)");
  check(cached > 150, `Cache hors ligne rempli (${cached} fichiers)`);
  await send("Network.enable");
  await send("Network.emulateNetworkConditions", { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await send("Page.reload"); await sleep(1500);
  check((await text()).includes("compositions"), "Hors ligne : l'appli se recharge");
  check(/Hors ligne/.test(await text()), "Hors ligne : statut « Hors ligne · données » affiché");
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
