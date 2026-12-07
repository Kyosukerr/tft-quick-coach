import { createEngine, DIRECTIONS, STAGES, STYLES } from "./engine.js";
import { makeUi, esc, starsTxt } from "./ui.js";
import { store, newGame } from "./store.js";
import { makePlay } from "./play.js";
import { makeGuide } from "./guide.js";
import { viewFiche } from "./fiche.js";

const $app = document.getElementById("app");
const DATA_FILES = ["meta", "champions", "traits", "items", "augments", "comps"];
let db, E, U;
const view = { compLevel: {}, augQuery: "", pivotFrom: null, returnTo: {}, scroll: {}, restore: false };
const PARENT = { fiche: "#/play", comp: "#/comps", aug: "#/plus", pivot: "#/coach", coach: "#/play", outils: "#/play" };
const dataState = { source: "network", offlineReady: false, error: null };
const SNAPSHOT_KEY = "tqc:data-snapshot";

// ---------------------------------------------------------------- Chargement
// Les six fichiers forment un tout : ils ne sont acceptés qu'ensemble et après validation.
// Sinon (réponse en erreur, publication partielle, hors ligne) on garde le dernier jeu validé.
function buildDb(parts) {
  const [meta, champions, traits, items, augments, comps] = parts;
  return { meta, champions, traits, items, augments, comps: comps.comps, compsSource: comps.source };
}
function validateDb(d) {
  const fail = (m) => { throw new Error(m); };
  if (!d.meta?.dataVersion || !d.meta?.patch) fail("meta incomplète");
  for (const k of ["champions", "traits", "items", "augments", "comps"]) if (!Array.isArray(d[k]) || !d[k].length) fail(`${k} vide`);
  const units = new Set(d.champions.map((c) => c.id));
  const items = new Set(d.items.map((i) => i.name));
  const augs = new Set(d.augments.map((a) => a.name));
  for (const c of d.comps) {
    for (const id of [...c.board, ...(c.flex || []), ...(c.early || []).map((e) => e.u)]) if (!units.has(id)) fail(`${c.id} : unité ${id} inconnue`);
    for (const r of [c.carry, c.carry2, c.tank, ...(c.holders || [])].filter(Boolean)) {
      if (!units.has(r.u)) fail(`${c.id} : unité ${r.u} inconnue`);
      for (const i of r.items) if (!items.has(i)) fail(`${c.id} : objet ${i} inconnu`);
    }
    for (const a of c.augments || []) if (!augs.has(a)) fail(`${c.id} : augment ${a} inconnu`);
  }
  return d;
}
function readSnapshot() {
  try { const s = JSON.parse(localStorage.getItem(SNAPSHOT_KEY)); return s?.parts ? s : null; } catch { return null; }
}
function writeSnapshot(parts) {
  try { localStorage.setItem(SNAPSHOT_KEY, JSON.stringify({ version: parts[0].dataVersion, parts })); } catch { /* stockage plein ou indisponible */ }
}
// Empreinte SHA-256 en hexadécimal (contexte sécurisé : HTTPS ou localhost)
async function sha256(buf) {
  const d = await crypto.subtle.digest("SHA-256", buf);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
// Les six fichiers doivent appartenir à la même publication : data/manifest.json donne la version
// et l'empreinte de chacun. Un seul fichier différent (publication partielle, cache) → refus.
async function fetchParts(bust) {
  const q = bust ? `?t=${Date.now()}` : "";
  const opts = bust ? { cache: "no-store" } : {};
  let fromCache = false;
  const get = async (f) => {
    const r = await fetch(`data/${f}.json${q}`, opts);
    if (!r.ok) throw new Error(`data/${f}.json : HTTP ${r.status}`);
    if (r.headers.get("X-TQC-Cache")) fromCache = true;
    return r.arrayBuffer();
  };
  const manifest = JSON.parse(new TextDecoder().decode(await get("manifest")));
  if (!manifest?.dataVersion || !manifest.files) throw new Error("manifeste des données invalide");
  const bufs = await Promise.all(DATA_FILES.map(get));
  const hashes = await Promise.all(bufs.map(sha256));
  const wrong = DATA_FILES.filter((f, i) => manifest.files[f] !== hashes[i]);
  if (wrong.length) throw new Error(`publication incomplète : ${wrong.join(", ")} ne correspond${wrong.length > 1 ? "ent" : ""} pas à ${manifest.dataVersion}`);
  const parts = bufs.map((b) => JSON.parse(new TextDecoder().decode(b)));
  if (parts[0].dataVersion !== manifest.dataVersion) throw new Error(`meta ${parts[0].dataVersion} ≠ manifeste ${manifest.dataVersion}`);
  return { parts, fromCache };
}
async function loadData(bust = false) {
  let parts = null, source = "network", error = null;
  try {
    const res = await fetchParts(bust);
    validateDb(buildDb(res.parts));
    parts = res.parts;
    source = res.fromCache || !navigator.onLine ? "cache" : "network";
  } catch (e) {
    error = e.message;
    const snap = readSnapshot();
    if (!snap) throw e;
    parts = snap.parts;
    source = "snapshot";
  }
  // parts ici = jeu complet validé (empreintes + références) ou instantané existant
  if (source !== "snapshot") writeSnapshot(parts);
  db = buildDb(parts);
  Object.assign(dataState, { source, error });
  E = createEngine(db);
  U = makeUi(E);
  return source;
}
async function checkOfflineReady() {
  try {
    const keys = await caches.keys();
    const ok = navigator.serviceWorker?.controller && keys.some((k) => k.startsWith("tqc-"));
    dataState.offlineReady = !!ok;
  } catch { dataState.offlineReady = false; }
}

const DIR_ICONS = {
  AD: '<path d="M14.5 17.5 3 6V3h3l11.5 11.5M13 19l6-6M16 16l4 4M19 21l2-2"/>',
  AP: '<path d="m15 4-11 11 5 5 11-11-5-5zM14 2v4M22 10h-4M19.5 4.5 17 7"/>',
  AS: '<path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z"/>',
  BRUISER: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
  MIX: '<path d="M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5"/>',
  REROLL: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8M21 3v5h-5"/>',
  FAST8: '<path d="M12 19V5M5 12l7-7 7 7"/>',
  FAST9: '<path d="M12 21V9M5 16l7-7 7 7M5 8l7-7 7 7"/>',
};
const svg = (p) => `<svg viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
const G = () => store.game;
const save = () => store.saveGame();

// ---------------------------------------------------------------- Blocs réutilisés
function dataBadge() {
  const v = db.meta.dataVersion;
  if (dataState.source === "snapshot") return `<span class="badge bad" title="${esc(dataState.error || "")}">Secours · ${esc(v)}</span>`;
  if (dataState.source === "cache" || !navigator.onLine) return `<span class="badge warn">Hors ligne · ${esc(db.meta.dataStatus)} ${esc(v.split("-")[0])}</span>`;
  return `<span class="badge ${db.meta.dataStatus === "PBE" ? "warn" : "good"}" title="${esc(db.meta.patch)}">${esc(db.meta.dataStatus)}</span>`;
}
function header(sub) {
  return `<header class="top"><img class="logo" src="icons/icon-192.png" alt=""><div class="grow"><h1>TFT QUICK COACH</h1><div class="sub">${esc(sub || "Set 19 — Road to Diamond")}</div></div>${dataBadge()}</header>`;
}

function chips(field, values, labelFn = (v) => v, cls = "") {
  return `<div class="chips">${values.map((v) => `<button class="chip sm ${cls} ${G()[field] === v ? "on" : ""}" data-act="set" data-f="${field}" data-v="${esc(v)}">${esc(labelFn(v))}</button>`).join("")}</div>`;
}

function componentPicker() {
  const comps = db.items.filter((i) => i.kind === "component" && !["Spatula", "Frying Pan"].includes(i.name));
  const count = (n) => G().components.filter((x) => x === n).length;
  const grid = comps.map((i) => `<button class="ico-btn ${count(i.name) ? "on" : ""}" data-act="comp+" data-v="${esc(i.name)}" aria-label="Ajouter ${esc(i.name)}"><img src="${i.icon}" alt="">${count(i.name) ? `<span class="count">${count(i.name)}</span>` : ""}</button>`).join("");
  const tray = G().components.length || G().items.length
    ? G().components.map((n, idx) => `<button class="tok" data-act="comp-" data-i="${idx}">${U.itemIco(n)}${esc(E.item(n)?.fr || n)} ✕</button>`).join("") +
      G().items.map((n) => `<button class="tok" data-act="item" data-v="${esc(n)}">${U.itemIco(n)}${esc(n)} ✕</button>`).join("")
    : `<span class="dim">Touche une icône pour l'ajouter (plusieurs fois si besoin).</span>`;
  const completed = db.items.filter((i) => i.kind === "completed").map((i) => `<button class="ico-btn ${G().items.includes(i.name) ? "on" : ""}" data-act="item" data-v="${esc(i.name)}" title="${esc(i.name)}"><img src="${i.icon}" alt="${esc(i.name)}" loading="lazy"></button>`).join("");
  return `<div class="items-grid">${grid}</div><div class="tray" style="margin-top:10px">${tray}</div>
    <details class="collapse" ${store.ui.openCompleted ? "open" : ""} data-key="openCompleted"><summary><div class="section-title">Objets complets</div></summary><div class="items-grid">${completed}</div></details>`;
}

function compFacts(r, input) {
  const c = r.comp;
  const avail = E.availability(input);
  const unlocks = c.board.filter((id) => !avail(id));
  const piv = E.pivots(c.id, input).filter((p) => p.difficulty === "facile").length;
  const st = STYLES[c.style];
  return `<div class="facts">
    <div>${U.portrait(c.carry.u, { size: "sm" })}<span>Carry</span><b>${esc(E.unit(c.carry.u).name)}</b></div>
    <div>${U.portrait(c.tank.u, { size: "sm" })}<span>Tank</span><b>${esc(E.unit(c.tank.u).name)}</b></div>
    <div style="grid-column:1/-1"><span>Objets</span><b>${r.itemsDetail && (r.itemsDetail.components + r.itemsDetail.items) ? esc(r.itemsDetail.text) : "—"}</b></div>
    <div><span>Roll</span><b>${esc(st.label)} · niv. ${st.rollLevel}</b></div>
    <div><span>Transition</span><b>${esc(c.diff)}</b></div>
    <div><span>Pivots faciles</span><b>${piv}</b></div>
  </div>
  ${unlocks.length ? `<div class="note">🔒 À débloquer : ${unlocks.map((id) => esc(E.unit(id).name)).join(", ")}</div>` : ""}`;
}

