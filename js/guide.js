// Écran « Guide » : la partie étape par étape, sans saisie obligatoire. À chaque stage : les compos
// encore ouvertes, les unités à prendre en boutique (par coût), le plateau du niveau, l'or et les objets.
// Composants, augments et PV sont facultatifs (« Affiner »). « On me prend mes unités » ouvre le plan
// de changement de compo (garder, vendre, acheter, objets, quand).
// Les fenêtres compo, augments et plateau sont celles de l'écran Partie (play.js).
import { esc, starsTxt } from "./ui.js";

const RESULTS = [["win", "Gagné"], ["lose", "Perdu"]];
const HP = [["bas", 25], ["moyen", 50], ["haut", 80]];
const hpBucket = (hp) => (hp == null ? null : hp <= 35 ? "bas" : hp <= 65 ? "moyen" : "haut");
const ECO_CLS = { "LEVEL UP": "up", "PUSH LEVEL 9": "up", ROLL: "roll", STABILISE: "roll", "SLOW ROLL": "slow", "SAVE GOLD": "save" };

export function makeGuide(ctx) {
  const { G, store, view, play } = ctx;
  const E = () => ctx.E();
  const U = () => ctx.U();
  const db = () => ctx.db();

  const input = () => { const g = G(); return { ...ctx.inputFromGame(), stage: g.stage || "2-1", compId: g.compId }; };
  const name = (id) => esc(E().unit(id)?.name || id);
  const units = (ids, opts = {}) => `<span class="g-units">${ids.map((id) => `<span class="g-u">${U().portrait(id, { size: "sm", ...opts })}<span>${name(id)}</span></span>`).join("")}</span>`;

  // --- En-tête : stage précédent / suivant, compo, annuler, outils -------------------------
  function partTop(gd) {
    const c = gd.comp;
    return `<div data-part="gtop" class="g-top">
      <button class="g-nav" data-act="gstage" data-v="${gd.prev || ""}" ${gd.prev ? "" : "disabled"} aria-label="Stage précédent">◂</button>
      <div class="g-stage"><b>${esc(gd.stage)}</b><span>niv. ${gd.level}</span></div>
      <button class="g-nav" data-act="gstage" data-v="${gd.next || ""}" ${gd.next ? "" : "disabled"} aria-label="Stage suivant">▸</button>
      <button class="g-comp" data-act="sheet" data-v="comp" aria-label="Changer de compo">${U().portrait(c.carry.u, { size: "sm" })}<span class="grow"><span class="g-k">${gd.chosen ? "Ma compo" : "Conseillée"}</span><b>${esc(c.name)}</b></span></button>
      <button class="ps-icon" data-act="undo" aria-label="Annuler la dernière saisie" ${store.undoStack.length ? "" : "disabled"}>↶</button>
    </div>`;
  }

  // --- Questions de l'étape (une touche chacune) ------------------------------------------
  function partAsk(gd) {
    const g = G();
    const rows = [];
    if (gd.ask.includes("result")) rows.push(`<div class="prow"><span class="plab">Round</span>${RESULTS.map(([k, l]) => `<button class="pseg g-${k} ${g.state === k ? "on" : ""}" data-act="gresult" data-v="${k}">${l}</button>`).join("")}</div>`);
    if (gd.ask.includes("hp")) rows.push(`<div class="prow"><span class="plab">PV</span>${HP.map(([k, v]) => `<button class="pseg ${hpBucket(g.hp) === k ? "on" : ""}" data-act="php" data-v="${v}">${k}</button>`).join("")}</div>`);
    if (gd.ask.includes("components")) {
      const comps = db().items.filter((i) => i.kind === "component" && !["Spatula", "Frying Pan"].includes(i.name));
      rows.push(`<div class="g-lab">Tes composants <span class="dim">(touche pour ajouter)</span>${g.components.length ? ` <button class="link-btn" data-act="gcomp-clear">effacer</button>` : ""}</div>
        <div class="cpad">${comps.map((i) => { const n = g.components.filter((x) => x === i.name).length; return `<button class="cbtn ${n ? "on" : ""}" data-act="gcomp" data-v="${esc(i.name)}" aria-label="${esc(i.fr || i.name)}${n ? `, ${n}` : ""}"><img src="${i.icon}" alt="">${n ? `<span class="count">${n}</span>` : ""}</button>`; }).join("")}</div>`);
    }
    if (gd.ask.includes("augment")) {
      rows.push(`<button class="g-aug" data-act="sheet" data-v="aug">${g.augments.length ? `Augments : <b>${g.augments.map(esc).join(" + ")}</b>` : "<b>Choisir mon augment</b>"} <span class="chev">›</span></button>`);
    }
    if (!rows.length) return `<div data-part="gask"></div>`;
    const open = !!view.gmore;
    return `<div data-part="gask" class="g-card g-ask"><button class="g-more" data-act="gmore" aria-expanded="${!!open}"><span>Affiner <span class="dim">(facultatif)</span> : ${esc(askLabel(gd))}</span><span class="chev">${open ? "▾" : "›"}</span></button>${open ? rows.join("") : ""}</div>`;
  }
  function askLabel(gd) {
    const g = G();
    const parts = [];
    if (gd.ask.includes("components")) parts.push(g.components.length ? `${g.components.length} composant${g.components.length > 1 ? "s" : ""}` : "composants");
    if (gd.ask.includes("augment")) parts.push(g.augments.length ? `${g.augments.length} augment${g.augments.length > 1 ? "s" : ""}` : "augment");
    if (gd.ask.includes("hp")) parts.push("PV");
    return parts.join(", ");
  }

  // --- Compos encore ouvertes (une touche pour en choisir une) --------------------------
  function partOpen(gd) {
    if (gd.chosen) return `<div data-part="gopen"></div>`;
    const a = gd.actions.find((x) => x.kind === "comp" || x.kind === "choose");
    const ids = a ? a.comps : [gd.comp.id];
    return `<div data-part="gopen" class="g-card"><div class="g-title">${a?.kind === "choose" ? "Choisis ta compo" : "Compos ouvertes"}</div>
      <div class="g-why" style="margin:0 0 6px">${a?.kind === "choose" ? "Prends celle dont tu as le plus d'unités et d'objets." : "Pas besoin de choisir : prends les unités ci-dessous. Touche une compo quand tu es sûr (au plus tard 4-1)."}</div>
      ${ids.map((id) => { const c = E().comp(id); return `<button class="g-opt" data-act="gplay" data-v="${id}">${U().portrait(c.carry.u, { size: "sm" })}<span class="grow"><b>${esc(c.name)}</b></span><span class="badge tier-${c.tier}">${c.tier}</span><span class="dim">Je joue ›</span></button>`; }).join("")}</div>`;
  }

  // --- Boutique : quoi prendre si ça apparaît -------------------------------------------
  function partShop(gd) {
    const multi = !gd.chosen && new Set(gd.shop.flatMap((e) => e.comps)).size > 1;
    const owned = new Map(G().champs.map((c) => [c.id, c.stars]));
    const costs = [...new Set(gd.shop.map((e) => e.cost))].sort((a, b) => a - b);
    const cell = (e) => `<span class="g-s${multi && e.comps.length > 1 ? " shared" : ""}${e.role === "carry" || e.role === "tank" ? " key" : ""}">${U().portrait(e.id, { size: "sm", stars: owned.get(e.id) || 0 })}<span class="g-sn">${name(e.id)}</span>${e.target > 1 ? `<span class="g-st">${starsTxt(e.target)}</span>` : ""}${multi && e.comps.length > 1 ? `<span class="g-sh">⇄${e.comps.length}</span>` : ""}</span>`;
    return `<div data-part="gshop" class="g-card"><div class="g-title">En boutique, prends si tu vois</div>
      ${costs.map((k) => `<div class="g-cost"><span class="g-cl c${k}">${k}</span><div class="g-sl">${gd.shop.filter((e) => e.cost === k).map(cell).join("")}</div></div>`).join("")}
      <div class="g-why">${multi ? "⇄ : sert à plusieurs compos, prends-la sans hésiter. " : ""}★★ / ★★★ : garde les copies pour l'améliorer. Rien de tout ça ? Garde les paires de n'importe quelle unité et n'actualise pas.</div></div>`;
  }

  // --- Plateau du niveau actuel ---------------------------------------------------------
  function partBoard(gd) {
    const lvl = Math.max(gd.level, 4);
    const b = E().boardAtLevel(gd.comp, lvl, E().availability(input()));
    return `<div data-part="gboard" class="g-card"><div class="g-title">Plateau niv. ${lvl} · ${esc(gd.comp.name)}</div>
      ${U().board(gd.comp, b.units, { level: lvl, temp: b.temp, stars: Object.fromEntries(G().champs.map((x) => [x.id, x.stars])) })}
      ${b.temp.length ? `<div class="g-why">Unités en pointillé : provisoires, remplace-les dès que tu as mieux.</div>` : ""}</div>`;
  }

  // --- Actions à faire maintenant ---------------------------------------------------------
  function actionBody(a) {
    const g = G();
    switch (a.kind) {
      case "comp": case "choose":
        return `<div class="g-btns">${a.comps.map((id) => `<button class="chip sm" data-act="gplay" data-v="${id}">Je joue ${esc(E().comp(id).name)}</button>`).join("")}</div>`;
      case "eco":
        return a.why ? `<div class="g-why">${esc(a.why)}</div>` : "";
      case "buy": {
        const owned = new Map(g.champs.map((c) => [c.id, c.stars]));
        return `<div class="g-buy">${a.targets.map((t) => { const have = owned.get(t.id) || 0; const ok = have >= t.target; return `<div class="g-tgt">${U().portrait(t.id, { size: "sm", stars: have })}<span class="grow"><b>${name(t.id)}</b> <span class="dim">${t.target > 1 ? `→ ${starsTxt(t.target)}` : "1re copie"}</span></span><button class="done-btn ${ok ? "on" : ""}" data-act="ghave" data-v="${t.id}" data-t="${t.target}">${ok ? "✓ fait" : "fait"}</button></div>`; }).join("")}</div>${a.stop ? `<div class="g-why">${esc(a.stop)}</div>` : ""}`;
      }
      case "craft":
        if (!a.item) return a.why ? `<div class="g-why">${esc(a.why)}</div>` : "";
        return `<div class="g-craft">${U().itemIco(a.item, "lg")}<span class="grow"><span class="dim">${a.recipe.map((x) => esc(E().item(x)?.fr || x)).join(" + ")}</span><br>sur <b>${a.on ? name(a.on) : esc(a.profile || "ton meilleur porteur")}</b>${a.for ? ` <span class="dim">puis ${name(a.for)}</span>` : ""}</span></div>${a.why ? `<div class="g-why">${esc(a.why)}</div>` : ""}`;
      case "unlock":
        return `<div class="g-craft">${U().portrait(a.unit, { size: "sm", showLock: true })}<span class="grow">${esc(a.cond)}${a.tip ? `<br><span class="dim">➜ ${esc(a.tip)}</span>` : ""}</span></div>`;
      default: return "";
    }
  }
  function partActions(gd) {
    const list = gd.actions.filter((a) => !["comp", "choose", "buy"].includes(a.kind)).map((a) => {
      const cls = a.kind === "eco" ? ` eco-${ECO_CLS[a.action] || "save"}` : "";
      return `<li class="g-act${cls}"><div class="grow"><div class="g-text">${esc(a.text)}</div>${actionBody(a)}</div></li>`;
    }).join("");
    return `<div data-part="gact" class="g-card"><div class="g-title">Or et objets</div><ol class="g-list">${list}</ol></div>`;
  }

  function partBottom(gd) {
    return `<div data-part="gbot" class="g-bottom">
      <button class="btn danger full" data-act="sheet" data-v="swap">On me prend mes unités</button>
      ${gd.next ? `<button class="btn full" data-act="gstage" data-v="${gd.next}">Suivant : ${esc(gd.next)} ▸</button>` : `<button class="btn ghost full" data-act="pnew">Nouvelle partie</button>`}
      <div class="g-links"><button class="link-btn" data-act="sheet" data-v="board">Placement</button> · <button class="link-btn" data-act="go" data-v="#/outils">Outils</button> · <button class="link-btn" data-act="pnew">Nouvelle partie</button></div>
    </div>`;
  }

  // --- Contesté : plan de changement de compo -------------------------------------------
  function sheetSwap() {
    const gd = E().guide(input());
    const from = gd.comp;
    const p = E().swapPlan(from.id, input());
    const head = `<h3>Contesté sur ${esc(from.name)}</h3><p class="note">${esc(p.rule)}</p>`;
    if (!p.to) {
      const d = p.stay.decision;
      return `${head}<div class="g-card g-swap"><div class="g-title">Reste sur ${esc(from.name)} ce round</div>
        <ol class="g-list">${d ? `<li class="g-act"><div class="grow"><div class="g-text">${esc(d.action === "SAVE GOLD" ? "Garde ton or" : "Roule pour stabiliser")}</div><div class="g-why">${esc(d.why[0] || "")}</div></div></li>` : ""}
        ${p.tips.map((t) => `<li class="g-act"><div class="grow"><div class="g-text">${esc(t)}</div></div></li>`).join("")}
        ${p.stay.later ? `<li class="g-act"><div class="grow"><div class="g-text">Plus tard : ${esc(p.stay.later.pivot.comp.name)}</div><div class="g-why">Il te manque ${p.stay.later.missing} or pour changer.</div></div></li>` : ""}</ol></div>
        <button class="btn ghost full" data-act="sheet-close">Compris</button>`;
    }
    const items = p.items.filter((i) => i.to).slice(0, 4);
    const steps = [
      p.keep.length ? ["Garde", units(p.keep), ""] : null,
      p.sell.length ? ["Vends", units(p.sell), "Leurs objets reviennent sur ton banc."] : null,
      p.buy.length ? ["Achète, dans cet ordre", units(p.buy), `Environ ${p.cost} or d'unités.`] : null,
      p.later.length ? ["En montant de niveau", units(p.later), "Le carry et le tank finaux arrivent aux niveaux 8-9 : garde de l'or pour eux."] : null,
      items.length ? ["Redonne les objets", `<div class="g-items">${items.map((i) => `<span class="g-it">${U().itemIco(i.name)}<span><span class="dim">${esc(i.name)}</span> → <b>${name(i.to)}</b>${i.kind === "temporaire" ? ' <span class="dim">(en attendant)</span>' : ""}</span></span>`).join("")}</div>`, p.itemsHow + (p.estimated.items ? " Objets supposés : ceux de ta compo actuelle." : "")] : null,
      ["Quand", "", p.when],
      p.unlocks.length ? ["À débloquer", units(p.unlocks, { showLock: true }), ""] : null,
    ].filter(Boolean);
    return `${head}<div class="g-card g-swap"><div class="g-title">Passe à ${esc(p.to.name)} <span class="badge tier-${p.to.tier}">${p.to.tier}</span> <span class="dim">· changement ${esc(p.difficulty)}</span></div>
      <ol class="g-list">${steps.map(([t, body, why]) => `<li class="g-act"><div class="grow"><div class="g-text">${t}</div>${body}${why ? `<div class="g-why">${esc(why)}</div>` : ""}</div></li>`).join("")}</ol>
      ${p.estimated.units ? `<p class="note">Unités supposées : celles du plateau type de ${esc(from.name)}. Garde seulement celles que tu as.</p>` : ""}
      ${p.condition ? `<p class="note">${esc(p.condition)}</p>` : ""}</div>
      <button class="btn full" data-act="gswap" data-v="${p.to.id}" data-from="${from.id}">Je change pour ${esc(p.to.name)}</button>
      ${p.others.length ? `<div class="g-links">Autres options : ${p.others.map((c) => `<button class="link-btn" data-act="go" data-v="#/comp/${c.id}">${esc(c.name)}</button>`).join(" · ")}</div>` : ""}
      <button class="btn ghost full" style="margin-top:8px" data-act="sheet-close">Je reste</button>`;
  }
  function partSheet() {
    if (view.sheet !== "swap") return play.partSheet();
    return `<div data-part="sheet"><div class="sheet-bg" data-act="sheet-close"></div><div class="sheet" role="dialog" aria-modal="true"><button class="sheet-x" data-act="sheet-close" aria-label="Fermer">✕</button>${sheetSwap()}</div></div>`;
  }

  function viewGuide() {
    const gd = E().guide(input());
    return `<div class="play guide">${partTop(gd)}${partOpen(gd)}${partShop(gd)}${partActions(gd)}${partBoard(gd)}${partAsk(gd)}${partBottom(gd)}${partSheet()}</div>`;
  }

  // --- Actions ---------------------------------------------------------------------------
  function mutate(fn) { store.pushUndo(); fn(G()); ctx.save(); }
  function handle(act, el) {
    const v = el.dataset.v;
    switch (act) {
      case "gstage": if (!v) return true; mutate((g) => { g.stage = v; g.state = null; g.level = null; g.done = []; g.stale = false; }); window.scrollTo(0, 0); break;
      case "gresult": mutate((g) => { g.state = g.state === v ? null : v; }); break;
      case "gcomp": mutate((g) => { g.components = [...g.components, v]; }); break;
      case "gmore": view.gmore = !view.gmore; break;
      case "gcomp-clear": mutate((g) => { g.components = []; }); break;
      case "gdone": mutate((g) => { const s = new Set(g.gdone || []); if (s.has(v)) s.delete(v); else s.add(v); g.gdone = [...s]; }); break;
      case "ghave": mutate((g) => {
        const target = Number(el.dataset.t) || 1;
        const i = g.champs.findIndex((c) => c.id === v);
        if (i < 0) g.champs.push({ id: v, stars: target });
        else g.champs[i].stars = g.champs[i].stars >= target ? Math.max(1, target - 1) : target;
      }); break;
      case "gplay": mutate((g) => { g.compId = v; g.style = null; g.done = []; }); ctx.toast(`${E().comp(v).name} est ta compo · ↶ pour annuler`); break;
      case "gswap": mutate((g) => { g.contested = [...new Set([...(g.contested || []), el.dataset.from])]; g.compId = v; g.style = null; g.done = []; }); view.sheet = null; ctx.toast(`Tu joues ${E().comp(v).name} · ↶ pour annuler`); break;
      default: return play.handle(act, el);
    }
    ctx.rerender();
    return true;
  }

  return { viewGuide, handle };
}
