// Moteur de recommandation — 100 % local, sans IA ni réseau.
// Fonctions pures : (base de données, situation du joueur) → recommandation.
// Aucune « probabilité de victoire » : uniquement des correspondances comptées et des règles explicites.

export const STAGES = ["2-1", "2-5", "3-2", "3-5", "4-1", "4-2", "4-5", "5-1", "6-1"];
export const STYLES = {
  reroll1: { label: "Reroll 1-coût", rollLevel: 5, rollFrom: 3.1 },
  reroll2: { label: "Reroll 2-coûts", rollLevel: 6, rollFrom: 3.2 },
  reroll3: { label: "Reroll 3-coûts", rollLevel: 7, rollFrom: 4.1 },
  fast8: { label: "Fast 8", rollLevel: 8, rollFrom: 4.2 },
  fast9: { label: "Fast 9", rollLevel: 9, rollFrom: 5.1 },
};
export const DIRECTIONS = [
  { id: "AD", label: "AD" }, { id: "AP", label: "AP" }, { id: "AS", label: "Vitesse d'att." },
  { id: "BRUISER", label: "Bruiser" }, { id: "MIX", label: "Items mixtes" }, { id: "REROLL", label: "Reroll" },
  { id: "FAST8", label: "Fast 8" }, { id: "FAST9", label: "Fast 9" },
];
const TIER_BONUS = { S: 1.5, A: 1, B: 0.5, C: 0 };
// Coût maximal raisonnable d'une unité selon le niveau du joueur (pour les plateaux intermédiaires)
const MAX_COST = { 1: 1, 2: 2, 3: 2, 4: 3, 5: 3, 6: 4, 7: 4, 8: 5, 9: 7, 10: 7, 11: 7 };

export const stageNum = (s) => { if (typeof s === "number") return s; const [a, b] = String(s).split("-").map(Number); return a + b / 10; };