function compCard(c, { rank = null, reasons = null, input = null } = {}) {
  const st = STYLES[c.style];
  return `<button class="comp-card" data-act="go" data-v="#/comp/${c.id}">
    ${rank ? `<span class="rank-num ${rank === 1 ? "first" : ""}">${rank}</span>` : ""}
    <span class="duo">${U.portrait(c.carry.u, { size: "lg" })}${U.portrait((c.carry2 || c.tank).u, { size: "lg" })}</span>
    <span class="grow"><h3>${esc(c.name)} <span class="badge tier-${c.tier}">${c.tier}</span>${store.favs.includes(c.id) ? ' <span style="color:var(--gold)">★</span>' : ""}</h3>
    <div class="meta">${esc(E.unit(c.carry.u).name)}${c.carry2 ? " / " + esc(E.unit(c.carry2.u).name) : ""} · ${esc(st.label)} · ${esc(c.diff)}</div>
    ${reasons?.length ? `<div class="reasons">${reasons.map((x) => `<span>${esc(x)}</span>`).join("")}</div>` : ""}</span>
    <span class="chev">›</span></button>`;
}

function inputFromGame() {
  const g = G();
  return { dirs: g.dirs, components: g.components, items: g.items, champs: g.champs, augments: g.augments, contested: g.contested, unlocked: g.unlocked, stage: g.stage, level: g.level, hp: g.hp, gold: g.gold, state: g.state };
}

// ---------------------------------------------------------------- Vue : Quick Flex
function personalNote(input) {
  const bits = [];
  if (input.stage) bits.push(input.stage);
  if (input.hp != null) bits.push(input.hp + " PV");
  if (input.level) bits.push("niv. " + input.level);
  if (input.gold != null) bits.push(input.gold + " or");
  if (input.champs.length) bits.push(input.champs.length + " champion(s)");
  if (input.unlocked.length) bits.push(input.unlocked.length + " débloqué(s)");
  if (input.contested.length) bits.push(input.contested.length + " contestée(s)");
  if (input.augments?.length) bits.push(input.augments.join(" + "));
  return bits;
}
function flexAction(input) {
  const all = E.scoreComps(input);
  const playable = all.filter((r) => r.playable);
  const best = playable[0] || all[0];
  const target = all.find((r) => !r.playable && r.score > (playable[2]?.score ?? -Infinity));
  return { all, playable, best, alt: playable[1] || all[1], target };
}
function flexActionCard(fa, has) {
  const b = fa.best;
  if (!b) return "";
  const why = b.reasons.filter((x) => !x.startsWith("🔒"))[0] || (has ? "Meilleure correspondance" : "Tier list (aucun critère)");
  return `<div class="action-bar" id="action-bar"><button class="ab-main" data-act="go" data-v="#/comp/${b.comp.id}">
    ${U.portrait(b.comp.carry.u, { size: "sm" })}<span class="grow"><span class="ab-k">${b.playable ? "Joue" : "Vise"}</span> <b>${esc(b.comp.name)}</b><span class="ab-why">${esc(why)}</span></span><span class="chev">›</span></button>
    ${fa.alt ? `<button class="ab-alt" data-act="go" data-v="#/comp/${fa.alt.comp.id}">Sinon : <b>${esc(fa.alt.comp.name)}</b></button>` : ""}</div>`;
}
// Favorites épinglées : ouverture, premier porteur, et alternative si la partie favorise une autre ligne
function favBlock(input, fa) {
  if (!store.favs.length) return "";
  const byId = new Map(fa.all.map((r) => [r.comp.id, r]));
  const best = fa.best;
  const rows = store.favs.map((id) => byId.get(id)).filter(Boolean).slice(0, 4).map((r) => {
    const c = r.comp;
    const opening = E.earlyBoard(c).slice(0, 4);
    const holder = (c.early || []).find((e) => e.items?.length);
    const better = best && best.comp.id !== c.id && best.score > r.score + 3 ? best : null;
    return `<div class="fav-row"><button class="fav-main" data-act="go" data-v="#/comp/${c.id}"><b>${esc(c.name)}</b> <span class="badge ${r.playable ? "good" : "warn"}">${r.playable ? "jouable" : "cible"}</span>
      <span class="fav-open">${opening.map((u) => U.portrait(u, { size: "sm" })).join("")}</span>
      <span class="dim">${holder ? `Objets d'abord sur ${esc(E.unit(holder.u).name)}` : `Carry : ${esc(E.unit(c.carry.u).name)}`}${r.playable ? "" : ` · il faut ${esc(r.blockers[0])}`}</span></button>
      <button class="chip sm" data-act="use-comp" data-v="${c.id}">Jouer</button>
      ${better ? `<div class="fav-alt">Ta partie favorise <b>${esc(better.comp.name)}</b> : ${esc(better.reasons.filter((x) => !x.startsWith("🔒"))[0] || "meilleure correspondance")}.</div>` : ""}</div>`;
  }).join("");
  return rows ? `<div class="section-title">Mes favorites</div><div class="card">${rows}</div>` : "";
}
function viewFlex() {
  const g = G();
  const input = inputFromGame();
  const has = g.dirs.length || g.components.length || g.items.length;
  const fa = flexAction(input);
  const ranked = fa.playable.length >= 3 ? fa.playable.slice(0, 3) : fa.all.slice(0, 3);
  const perso = personalNote(input);
  return `${header()}
  ${flexActionCard(fa, has)}
  ${favBlock(input, fa)}
  ${perso.length ? `<div class="perso">Personnalisé avec ta partie : ${perso.map(esc).join(" · ")} <button data-act="go" data-v="#/coach">modifier</button></div>` : ""}
  <div class="section-title">Direction <button data-act="reset-flex">Effacer</button></div>
  <div class="dir-grid">${DIRECTIONS.map((d) => `<button class="dir ${g.dirs.includes(d.id) ? "on" : ""}" data-act="dir" data-v="${d.id}">${svg(DIR_ICONS[d.id])}${esc(d.label)}</button>`).join("")}</div>
  <div class="section-title">Tes composants</div>
  ${componentPicker()}
  ${augPicker()}
  ${fa.best ? augPlanCard(fa.best.comp) : ""}
  <div class="section-title">${has || perso.length ? "Jouables maintenant" : "Top 3 (sans critère : tier list)"}</div>
  ${ranked.map((r, i) => `<div class="card" style="padding:0;border:0;background:none">${compCard(r.comp, { rank: i + 1, reasons: r.reasons })}<div class="card" style="margin-top:-6px;border-top-left-radius:0;border-top-right-radius:0">${compFacts(r, input)}${r.playable ? "" : `<div class="note" style="color:var(--warn)">Cible : il faut d'abord ${esc(r.blockers.join(", "))}.</div>`}</div></div>`).join('<div class="spacer"></div>')}
  ${fa.target && !ranked.includes(fa.target) ? `<div class="section-title">Cible si tu stabilises / débloques</div>${compCard(fa.target.comp, { reasons: [`Il faut ${fa.target.blockers.join(", ")}`] })}` : ""}
  ${g.contested.length ? `<div class="note">Exclues (contestées) : ${g.contested.map((id) => esc(E.comp(id)?.name)).join(", ")}</div>` : ""}`;
}

// ---------------------------------------------------------------- Vue : liste des compos
function viewComps() {
  const f = store.ui.compFilter || "all";
  const filters = [["all", "Toutes"], ["reroll", "Reroll"], ["fast8", "Fast 8"], ["fast9", "Fast 9"], ["fav", "★ Favoris"]];
  let list = db.comps;
  if (f === "reroll") list = list.filter((c) => c.style.startsWith("reroll"));
  else if (f === "fast8" || f === "fast9") list = list.filter((c) => c.style === f);
  else if (f === "fav") list = list.filter((c) => store.favs.includes(c.id));
  const order = { S: 0, A: 1, B: 2, C: 3 };
  list = [...list].sort((a, b) => order[a.tier] - order[b.tier]);
  return `${header(`${db.comps.length} compositions · ${db.meta.dataStatus}`)}
  <div class="chips">${filters.map(([k, l]) => `<button class="chip sm ${f === k ? "on" : ""}" data-act="ui" data-f="compFilter" data-v="${k}">${l}</button>`).join("")}</div>
  <div class="spacer"></div>
  ${list.map((c) => compCard(c)).join("") || `<div class="empty">Aucune composition ici. Ajoute des favoris avec ★ dans une fiche.</div>`}
  <p class="note">Source : <a href="${esc(db.compsSource.url)}" style="color:var(--violet)">${esc(db.compsSource.site)}</a>, relevé le ${esc(db.compsSource.checked)}. Conseils reformulés.</p>`;
}

// ---------------------------------------------------------------- Vue : fiche compo
function levelsFor(c) {
  const lv = [["early", "Early"], [5, "Niv. 5"], [6, "Niv. 6"], [7, "Niv. 7"], [8, "Niv. 8"], [9, "Niv. 9"]];
  if (c.board.includes("smeech")) lv.splice(lv.length - 1, 0, ["quest", "Quête Smeech"]);
  if (c.board.length >= 9 || (c.flex || []).some((id) => E.unit(id).cost >= 7)) lv.push([10, "Niv. 10"]);
  return lv;
}
function boardFor(c, key) {
  if (key === "quest") { const q = E.smeechRoute(c, E.availability({ unlocked: c.board.filter((id) => id !== "smeech") })); return { units: q.units, temp: q.added, quest: q }; }
  if (key === "early") return { units: E.earlyBoard(c), temp: E.earlyBoard(c).filter((id) => !c.board.includes(id)) };
  if (key === 10) {
    const extra = (c.flex || []).find((id) => !c.board.includes(id));
    return { units: extra ? [...c.board, extra] : c.board, temp: [] };
  }
  return E.boardAtLevel(c, key);
}

function viewComp(id) {
  const c = E.comp(id);
  if (!c) return `<div class="empty">Composition introuvable.</div>`;
  const levels = levelsFor(c);
  const key = view.compLevel[id] ?? 8;
  const idx = levels.findIndex(([k]) => k === key);
  const b = boardFor(c, key);
  const prev = idx > 0 ? boardFor(c, levels[idx - 1][0]).units : [];
  const buy = b.units.filter((u) => !prev.includes(u));
  const sell = prev.filter((u) => !b.units.includes(u));
  const keep = b.units.filter((u) => prev.includes(u));
  const traits = E.activeTraits(b.units, (u) => (E.isStar3(c, u) ? 3 : 2));
  const unlocks = [...new Set([...c.board, ...(c.flex || [])])].map(E.unit).filter((u) => u.unlock);
  const pivots = E.pivots(c.id, { contested: G().contested }).slice(0, 3);
  const roleRow = (r) => `<div class="role">${U.portrait(r.u, { stars: r.star3 ? 3 : 0, showLock: true })}<div><div class="lbl">${esc(r.label)}</div><div class="who">${esc(E.unit(r.u).name)}</div>${r.alt ? `<div class="dim">Alt : ${r.alt.map(esc).join(", ")}</div>` : ""}</div><div class="items">${r.items.map((n) => U.itemIco(n, "lg")).join("")}</div></div>`;
  const tempHolders = (c.early || []).filter((e) => e.items?.length);
  return `<button class="back" data-act="back">‹ Retour</button>
  <div class="row"><div class="grow"><h2 style="font-size:24px">${esc(c.name)} <span class="badge tier-${c.tier}">${c.tier}</span></h2>
  <div class="muted">${esc(c.subtitle || "")} · ${esc(STYLES[c.style].label)} · ${esc(c.diff)}</div></div>
  <button class="fav ${store.favs.includes(c.id) ? "on" : ""}" data-act="fav" data-v="${c.id}" aria-label="Favori">★</button></div>
  <div class="spacer"></div>
  <div class="row"><button class="btn grow" data-act="use-comp" data-v="${c.id}">Jouer cette compo</button><button class="btn danger" data-act="go" data-v="#/pivot/${c.id}">Contesté</button></div>
  ${augPlanCard(c)}

  <div class="section-title">Plateau</div>
  <div class="lvl-tabs">${levels.map(([k, l]) => `<button class="${k === key ? "on" : ""}" data-act="clvl" data-id="${c.id}" data-v="${k}">${l}</button>`).join("")}</div>
  <div class="card"><div class="row" style="justify-content:flex-end;gap:6px;margin-bottom:4px">${key === "early" || b.given || (typeof key === "number" && key >= c.board.length) ? `<span class="badge good">Plateau : guide</span>` : `<span class="badge warn">Plateau : calculé</span>`}<span class="badge">Placement : calculé</span></div>${U.board(c, b.units, { temp: b.temp, level: key === "early" ? 4 : typeof key === "number" ? key : null })}
    <div class="spacer"></div>${U.traitsHtml(traits)}
    ${b.temp.length ? `<div class="note">Translucides : unités de transition (à remplacer).</div>` : ""}
    ${b.quest ? `<div class="note" style="color:var(--text)">${b.quest.ok ? `${b.quest.traits}/${b.quest.need} traits non uniques sans Smeech${b.quest.added[0] ? ` grâce à <b>${esc(E.unit(b.quest.added[0]).name)}</b>, à remplacer par Smeech une fois débloqué` : ""}. Calcul de l'appli, unités 2★.` : "Itinéraire à construire : joue la variante sans Smeech."}</div>` : ""}
    ${key !== "early" ? `<div class="spacer"></div>
      ${buy.length ? `<div class="action"><span class="tag buy">ACHÈTE</span><div class="units-inline">${buy.map((u) => U.unitInline(u)).join("")}</div></div>` : ""}
      ${keep.length ? `<div class="action"><span class="tag keep">GARDE</span><div class="units-inline">${keep.map((u) => U.unitInline(u)).join("")}</div></div>` : ""}
      ${sell.length ? `<div class="action"><span class="tag sell">VENDS</span><div class="units-inline">${sell.map((u) => U.unitInline(u)).join("")}</div></div>` : ""}` : ""}
  </div>
  <p class="note">Guide (${esc(db.compsSource.site)}) : ouverture, plateau final, objets, augments, plan. Calculé par l'appli : niveaux intermédiaires, quête Smeech, placement, achète/garde/vends, pivots.${c.summons?.length ? ` Invocations à placer en plus : ${c.summons.map(esc).join(", ")}.` : ""}</p>

  <div class="section-title">Objets idéaux (BIS)</div>
  <div class="card">${E.roles(c).map(roleRow).join("")}</div>
  ${c.itemPrio?.length ? `<div class="section-title">Priorité des objets</div><div class="card row wrap">${c.itemPrio.map((n, i) => `${i ? '<span class="dim">›</span>' : ""}${U.itemIco(n, "lg")}<span style="font-size:13px">${esc(E.item(n)?.fr || n)}</span>`).join("")}</div>` : ""}
  ${tempHolders.length ? `<div class="section-title">Porteurs temporaires</div><div class="card">${tempHolders.map((e) => `<div class="role">${U.portrait(e.u)}<div class="who">${esc(E.unit(e.u).name)}</div><div class="items">${e.items.map((n) => U.itemIco(n, "lg")).join("")}</div></div>`).join("")}</div>` : ""}

  ${c.augments?.length ? `<div class="section-title">Augments recommandés ${c.augPrio ? `<span class="dim">${esc(c.augPrio)}</span>` : ""}</div>
  <div class="card"><div class="chips">${c.augments.map((a) => { const au = db.augments.find((x) => x.name === a); return `<button class="chip sm row" data-act="go" data-v="#/aug/${au.id}" style="display:inline-flex;gap:6px;align-items:center">${au.icon ? `<img src="${au.icon}" alt="" style="width:22px;height:22px;border-radius:5px">` : ""}${esc(a)}</button>`; }).join("")}</div></div>` : ""}
  ${c.emblems?.length ? `<div class="section-title">Emblèmes utiles</div><div class="card">${c.emblems.map((e) => `<span class="badge gold">${esc(e)}</span>`).join(" ")}</div>` : ""}

  ${unlocks.length ? `<div class="section-title">Déblocages nécessaires</div><div class="card">${unlocks.map((u) => `<div class="action">${U.portrait(u.id, { size: "sm" })}<div><b>${esc(u.name)}</b>${u.unlock.level ? ` <span class="badge">niv. ${u.unlock.level}+</span>` : ""}<div style="font-size:14px">${esc(u.unlock.cond)}</div></div></div>`).join("")}</div>` : ""}

  <div class="section-title">Plan de jeu</div>
  <div class="card"><dl class="kv">
    ${c.tips.s2 ? `<dt>Stage 2</dt><dd>${esc(c.tips.s2)}</dd>` : ""}
    ${c.tips.s3 ? `<dt>Stage 3</dt><dd>${esc(c.tips.s3)}</dd>` : ""}
    ${c.tips.s4 ? `<dt>Stage 4+</dt><dd>${esc(c.tips.s4)}</dd>` : ""}
    ${c.tips.pos ? `<dt>Astuce</dt><dd>${esc(c.tips.pos)}</dd>` : ""}
  </dl></div>
  ${c.flex?.length ? `<div class="section-title">Unités flexibles / variantes</div><div class="card units-inline">${c.flex.map((u) => U.unitInline(u)).join("")}</div>` : ""}
  ${c.avoid?.length ? `<div class="section-title">À éviter si…</div><div class="card"><ul class="list-plain">${c.avoid.map((a) => `<li>${esc(a)}</li>`).join("")}</ul></div>` : ""}

  <div class="section-title">Pivots si contesté <button data-act="go" data-v="#/pivot/${c.id}">Tout voir</button></div>
  ${pivots.map((p) => pivotCard(p)).join("")}
  <p class="note">Source : ${esc(db.compsSource.site)} — données PBE.</p>`;
}

function questBlock(c, q) {
  if (!q.ok) return `<div class="section-title">Quête Smeech</div><div class="card"><b>Itinéraire à construire.</b> <span class="dim">Aucun plateau vérifié n'atteint 8 traits non uniques. Joue la variante sans Smeech (dernier emplacement : unité flexible).</span></div>`;
  const swap = q.added[0];
  return `<div class="section-title">Quête Smeech · ${q.traits}/${q.need} traits</div>
  <div class="card">${U.board(c, q.units, { temp: q.added })}${U.traitsHtml(E.activeTraits(q.units, () => 2).filter((t) => t.type !== "unique"))}
  <div class="spacer"></div><div style="font-size:14px">${swap ? `Niveau ${q.level} : ajoute <b>${esc(E.unit(swap).name)}</b> pour atteindre ${q.need} traits non uniques${q.removed.length ? ` (à la place de ${esc(E.unit(q.removed[0]).name)})` : ""}. Smeech apparaît ensuite en boutique : <b>remplace ${esc(E.unit(swap).name)} par Smeech</b>.` : `Le plateau sans Smeech active déjà ${q.traits} traits au niveau ${q.level} : Smeech se débloque en le jouant.`}</div>
  <div class="note">Calcul de l'appli : unités supposées 2★ (K/DA compte les étoiles). Condition PBE : 8 traits non uniques, niveau 9.</div></div>`;
}

function pivotCard(p) {
  const c = p.comp;
  const seen = new Set();
  const uniq = p.transfers.filter((t) => { const k = t.name + t.kind + t.to; if (seen.has(k)) return false; seen.add(k); return true; });
  const group = (kind) => uniq.filter((t) => t.kind === kind);
  const itemsRow = (kind, tag, label, cls) => {
    const list = group(kind);
    if (!list.length) return "";
    return `<div class="action"><span class="tag ${cls}">${tag}</span><div><div class="units-inline">${list.map((t) => `<span class="u-inline">${U.itemIco(t.name)}${t.to ? `→ ${esc(E.unit(t.to).name)}` : esc(t.name)}</span>`).join("")}</div><div class="dim">${label}</div></div></div>`;
  };
  return `<div class="card"><button class="row" style="width:100%;text-align:left" data-act="go" data-v="#/comp/${c.id}">
    <span class="duo row">${U.portrait(c.carry.u)}</span><span class="grow"><b style="font-size:16px">${esc(c.name)}</b> <span class="badge tier-${c.tier}">${c.tier}</span><div class="dim">${esc(STYLES[c.style].label)} · transition ${esc(p.difficulty)} · coût minimal ~${p.goldMin} or${p.estimated.units || p.estimated.items ? " · estimation" : ""}</div></span><span class="chev">›</span></button>
    ${p.kept.length ? `<div class="action"><span class="tag keep">GARDE</span><div class="units-inline">${p.kept.map((u) => U.unitInline(u)).join("")}</div></div>` : ""}
    ${p.toBuy.length ? `<div class="action"><span class="tag buy">ACHÈTE</span><div class="units-inline">${p.toBuy.map((u) => U.unitInline(u)).join("")}</div></div>` : ""}
    ${p.replaced.length ? `<div class="action"><span class="tag sell">REMPLACE</span><div class="units-inline">${p.replaced.map((u) => U.unitInline(u)).join("")}</div></div>` : ""}
    ${itemsRow("validé", "OBJETS ✓", "objets idéaux de la nouvelle compo", "equip")}
    ${itemsRow("temporaire", "TEMPORAIRE", "même famille d'objet : utile en attendant mieux", "plan")}
    ${itemsRow("aucune", "SANS USAGE", "pas de porteur pertinent dans cette compo", "sell")}
    ${p.unlocksLeft.length ? `<div class="action"><span class="tag locktag">🔒 RESTE</span><div class="units-inline">${p.unlocksLeft.map((u) => U.unitInline(u)).join("")}</div></div>` : ""}
    <button class="btn ghost full" style="margin-top:8px" data-act="use-comp" data-v="${c.id}">Passer sur ${esc(c.name)}</button>
  </div>`;
}

// ---------------------------------------------------------------- Vue : Coach
function viewCoach() {
  const tab = store.ui.coachTab || "roll";
  const tabs = [["roll", "Roll / Level"], ["transition", "Transition"], ["contest", "Contesté"]];
  const body = tab === "roll" ? coachRoll() : tab === "transition" ? coachTransition() : coachContest();
  return `${header("Coach en partie")}
  ${coachActionBar(tab)}
  <div class="seg">${tabs.map(([k, l]) => `<button class="${tab === k ? "on" : ""}" data-act="ui" data-f="coachTab" data-v="${k}">${l}</button>`).join("")}</div>
  ${body}
  <div class="spacer"></div><button class="btn ghost full" data-act="reset-game">Nouvelle partie (tout effacer)</button>`;
}

function rollStyle() {
  const g = G();
  return g.style || (g.compId ? E.comp(g.compId)?.style : null) || "fast8";
}
function rollDecision() {
  const g = G();
  if (!g.stage || !g.state) return null;
  const style = rollStyle();
  return E.rollLevel({ stage: g.stage, state: g.state, hp: g.hp, level: g.level, gold: g.gold, style, unlocked: g.unlocked, champs: g.champs, compId: g.compId && E.comp(g.compId)?.style === style ? g.compId : null });
}
// Carte compacte en haut du Coach : action immédiate, raison, alternative
function coachActionBar(tab) {
  const g = G();
  if (tab === "contest") return "";
  let d = null, head = "", alt = "";
  if (tab === "roll") d = rollDecision();
  else if (g.state) {
    const r = E.transition({ ...inputFromGame(), stage: g.stage || "3-2", compId: g.compId });
    d = r?.decision;
    head = r ? `${esc(r.comp.name)} · ` : "";
    const other = r?.ranked.find((x) => x.comp.id !== r.comp.id);
    if (other) alt = `Autre direction : ${esc(other.comp.name)}`;
  }
  if (!d) return `<div class="action-bar muted-bar" id="action-bar"><span class="ab-why">${tab === "roll" ? "Touche le stage puis ta situation : la décision s'affiche ici." : "Touche le stage et ta situation (gagne / stable / perds) : le conseil s'affiche ici."}</span></div>`;
  const reason = d.why[0] || "";
  alt = d.condition ? d.condition : alt;
  return `<div class="action-bar dec-${d.action.replace(/ /g, "_")}" id="action-bar" role="status" aria-live="polite"><div class="ab-row"><span class="ab-act">${esc(d.action)}</span>${d.keep != null && (g.gold == null || g.gold >= d.keep) ? `<span class="ab-keep">garde ${d.keep} or</span>` : ""}</div>
    <div class="ab-why">${head}${esc(reason)}</div>${alt ? `<div class="ab-alt-txt">${esc(alt)}</div>` : ""}</div>`;
}

const STATE_LABEL = { win: "Je gagne", stable: "Stable", lose: "Je perds" };
function situationPickers({ withState = true } = {}) {
  const g = G();
  return `<div class="section-title">Stage</div>${chips("stage", STAGES)}
  ${withState ? `<div class="section-title">Situation</div><div class="state-btns">${["win", "stable", "lose"].map((s) => `<button class="${s} ${g.state === s ? "on" : ""}" data-act="set" data-f="state" data-v="${s}">${STATE_LABEL[s]}</button>`).join("")}</div>` : ""}`;
}
function optionalPickers() {
  return `<div class="section-title">PV <span class="dim">facultatif</span></div>${chips("hp", [100, 80, 60, 50, 40, 30, 20, 10], (v) => v)}
  <div class="section-title">Niveau <span class="dim">facultatif</span></div>${chips("level", [3, 4, 5, 6, 7, 8, 9, 10])}
  <div class="section-title">Or <span class="dim">facultatif</span></div>${chips("gold", [0, 10, 20, 30, 40, 50, 60, 70, 80, 100], (v) => v + " or", "gold")}`;
}

function decisionCard(d) {
  const look = d.look?.length ? `<div class="action" style="text-align:left;border:0;padding-bottom:0"><span class="tag buy">CHERCHE</span><div class="units-inline">${d.look.map((l) => U.unitInline(l.id, ` <span class="dim">${starsTxt(l.target)}</span>`)).join("")}</div></div>` : "";
  // L'action elle-même est dans la carte collée en haut ; ici, le détail.
  return `<div class="decision ${d.action.replace(/ /g, "_")}"><div class="section-title" style="margin:0 0 4px">Pourquoi ${esc(d.action)}</div>
    ${d.keep != null && (G().gold == null || G().gold >= d.keep) ? `<div class="keep">Garde au moins <b style="color:var(--gold)">${d.keep} or</b>${d.interest != null ? ` · intérêt actuel +${d.interest}` : ""}</div>` : d.interest != null ? `<div class="keep">Intérêt actuel +${d.interest}</div>` : ""}
    <ul>${d.why.map((w) => `<li>${esc(w)}</li>`).join("")}</ul>
    ${d.condition ? `<div class="cond-line">⚠️ ${esc(d.condition)}</div>` : ""}${look}</div>`;
}

function coachRoll() {
  const g = G();
  const style = rollStyle();
  const styleChips = Object.entries(STYLES).map(([k, s]) => `<button class="chip sm ${style === k ? "on" : ""}" data-act="set" data-f="style" data-v="${k}">${esc(s.label)}</button>`).join("");
  const d = rollDecision();
  return `${situationPickers()}
  <div class="spacer"></div>
  ${d ? decisionCard(d) : `<div class="card empty">Choisis le stage et ta situation.</div>`}
  <div class="section-title">Stratégie ${g.compId ? `<span class="dim">compo : ${esc(E.comp(g.compId)?.name)}</span>` : ""}</div><div class="chips">${styleChips}</div>
  ${optionalPickers()}
  <p class="note">Règles de rythme générales (niveaux standards, intérêts par tranche de 10 or). Ce ne sont pas des statistiques du Set 19.</p>`;
}

function champPicker() {
  const owned = new Map(G().champs.map((c) => [c.id, c.stars]));
  const groups = [1, 2, 3, 4, 5, 7].map((cost) => {
    const list = db.champions.filter((c) => c.cost === cost);
    return `<div class="cost-group"><div class="hd">${cost} OR</div><div class="pick-grid">${list.map((c) => `<button class="pick ${owned.has(c.id) ? "on" : ""}" data-act="champ" data-v="${c.id}">${U.portrait(c.id, { stars: owned.get(c.id) || 0, showLock: true })}<span>${esc(c.name.replace(/ \(.*\)/, ""))}</span></button>`).join("")}</div></div>`;
  }).join("");
  return `<details class="collapse" ${store.ui.openChamps ? "open" : ""} data-key="openChamps"><summary><div class="section-title">Mes champions <span class="dim">${owned.size ? owned.size + " choisis" : "facultatif"}</span></div></summary><div class="card"><div class="note" style="margin:0 0 10px">1 toucher = 1★ · encore = 2★ · 3★ · retirer</div>${groups}</div></details>`;
}
function augPicker() {
  const g = G();
  const q = view.coachAugQuery || "";
  const mine = g.augments;
  const list = (q ? E.searchAugments(q) : db.augments.filter((a) => a.kind === "héros" || (a.kind === "trait" && a.trait))).filter((a) => !mine.includes(a.name)).slice(0, 16);
  return `<details class="collapse" ${store.ui.openAug ? "open" : ""} data-key="openAug"><summary><div class="section-title">Mes augments <span class="dim">${mine.length ? `${mine.length}/3 · ${esc(mine.join(" + "))}` : "facultatif"}</span></div></summary>
  ${mine.length ? `<div class="chips" style="margin-bottom:8px">${mine.map((n) => `<button class="chip sm on" data-act="aug" data-v="${esc(n)}" aria-label="Retirer ${esc(n)}">✓ ${esc(n)} ✕</button>`).join("")}</div>` : ""}
  <input class="search" type="search" placeholder="Nom, trait (Jazz…), héros (Sett…) ou mot-clé" value="${esc(q)}" data-input="coachAugQuery" autocomplete="off">
  <div class="chips" style="margin-top:8px">${list.map((a) => `<button class="chip sm" data-act="aug" data-v="${esc(a.name)}" ${mine.length >= 3 ? "disabled" : ""}>${esc(a.name)}${a.trait || a.hero ? ` <span class="dim">· ${esc(a.hero ? E.unit(a.hero)?.name : a.trait)}</span>` : ""}</button>`).join("") || `<span class="dim">Aucun augment.</span>`}</div>
  <div class="note">${mine.length >= 3 ? "3 augments choisis : retires-en un pour en changer." : q ? "Touche un augment pour l'ajouter (jusqu'à 3, dans l'ordre où tu les prends)." : `Sans recherche : augments de trait et de héros. Tape un nom pour les ${db.augments.length} augments.`}</div></details>`;
}
// Ce que tes augments changent pour une compo (trait, emblème, unités et objets donnés)
function augPlanCard(c, names = G().augments) {
  const plan = names.length ? E.augmentPlan(c, names) : [];
  if (!plan.length) return "";
  return `<div class="section-title">Avec tes augments</div><div class="card">${plan.map((x) => `<div class="action"><span class="tag ${x.fit > 0 ? "buy" : x.fit < 0 ? "sell" : "plan"}">${x.fit > 0 ? "SERT" : x.fit < 0 ? "PEU UTILE" : "NEUTRE"}</span><div class="grow"><b>${esc(x.aug)}</b>${x.lines.map((l) => `<div style="font-size:13px">${esc(l)}</div>`).join("")}</div></div>`).join("")}<div class="note">Calcul de l'appli d'après le texte PBE des augments.</div></div>`;
}
function contestPicker() {
  const g = G();
  return `<details class="collapse" ${store.ui.openContest ? "open" : ""} data-key="openContest"><summary><div class="section-title">Compos contestées <span class="dim">${g.contested.length || "aucune"}</span></div></summary>
  <div class="chips">${db.comps.map((c) => `<button class="chip sm ${g.contested.includes(c.id) ? "on" : ""}" data-act="contest" data-v="${c.id}">${esc(c.name)}</button>`).join("")}</div></details>`;
}

function coachTransition() {
  const g = G();
  const r = E.transition({ ...inputFromGame(), stage: g.stage || "3-2", compId: g.compId });
  let out = `${situationPickers()}${champPicker()}<div class="section-title">Mes objets</div>${componentPicker()}${augPicker()}${contestPicker()}
  <details class="collapse" ${store.ui.openOpt ? "open" : ""} data-key="openOpt"><summary><div class="section-title">PV, niveau, or <span class="dim">${[g.hp != null ? g.hp + " PV" : "", g.level ? "niv. " + g.level : "", g.gold != null ? g.gold + " or" : ""].filter(Boolean).join(" · ") || "facultatif"}</span></div></summary>${optionalPickers()}</details>`;
  if (!r) return out;
  const c = r.comp;
  const others = r.ranked.filter((x) => x.comp.id !== c.id).slice(0, 2);
  const crafted = r.craft.plan;
  out += `<div class="section-title">Ta direction</div>
  ${compCard(c, { reasons: r.ranked.find((x) => x.comp.id === c.id)?.reasons })}
  ${augPlanCard(c)}
  ${others.length ? `<div class="chips" style="margin-top:8px"><span class="dim" style="align-self:center">Autres options :</span>${others.map((o) => `<button class="chip sm" data-act="pick" data-v="${o.comp.id}">${esc(o.comp.name)}</button>`).join("")}${g.compId ? `<button class="chip sm" data-act="pick" data-v="">Auto</button>` : ""}</div>` : ""}
  <div class="spacer"></div>
  <div class="card">
    ${r.buy.length ? `<div class="action"><span class="tag buy">ACHÈTE</span><div class="units-inline">${r.buy.map((u) => U.unitInline(u)).join("")}</div></div>` : ""}
    ${r.keep.length ? `<div class="action"><span class="tag keep">GARDE</span><div class="units-inline">${r.keep.map((u) => U.unitInline(u)).join("")}</div></div>` : ""}
    ${r.holdTemp.length ? `<div class="action"><span class="tag plan">EN ATTENDANT</span><div><div class="units-inline">${r.holdTemp.map((u) => U.unitInline(u)).join("")}</div><div class="dim">garde-les jusqu'à leur remplacement</div></div></div>` : ""}
    ${r.prepare.length ? `<div class="action"><span class="tag locktag">À PRÉPARER</span><div style="display:flex;flex-direction:column;gap:6px">${r.prepare.map((p) => `<div>${U.unitInline(p.id)}<div class="dim">${esc(p.cond)}${p.level ? ` (niv. ${p.level}+)` : ""}${p.holder ? ` · en attendant : <b>${esc(E.unit(p.holder).name)}</b>${p.role ? " porte ses objets" : ""}` : ""}</div></div>`).join("")}</div></div>` : ""}
    ${r.upgrade.length ? `<div class="action"><span class="tag plan">AMÉLIORE</span><div class="units-inline">${r.upgrade.map((u) => U.unitInline(u, ` <span class="dim">→ ${starsTxt(E.isStar3(c, u) ? 3 : 2)}</span>`)).join("")}</div></div>` : ""}
    ${r.sell.length ? `<div class="action"><span class="tag sell">VENDS</span><div><div class="units-inline">${r.sell.map((u) => U.unitInline(u)).join("")}</div><div class="dim">après les avoir remplacés</div></div></div>` : ""}
    ${crafted.length ? `<div class="action"><span class="tag equip">ÉQUIPE</span><div class="units-inline" style="flex-direction:column;align-items:flex-start">${crafted.map((p) => `<span class="u-inline">${U.itemIco(p.name)} ${esc(p.name)} → ${esc(E.unit(p.on).name)}${p.for ? ` <span class="dim">(pour ${esc(E.unit(p.for).name)})</span>` : ""}${p.from === "craft" ? ` <span class="dim">(${p.recipe.map((x) => esc(E.item(x)?.fr || x)).join(" + ")})</span>` : ""}</span>`).join("")}</div></div>` : ""}
    ${r.craft.leftover.length || r.craft.extraItems.length ? `<div class="action"><span class="tag plan">RESTE</span><div class="dim">${[...r.craft.leftover.map((x) => E.item(x)?.fr || x), ...r.craft.extraItems].map(esc).join(", ")} : sur un porteur temporaire ou garde pour plus tard</div></div>` : ""}
  </div>
  <div class="spacer"></div>
  ${g.state ? decisionCard(r.decision) : `<div class="card dim">Indique « Je gagne / Stable / Je perds » pour savoir s'il faut roll ou monter.</div>`}
  ${r.uncertain.length ? `<p class="note">Déblocage incertain (sources contradictoires) : ${r.uncertain.map((u) => esc(E.unit(u).name)).join(", ")}. Vérifie en jeu ; coche-le dans Unlock s'il était verrouillé puis obtenu.</p>` : ""}
  ${r.quest ? questBlock(c, r.quest) : ""}
  <div class="section-title">Vise ce plateau final</div>
  <div class="card">${U.board(c, c.board)}${U.traitsHtml(E.activeTraits(c.board, (u) => (E.isStar3(c, u) ? 3 : 2)))}</div>`;
  return out;
}

function coachContest() {
  const g = G();
  const fromId = view.pivotFrom || g.compId;
  const from = fromId ? E.comp(fromId) : null;
  const list = `<div class="section-title">Ma compo contestée</div><div class="chips">${db.comps.map((c) => `<button class="chip sm ${fromId === c.id ? "on" : ""}" data-act="pivfrom" data-v="${c.id}" aria-pressed="${fromId === c.id}">${esc(c.name)}</button>`).join("")}</div>`;
  if (!from) return `${list}<div class="spacer"></div><div class="card empty">Choisis la compo que tu jouais.</div>`;
  const piv = E.pivots(from.id, inputFromGame()).slice(0, 4);
  const est = piv[0]?.estimated || {};
  const notes = [est.units ? "unités : plateau théorique de la compo (saisis tes champions dans Transition)" : "unités : tes champions", est.items ? "objets : objets idéaux de la compo (estimation, saisis tes objets)" : "objets : ceux que tu as saisis"];
  return `${list}<div class="section-title">Pivots depuis ${esc(from.name)}</div><p class="note" style="margin-top:0">${est.units || est.items ? "⚠️ Estimation · " : ""}${notes.join(" · ")}. Coût minimal = une copie de chaque unité manquante au niveau ${piv[0]?.level ?? "—"}.</p>${piv.map(pivotCard).join("")}`;
}

// ---------------------------------------------------------------- Vue : déblocages
function viewUnlocks() {
  const f = store.ui.unlockFilter || "all";
  const done = new Set(G().unlocked);
  let list = db.champions.filter((c) => c.unlock);
  if (f === "todo") list = list.filter((c) => !done.has(c.id));
  else if (f !== "all") list = list.filter((c) => String(c.cost) === f);
  const compsOf = (id) => db.comps.filter((c) => c.board.includes(id) || (c.flex || []).includes(id));
  const filters = [["all", "Tous"], ["todo", "Restants"], ["1", "1"], ["2", "2"], ["3", "3"], ["4", "4"], ["5", "5"], ["7", "7"]];
  const nOfficial = db.champions.filter((c) => c.unlock && c.unlock.status !== "contesté").length;
  const nContested = db.champions.filter((c) => c.unlock?.status === "contesté").length;
  return `${header(`${nOfficial} à débloquer${nContested ? ` + ${nContested} contestés` : ""} · ${done.size} faits`)}
  <div class="chips">${filters.map(([k, l]) => `<button class="chip sm ${f === k ? "on" : ""}" data-act="ui" data-f="unlockFilter" data-v="${k}">${/\d/.test(l) ? l + " or" : l}</button>`).join("")}</div>
  <div class="spacer"></div>
  ${list.sort((a, b) => a.cost - b.cost || a.name.localeCompare(b.name)).map((c) => `<div class="card unlock ${done.has(c.id) ? "done" : ""}">
    ${U.portrait(c.id, { size: "lg" })}
    <div class="grow"><div class="row" style="gap:6px;flex-wrap:wrap"><b style="font-size:16px">${esc(c.name)}</b><span class="badge gold">${c.cost} or</span>${c.unlock.level ? `<span class="badge">niv. ${c.unlock.level}+</span>` : ""}${c.unlock.status === "contesté" ? `<span class="badge warn">contesté · dispo par défaut</span>` : ""}</div>
    <div class="dim">${c.traits.map(esc).join(" · ")}</div>
    <div class="cond">${esc(c.unlock.cond)}</div>
    <div class="tip">💡 ${esc(c.unlock.tip)}</div>
    ${c.unlock.alt ? `<div class="tip">↔ Autre version : ${esc(c.unlock.alt)}</div>` : ""}
    <div class="tip src">Source : ${esc(c.unlock.source || "—")}</div>
    ${compsOf(c.id).length ? `<div class="chips" style="margin-top:6px">${compsOf(c.id).map((k) => `<button class="chip sm" data-act="go" data-v="#/comp/${k.id}">${esc(k.name)}</button>`).join("")}</div>` : ""}</div>
    <button class="check ${done.has(c.id) ? "on" : ""}" data-act="unlock" data-v="${c.id}" aria-label="Débloqué">✓</button>
  </div>`).join("")}
  <p class="note">${esc(db.meta.lockedCount?.note || "")} Les cases se vident avec « Nouvelle partie ».</p>`;
}

// ---------------------------------------------------------------- Vue : Plus
function viewPlus() {
  const tab = store.ui.plusTab || "aug";
  const tabs = [["aug", "Augments"], ["diamond", "Diamond"], ["data", "Données"]];
  const body = tab === "aug" ? plusAugments() : tab === "diamond" ? plusDiamond() : plusData();
  return `${header()}<div class="seg">${tabs.map(([k, l]) => `<button class="${tab === k ? "on" : ""}" data-act="ui" data-f="plusTab" data-v="${k}">${l}</button>`).join("")}</div>${body}`;
}

function augKind(a) {
  return { "éco": "econ", "objets": "items", "combat": "combat", "trait": "trait", "héros": "hero", "augment": "econ" }[a.kind] || "combat";
}
function compareCard() {
  const names = store.ui.augCompare || [];
  if (!names.length) return `<div class="card dim">Comparer tes 3 choix : touche « ⊕ » sur les augments proposés en jeu.</div>`;
  const g = G();
  const cmp = E.compareAugments(names, { ...inputFromGame(), compId: g.compId });
  return `<div class="card"><div class="row" style="justify-content:space-between"><b>Comparer ${names.length}/3</b><button class="link-btn" data-act="cmp-clear">Vider</button></div>
  <div class="dim" style="margin:2px 0 8px">${cmp.target ? `${cmp.auto ? "Comparé à ta meilleure compo jouable" : "Pour ta compo"} : <b>${esc(cmp.target.name)}</b>${cmp.auto ? " (choisis-en une avec « Jouer cette compo »)" : ""}` : ""}</div>
  ${cmp.rows.map((r) => `<div class="action"><span class="tag ${cmp.pick === r.name ? "buy" : "plan"}">${cmp.pick === r.name ? "PRENDS" : r.known ? "OPTION" : "INCONNU"}</span><div class="grow"><b>${esc(r.name)}</b>
    ${r.pros.length ? `<div style="font-size:13px;color:var(--good)">+ ${r.pros.map(esc).join(" · ")}</div>` : ""}
    ${r.cons.length ? `<div style="font-size:13px;color:var(--warn)">− ${r.cons.map(esc).join(" · ")}</div>` : ""}</div><button class="link-btn" data-act="cmp" data-v="${esc(r.name)}" aria-label="Retirer ${esc(r.name)}">✕</button></div>`).join("")}
  ${!cmp.pick && names.length > 1 ? `<div class="note">Pas de différence nette : prends celui qui sert le plus tes objets actuels.</div>` : ""}</div>`;
}
function plusAugments() {
  const f = store.ui.augFilter || "all";
  const filters = [["all", "Tous"], ["trait", "Trait"], ["hero", "Héros"], ["econ", "Éco"], ["items", "Objets"], ["combat", "Combat"]];
  const list = E.searchAugments(view.augQuery, db.augments.filter((a) => f === "all" || augKind(a) === f));
  return `<div class="spacer"></div><input class="search" type="search" placeholder="Nom anglais ou français, trait, héros" value="${esc(view.augQuery)}" data-input="augQuery" autocomplete="off">
  <div class="spacer"></div><div class="chips">${filters.map(([k, l]) => `<button class="chip sm ${f === k ? "on" : ""}" data-act="ui" data-f="augFilter" data-v="${k}">${l}</button>`).join("")}</div>
  <div class="section-title">Comparer mes choix</div>${compareCard()}
  <div class="section-title">Catalogue</div><div id="aug-list">${list.map((a) => { const inCmp = (store.ui.augCompare || []).includes(a.name); return `<div class="aug-row"><button class="comp-card" data-act="go" data-v="#/aug/${a.id}">${a.icon ? `<img class="aug-ico" src="${a.icon}" alt="" loading="lazy">` : `<span class="aug-ico ph">S19</span>`}<span class="grow"><h3 style="font-size:15px">${esc(a.name)}${augTag(a)}</h3><div class="meta">${esc((a.desc || a.note || "").slice(0, 90))}${(a.desc || "").length > 90 ? "…" : ""}</div></span><span class="chev">›</span></button><button class="cmp-btn ${inCmp ? "on" : ""}" data-act="cmp" data-v="${esc(a.name)}" aria-label="${inCmp ? "Retirer de" : "Ajouter à"} la comparaison : ${esc(a.name)}">${inCmp ? "✓" : "⊕"}</button></div>`; }).join("") || `<div class="empty">Aucun augment.</div>`}</div>
  <p class="note">${list.length} sur ${db.augments.length} augments du Set 19 (PBE). Textes du jeu en anglais (tftraits.com, blitz.gg, CommunityDragon) ; valeurs à vérifier au patch 19.1.</p>`;
}
function augTag(a) {
  const t = a.hero ? `Héros · ${E.unit(a.hero)?.name || a.hero}` : a.trait ? a.trait : "";
  return t ? ` <span class="badge">${esc(t)}</span>` : "";
}

function viewAug(id) {
  const a = db.augments.find((x) => x.id === id);
  if (!a) return `<div class="empty">Augment introuvable.</div>`;
  const info = E.augmentInfo(a.name);
  const selected = G().augments.includes(a.name);
  return `<button class="back" data-act="back">‹ Retour</button>
  <div class="row">${a.icon ? `<img class="aug-ico" style="width:56px;height:56px" src="${a.icon}" alt="">` : `<span class="aug-ico ph" style="width:56px;height:56px">S19</span>`}<div class="grow"><h2>${esc(a.name)}</h2>${a.fr && a.fr !== a.name ? `<div class="dim">${esc(a.fr)}</div>` : ""}${a.tierFr ? `<span class="badge">${esc(a.tierFr)}</span> ` : ""}${a.rounds?.length ? `<span class="badge">${esc(a.rounds.join(" · "))}</span> ` : ""}${augTag(a)}${a.set19 ? `<span class="badge warn">Set 19 · effet non vérifié</span>` : ""}</div></div>
  <div class="spacer"></div>
  <div class="row"><button class="btn grow ${selected ? "ghost" : ""}" data-act="aug" data-v="${esc(a.name)}" ${!selected && G().augments.length >= 3 ? "disabled" : ""}>${selected ? "✓ Je l'ai pris (retirer)" : "Je l'ai pris"}</button><button class="btn ghost" data-act="cmp" data-v="${esc(a.name)}">${(store.ui.augCompare || []).includes(a.name) ? "✓ Comparé" : "⊕ Comparer"}</button></div>
  <div class="section-title">Effet</div><div class="card">${a.desc ? `<div>${esc(a.desc)}</div><div class="note">Texte du jeu (anglais), ${a.confidence === "texte PBE" ? "client PBE du Set 19" : "valeurs du client actuel"}.</div>${a.pbe && a.pbe !== a.desc ? `<div class="note">Texte PBE : ${esc(a.pbe)}</div>` : ""}` : `<div class="muted">${esc(a.note || "Effet non disponible.")}</div>`}</div>
  <div class="section-title">Ce qu'il fait <span class="badge ${a.confidence === "inconnu" ? "warn" : "good"}">${esc(a.confidence || "inconnu")}</span></div><div class="card"><dl class="kv">
    <dt>Type</dt><dd>${esc(a.kind || "—")}</dd>
    <dt>Gains</dt><dd>${a.gains?.length ? `<ul class="list-plain">${a.gains.map((x) => `<li>${esc(x.type)} : ${esc(x.value || "")}${x.when ? ` <span class="dim">(${esc(x.when)})</span>` : ""}</li>`).join("")}</ul>` : "aucun gain direct"}</dd>
    ${a.transforms ? `<dt>Transforme</dt><dd>${esc(a.transforms)}</dd>` : ""}
    ${a.conditions ? `<dt>Condition</dt><dd>${esc(a.conditions)}</dd>` : ""}</dl></div>
  <div class="section-title">Impact</div><div class="card"><dl class="kv"><dt>Économie</dt><dd>${esc(info.econText)}</dd><dt>Transitions</dt><dd>${esc(info.transition)}</dd></dl></div>
  <div class="section-title">Intéressant quand…</div><div class="card"><ul class="list-plain">${info.when.map((w) => `<li>${esc(w)}</li>`).join("")}</ul></div>
  <div class="section-title">Compos compatibles</div>
  ${info.good.slice(0, 5).map((x) => compCard(x.comp, { reasons: [x.listed ? "Recommandé par le guide" : "Compatible", ...(info.aug.trait ? [info.aug.trait] : []), ...(info.aug.hero ? [E.unit(info.aug.hero)?.name] : [])] })).join("") || `<div class="card dim">Aucune compo intégrée ne le met en valeur.${info.traitPool.length ? ` Unités ${esc(info.aug.trait)} : ${info.traitPool.map((id) => esc(E.unit(id).name)).join(", ")}.` : ""}${info.aug.hero ? ` Aucune compo intégrée ne joue ${esc(E.unit(info.aug.hero)?.name)}.` : ""}</div>`}
  ${info.bad.length ? `<div class="section-title">Compos à éviter</div><div class="card"><div class="chips">${info.bad.slice(0, 8).map((x) => `<button class="chip sm" data-act="go" data-v="#/comp/${x.comp.id}">${esc(x.comp.name)}</button>`).join("")}</div><div class="note">${info.aug.hero ? `Ne jouent pas ${esc(E.unit(info.aug.hero)?.name)}.` : info.aug.trait ? `Pas assez d'unités ${esc(info.aug.trait)}.` : "N'utilisent pas ce que l'augment donne."}</div></div>` : ""}`;
}

const TIERS = ["Iron", "Bronze", "Silver", "Gold", "Platinum", "Emerald", "Diamond", "Master"];
const DIVS = ["IV", "III", "II", "I"];
function ladderValue(r) {
  const t = TIERS.indexOf(r.tier);
  if (t >= TIERS.indexOf("Master")) return 2400 + (Number(r.lp) || 0);
  return t * 400 + DIVS.indexOf(r.division) * 100 + Math.min(100, Number(r.lp) || 0);
}
function plusDiamond() {
  const r = store.rank;
  const h = store.history;
  const n = h.length;
  const avg = n ? (h.reduce((s, g) => s + g.place, 0) / n).toFixed(2) : "—";
  const top4 = n ? Math.round((h.filter((g) => g.place <= 4).length / n) * 100) + " %" : "—";
  const wins = n ? Math.round((h.filter((g) => g.place === 1).length / n) * 100) + " %" : "—";
  const target = TIERS.indexOf("Diamond") * 400;
  const cur = ladderValue(r);
  const pct = Math.max(0, Math.min(100, Math.round((cur / target) * 100)));
  const byComp = {};
  for (const g of h) { const k = g.comp || "—"; (byComp[k] ||= []).push(g.place); }
  const pending = view.newPlace;
  const favs = store.favs.map((id) => E.comp(id)).filter(Boolean);
  return `<div class="section-title">Progression vers Diamond</div>
  <div class="card"><div class="row"><select data-rank="tier">${TIERS.map((t) => `<option ${r.tier === t ? "selected" : ""}>${t}</option>`).join("")}</select>
  <select data-rank="division">${DIVS.map((d) => `<option ${r.division === d ? "selected" : ""}>${d}</option>`).join("")}</select>
  <input type="number" inputmode="numeric" min="0" max="100" value="${esc(r.lp)}" data-rank="lp" style="width:80px"> <span class="dim">LP</span></div>
  <div class="spacer"></div><div class="progress"><div style="width:${pct}%"></div></div>
  <div class="note">${cur >= target ? "Diamond atteint 🎉" : `Encore ~${target - cur} LP jusqu'à Diamond IV (100 LP par division).`}</div></div>
  <div class="stats" style="margin-top:10px"><div class="stat"><div class="v">${avg}</div><div class="k">Place moy.</div></div><div class="stat"><div class="v">${top4}</div><div class="k">Top 4</div></div><div class="stat"><div class="v">${wins}</div><div class="k">Victoires</div></div></div>
  <div class="section-title">Ajouter une partie</div>
  <div class="card"><div class="place-btns">${[1, 2, 3, 4, 5, 6, 7, 8].map((p) => `<button class="${p <= 4 ? "top4" : ""} ${pending === p ? "on" : ""}" data-act="place" data-v="${p}">${p}</button>`).join("")}</div>
  <div class="spacer"></div><div class="row"><select data-new="comp" class="grow"><option value="">Compo jouée (facultatif)</option>${db.comps.map((c) => `<option value="${c.id}" ${view.newComp === c.id ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select>
  <input type="number" inputmode="numeric" placeholder="±LP" data-new="lp" value="${esc(view.newLp ?? "")}" style="width:80px"></div>
  <div class="spacer"></div><button class="btn full" data-act="add-entry" ${pending ? "" : "disabled style='opacity:.5'"}>Enregistrer</button></div>
  ${Object.keys(byComp).length ? `<div class="section-title">Par composition</div><div class="card"><dl class="kv">${Object.entries(byComp).map(([k, ps]) => `<dt>${esc(E.comp(k)?.name || "Sans compo")}</dt><dd>${ps.length} partie(s) · moy. ${(ps.reduce((a, b) => a + b, 0) / ps.length).toFixed(1)} · top 4 ${Math.round((ps.filter((p) => p <= 4).length / ps.length) * 100)} %</dd>`).join("")}</dl></div>` : ""}
  ${n ? `<div class="section-title">Historique</div><div class="card">${h.slice(0, 30).map((g) => `<div class="action"><span class="tag ${g.place <= 4 ? "buy" : "sell"}">#${g.place}</span><div class="grow">${esc(E.comp(g.comp)?.name || "—")}${g.lp ? ` <span class="dim">${g.lp > 0 ? "+" : ""}${g.lp} LP</span>` : ""}<div class="dim">${new Date(g.ts).toLocaleDateString("fr-FR")}</div></div><button class="dim" data-act="del-entry" data-v="${g.ts}">✕</button></div>`).join("")}</div>` : ""}
  <div class="section-title">Compos favorites</div>${favs.map((c) => compCard(c)).join("") || `<div class="card dim">Ajoute des favoris avec ★ dans une fiche de compo.</div>`}`;
}

function measureBlock() {
  let list = [];
  try { list = JSON.parse(localStorage.getItem(MEASURE_KEY) || "[]"); } catch { /* */ }
  const groups = {};
  for (const m of list) (groups[m.kind] ||= []).push(m.ms);
  const q = (arr, p) => { const s = [...arr].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.ceil(p * s.length) - 1)]; };
  const label = { ptool: "toucher un raccourci → conseil", pcraft: "toucher un composant → conseil", pstage: "changer de stage → conseil" };
  return `<div class="row" style="justify-content:space-between"><span>Chronomètre intégré</span><button class="chip sm ${store.ui.measure ? "on" : ""}" data-act="measure">${store.ui.measure ? "activé" : "désactivé"}</button></div>
  <div class="note">Activé, l'appli note le temps entre l'ouverture (à froid) ou un toucher, et l'affichage du conseil. Rien ne quitte le téléphone.</div>
  ${Object.keys(groups).length ? `<dl class="kv" style="margin-top:8px">${Object.entries(groups).map(([k, arr]) => `<dt>${esc(label[k] || k)}</dt><dd>${arr.length} mesures · médiane ${q(arr, 0.5)} ms · 95 % ≤ ${q(arr, 0.95)} ms</dd>`).join("")}</dl><button class="link-btn" data-act="measure-clear">Effacer les mesures</button>` : ""}`;
}
function plusData() {
  const m = db.meta;
  return `<div class="section-title">Version des données</div>
  <div class="card"><dl class="kv"><dt>Set</dt><dd>${esc(m.set)}</dd><dt>Statut</dt><dd><span class="badge warn">${esc(m.dataStatus)}</span></dd><dt>Version</dt><dd>${esc(m.dataVersion)}</dd><dt>Patch</dt><dd>${esc(m.patch)}</dd><dt>Mise à jour</dt><dd>${esc(m.updated)}</dd>
  <dt>Source</dt><dd>${{ network: "réseau (à jour)", cache: "cache hors ligne", snapshot: "dernière version validée (secours)" }[dataState.source]}</dd>
  <dt>Hors ligne</dt><dd>${dataState.offlineReady ? '<span class="badge good">prêt ✓</span>' : '<span class="badge warn">pas encore prêt</span>'}</dd></dl>
  ${m.launchCheck ? `<div class="note">Vérification live : ${esc(m.launchCheck.status)} (${esc(m.launchCheck.when)}).</div>` : ""}
  <div class="spacer"></div><button class="btn full" data-act="update-data">Vérifier les mises à jour des données</button></div>
  <div class="section-title">Mesure en partie</div><div class="card">${measureBlock()}</div>
  <div class="section-title">À savoir</div><div class="card"><ul class="list-plain">${m.notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul></div>
  <div class="section-title">Sources</div><div class="card"><ul class="list-plain">${m.sources.map((s) => `<li><a href="${esc(s.url)}" style="color:var(--violet)">${esc(s.name)}</a> <span class="dim">${esc(s.date)}</span></li>`).join("")}</ul></div>
  <div class="section-title">Installer sur le téléphone</div><div class="card"><ul class="list-plain"><li><b>iPhone</b> : Safari › Partager › « Sur l'écran d'accueil ».</li><li><b>Android</b> : Chrome › ⋮ › « Installer l'application ».</li><li>Ouvre-la une fois en ligne : ensuite elle marche sans Internet.</li></ul></div>
  <p class="note">Assistant manuel : il ne lit aucune donnée du jeu et n'automatise aucune action. TFT Quick Coach n'est pas approuvé par Riot Games. Icônes et noms © Riot Games.</p>`;
}

// ---------------------------------------------------------------- Mode « En partie »
const play = makePlay({
  E: () => E, U: () => U, db: () => db, G, store, view, save,
  inputFromGame, decisionCard, pivotCard, augPlanCard, toast: (m) => toast(m),
  rerender: () => rerender(),
  setCompLevel: (id, lvl) => { view.compLevel[id] = lvl; },
  // Statut des données sur l'écran En partie (seulement s'il n'est pas « à jour »)
  offlineBadge: () => (dataState.source === "network" && navigator.onLine ? "" : `${dataBadge()} `),
});
// Écran Partie par défaut : le guide étape par étape ; l'ancien écran reste dans « Outils »
const guide = makeGuide({
  E: () => E, U: () => U, db: () => db, G, store, view, save, play,
  inputFromGame, toast: (m) => toast(m), rerender: () => rerender(),
});

// Mesure du temps de conseil (Plus › Données › Mesure) : ouverture → conseil, et toucher → conseil
const MEASURE_KEY = "tqc:measures";
function recordMeasure(kind, ms) {
  if (!store.ui.measure) return;
  try {
    const list = JSON.parse(localStorage.getItem(MEASURE_KEY) || "[]");
    list.push({ kind, ms: Math.round(ms), ts: Date.now() });
    localStorage.setItem(MEASURE_KEY, JSON.stringify(list.slice(-200)));
  } catch { /* */ }
}
function measureAfterPaint(kind, t0) {
  requestAnimationFrame(() => requestAnimationFrame(() => recordMeasure(kind, performance.now() - t0)));
}

// ---------------------------------------------------------------- Routage et rendu
function route() {
  const h = location.hash || "#/flex";
  const [, name, arg] = h.split("/");
  return { name: name || "play", arg: arg ? decodeURIComponent(arg) : null };
}
// États accessibles : boutons sélectionnés (aria-pressed), cases Unlock (checkbox), onglets
function a11y() {
  $app.querySelectorAll(".pseg, .pchip, .ptool, .cbtn, .chips button.chip, .seg button, .lvl-tabs button, .state-btns button, .dir-grid .dir, .items-grid .ico-btn[data-act='item'], .pick, .cmp-btn, .fav, .place-btns button").forEach((b) => {
    b.setAttribute("aria-pressed", b.classList.contains("on") ? "true" : "false");
  });
  $app.querySelectorAll(".check").forEach((b) => { b.setAttribute("role", "checkbox"); b.setAttribute("aria-checked", b.classList.contains("on") ? "true" : "false"); });
  $app.querySelectorAll(".pick").forEach((b) => {
    const stars = (b.querySelector(".stars")?.textContent || "").length;
    b.setAttribute("aria-label", `${b.textContent.trim()}${stars ? `, ${stars} étoile${stars > 1 ? "s" : ""}` : ", non possédé"}`);
  });
}
let lastRoute = null;
function render({ keepScroll = false } = {}) {
  const { name, arg } = route();
  const y = window.scrollY;
  const routeKey = name + "/" + (arg || "");
  const fresh = routeKey !== lastRoute;
  lastRoute = routeKey;
  let html;
  if (name === "comp") html = viewComp(arg);
  else if (name === "aug") html = viewAug(arg);
  else if (name === "pivot") { view.pivotFrom = arg; store.ui.coachTab = "contest"; html = viewCoach(); }
  else if (name === "comps") html = viewComps();
  else if (name === "coach") html = viewCoach();
  else if (name === "unlocks") html = viewUnlocks();
  else if (name === "plus") html = viewPlus();
  else if (name === "flex") html = viewFlex();
  else if (name === "outils") html = play.viewPlay();
  else if (name === "fiche") html = viewFiche(G(), store.ui);
  else html = guide.viewGuide();
  // Garder le focus clavier sur le même bouton après une mise à jour
  const f = document.activeElement;
  const focusKey = !fresh && f && $app.contains(f) && f.dataset ? ["act", "v", "f", "i", "input"].map((k) => f.dataset[k] != null ? `[data-${k}="${CSS.escape(f.dataset[k])}"]` : "").join("") : "";
  const current = $app.firstElementChild;
  if (!fresh && current && current.querySelector("[data-part]")) {
    const tpl = document.createElement("template");
    tpl.innerHTML = html;
    const next = [...tpl.content.querySelectorAll("[data-part]")];
    const parts = new Map([...current.querySelectorAll("[data-part]")].map((el) => [el.dataset.part, el]));
    if (next.length === parts.size && next.every((el) => parts.has(el.dataset.part))) {
      for (const el of next) { const old = parts.get(el.dataset.part); if (old.outerHTML !== el.outerHTML) old.replaceWith(el); }
    } else $app.innerHTML = `<div class="view">${html}</div>`;
  } else $app.innerHTML = `<div class="view${fresh ? " fade" : ""}">${html}</div>`;
  if (focusKey && !$app.contains(document.activeElement)) $app.querySelector(focusKey)?.focus({ preventScroll: true });
  const tab = { comp: "comps", aug: "plus", pivot: "play", coach: "play", outils: "play", fiche: "play" }[name] || name;
  document.querySelectorAll(".nav a").forEach((a) => a.classList.toggle("on", a.dataset.tab === tab));
  if (keepScroll) window.scrollTo(0, y);
  else if (view.restore) { window.scrollTo(0, view.scroll[location.hash || "#/play"] || 0); view.restore = false; }
  else window.scrollTo(0, 0);
  a11y();
  // Stage actif visible dans la bande des stages
  const on = $app.querySelector(".pstages-row .pchip.on");
  if (on) { const row = on.parentElement; row.scrollLeft = Math.max(0, on.offsetLeft - row.offsetLeft - (row.clientWidth - on.offsetWidth) / 2); }
}
const rerender = () => render({ keepScroll: true });

function toast(msg) {
  const t = document.createElement("div");
  t.className = "toast"; t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 2200);
}

$app.addEventListener("click", async (ev) => {
  const el = ev.target.closest("[data-act]");
  if (!el) return;
  const { act, v, f } = el.dataset;
  const t0 = performance.now();
  if (guide.handle(act, el)) { if (act === "ptool" || act === "pcraft" || act === "pstage") measureAfterPaint(act, t0); return; }
  if (["dir", "comp+", "comp-", "item", "set", "champ", "contest", "pick", "unlock", "reset-flex"].includes(act)) store.pushUndo();
  const g = G();
  switch (act) {
    case "go": {
      const here = location.hash || "#/flex";
      view.scroll[here] = window.scrollY;
      view.returnTo[v] = here;
      location.hash = v;
      return;
    }
    case "back": {
      const here = location.hash;
      const { name } = route();
      const target = view.returnTo[here] || PARENT[name] || "#/play";
      if (name === "aug" && !view.returnTo[here]) { store.ui.plusTab = "aug"; store.saveUi(); }
      view.restore = true;
      location.hash = target;
      return;
    }
    case "cmp": {
      const list = store.ui.augCompare || [];
      store.ui.augCompare = list.includes(v) ? list.filter((x) => x !== v) : [...list, v].slice(-3);
      store.saveUi(); rerender(); return;
    }
    case "cmp-clear": store.ui.augCompare = []; store.saveUi(); rerender(); return;
    case "aug": g.augments = g.augments.includes(v) ? g.augments.filter((x) => x !== v) : [...g.augments, v].slice(0, 3); view.coachAugQuery = ""; break;
    case "dir": g.dirs = g.dirs.includes(v) ? g.dirs.filter((x) => x !== v) : [...g.dirs, v]; break;
    case "comp+": if (g.components.length < 12) g.components.push(v); break;
    case "comp-": g.components.splice(Number(el.dataset.i), 1); break;
    case "item": g.items = g.items.includes(v) ? g.items.filter((x) => x !== v) : [...g.items, v]; break;
    case "reset-flex": g.dirs = []; g.components = []; g.items = []; break;
    case "set": {
      const num = ["hp", "level", "gold"].includes(f);
      const val = num ? Number(v) : v;
      g[f] = g[f] === val ? null : val;
      break;
    }
    case "champ": {
      const i = g.champs.findIndex((c) => c.id === v);
      if (i < 0) g.champs.push({ id: v, stars: 1 });
      else if (g.champs[i].stars < 3) g.champs[i].stars++;
      else g.champs.splice(i, 1);
      break;
    }
    case "contest": g.contested = g.contested.includes(v) ? g.contested.filter((x) => x !== v) : [...g.contested, v]; break;
    case "pick": g.compId = v || null; break;
    case "measure": store.ui.measure = !store.ui.measure; store.saveUi(); rerender(); return;
    case "measure-clear": try { localStorage.removeItem(MEASURE_KEY); } catch { /* */ } rerender(); return;
    case "pivfrom": view.pivotFrom = v; rerender(); return;
    case "use-comp": store.pushUndo(); g.compId = v; g.style = null; g.done = []; save(); location.hash = "#/play"; toast(`${E.comp(v)?.name} est ta compo · ↶ pour annuler`); return;
    case "unlock": g.unlocked = g.unlocked.includes(v) ? g.unlocked.filter((x) => x !== v) : [...g.unlocked, v]; break;
    case "fav": store.toggleFav(v); rerender(); return;
    case "clvl": view.compLevel[el.dataset.id] = v === "early" || v === "quest" ? v : Number(v); rerender(); return;
    case "ui": store.ui[f] = v; store.saveUi(); render(); return;
    case "reset-game": if (confirm("Effacer la partie en cours (choix, objets, champions, déblocages) ?")) { store.resetGame(); render(); } return;
    case "place": view.newPlace = Number(v); rerender(); return;
    case "add-entry":
      if (!view.newPlace) return;
      store.addGame({ ts: Date.now(), place: view.newPlace, comp: view.newComp || null, lp: view.newLp ? Number(view.newLp) : null });
      if (view.newLp) { store.rank.lp = Number(store.rank.lp || 0) + Number(view.newLp); store.saveRank(); }
      view.newPlace = null; view.newLp = null; toast("Partie enregistrée"); rerender(); return;
    case "del-entry": store.removeGame(Number(v)); rerender(); return;
    case "update-data": {
      const before = db.meta.dataVersion;
      try {
        const src = await loadData(true);
        if (src === "snapshot") toast(`Mise à jour refusée (${dataState.error}) : données ${db.meta.dataVersion} conservées`);
        else if (src === "cache") toast("Hors ligne : impossible de vérifier, données en cache conservées");
        else toast(before === db.meta.dataVersion ? `Données à jour (${db.meta.dataVersion})` : `Données mises à jour : ${db.meta.dataVersion}`);
      } catch { toast("Hors ligne : données en cache conservées"); }
      rerender(); return;
    }
    default: return;
  }
  save();
  rerender();
});

$app.addEventListener("toggle", (ev) => {
  const d = ev.target;
  if (d.matches?.("details[data-key]")) { store.ui[d.dataset.key] = d.open; store.saveUi(); }
}, true);

$app.addEventListener("input", (ev) => {
  const el = ev.target;
  if (el.dataset.input === "playAugQuery") {
    view.playAugQuery = el.value;
    const pos = el.selectionStart;
    rerender();
    const again = $app.querySelector('[data-input="playAugQuery"]');
    again?.focus(); again?.setSelectionRange(pos, pos);
    return;
  }
  if (el.dataset.input === "coachAugQuery") {
    view.coachAugQuery = el.value;
    const pos = el.selectionStart;
    rerender();
    const again = $app.querySelector('[data-input="coachAugQuery"]');
    again?.focus(); again?.setSelectionRange(pos, pos);
    return;
  }
  if (el.dataset.input === "augQuery") {
    view.augQuery = el.value;
    const pos = el.selectionStart;
    rerender();
    const again = $app.querySelector('[data-input="augQuery"]');
    again.focus(); again.setSelectionRange(pos, pos);
  }
  if (el.dataset.new) view["new" + el.dataset.new[0].toUpperCase() + el.dataset.new.slice(1)] = el.value;
});
$app.addEventListener("change", (ev) => {
  const el = ev.target;
  if (el.dataset.rank) { store.rank[el.dataset.rank] = el.dataset.rank === "lp" ? Number(el.value) : el.value; store.saveRank(); rerender(); }
  if (el.dataset.new) view["new" + el.dataset.new[0].toUpperCase() + el.dataset.new.slice(1)] = el.value;
});

window.addEventListener("hashchange", () => render());

(async function start() {
  try {
    await loadData();
  } catch (e) {
    $app.innerHTML = `<div class="empty">Impossible de charger les données (${esc(e.message)}). Ouvre l'appli une fois avec Internet.</div>`;
    return;
  }
  render();
  if (route().name === "play") measureAfterPaint("ouverture (à froid)", 0);
  try { if (sessionStorage.getItem("tqc:updated")) { sessionStorage.removeItem("tqc:updated"); toast("Appli mise à jour"); } } catch { /* */ }
  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then((reg) => {
      reg.update();
      // Appli installée sur l'écran d'accueil : elle reprend sans recharger, donc on vérifie au retour
      document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") reg.update().catch(() => {}); });
    }).catch(() => {});
    // Nouvelle version de l'appli : recharger une fois pour ne pas rester sur l'ancienne interface
    let reloaded = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (!hadController || reloaded) return;
      reloaded = true;
      try { sessionStorage.setItem("tqc:updated", "1"); } catch { /* */ }
      location.reload();
    });
    navigator.serviceWorker.ready.then(() => setTimeout(async () => { await checkOfflineReady(); if (route().name === "plus") rerender(); }, 1500)).catch(() => {});
  }
  window.addEventListener("online", rerender);
  window.addEventListener("offline", rerender);
})();

export { newGame };