export function createEngine(db) {
  const unitById = new Map(db.champions.map((c) => [c.id, c]));
  const itemByName = new Map(db.items.map((i) => [i.name, i]));
  const traitByName = new Map(db.traits.map((t) => [t.name, t]));
  const augByName = new Map(db.augments.map((a) => [a.name, a]));
  const compById = new Map(db.comps.map((c) => [c.id, c]));
  const COMPONENTS = db.items.filter((i) => i.kind === "component").map((i) => i.name);

  const unit = (id) => unitById.get(id);
  const item = (name) => itemByName.get(name);
  const comp = (id) => compById.get(id);

  // --- Rôles d'une composition ---------------------------------------------------------
  function roles(c) {
    const r = [];
    if (c.carry) r.push({ role: "carry", label: "Carry", ...c.carry, weight: 3 });
    if (c.carry2) r.push({ role: "carry2", label: "2e carry", ...c.carry2, weight: 2 });
    if (c.tank) r.push({ role: "tank", label: "Tank", ...c.tank, weight: 2 });
    for (const h of c.holders || []) r.push({ role: "holder", label: "Porteur", ...h, weight: 1 });
    return r;
  }
  const coreUnits = (c) => roles(c).map((r) => r.u);
  const isStar3 = (c, id) => roles(c).some((r) => r.u === id && r.star3) || (c.star3 || []).includes(id);

  // Composants demandés par la compo (pondérés)
  function componentDemand(c) {
    const need = new Map();
    for (const r of roles(c)) for (const name of r.items) {
      const it = item(name);
      const parts = it?.kind === "completed" ? it.recipe : it?.kind === "component" ? [name] : [];
      for (const p of parts) need.set(p, (need.get(p) || 0) + r.weight);
    }
    for (const p of c.itemPrio || []) if (item(p)?.kind === "component") need.set(p, (need.get(p) || 0) + 2);
    return need;
  }
  const wantedItems = (c) => roles(c).flatMap((r) => r.items.map((name) => ({ name, role: r })));

  // --- Traits actifs ---------------------------------------------------------------------
  function activeTraits(unitIds, starsOf = () => 2) {
    const counts = new Map();
    const seen = new Set();
    for (const id of unitIds) {
      if (seen.has(id)) continue;
      seen.add(id);
      const u = unit(id);
      if (!u) continue;
      for (const t of u.traits) {
        const tr = traitByName.get(t);
        const add = t === "K/DA" ? starsOf(id) : 1; // K/DA compte les étoiles
        counts.set(t, (counts.get(t) || 0) + add);
        void tr;
      }
    }
    const out = [];
    for (const [name, count] of counts) {
      const tr = traitByName.get(name);
      if (!tr) continue;
      const bp = tr.breakpoints;
      let tier = -1;
      bp.forEach((b, i) => { if (count >= b) tier = i; });
      out.push({ name, count, tier, active: tier >= 0, breakpoints: bp, type: tr.type, next: bp.find((b) => b > count) || null, max: tier === bp.length - 1 });
    }
    out.sort((a, b) => (b.active - a.active) || (b.tier - a.tier) || (b.count - a.count));
    return out;
  }
  const nonUniqueActive = (traits) => traits.filter((t) => t.active && t.type !== "unique").length;

  // --- Plateaux par niveau ---------------------------------------------------------------
  // Les guides donnent le plateau d'ouverture et le plateau final ; les niveaux intermédiaires
  // sont construits ici : unités clés d'abord, puis unités finales abordables, puis porteurs temporaires.
  function boardAtLevel(c, level) {
    const final = c.board;
    if (level >= final.length) return { units: final.slice(0, level), temp: [] };
    const maxCost = MAX_COST[level] ?? 7;
    const unlockOk = (u) => !u.unlock || !u.unlock.level || u.unlock.level <= level;
    const fits = (id) => { const u = unit(id); return u && u.cost <= maxCost && unlockOk(u) && !(u.cost >= 7 && level < 9); };
    const picked = [];
    const add = (id) => { if (picked.length < level && !picked.includes(id) && fits(id)) picked.push(id); };
    const core = coreUnits(c).filter((id) => final.includes(id));
    // reroll : les unités à 3★ passent avant tout
    if (c.style.startsWith("reroll")) final.filter((id) => isStar3(c, id)).forEach(add);
    core.forEach(add);
    [...final].sort((a, b) => unit(a).cost - unit(b).cost).forEach(add);
    const finalCount = picked.length;
    (c.early || []).map((e) => e.u).forEach(add);
    // Complète avec des unités bon marché partageant un trait avec le plateau
    if (picked.length < level) {
      const traits = new Set(picked.flatMap((id) => unit(id).traits));
      db.champions.filter((u) => !u.unlock && u.cost <= Math.min(maxCost, 3) && u.traits.some((t) => traits.has(t)))
        .sort((a, b) => a.cost - b.cost).forEach((u) => add(u.id));
    }
    return { units: picked, temp: picked.slice(finalCount).filter((id) => !final.includes(id)) };
  }

  function earlyBoard(c) {
    if (c.early?.length) return c.early.map((e) => e.u);
    return boardAtLevel(c, 4).units;
  }

  // Positions sur le plateau hexagonal : 4 rangées × 7 cases. Rangée 0 = devant.
  function positions(c, unitIds) {
    const carries = new Set(roles(c).filter((r) => r.role.startsWith("carry")).map((r) => r.u));
    const tank = c.tank?.u;
    const front = unitIds.filter((id) => unit(id)?.pos === "front");
    const back = unitIds.filter((id) => unit(id)?.pos !== "front");
    const pos = {};
    const frontOrder = [3, 2, 4, 1, 5, 0, 6];
    front.sort((a, b) => (b === tank) - (a === tank) || unit(b).cost - unit(a).cost);
    front.forEach((id, i) => { pos[id] = i < 7 ? [0, frontOrder[i]] : [1, frontOrder[i - 7]]; });
    // Carries dans les coins arrière, le reste au centre de la dernière rangée puis en rangée 2
    const backOrder = [[3, 0], [3, 6], [3, 1], [3, 5], [3, 2], [3, 4], [3, 3], [2, 0], [2, 6], [2, 3]];
    back.sort((a, b) => (carries.has(b) - carries.has(a)) || unit(b).cost - unit(a).cost);
    back.forEach((id, i) => { pos[id] = backOrder[i] || [2, i % 7]; });
    return pos;
  }

  // --- Score d'adéquation d'une compo à la situation -------------------------------------
  function scoreComps(input = {}) {
    const dirs = new Set(input.dirs || []);
    const components = input.components || [];
    const items = input.items || [];
    const owned = new Map((input.champs || []).map((c) => [c.id, c.stars || 1]));
    const contested = new Set(input.contested || []);
    const contestedCarries = new Set([...contested].flatMap((id) => comp(id) ? coreUnits(comp(id)).slice(0, 2) : []));
    const aug = input.augment ? augmentProfile(input.augment) : null;

    const results = [];
    for (const c of db.comps) {
      if (contested.has(c.id)) continue;
      const reasons = [];
      let score = TIER_BONUS[c.tier] || 0;

      // Directions
      for (const d of dirs) {
        if (["AD", "AP", "AS", "BRUISER", "MIX"].includes(d)) {
          if (c.tags.includes(d)) { score += 4; reasons.push(`Direction ${label(d)}`); } else score -= 1.5;
        } else if (d === "REROLL") { if (c.style.startsWith("reroll")) { score += 4; reasons.push(STYLES[c.style].label); } else score -= 3; }
        else if (d === "FAST8") { if (c.style === "fast8") { score += 4; reasons.push("Fast 8"); } else score -= 3; }
        else if (d === "FAST9") { if (c.style === "fast9") { score += 4; reasons.push("Fast 9"); } else score -= 3; }
      }

      // Objets complets
      const wanted = wantedItems(c);
      const ownedItemsHit = [];
      for (const name of items) {
        const w = wanted.find((x) => x.name === name);
        if (w) { score += 2 + w.role.weight; ownedItemsHit.push(name); }
        else if ((item(name)?.tags || []).some((t) => c.tags.includes(t))) score += 1;
        else if ((item(name)?.tags || []).includes("TANK")) score += 0.5;
      }
      // Composants : chacun va dans l'emplacement d'objet le plus important qui l'utilise
      const fit = assignComponents(c, components);
      const useful = fit.useful;
      score += fit.score;
      const totalItems = components.length + items.length;
      if (totalItems) reasons.push(`Objets utiles : ${useful + ownedItemsHit.length}/${totalItems}`);

      // Champions possédés
      let kept = 0;
      for (const [id, stars] of owned) {
        if (c.board.includes(id)) { kept++; score += 2 + (stars - 1) * 1.5 + (coreUnits(c).slice(0, 2).includes(id) ? 2 : 0); }
        else if ((c.early || []).some((e) => e.u === id)) score += 0.7;
      }
      if (owned.size) reasons.push(`Champions gardés : ${kept}/${owned.size}`);

      // Augment
      if (aug) {
        const fit = aug.fitFor(c);
        if (fit > 0) { score += fit; reasons.push(`Augment ${input.augment}`); } else if (fit < 0) score += fit;
      }
      // Compo contestée voisine (même carry)
      if (coreUnits(c).slice(0, 2).some((u) => contestedCarries.has(u))) { score -= 4; reasons.push("Partage un carry contesté"); }

      results.push({ comp: c, score, reasons, usefulComponents: useful, itemsHit: ownedItemsHit, kept });
    }
    results.sort((a, b) => b.score - a.score);
    return results;
  }
  const label = (d) => DIRECTIONS.find((x) => x.id === d)?.label || d;

  // Répartit les composants dans les objets idéaux de la compo (carry d'abord).
  function assignComponents(c, components) {
    const slots = roles(c).flatMap((r) => r.items.map((name) => {
      const it = item(name);
      return { weight: r.weight, parts: it?.kind === "completed" ? [...it.recipe] : [], done: 0 };
    })).filter((s) => s.parts.length).sort((a, b) => b.weight - a.weight);
    let score = 0, useful = 0;
    for (const p of components) {
      const slot = slots.find((s) => s.parts.includes(p));
      if (slot) {
        slot.parts.splice(slot.parts.indexOf(p), 1);
        slot.done++;
        useful++;
        score += 0.8 * slot.weight + (slot.done === 2 ? 0.5 * slot.weight : 0);
      } else score -= 0.5;
    }
    return { score, useful };
  }

  // Compatibilité objets lisible : ex. « 4 composants sur 6 utiles »
  function itemFit(c, components = [], items = []) {
    const { useful } = assignComponents(c, components);
    const wanted = new Set(wantedItems(c).map((w) => w.name));
    return { useful, total: components.length, itemsHit: items.filter((i) => wanted.has(i)).length, itemsTotal: items.length };
  }

  // Ce que les composants permettent de construire pour la compo
  function craftPlan(c, components = [], items = []) {
    const pool = [...components];
    const plan = [];
    const usedItems = new Set();
    for (const r of roles(c)) {
      for (const name of r.items) {
        if (items.includes(name) && !usedItems.has(name)) { usedItems.add(name); plan.push({ name, on: r.u, role: r.label, from: "owned" }); continue; }
        const it = item(name);
        if (it?.kind !== "completed") continue;
        const [a, b] = it.recipe;
        const ia = pool.indexOf(a);
        if (ia < 0) continue;
        pool.splice(ia, 1);
        const ib = pool.indexOf(b);
        if (ib < 0) { pool.push(a); continue; }
        pool.splice(ib, 1);
        plan.push({ name, on: r.u, role: r.label, from: "craft", recipe: [a, b] });
      }
    }
    const extraItems = items.filter((i) => !usedItems.has(i));
    return { plan, leftover: pool, extraItems };
  }

  // --- Augments -------------------------------------------------------------------------
  function augmentProfile(name) {
    const a = augByName.get(name) || { name };
    const desc = (a.desc || "").toLowerCase();
    const gives = COMPONENTS.filter((p) => desc.includes(p.toLowerCase()));
    const completedGiven = db.items.filter((i) => i.kind === "completed" && desc.includes(i.name.toLowerCase())).map((i) => i.name);
    const builds = /build from ([a-z.' ]+)/i.exec(a.desc || "");
    if (builds) { const p = COMPONENTS.find((x) => builds[1].toLowerCase().startsWith(x.toLowerCase())); if (p && !gives.includes(p)) gives.push(p); }
    const econ = [];
    if (/\bgold\b/.test(desc)) econ.push("or");
    if (/reroll/.test(desc)) econ.push("actualisations");
    if (/\bxp\b/.test(desc)) econ.push("XP");
    if (/champion/.test(desc) && /gain/.test(desc) && /cost/.test(desc)) econ.push("champions");
    const traitName = a.trait || null;

    function fitFor(c) {
      let s = 0;
      if (c.augments?.includes(name)) s += 4;
      if (traitName) s += traitUnits(c, traitName) >= 3 ? 5 : -4;
      if (gives.length) {
        const d = componentDemand(c);
        s += gives.some((p) => (d.get(p) || 0) >= 3) ? 2 : -1.5;
      }
      if (completedGiven.length) s += completedGiven.some((n) => wantedItems(c).some((w) => w.name === n)) ? 2 : -1;
      if (econ.includes("actualisations") && c.style.startsWith("reroll")) s += 1;
      if (/level 8/.test(desc) && c.style === "fast8") s += 1;
      if (/level 9|late game|5-cost/.test(desc) && c.style === "fast9") s += 1.5;
      return s;
    }
    return { ...a, gives, completedGiven, econ, trait: traitName, fitFor };
  }
  const traitUnits = (c, t) => c.board.filter((id) => unit(id)?.traits.includes(t)).length;

  function augmentInfo(name) {
    const p = augmentProfile(name);
    const scored = db.comps.map((c) => ({ comp: c, fit: p.fitFor(c), listed: !!c.augments?.includes(name) })).sort((a, b) => b.fit - a.fit);
    const good = scored.filter((x) => x.fit >= 2);
    const bad = scored.filter((x) => x.fit < 0);
    const econText = p.econ.length ? `Apporte : ${p.econ.join(", ")}.` : "Pas d'effet direct sur l'économie.";
    let transition = "Neutre pour les transitions.";
    if (p.trait) transition = `Engage vers ${p.trait} : pivot plus coûteux ensuite.`;
    else if (p.gives.length) transition = `Donne ${p.gives.map((g) => item(g)?.fr || g).join(", ")} : oriente vers les compos qui utilisent ce composant.`;
    else if (p.completedGiven.length) transition = `Donne ${p.completedGiven.join(", ")} : choisis un porteur qui l'utilise.`;
    else if (p.econ.length) transition = "Garde toutes les options ouvertes (augment d'économie).";
    const when = [];
    if (p.trait) when.push(`Tu as déjà 2-3 unités ${p.trait} ou leurs objets.`);
    if (p.gives.length) when.push(`Tes objets vont vers ${good.slice(0, 2).map((x) => x.comp.name).join(" / ") || "une compo qui utilise ce composant"}.`);
    if (p.econ.includes("actualisations")) when.push("Tu joues reroll ou tu vas rouler beaucoup.");
    if (p.econ.includes("XP")) when.push("Tu veux monter vite (Fast 8 / Fast 9).");
    if (!when.length) when.push("Choix flexible : bon quand ta direction n'est pas encore fixée.");
    return { aug: p, good, bad, econText, transition, when };
  }

  // --- Roll ou Level ----------------------------------------------------------------------
  // Règles générales de rythme (standards TFT), pas des statistiques du Set 19.
  function rollLevel({ stage = "3-2", state = "stable", hp = null, level = null, gold = null, style = "fast8", compId = null } = {}) {
    const s = stageNum(stage);
    const st = STYLES[style] || STYLES.fast8;
    const lvl = level ?? defaultLevel(s, style);
    const g = gold;
    const critical = hp != null && ((s >= 4.1 && hp <= 30) || (s >= 3.2 && hp <= 20));
    const low = hp != null && ((s >= 4.1 && hp <= 50) || (s >= 3.2 && hp <= 40));
    const why = [];
    let action, keep = null;

    if (critical) {
      action = "ROLL"; keep = 0;
      why.push(`${hp} PV : chaque défaite peut t'éliminer. Roule jusqu'à stabiliser ton plateau.`);
      if (style.startsWith("reroll") && lvl < st.rollLevel) why.push(`Monte d'abord niveau ${st.rollLevel} si tu as l'or.`);
    } else if (style.startsWith("reroll")) {
      if (lvl < st.rollLevel && s >= st.rollFrom - 0.3) { action = "LEVEL UP"; why.push(`Le reroll se joue au niveau ${st.rollLevel}.`); }
      else if (s < st.rollFrom) {
        if (state === "lose" && low) { action = "STABILISE"; keep = 30; why.push("Roule un peu pour améliorer ton plateau, sans descendre sous 30 or."); }
        else { action = "SAVE GOLD"; keep = 50; why.push(`Économise : le slow roll commence vers ${fmtStage(st.rollFrom)}.`); }
      } else if (s <= 4.5) {
        if (state === "lose" && low) { action = "ROLL"; keep = 20; why.push("Tu perds et tes PV baissent : roule plus fort pour les 2★/3★."); }
        else { action = "SLOW ROLL"; keep = 50; why.push("Roule uniquement l'or au-dessus de 50 à chaque round jusqu'aux 3★."); }
      } else {
        action = lvl < 8 ? "LEVEL UP" : "ROLL"; keep = lvl < 8 ? 30 : 10;
        why.push("Les 3★ devraient être faits : monte pour ajouter du front et des 4-5 coûts.");
      }
    } else if (style === "fast8") {
      if (s < 4.1) {
        const target = s >= 3.5 ? 7 : s >= 3.2 ? 6 : s >= 2.5 ? 5 : 4;
        if (lvl < target && (state !== "lose" || s >= 3.2)) { action = "LEVEL UP"; keep = s >= 3.2 ? 20 : 10; why.push(`Niveau ${target} attendu en ${stage} (rythme standard).`); }
        else if (state === "lose" && low) { action = "STABILISE"; keep = 30; why.push("Petit roll pour stabiliser, garde 30 or."); }
        else { action = "SAVE GOLD"; keep = 50; why.push("Économise jusqu'à 50 or pour le roll du stage 4."); }
      } else if (s < 4.2) {
        if (lvl < 7) { action = "LEVEL UP"; why.push("Niveau 7 en 4-1."); }
        else if (state === "lose" && low) { action = "ROLL"; keep = 10; why.push("Plateau faible et PV bas : roule au 7 plutôt que d'attendre le 8."); }
        else { action = "SAVE GOLD"; keep = 50; why.push("Garde ton or : niveau 8 et roll en 4-2."); }
      } else if (s < 4.5) {
        if (lvl < 8 && (g == null || g >= 30)) { action = "LEVEL UP"; why.push("Niveau 8 maintenant, puis roule."); keep = state === "win" ? 20 : 10; }
        else { action = "ROLL"; keep = state === "win" ? 20 : 0; why.push("Roule pour ton carry 2★ et ton tank 2★."); }
      } else if (s < 5.1) {
        if (state === "lose" || low) { action = "ROLL"; keep = 10; why.push("Plateau pas encore stable : continue de rouler."); }
        else { action = "SAVE GOLD"; keep = 50; why.push("Stable : reconstitue 50 or pour le niveau 9."); }
      } else {
        if (lvl < 9 && !low && (g == null || g >= 40)) { action = "PUSH LEVEL 9"; keep = 10; why.push("Stable avec de l'or : monte 9 et cherche tes 5-coûts."); }
        else if (lvl >= 9) { action = "ROLL"; keep = 0; why.push("Au 9 : roule pour les 5-coûts et les 2★."); }
        else { action = "ROLL"; keep = 10; why.push("Pas assez stable pour le 9 : améliore ton plateau au 8."); }
      }
    } else { // fast9
      if (s < 4.1) {
        const target = s >= 3.5 ? 7 : s >= 3.2 ? 6 : s >= 2.5 ? 5 : 4;
        if (lvl < target) { action = "LEVEL UP"; keep = 20; why.push(`Niveau ${target} attendu en ${stage}.`); }
        else if (state === "lose" && low) { action = "STABILISE"; keep = 30; why.push("Garde des PV pour tenir jusqu'au 9."); }
        else { action = "SAVE GOLD"; keep = 50; why.push("L'économie est la priorité d'un fast 9."); }
      } else if (s < 4.5) {
        if (lvl < 8 && s >= 4.2) { action = "LEVEL UP"; keep = 40; why.push("Niveau 8, roll léger seulement si tu perds trop."); }
        else if (low) { action = "STABILISE"; keep = 30; why.push("Roule juste assez pour un tank 2★ et un carry 2★."); }
        else { action = "SAVE GOLD"; keep = 50; why.push("Garde 50 or : le gros roll vient au 9."); }
      } else if (s < 5.1) {
        if (low) { action = "STABILISE"; keep = 30; why.push("PV bas : sécurise un top 4 avant de viser le 9."); }
        else { action = "SAVE GOLD"; keep = 50; why.push("Vise 70 or ou plus pour monter 9 en 5-1/5-2."); }
      } else {
        if (lvl < 9 && (g == null || g >= 40) && !critical) { action = "PUSH LEVEL 9"; keep = 0; why.push("Monte 9 puis roule pour les 5-coûts."); }
        else { action = "ROLL"; keep = 0; why.push(lvl >= 9 ? "Roule pour les 5-coûts et les 2★." : "Pas assez d'or pour le 9 : roule pour stabiliser."); }
      }
    }

    if (g != null && keep != null && action !== "LEVEL UP" && action !== "PUSH LEVEL 9") {
      const spend = Math.max(0, g - keep);
      why.push(spend > 0 ? `Tu peux dépenser ${spend} or (garde ${keep}).` : `Sous ${keep} or : ne roule pas, garde l'intérêt.`);
      if (spend === 0 && (action === "SLOW ROLL" || action === "SAVE GOLD")) action = "SAVE GOLD";
    }
    if (g != null && action === "LEVEL UP") why.push(g >= 4 ? "Achète de l'XP (4 or par achat)." : "Pas assez d'or pour acheter de l'XP.");
    const interest = g != null ? Math.min(5, Math.floor(g / 10)) : null;

    let look = [];
    if (compId && comp(compId)) look = lookFor(comp(compId), action === "PUSH LEVEL 9" ? 9 : Math.max(lvl, 1));
    return { action, keep, why, interest, level: lvl, style, look };
  }
  const fmtStage = (n) => `${Math.floor(n)}-${Math.round((n % 1) * 10)}`;
  // Niveau habituel en arrivant au stage, avant l'achat d'XP du round (niveau inconnu)
  function defaultLevel(s, style) {
    if (s >= 6.1) return style === "fast9" ? 9 : 8;
    if (s >= 5.1) return 8; if (s >= 4.2) return 7; if (s >= 4.1) return style === "reroll3" ? 7 : 6;
    if (s >= 3.5) return 6; if (s >= 3.2) return 5; if (s >= 2.5) return 4; return 3;
  }
  // Unités à chercher en roulant à un niveau donné
  function lookFor(c, level) {
    const maxCost = MAX_COST[Math.min(level, 11)] ?? 7;
    return coreUnits(c).filter((id) => c.board.includes(id) && unit(id).cost <= maxCost)
      .filter((id, i, a) => a.indexOf(id) === i).slice(0, 4)
      .map((id) => ({ id, target: isStar3(c, id) ? 3 : 2 }));
  }

  // --- Coach de transition ----------------------------------------------------------------
  function transition(input = {}) {
    const ranked = scoreComps(input);
    if (!ranked.length) return null;
    const pick = input.compId ? ranked.find((r) => r.comp.id === input.compId) || ranked[0] : ranked[0];
    const c = pick.comp;
    const s = stageNum(input.stage || "3-2");
    const lvl = input.level ?? defaultLevel(s, c.style);
    const owned = new Map((input.champs || []).map((x) => [x.id, x.stars || 1]));
    const now = boardAtLevel(c, lvl);
    const next = boardAtLevel(c, Math.min(lvl + 1, 10));
    const keepIds = [...owned.keys()].filter((id) => c.board.includes(id) || now.units.includes(id));
    const sell = [...owned.keys()].filter((id) => !keepIds.includes(id));
    const buy = now.units.filter((id) => !owned.has(id));
    const upgrade = coreUnits(c).filter((id) => owned.has(id) && owned.get(id) < (isStar3(c, id) ? 3 : 2));
    const craft = craftPlan(c, input.components || [], input.items || []);
    const decision = rollLevel({ ...input, style: c.style, compId: c.id, level: lvl });
    const unlocks = c.board.map(unit).filter((u) => u.unlock);
    return { comp: c, ranked: ranked.slice(0, 3), level: lvl, now, next, keep: keepIds, sell, buy, upgrade, craft, decision, unlocks };
  }

  // --- Pivots -----------------------------------------------------------------------------
  function pivots(fromId, input = {}) {
    const from = comp(fromId);
    if (!from) return [];
    const owned = new Set((input.champs || []).map((x) => x.id));
    const base = owned.size ? owned : new Set(from.board);
    const fromItems = roles(from).flatMap((r) => r.items.map((name) => ({ name, role: r.role })));
    const out = [];
    for (const c of db.comps) {
      if (c.id === fromId || (input.contested || []).includes(c.id)) continue;
      if (coreUnits(c).slice(0, 1).some((u) => coreUnits(from).slice(0, 1).includes(u))) continue; // même carry principal : pas un vrai pivot
      const kept = c.board.filter((id) => base.has(id));
      const newUnits = c.board.filter((id) => !base.has(id));
      const replaced = [...base].filter((id) => !c.board.includes(id));
      const crole = roles(c);
      const transfers = [];
      let itemScore = 0;
      for (const it of fromItems) {
        const tags = item(it.name)?.tags || [];
        const direct = crole.find((r) => r.items.includes(it.name));
        const target = direct || crole.find((r) => (it.role === "tank") === (r.role === "tank") && r.items.some((n) => (item(n)?.tags || []).some((t) => tags.includes(t))));
        if (target) { transfers.push({ name: it.name, to: target.u, exact: !!direct }); itemScore += direct ? 2 : 1; }
        else transfers.push({ name: it.name, to: null });
      }
      const goldNew = newUnits.reduce((sum, id) => sum + unit(id).cost, 0);
      const unlocksNeeded = newUnits.filter((id) => unit(id).unlock).length;
      const styleChange = c.style !== from.style;
      const effort = newUnits.length + unlocksNeeded * 1.5 + (styleChange ? 1.5 : 0) - itemScore / 4;
      const difficulty = effort <= 4 ? "facile" : effort <= 7 ? "moyenne" : "difficile";
      const score = kept.length * 2 + itemScore - unlocksNeeded - (styleChange ? 1 : 0) + (TIER_BONUS[c.tier] || 0);
      out.push({ comp: c, kept, replaced, newUnits, transfers, goldNew, unlocksNeeded, difficulty, styleChange, score });
    }
    out.sort((a, b) => b.score - a.score);
    return out;
  }

  return {
    unit, item, comp, roles, coreUnits, isStar3, activeTraits, nonUniqueActive, boardAtLevel, earlyBoard, positions,
    scoreComps, itemFit, craftPlan, augmentProfile, augmentInfo, rollLevel, transition, pivots, componentDemand, wantedItems,
    COMPONENTS,
  };
}
