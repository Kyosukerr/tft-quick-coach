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
// Parcours de niveaux habituel par style : niveau visé à chaque stage de STAGES (après l'achat d'XP).
// Règle générale des guides (fast 8 : 6 en 3-2, 8 en 4-2), pas une donnée propre à chaque compo.
export const LEVEL_PATH = {
  reroll1: [3, 4, 5, 5, 6, 7, 7, 8, 8],
  reroll2: [3, 4, 5, 6, 6, 7, 8, 8, 8],
  reroll3: [4, 5, 6, 6, 7, 7, 8, 8, 9],
  fast8: [4, 5, 6, 7, 7, 8, 8, 8, 9],
  fast9: [4, 5, 6, 7, 7, 8, 8, 9, 9],
};
// Plan du 2-1 (compos fast) : A = série de victoires (parcours habituel), B = série de défaites
// volontaire puis stabilisation au 3-2 (BunnyMuffins, TFTSense : niv. 5 au 2-7, 6 au 3-2, 7 au 3-5, 8 au 4-1).
export const planPath = (style, plan) => plan === "B" ? [3, 4, 6, 7, 8, ...LEVEL_PATH[style].slice(5)] : LEVEL_PATH[style];
// Les 3 questions du 2-1 : 2 ou 3 oui → A, 1 → attendre un round au niveau 3, 0 → B
export const PLAN_CHECKS = [
  ["duo", "Un 2★ devant (tank) et un 2★ derrière (dégâts)"],
  ["item", "Un objet complet qui va sur ce 2★"],
  ["aug", "Un augment fort maintenant (combat ou objet), ou un lobby faible (regarde 2-3 plateaux)"],
];
export const planVerdict = (checks = []) => (checks.length >= 2 ? "A" : checks.length === 1 ? "wait" : "B");
// Premier stage du parcours où la compo roule (niveau de roll atteint, stage de roll passé)
export const rollStage = (style) => STAGES.find((st, i) => LEVEL_PATH[style][i] >= STYLES[style].rollLevel && stageNum(st) >= STYLES[style].rollFrom);
export const DIRECTIONS = [
  { id: "AD", label: "AD" }, { id: "AP", label: "AP" }, { id: "AS", label: "Vitesse d'att." },
  { id: "BRUISER", label: "Bruiser" }, { id: "MIX", label: "Items mixtes" }, { id: "REROLL", label: "Reroll" },
  { id: "FAST8", label: "Fast 8" }, { id: "FAST9", label: "Fast 9" },
];
const TIER_BONUS = { S: 1.5, A: 1, B: 0.5, C: 0 };
const TIER_SCORE = { S: 4, A: 2.5, B: 1, C: 0 };
// Coût maximal raisonnable d'une unité selon le niveau du joueur (pour les plateaux intermédiaires)
const MAX_COST = { 1: 1, 2: 2, 3: 2, 4: 3, 5: 3, 6: 4, 7: 4, 8: 5, 9: 7, 10: 7, 11: 7 };
// Chances de boutique : coût max à chercher en roulant (1 copie) et coût max à viser en 2★
const ROLL_CAP1 = { 1: 1, 2: 2, 3: 2, 4: 3, 5: 3, 6: 3, 7: 4, 8: 4, 9: 5, 10: 5, 11: 5 };
const ROLL_CAP2 = { 1: 1, 2: 2, 3: 2, 4: 2, 5: 3, 6: 3, 7: 3, 8: 4, 9: 4, 10: 4, 11: 4 };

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

  // --- Disponibilité (déblocages) --------------------------------------------------------
  // Une unité à débloquer n'est jouable que si elle est cochée « débloquée » ou déjà possédée.
  // Statut « contesté » (sources contradictoires) : considérée jouable mais signalée comme incertaine.
  function availability(input = {}) {
    const unlocked = new Set(input.unlocked || []);
    const owned = new Set((input.champs || []).map((c) => c.id));
    const avail = (id) => {
      const u = unit(id);
      if (!u) return false;
      if (!u.unlock || owned.has(id) || unlocked.has(id)) return true;
      return u.unlock.status === "contesté";
    };
    avail.uncertain = (id) => { const u = unit(id); return !!u?.unlock && u.unlock.status === "contesté" && !unlocked.has(id) && !owned.has(id); };
    return avail;
  }
  const ALL = Object.assign(() => true, { uncertain: () => false });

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
  // avail : fonction de disponibilité (par défaut : guide théorique, tout est disponible).
  function boardAtLevel(c, level, avail = ALL) {
    const final = c.board;
    // Plateau donné par le guide pour ce niveau (champ « levels ») : prioritaire s'il est jouable
    const given = c.levels?.[level];
    if (given && given.every((id) => avail(id))) return { units: given, temp: given.filter((id) => !final.includes(id)), given: true };
    if (avail !== ALL && final.some((id) => !avail(id))) {
      // Smeech verrouillé : plateau de quête vérifié (8 traits non uniques) s'il existe
      if (level >= 9 && final.includes("smeech") && !avail("smeech")) {
        const route = smeechRoute(c, avail);
        if (route.ok) return { units: route.units, temp: route.added, quest: route };
      }
    } else if (level >= final.length) return { units: final.slice(0, level), temp: [] };
    const maxCost = MAX_COST[level] ?? 7;
    const unlockOk = (u) => !u.unlock || !u.unlock.level || u.unlock.level <= level;
    const fits = (id) => { const u = unit(id); return u && avail(id) && u.cost <= maxCost && (unlockOk(u) || avail !== ALL) && !(u.cost >= 7 && level < 9); };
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

  // Quête de Smeech : 8 traits non uniques actifs, niveau 9 (déblocage PBE, SenseOS).
  // Cherche, sans Smeech, l'ajout le moins cher (1 unité, sinon 2 en retirant une unité non clé)
  // qui atteint 8 traits, en supposant les unités 2★ (K/DA compte les étoiles).
  const SMEECH_TRAITS = 8;
  function smeechRoute(c, avail = ALL) {
    const level = Math.max(9, unit("smeech")?.unlock?.level || 9);
    const base = c.board.filter((id) => id !== "smeech" && avail(id));
    const count = (ids) => nonUniqueActive(activeTraits(ids, () => 2));
    const pool = db.champions.filter((u) => !base.includes(u.id) && u.id !== "smeech" && u.cost <= 5 && avail(u.id) && !u.unlock)
      .sort((a, b) => a.cost - b.cost);
    const result = (units, added, removed = []) => ({ ok: true, level, units, added, removed, traits: count(units), need: SMEECH_TRAITS, swap: added[0] || null });
    if (base.length < level) {
      if (count(base) >= SMEECH_TRAITS) return result(base, []);
      for (const u of pool) if (count([...base, u.id]) >= SMEECH_TRAITS) return result([...base, u.id], [u.id]);
    }
    // Remplacer une unité non clé + en ajouter une
    const core = new Set(coreUnits(c));
    for (const out of base.filter((id) => !core.has(id))) {
      const rest = base.filter((id) => id !== out);
      for (const u of pool) {
        if (rest.length + 1 > level) break;
        if (count([...rest, u.id]) >= SMEECH_TRAITS) return result([...rest, u.id], [u.id], [out]);
      }
    }
    return { ok: false, level, units: base, added: [], removed: [], traits: count(base), need: SMEECH_TRAITS };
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
    const augs = augNames(input).map(augmentProfile);
    const avail = availability(input);

    const results = [];
    for (const c of db.comps) {
      if (contested.has(c.id)) continue;
      const planB9 = input.plan === "B" && c.style === "fast9";
      const reasons = [];
      // Le rang pèse davantage qu'en pivot : avec beaucoup de composants, presque toutes les compos « collent »
      let score = TIER_SCORE[c.tier] || 0;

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
      // Au-delà de 4 composants, chacun compte moins : sinon tout le stock « colle » à toutes les compos
      const fit = assignComponents(c, components);
      const useful = fit.useful;
      score += components.length > 4 ? fit.score * Math.sqrt(4 / components.length) : fit.score;
      const itemsDetail = itemBreakdown(c, components, items, avail);
      if (components.length + items.length) reasons.push(itemsDetail.text);

      // Champions possédés
      let kept = 0;
      for (const [id, stars] of owned) {
        if (c.board.includes(id)) { kept++; score += 2 + (stars - 1) * 1.5 + (coreUnits(c).slice(0, 2).includes(id) ? 2 : 0); }
        else if ((c.early || []).some((e) => e.u === id)) score += 0.7;
      }
      if (owned.size) reasons.push(`Champions gardés : ${kept}/${owned.size}`);

      // Augments pris (jusqu'à 3) : chacun compte, un augment inutile pénalise
      if (augs.length) {
        const fits = augs.map((a) => [a.name, a.fitFor(c)]);
        score += fits.reduce((t, [, f]) => t + f, 0);
        const helps = fits.filter(([, f]) => f > 0).map(([n]) => n);
        if (helps.length) reasons.push(`Augment${helps.length > 1 ? "s" : ""} ${helps.join(" + ")}`);
      }
      // Unités clés verrouillées : la compo reste une cible, mais passe après ce qui est jouable
      const lockedCore = roles(c).filter((r) => r.role !== "holder" && !avail(r.u)).map((r) => r);
      for (const r of lockedCore) score -= r.role === "carry" ? 2.5 : 1;
      if (lockedCore.length) reasons.push(`🔒 ${lockedCore.map((r) => unit(r.u).name).join(", ")} à débloquer`);
      // Compo contestée voisine (même carry)
      if (coreUnits(c).slice(0, 2).some((u) => contestedCarries.has(u))) { score -= 4; reasons.push("Partage un carry contesté"); }

      // Faisabilité dans la situation (stage, PV, niveau, or) : « jouable maintenant » ou « cible »
      const blockers = [];
      const lockedKey = lockedCore.filter((r) => r.role === "carry" || r.role === "tank");
      if (lockedKey.length) blockers.push(`débloquer ${lockedKey.map((r) => unit(r.u).name).join(" et ")}`);
      const s = input.stage ? stageNum(input.stage) : null;
      const hp = input.hp, gold = input.gold, lvl = input.level, state = input.state;
      const low = hp != null && ((s != null && s >= 4.1 && hp <= 40) || hp <= 25);
      const ownsCore = coreUnits(c).slice(0, 3).some((id) => owned.has(id));
      if (c.style === "fast9" && (low || (state === "lose" && s != null && s >= 4.1))) { score -= 3; blockers.push("stabiliser avant un fast 9"); }
      if (c.style === "fast9" && gold != null && gold < 30 && s != null && s >= 4.2) { score -= 2; blockers.push("reconstruire ton économie (fast 9)"); }
      if (c.style.startsWith("reroll") && s != null && s >= STYLES[c.style].rollFrom + 0.4 && !ownsCore) { score -= 2.5; blockers.push("trop tard pour un reroll sans ses unités"); }
      if (c.style.startsWith("reroll") && lvl != null && lvl > STYLES[c.style].rollLevel + 1 && !ownsCore) { score -= 1.5; blockers.push("niveau déjà au-delà du reroll"); }
      if (c.style === "fast8" && s != null && s >= 4.2 && lvl != null && lvl < 7 && gold != null && gold < 20) { score -= 1.5; blockers.push("atteindre le niveau 8"); }
      if (low && c.diff === "difficile") score -= 1.5;
      if (planB9) { score -= 3; blockers.push("finir en fast 9 après un Plan B (série de défaites)"); }
      const playable = blockers.length === 0;

      results.push({ comp: c, score, reasons, usefulComponents: useful, itemsHit: ownedItemsHit, itemsDetail, kept, playable, blockers });
    }
    results.sort((a, b) => b.score - a.score);
    return results;
  }
  const label = (d) => DIRECTIONS.find((x) => x.id === d)?.label || d;

  // Objets : composants compatibles / recettes réalisables / objets complets déjà prêts
  function itemBreakdown(c, components = [], items = [], avail = ALL) {
    const compatible = assignComponents(c, components).useful;
    const plan = craftPlan(c, components, items, avail).plan;
    const recipes = plan.filter((p) => p.from === "craft").length;
    const wanted = new Set(wantedItems(c).map((w) => w.name));
    const ready = items.filter((i) => wanted.has(i)).length;
    const parts = [];
    if (components.length) parts.push(`composants compatibles ${compatible}/${components.length}`);
    if (components.length) parts.push(`recettes ${recipes}`);
    if (items.length) parts.push(`objets prêts ${ready}/${items.length}`);
    const txt = parts.join(" · ");
    return { compatible, recipes, ready, components: components.length, items: items.length, text: txt.charAt(0).toUpperCase() + txt.slice(1) };
  }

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
  // Porteur jouable maintenant pour les objets d'une unité verrouillée
  function holderFor(c, r, avail, taken = new Set()) {
    const ok = (id) => id && id !== r.u && avail(id) && !taken.has(id);
    const want = new Set(r.items);
    const early = (c.early || []).filter((e) => ok(e.u));
    const byItems = early.find((e) => (e.items || []).some((n) => want.has(n)));
    if (byItems) return byItems.u;
    const pos = unit(r.u)?.pos;
    const sameTrait = c.board.concat(early.map((e) => e.u)).filter(ok)
      .filter((id) => !roles(c).some((x) => x.u === id && x.role !== "holder"))
      .sort((a, b) => (unit(b).pos === pos) - (unit(a).pos === pos) || unit(a).cost - unit(b).cost);
    return sameTrait[0] || early[0]?.u || null;
  }

  function craftPlan(c, components = [], items = [], avail = ALL) {
    const pool = [...components];
    const plan = [];
    const usedItems = new Set();
    const holders = new Map();
    const target = (r) => {
      if (avail(r.u)) return { on: r.u, for: null };
      if (!holders.has(r.u)) holders.set(r.u, holderFor(c, r, avail, new Set(holders.values())));
      return { on: holders.get(r.u), for: r.u };
    };
    for (const r of roles(c)) {
      if (r.role === "holder" && !avail(r.u)) continue; // objets secondaires : attendre l'unité
      const t = target(r);
      if (!t.on) continue;
      for (const name of r.items) {
        if (items.includes(name) && !usedItems.has(name)) { usedItems.add(name); plan.push({ name, on: t.on, for: t.for, role: r.label, from: "owned" }); continue; }
        const it = item(name);
        if (it?.kind !== "completed") continue;
        const [a, b] = it.recipe;
        const ia = pool.indexOf(a);
        if (ia < 0) continue;
        pool.splice(ia, 1);
        const ib = pool.indexOf(b);
        if (ib < 0) { pool.push(a); continue; }
        pool.splice(ib, 1);
        plan.push({ name, on: t.on, for: t.for, role: r.label, from: "craft", recipe: [a, b] });
      }
    }
    const extraItems = items.filter((i) => !usedItems.has(i));
    return { plan, leftover: pool, extraItems };
  }

  // --- Augments -------------------------------------------------------------------------
  // Profil d'augment : champs structurés de data/augments.json (relus à la main depuis le texte du jeu).
  const ECON_LABEL = { or: "or", xp: "XP", actualisations: "actualisations", champion: "champions" };
  function augmentProfile(name) {
    const a = augByName.get(name) || { name, confidence: "inconnu", gains: [] };
    const desc = (a.desc || "").toLowerCase();
    const gives = (a.components || []).filter((p) => COMPONENTS.includes(p));
    const completedGiven = (a.items || []).filter((i) => item(i)?.kind === "completed");
    const econ = [...new Set((a.gains || []).map((x) => ECON_LABEL[x.type]).filter(Boolean))];
    const traitName = a.trait || null;
    const hero = a.hero || null;
    const emblem = !!traitName && new RegExp(`${traitName.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")} Emblem`, "i").test(a.desc || "");
    const givenItems = db.items.filter((i) => i.kind === "completed" && (a.desc || "").includes(i.name)).map((i) => i.name);

    function fitFor(c) {
      let s = 0;
      if (c.augments?.includes(name)) s += 4;
      if (traitName) {
        const n = traitUnits(c, traitName) + (emblem ? 1 : 0);
        s += n >= 3 ? 5 + Math.min(n - 3, 3) * 0.5 : n === 2 ? 1 : -4;
      }
      // Augment héros : transforme une unité précise, utile seulement si la compo la joue
      if (hero) s += coreUnits(c).slice(0, 3).includes(hero) ? 6 : c.board.includes(hero) ? 3 : -4;
      if (!traitName && !hero) s += Math.min(1.5, (a.champions || []).filter((id) => c.board.includes(id)).length * 0.5);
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
    return { ...a, gives, completedGiven, econ, trait: traitName, hero, emblem, givenItems, fitFor };
  }
  const augNames = (input = {}) => [...new Set((input.augments || (input.augment ? [input.augment] : [])).filter(Boolean))].slice(0, 3);

  // Ce que les augments pris changent pour une compo : palier du trait, porteur de l'emblème,
  // unités et objets donnés, héros. Règles de l'appli, pas un guide.
  function augmentPlan(c, names = []) {
    const lines = [];
    const planned = new Map(roles(c).map((r) => [r.u, r.items.length]));
    const takenHolders = new Set();
    for (const name of [...new Set(names)].filter(Boolean)) {
      const p = augmentProfile(name);
      const out = [];
      if (p.hero) {
        const u = unit(p.hero);
        out.push(c.board.includes(p.hero) ? `${u.name} devient sa version héros : garde-le dans le plateau${coreUnits(c).slice(0, 3).includes(p.hero) ? ", c'est une unité clé" : ""}.` : `${u.name} n'est pas dans ${c.name} : augment peu utile ici.`);
      }
      if (p.trait) {
        const n = traitUnits(c, p.trait);
        const bp = traitByName.get(p.trait)?.breakpoints || [];
        const total = n + (p.emblem ? 1 : 0);
        const tier = bp.filter((b) => b <= total).pop();
        let txt = `${p.trait} : ${n} unité${n > 1 ? "s" : ""} dans le plateau final${p.emblem ? " + l'emblème" : ""} → ${tier ? `palier ${tier} actif` : "palier non atteint"} (paliers ${bp.join("/")}).`;
        if (p.emblem) {
          const holder = c.board.filter((id) => !unit(id).traits.includes(p.trait) && !takenHolders.has(id) && id !== "smeech")
            .sort((x, y) => (planned.get(x) || 0) - (planned.get(y) || 0) || unit(y).cost - unit(x).cost)[0];
          if (holder) { takenHolders.add(holder); txt += ` Emblème ${p.trait} sur ${unit(holder).name} (pas ${p.trait}, emplacement d'objet libre).`; }
        }
        out.push(txt);
      }
      const given = p.champions || [];
      if (given.length && !p.hero) {
        const inB = given.filter((id) => c.board.includes(id)), outB = given.filter((id) => !c.board.includes(id));
        out.push([inB.length ? `${inB.map((id) => unit(id).name).join(", ")} : fait${inB.length > 1 ? "nt" : ""} partie du plateau final` : "",
          outB.length ? `${outB.map((id) => unit(id).name).join(", ")} : unité${outB.length > 1 ? "s" : ""} de transition, à vendre une fois remplacée${outB.length > 1 ? "s" : ""}` : ""].filter(Boolean).join(" ; ") + ".");
      }
      for (const it of p.givenItems) {
        const r = roles(c).find((x) => x.items.includes(it));
        out.push(r ? `${it} : sur ${unit(r.u).name}, déjà prévu dans la compo.` : `${it} : sur ${unit((c.tank || c.carry).u).name} faute de porteur prévu.`);
      }
      if (out.length) lines.push({ aug: name, kind: p.kind, fit: p.fitFor(c), lines: out });
    }
    return lines;
  }
  const traitUnits = (c, t) => c.board.filter((id) => unit(id)?.traits.includes(t)).length;

  function augmentInfo(name) {
    const p = augmentProfile(name);
    const scored = db.comps.map((c) => ({ comp: c, fit: p.fitFor(c), listed: !!c.augments?.includes(name) })).sort((a, b) => b.fit - a.fit);
    const good = scored.filter((x) => x.fit >= 2);
    const bad = scored.filter((x) => x.fit < 0);
    const gainTxt = (p.gains || []).map((x) => `${x.value ? x.value : x.type}${x.when ? ` (${x.when})` : ""}`);
    const econText = p.confidence === "inconnu" ? "Effet inconnu : impact non évaluable." : p.econ.length ? `Apporte : ${gainTxt.join(" ; ")}.` : gainTxt.length ? `Donne : ${gainTxt.join(" ; ")}. Pas d'or, d'XP ni de champion.` : "Pas d'effet direct sur l'économie.";
    let transition = "Neutre pour les transitions.";
    if (p.transforms) transition = p.transforms;
    else if (p.hero) transition = `Engage vers ${unit(p.hero)?.name || p.hero} : la compo doit le jouer.`;
    else if (p.trait) transition = `Engage vers ${p.trait} : pivot plus coûteux ensuite.`;
    else if (p.gives.length) transition = `Donne ${p.gives.map((g) => item(g)?.fr || g).join(", ")} : oriente vers les compos qui utilisent ce composant.`;
    else if (p.completedGiven.length) transition = `Donne ${p.completedGiven.join(", ")} : choisis un porteur qui l'utilise.`;
    else if (p.econ.length) transition = "Garde toutes les options ouvertes (augment d'économie).";
    const when = [];
    if (p.hero) when.push(`Tu peux jouer ${unit(p.hero)?.name || p.hero} dans ta compo.`);
    if (p.trait) when.push(`Tu as déjà 2-3 unités ${p.trait} ou leurs objets.`);
    if (p.gives.length) when.push(`Tes objets vont vers ${good.slice(0, 2).map((x) => x.comp.name).join(" / ") || "une compo qui utilise ce composant"}.`);
    if (p.econ.includes("actualisations")) when.push("Tu joues reroll ou tu vas rouler beaucoup.");
    if (p.econ.includes("XP")) when.push("Tu veux monter vite (Fast 8 / Fast 9).");
    if (p.conditions) when.unshift(p.conditions);
    if (!when.length) when.push("Choix flexible : bon quand ta direction n'est pas encore fixée.");
    // Unités du trait ou héros : piste quand aucune compo intégrée n'est construite autour
    const traitPool = p.trait ? db.champions.filter((u) => u.traits.includes(p.trait)).map((u) => u.id) : [];
    return { aug: p, good, bad, econText, transition, when, traitPool };
  }

  // Recherche d'augment : nom anglais ou français, trait, héros, mot-clé ; sans accents ni casse
  const norm = (s) => (s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  function searchAugments(q, list = db.augments) {
    const t = norm(q.trim());
    if (!t) return list;
    const hit = (a) => [a.name, a.fr, a.trait, a.hero && unit(a.hero)?.name, ...(a.terms || [])].some((x) => norm(x).includes(t));
    const starts = (a) => norm(a.name).startsWith(t) || norm(a.fr).startsWith(t) ? 0 : 1;
    return list.filter(hit).sort((a, b) => starts(a) - starts(b));
  }

  // Comparer les augments proposés (jusqu'à 3) pour la partie en cours.
  // Critère : ce que chacun apporte à la compo visée (ou à la meilleure compo jouable), sans probabilité.
  function compareAugments(names, input = {}) {
    // Même référence pour tous : la compo choisie, sinon la meilleure compo jouable sans augment
    const auto = !input.compId;
    const taken = augNames(input);
    const ranked0 = auto ? scoreComps({ ...input, augments: taken, augment: null }) : [];
    const target = input.compId ? comp(input.compId) : (ranked0.find((r) => r.playable) || ranked0[0])?.comp || null;
    const rows = names.filter(Boolean).slice(0, 3).map((name) => {
      const p = augmentProfile(name);
      const ranked = scoreComps({ ...input, augments: [...taken.filter((x) => x !== name), name].slice(-3), augment: null });
      const best = ranked.find((r) => r.playable) || ranked[0];
      const fitTarget = target ? p.fitFor(target) : null;
      const fitBest = best ? p.fitFor(best.comp) : 0;
      const known = p.confidence !== "inconnu";
      const value = (target ? fitTarget : fitBest) + (p.econ.length ? 0.5 : 0) - (p.transforms ? 0.5 : 0) - (known ? 0 : 3);
      const pros = [], cons = [];
      if (target && fitTarget > 0) pros.push(`sert ${target.name}`);
      if (target && fitTarget < 0) cons.push(`peu utile à ${target.name}`);
      if (!target && best) pros.push(`oriente vers ${best.comp.name}`);
      if (p.econ.length) pros.push(`apporte ${p.econ.join(", ")}`);
      if (p.gives.length || p.completedGiven.length) pros.push(`donne ${[...p.completedGiven, ...p.gives.map((x) => item(x)?.fr || x)].join(", ")}`);
      if (p.transforms) cons.push("modifie ton banc ou ton plateau");
      if (p.conditions && /Risqué|seulement|demandent/.test(p.conditions)) cons.push(p.conditions);
      if (!known) cons.push("effet inconnu");
      return { name, profile: p, best: best?.comp || null, fitTarget, value, pros, cons, known };
    });
    const sorted = [...rows].sort((a, b) => b.value - a.value);
    const pick = sorted[0] && (sorted.length < 2 || sorted[0].value > sorted[1].value) ? sorted[0].name : null;
    return { rows, pick, target, auto };
  }

  // --- Roll ou Level ----------------------------------------------------------------------
  // Règles générales de rythme (standards TFT), pas des statistiques du Set 19.
  function rollLevel({ stage = "3-2", state = "stable", hp = null, level = null, gold = null, style = "fast8", compId = null } = {}) {
    const s = stageNum(stage);
    const st = STYLES[style] || STYLES.fast8;
    const lvl = level ?? defaultLevel(s, style);
    const g = gold;
    const critical = hp != null && ((s >= 4.1 && hp <= 30) || (s >= 3.2 && hp <= 20));
    const low = hp != null && state !== "win" && ((s >= 4.1 && hp <= 50) || (s >= 3.2 && hp <= 40));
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
        why.push(lvl < 8 ? "Les 3★ devraient être faits : monte pour ajouter du front et des 4-5 coûts." : "Les 3★ devraient être faits : roule pour passer en 2★ ton front et tes 4-coûts.");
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
        if (lvl < 9 && state !== "lose" && !low && (g == null || g >= 40)) { action = "PUSH LEVEL 9"; keep = 10; why.push(`${state === "win" ? "Tu gagnes" : "Stable"} avec de l'or : monte 9 et cherche tes 5-coûts.`); }
        else if (lvl >= 9) { action = "ROLL"; keep = 0; why.push("Au 9 : roule pour les 5-coûts et les 2★."); }
        else { action = "ROLL"; keep = 10; why.push(state === "lose" ? "Tu perds : renforce ton plateau au 8 avant de viser le 9." : "PV trop bas pour le 9 : améliore ton plateau au 8."); }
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
        if (lvl < 9 && (g == null || g >= 40) && state !== "lose") { action = "PUSH LEVEL 9"; keep = 0; why.push("Monte 9 puis roule pour les 5-coûts."); }
        else if (lvl < 9 && state === "lose") { action = "ROLL"; keep = 20; why.push("Tu perds : stabilise au 8 (tank et carry 2★) puis vise le 9 dès que tu gagnes à nouveau."); }
        else { action = "ROLL"; keep = 0; why.push(lvl >= 9 ? "Roule pour les 5-coûts et les 2★." : "Pas assez d'or pour le 9 : roule pour stabiliser."); }
      }
    }

    // --- Faisabilité : aucune action ne doit dépasser l'or disponible --------------------
    // L'XP restante avant le niveau suivant n'est pas saisie : la montée est donnée sous condition.
    const XP_COST = 4, ROLL_COST = 2;
    let condition = null;
    const repli = (critical || (state === "lose" && low)) ? "roule avec l'or disponible pour stabiliser" : "garde ton or et monte au round suivant";
    if (action === "LEVEL UP" || action === "PUSH LEVEL 9") {
      const target = action === "PUSH LEVEL 9" ? 9 : Math.min(lvl + 1, 10);
      if (g != null && g < XP_COST) {
        const wanted = action;
        action = "SAVE GOLD"; keep = null;
        why.length = 0;
        why.push(`${g} or : impossible d'acheter de l'XP ce round (4 or par achat).`);
        why.push(critical ? "Seule dépense possible : vends les unités du banc hors plan pour payer quelques actualisations." : `Joue le round et vise le niveau ${target} dès que tu as l'or${wanted === "PUSH LEVEL 9" ? " (70 or idéalement)" : ""}.`);
      } else {
        const budget = g != null ? Math.max(0, g - (keep ?? 0)) : null;
        condition = budget != null
          ? (budget >= XP_COST
            ? `Monte au niveau ${target} si l'XP qui te manque coûte ${budget} or ou moins. Sinon : ${repli}.`
            : `Monte au niveau ${target} seulement si 4 à ${g} or d'XP suffisent (tu passerais sous ${keep} or). Sinon : ${repli}.`)
          : `Monte au niveau ${target} si tu as l'or pour l'XP restante. Sinon : ${repli}.`;
        if (budget != null && budget < XP_COST) keep = 0;
      }
    }
    if (["ROLL", "STABILISE", "SLOW ROLL"].includes(action) && g != null) {
      const spend = Math.max(0, g - (keep ?? 0));
      if (spend < ROLL_COST) {
        const wasUrgent = action !== "SLOW ROLL";
        action = "SAVE GOLD";
        why.length = 0;
        if (g < ROLL_COST) why.push(`${g} or : aucune actualisation possible ce round.`);
        else why.push(`${g} or : rouler te ferait passer sous ${keep} or. Garde l'intérêt.`);
        if (wasUrgent && critical) why.push("Vends les unités du banc hors plan pour payer des actualisations, et repositionne-toi contre le plus fort.");
        else why.push("Joue le round avec ton plateau actuel et roule au prochain.");
        keep = null;
      } else why.push(`Dépense ${spend} or en actualisations, garde ${keep ?? 0} or.`);
    } else if (action === "SAVE GOLD" && g != null && keep != null) {
      why.push(g >= keep ? `Tu as ${g} or : ne dépense pas sous ${keep}.` : `Remonte à ${keep} or avant de dépenser.`);
    }
    const interest = g != null ? Math.min(5, Math.floor(g / 10)) : null;

    let look = [];
    if (compId && comp(compId)) look = lookFor(comp(compId), action === "PUSH LEVEL 9" ? 9 : Math.max(lvl, 1), availability(arguments[0] || {}));
    return { action, keep, why, condition, interest, level: lvl, style, look };
  }
  const fmtStage = (n) => `${Math.floor(n)}-${Math.round((n % 1) * 10)}`;
  // Niveau habituel en arrivant au stage, avant l'achat d'XP du round (niveau inconnu)
  function defaultLevel(s, style) {
    if (s >= 6.1) return style === "fast9" ? 9 : 8;
    if (s >= 5.1) return 8; if (s >= 4.2) return 7; if (s >= 4.1) return style === "reroll3" ? 7 : 6;
    if (s >= 3.5) return 6; if (s >= 3.2) return 5; if (s >= 2.5) return 4; return 3;
  }
  // Unités à chercher en roulant à un niveau donné
  function lookFor(c, level, avail = ALL) {
    const maxCost = MAX_COST[Math.min(level, 11)] ?? 7;
    return coreUnits(c).filter((id) => c.board.includes(id) && unit(id).cost <= maxCost && avail(id))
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
    const avail = availability(input);
    const now = boardAtLevel(c, lvl, avail);
    const next = boardAtLevel(c, Math.min(lvl + 1, 10), avail);
    const keepIds = [...owned.keys()].filter((id) => c.board.includes(id));
    const holdTemp = [...owned.keys()].filter((id) => !c.board.includes(id) && now.units.includes(id));
    const sell = [...owned.keys()].filter((id) => !keepIds.includes(id) && !holdTemp.includes(id));
    const buy = now.units.filter((id) => !owned.has(id));
    const upgrade = coreUnits(c).filter((id) => owned.has(id) && owned.get(id) < (isStar3(c, id) ? 3 : 2));
    const craft = craftPlan(c, input.components || [], input.items || [], avail);
    const decision = rollLevel({ ...input, style: c.style, compId: c.id, level: lvl });
    // Unités du plan pas encore jouables : condition + porteur en attendant
    const prepare = [...new Set([...c.board, ...coreUnits(c)])].filter((id) => !avail(id)).map((id) => {
      const r = roles(c).find((x) => x.u === id);
      const u = unit(id);
      const carries = r && r.role !== "holder";
      return { id, cond: u.unlock.cond, level: u.unlock.level, holder: carries ? craft.plan.find((p) => p.for === id)?.on || holderFor(c, r, avail) : null, role: carries ? r.label : null };
    });
    const uncertain = c.board.filter((id) => avail.uncertain(id));
    const quest = c.board.includes("smeech") && !avail("smeech") && lvl >= 8 ? smeechRoute(c, avail) : null;
    const unlocks = c.board.map(unit).filter((u) => u.unlock);
    return { comp: c, ranked: ranked.slice(0, 3), level: lvl, now, next, keep: keepIds, holdTemp, sell, buy, upgrade, craft, decision, unlocks, prepare, uncertain, quest };
  }

  // --- Pivots -----------------------------------------------------------------------------
  // Familles d'objets : un objet n'est transférable que vers une compo qui joue sa famille
  const FAMILY = { AD: "AD", CRIT: "AD", AS: "AS", AP: "AP", MANA: "AP", TANK: "TANK" };
  const itemFamilies = (name) => new Set((item(name)?.tags || []).map((t) => FAMILY[t]).filter(Boolean));
  function compFamilies(c) {
    const f = new Set(["TANK"]);
    for (const t of c.tags) { if (t === "BRUISER") f.add("AD"); else if (t !== "MIX") f.add(t); }
    return f;
  }

  function pivots(fromId, input = {}) {
    const from = comp(fromId);
    if (!from) return [];
    const owned = new Set((input.champs || []).map((x) => x.id));
    const base = owned.size ? owned : new Set(from.board);
    const avail = availability(input);
    const realItems = input.items || [];
    const components = input.components || [];
    const estimated = { units: !owned.size, items: !realItems.length && !components.length };
    // Objets réels si saisis ; sinon objets idéaux de la compo de départ (estimation)
    const fromItems = realItems.length ? realItems.map((name) => ({ name, role: null }))
      : estimated.items ? roles(from).filter((r) => r.role !== "holder").flatMap((r) => r.items.map((name) => ({ name, role: r.role }))) : [];
    const lvl = input.level ?? (input.stage ? defaultLevel(stageNum(input.stage), from.style) + 1 : 8);
    const out = [];
    for (const c of db.comps) {
      if (c.id === fromId || (input.contested || []).includes(c.id)) continue;
      if (coreUnits(c).slice(0, 1).some((u) => coreUnits(from).slice(0, 1).includes(u))) continue; // même carry principal : pas un vrai pivot
      if (input.contestedPivot && coreUnits(c).slice(0, 3).includes(from.carry.u)) continue; // contesté : le carry pris ne doit pas porter la nouvelle compo
      const kept = c.board.filter((id) => base.has(id));
      const newUnits = c.board.filter((id) => !base.has(id));
      const replaced = [...base].filter((id) => !c.board.includes(id));
      const crole = roles(c).filter((r) => r.role !== "holder");
      const fams = compFamilies(c);
      const transfers = [];
      for (const it of fromItems) {
        const direct = crole.find((r) => r.items.includes(it.name));
        if (direct) { transfers.push({ name: it.name, to: direct.u, kind: "validé" }); continue; }
        const f = itemFamilies(it.name);
        const fits = [...f].some((x) => fams.has(x));
        if (fits) {
          const tankItem = f.has("TANK") && f.size === 1;
          const holder = tankItem ? c.tank?.u : crole.find((r) => r.role !== "tank" && r.items.some((n) => [...itemFamilies(n)].some((x) => f.has(x))))?.u;
          transfers.push({ name: it.name, to: holder || null, kind: holder ? "temporaire" : "aucune" });
        } else transfers.push({ name: it.name, to: null, kind: "aucune" });
      }
      const compUseful = assignComponents(c, components).useful;
      // Coût minimal : une copie de chaque unité manquante du plateau jouable au niveau visé
      const nowBoard = boardAtLevel(c, Math.min(Math.max(lvl, 4), 10), avail).units;
      const toBuy = nowBoard.filter((id) => !base.has(id));
      const goldMin = toBuy.reduce((sum, id) => sum + unit(id).cost, 0);
      const unlocksLeft = c.board.filter((id) => !avail(id));
      const styleChange = c.style !== from.style;
      const validated = transfers.filter((t) => t.kind === "validé").length;
      const temp = transfers.filter((t) => t.kind === "temporaire").length;
      const lost = transfers.filter((t) => t.kind === "aucune").length;
      const effort = toBuy.length + unlocksLeft.length * 1.5 + (styleChange ? 1.5 : 0) + lost * 0.5 - validated / 2;
      const difficulty = effort <= 4 ? "facile" : effort <= 7 ? "moyenne" : "difficile";
      const score = kept.length * 2 + validated * 2 + temp * 0.5 - lost * 0.75 + compUseful * 0.5 - unlocksLeft.length - (styleChange ? 1 : 0) + (TIER_BONUS[c.tier] || 0);
      out.push({ comp: c, kept, replaced, newUnits, toBuy, transfers, goldMin, goldNew: goldMin, unlocksNeeded: unlocksLeft.length, unlocksLeft, difficulty, styleChange, score, estimated, compUseful, level: lvl });
    }
    out.sort((a, b) => b.score - a.score);
    return out;
  }

  // =====================================================================================
  // Mode « En partie » : quatre raccourcis (roll, objet, contesté, monter/économiser)
  // =====================================================================================
  const activeComp = (input) => (input.compId && comp(input.compId)) || scoreComps(input)[0]?.comp;
  const starsMap = (input) => new Map((input.champs || []).map((x) => [x.id, x.stars || 1]));

  // Liste d'achats pendant le roll : 3 cibles max, dans l'ordre, + règle d'arrêt.
  function rollPlan(input = {}) {
    const c = activeComp(input);
    const s = stageNum(input.stage || "3-2");
    const lvl = input.level ?? defaultLevel(s, c.style);
    const decision = rollLevel({ ...input, style: input.style || c.style, compId: c.id, level: lvl });
    const avail = availability(input);
    const owned = starsMap(input);
    const done = new Set(input.done || []);
    const maxCost = MAX_COST[Math.min(lvl + (decision.action === "PUSH LEVEL 9" ? 1 : 0), 11)] ?? 7;
    const board = boardAtLevel(c, lvl, avail).units;
    const targets = [], replacements = [];
    const seen = new Set();
    const push = (id, target) => {
      if (seen.has(id)) return;
      seen.add(id);
      const u = unit(id);
      if (!u || u.cost > maxCost || (u.cost >= 7 && lvl < 9)) return;
      const L = Math.min(lvl, 11);
      if (u.cost > ROLL_CAP1[L]) return; // trop rare à ce niveau
      if (target > 1 && u.cost > ROLL_CAP2[L]) target = 1; // 2★ irréaliste à ce niveau
      const have = owned.get(id) || 0;
      if (have >= target || done.has(id)) return;
      targets.push({ id, have, target: have ? target : Math.max(target, 1), kind: have ? "upgrade" : "first" });
    };
    // Priorité d'achat : carry, puis tank, puis 2e carry, puis porteurs
    const PRIO = { carry: 0, tank: 1, carry2: 2, holder: 3 };
    for (const r of [...roles(c)].sort((a, b) => PRIO[a.role] - PRIO[b.role])) {
      if (r.role === "holder" && !board.includes(r.u)) continue;
      if (!avail(r.u)) {
        if (r.role !== "holder") replacements.push({ locked: r.u, holder: holderFor(c, r, avail), cond: unit(r.u).unlock.cond, level: unit(r.u).unlock.level });
        continue;
      }
      push(r.u, isStar3(c, r.u) ? 3 : 2);
    }
    // Le reste du plateau : les unités bon marché en 2★ pour stabiliser
    for (const id of board) push(id, unit(id) && unit(id).cost <= ROLL_CAP2[Math.min(lvl, 11)] ? 2 : 1);
    // Reroll : les unités à passer 3★ passent devant les autres cibles
    for (const id of c.style.startsWith("reroll") ? board.filter((x) => isStar3(c, x)) : []) { seen.delete(id); if (!targets.some((t) => t.id === id)) push(id, 3); }
    if (c.style.startsWith("reroll")) targets.sort((a, b) => (b.target === 3) - (a.target === 3));
    const list = targets.slice(0, 3);
    // Règle d'arrêt : seuil d'or et objectif de plateau, séparés
    const g = input.gold;
    const keep = decision.keep ?? (c.style.startsWith("reroll") ? 50 : 20);
    const upgrades = list.filter((t) => t.kind === "upgrade" || t.target > 1);
    const goal = upgrades.length ? upgrades.slice(0, 2).map((t) => `${unit(t.id).name} ${t.target}★`).join(" et ") : "ton plateau complet au niveau " + lvl;
    const stop = {
      gold: g == null ? `Or non saisi : arrête-toi au plus tard à ${keep} or.` : g < 2 ? "0 or utilisable : pas de roll ce round." : keep === 0 ? `Tu peux tout dépenser (${g} or).` : g <= keep ? `Sous ${keep} or : ne roule pas.` : `Arrête à ${keep} or (tu peux dépenser ${g - keep} or).`,
      board: `Ou dès que tu as ${goal}.`,
    };
    const conditions = [];
    if (!(input.champs || []).length) conditions.push("Étoiles non saisies : liste basée sur le plateau type. Touche « fait » quand une cible est atteinte.");
    if (input.level == null) conditions.push(`Niveau supposé : ${lvl}.`);
    const rolls = ["ROLL", "SLOW ROLL", "STABILISE"].includes(decision.action);
    let headline = rolls ? decision.action : `Pas de roll conseillé : ${decision.action}`;
    let fallback = null;
    if (g != null && g < 2) fallback = (input.champs || []).length ? "Vends une unité hors plan du banc si tu dois absolument stabiliser, sinon joue le round." : "Joue le round ; vends les unités du banc hors plan seulement si tu dois stabiliser.";
    else if (!rolls) fallback = "Achète seulement ces cibles si elles passent dans ta boutique gratuite.";
    return { comp: c, level: lvl, decision, targets: list, replacements, stop, conditions, headline, fallback };
  }

  // Conseil d'objet en deux touches : recette, porteur maintenant, destinataire final, maintenant ou attendre.
  const FAMILY_PROFILE = { AD: "un carry AD (dégâts physiques)", AS: "un carry à vitesse d'attaque", AP: "un mage (AP)", TANK: "ton tank de devant" };
  function recipeOf(a, b) {
    const key = [a, b].sort().join("+");
    return db.items.find((i) => i.kind === "completed" && [...i.recipe].sort().join("+") === key) || null;
  }
  function craftAdvice(a, b, input = {}) {
    const it = recipeOf(a, b);
    if (!it) return null;
    const c = input.compId ? comp(input.compId) : null;
    const avail = availability(input);
    const owned = starsMap(input);
    const hasChamps = owned.size > 0;
    const s = input.stage ? stageNum(input.stage) : null;
    const pressure = input.state === "lose" || (input.hp != null && input.hp <= 40);
    let finalRole = null, holderNow = null, profile = null, transfer = false;
    if (c) {
      const rs = roles(c).filter((r) => r.items.includes(it.name));
      finalRole = rs.find((r) => r.role === "carry") || rs.find((r) => r.role !== "holder") || rs[0] || null;
      if (finalRole) {
        const ready = avail(finalRole.u) && (!hasChamps || owned.has(finalRole.u));
        holderNow = ready ? finalRole.u : (holderFor(c, finalRole, avail) || null);
        if (holderNow && hasChamps && !owned.has(holderNow)) {
          const alt = [...owned.keys()].find((id) => unit(id)?.pos === unit(finalRole.u).pos) || [...owned.keys()][0];
          holderNow = alt || holderNow;
        }
        transfer = holderNow && holderNow !== finalRole.u;
      }
    }
    if (!finalRole) {
      const fams = [...itemFamilies(it.name)];
      profile = FAMILY_PROFILE[fams.find((f) => f !== "TANK") || fams[0]] || "l'unité qui en profite le plus";
    }
    // Maintenant ou attendre
    let verdict = "maintenant", reason;
    const demand = c ? componentDemand(c) : new Map();
    const carryItems = c ? roles(c).filter((r) => r.role === "carry" || r.role === "carry2").flatMap((r) => r.items.map((n) => ({ n, u: r.u }))) : [];
    const betterUse = c && !finalRole ? [a, b].map((x) => { const w = carryItems.find((ci) => item(ci.n)?.recipe?.includes(x)); return w ? { x, want: w.n, u: w.u } : null; }).find(Boolean) : null;
    if (pressure) reason = "Fabrique maintenant : tu dois stabiliser, un objet complet vaut plus que deux composants.";
    else if (finalRole && finalRole.role !== "holder") reason = `Objet idéal de ${unit(finalRole.u).name} (${finalRole.label.toLowerCase()}) : fabrique-le.`;
    else if (betterUse) { verdict = "attendre"; reason = `Garde ${item(betterUse.x)?.fr || betterUse.x} si ton plateau tient : ${unit(betterUse.u).name} en a besoin pour ${betterUse.want}.`; }
    else if (c && !finalRole) { verdict = s != null && s >= 4.1 ? "maintenant" : "attendre"; reason = verdict === "attendre" ? `Pas un objet de ${c.name} : garde les composants tant que ton plateau tient.` : `Pas idéal pour ${c.name}, mais au stage ${input.stage} un objet complet aide à tenir.`; }
    else reason = s != null && s <= 2.5 ? "Début de partie : fabriquer tôt aide à enchaîner les victoires." : "Fabrique-le si un porteur en profite tout de suite.";
    // Stock saisi : composants, objets prêts, recettes réalisables (lecture seule)
    const stock = input.components || [];
    const recipes = [];
    for (let i = 0; i < stock.length; i++) for (let j = i + 1; j < stock.length; j++) {
      const r = recipeOf(stock[i], stock[j]);
      if (r && !recipes.includes(r.name)) recipes.push(r.name);
    }
    return { item: it, recipe: [a, b], comp: c, finalHolder: finalRole?.u || null, finalRole: finalRole?.label || null, holderNow, transfer, profile, verdict, reason, stock: { components: stock, items: input.items || [], recipes } };
  }

  // Contesté : meilleur pivot faisable au stage actuel, sinon transition intermédiaire / stabiliser.
  function bestPivot(fromId, input = {}) {
    const list = pivots(fromId, input);
    const avail = availability(input);
    const g = input.gold;
    const s = input.stage ? stageNum(input.stage) : null;
    // Faisable hors budget : déblocages clés disponibles, pas de reroll tardif sans ses unités
    const reachable = (p) => {
      const lockedKey = roles(p.comp).filter((r) => (r.role === "carry" || r.role === "tank") && !avail(r.u));
      if (lockedKey.length) return false;
      if (s != null && s >= 4.5 && p.comp.style.startsWith("reroll") && !p.kept.some((id) => coreUnits(p.comp).includes(id))) return false;
      return true;
    };
    // Budget : le coût minimal ne doit jamais dépasser l'or disponible quand il est connu
    const affordable = (p) => g == null || p.goldMin <= g;
    // Rang C seulement si rien d'autre n'est faisable
    const best = list.find((p) => reachable(p) && affordable(p) && p.comp.tier !== "C") || list.find((p) => reachable(p) && affordable(p)) || null;
    const laterP = best ? null : list.find((p) => reachable(p) && !affordable(p)) || null;
    const later = laterP ? { pivot: laterP, missing: laterP.goldMin - g } : null;
    const intermediate = best ? null : [...list].sort((a, b) => b.kept.length - a.kept.length)[0] || null;
    const stabilize = best ? null : rollLevel({ ...input, style: comp(fromId).style, compId: fromId });
    const condition = best && g == null && best.goldMin > 0 ? `Or non saisi : ce pivot demande environ ${best.goldMin} or d'unités.` : null;
    return { best, later, intermediate, stabilize, condition, others: list.filter((p) => p !== best && reachable(p) && affordable(p)).slice(0, 2) };
  }

  // Placement rapide : règles générales, pas des données du Set 19.
  const THREATS = {
    left: "Carry adverse en face de ton côté gauche",
    right: "Carry adverse en face de ton côté droit",
    dive: "Menace sur mon carry (assassins, sauts)",
  };
  function placementAdvice(c, units, threat) {
    const pos = positions(c, units);
    const taken = new Map(Object.entries(pos).map(([id, p]) => [p.join(","), id]));
    const free = (r, col) => !taken.has(`${r},${col}`);
    const carry = units.includes(c.carry.u) ? c.carry.u : units.find((id) => unit(id).pos !== "front");
    const tank = units.includes(c.tank?.u) ? c.tank.u : units.find((id) => unit(id).pos === "front");
    const moves = [];
    const move = (id, to, why) => { if (id && pos[id]) moves.push({ unit: id, from: pos[id], to, why }); };
    if (threat === "left" || threat === "right") {
      const side = threat === "left" ? 0 : 6;
      const far = threat === "left" ? 6 : 0;
      move(tank, [0, threat === "left" ? 1 : 5], "Ton tank principal se met en face du carry adverse pour l'atteindre vite et encaisser ses tirs.");
      if (carry && pos[carry] && pos[carry][1] === side) move(carry, [3, far], "Ton carry part dans le coin opposé, hors de portée du carry adverse.");
    } else if (threat === "dive") {
      if (carry && pos[carry]) {
        const [r, col] = pos[carry];
        const inward = col <= 3 ? col + 1 : col - 1;
        move(carry, [r, inward], "Décale ton carry d'une case vers l'intérieur : les sauts visent souvent les coins.");
        const guard = units.find((id) => unit(id).pos === "front" && id !== tank) || tank;
        if (guard) move(guard, [Math.max(0, r - 1), col], "Une unité résistante se place devant ton carry pour intercepter les sauts.");
      }
    }
    // Ne garder que des cases libres (ou libérées par le premier déplacement)
    const result = [];
    for (const m of moves.slice(0, 2)) {
      const occupant = taken.get(m.to.join(","));
      if (occupant && occupant !== m.unit && !result.some((x) => x.unit === occupant)) m.swap = occupant;
      result.push(m);
    }
    return { threat, label: THREATS[threat], moves: result, positions: pos, note: "Règle générale de placement, pas une donnée vérifiée du Set 19." };
  }

  // =====================================================================================
  // Guide : une étape par stage, 2 à 5 actions concrètes, sans rien demander d'autre que
  // le résultat du round, les PV, les composants et les augments.
  // =====================================================================================
  const AUG_STAGES = ["2-1", "3-2", "4-2"];
  function ecoAction(d, lvl) {
    const k = d.keep;
    const text = {
      "LEVEL UP": `Monte niveau ${Math.min(lvl + 1, 10)}${k ? `, garde ${k} or` : ""}`,
      "PUSH LEVEL 9": "Monte niveau 9",
      "SAVE GOLD": k ? `N'actualise pas : garde ${k} or ou plus` : "N'actualise pas ce round",
      ROLL: k ? `Actualise jusqu'à ${k} or` : "Actualise tout ton or pour stabiliser",
      "SLOW ROLL": `Actualise seulement l'or au-dessus de ${k ?? 50}`,
      STABILISE: `Actualise un peu pour stabiliser, garde ${k ?? 30} or`,
    }[d.action] || d.action;
    return { kind: "eco", action: d.action, text, why: d.why[0] || "" };
  }

  // Action « niveau et or » du plan A ou B pour les stages clés (null : rythme habituel)
  function planEco(plan, stage, input, rescue, style) {
    const hp = input.hp;
    const st = input.state;
    if (plan === "A") {
      if (stage === "2-1") return { action: "LEVEL UP", big: "NIVEAU 4", text: "Monte niveau 4, slamme tes objets sur ton 2★", why: "Plan A : joue ton plateau le plus fort et gagne chaque round. Garde la série : dépenser 10 à 30 or pour ne pas la casser se rentabilise." };
      if (stage === "2-5") return { action: "LEVEL UP", big: "NIVEAU 5", text: "Monte niveau 5 après le carrousel", why: st === "lose" ? "Tu perds : si ton plateau ne gagne plus, passe en Plan B tout de suite (pas d'XP, éco)." : "Plan A : garde ton plateau le plus fort pour tenir la série." };
      if (stage === "3-2") return { action: "LEVEL UP", big: "NIVEAU 6", text: st === "win" ? "Monte niveau 6 (déjà au 3-1 si la série tient), quelques actualisations si tu as plein de paires" : "Monte niveau 6", why: st === "lose" ? "Série cassée : ne repars pas en série de défaites, renforce ton plateau pour regagner." : "Plan A : niveau 6 au 3-1 ou au 3-2." };
      if (stage === "3-5") return { action: "LEVEL UP", big: "NIVEAU 7", text: "Monte niveau 7 si tu gardes 30 or ou plus après", why: "Sinon reste niveau 6 et économise pour le niveau 8 au 4-2." };
      if (stage === "4-2" && style !== "fast9") return { action: "ROLL", big: "NIVEAU 8 + ROLL", text: "Monte niveau 8 et roule jusqu'à un plateau stable", why: "Stable = carry et tank en 2★ avec leurs objets. Garde 20 à 30 or si possible, puis économise." };
      return null;
    }
    if (stage === "2-1") return { action: "SAVE GOLD", big: "ÉCO", text: "Pas d'XP : augment économie, garde tes paires", why: "Plan B : perds par peu avec des unités vivantes (ne vends pas ton plateau). Niveau 4 au 2-3 seulement s'il te reste 10 or en trop." };
    if (stage === "2-5") return { action: "SAVE GOLD", big: "ÉCO", text: "Carrousel : prends le composant qui manque. Niveau 5 au 2-7", why: st === "win" ? "Tu gagnes sans le vouloir : si ça continue, passe en Plan A." : "Reste sur les dizaines (10, 20, 30…). Achète seulement les paires. Tu dois arriver au 3-2 avec 40 à 50 or." };
    if (stage === "3-2") {
      if (st === "win") return { action: "LEVEL UP", big: "NIVEAU 6", text: "Tu gagnes déjà : monte niveau 6 et roule peu", why: "Ton plateau tient : garde ton or pour le niveau 7." };
      if (hp != null && hp <= 35) return { action: "ROLL", big: "NIVEAU 6 + ROLL", text: "PV bas : monte niveau 6 et roule jusqu'à 0-10 or", why: "Tu ne peux plus perdre beaucoup : achète tous les 2★ possibles. Augment : combat ou objet.", rescue: true };
      return { action: "ROLL", big: "NIVEAU 6 + ROLL", text: "Le tournant : monte niveau 6 puis roule jusqu'à un plateau qui gagne", why: "40-50 or : roule jusqu'à 20-30. 25-40 or : jusqu'à 10 si tu as des paires. Moins de 25 or : niveau 6 seulement. Augment : combat ou objet.", rescue: !!rescue };
    }
    if (stage === "3-5") return { action: "LEVEL UP", big: "NIVEAU 7", text: "Monte niveau 7 si tu as 40 or ou plus", why: `Débloque un 4-coûts qui te stabilise (Jinx, Kayle, Alune) et joue-le tout de suite.${st === "lose" ? " Tu perds encore : dépense maintenant, n'attends pas le stage 4." : ""}` };
    if (stage === "4-1") return hp != null && hp <= 35
      ? { action: "ROLL", big: "ROLL AU 7", text: "Reste niveau 7 et roule pour tes 2★", why: "PV bas : stabilise d'abord, tu monteras au 8 au 4-2.", level: 7 }
      : { action: "ROLL", big: "NIVEAU 8 + ROLL", text: "Monte niveau 8 et roule jusqu'à un plateau stable", why: "Plan B : ta série de défaites est finie, gagne le stage 4." };
    if (stage === "4-2") return st === "win"
      ? { action: "SAVE GOLD", big: "ÉCO", text: "Tu gagnes : n'actualise plus, remonte à 30-50 or", why: "Ton plateau tient : garde l'or pour le niveau suivant." }
      : { action: "ROLL", big: "ROLL → STABLE", text: "Monte niveau 8 si tu es resté au 7, puis roule jusqu'à un plateau stable", why: "Stable = carry et tank en 2★ avec leurs objets. Garde 20 or si possible, puis économise." };
    // Après une série de défaites : le niveau 9 est un luxe, on joue le top 4 au niveau 8
    if (stageNum(stage) >= 5 && style !== "fast9") return st === "lose"
      ? { action: "ROLL", big: "ROLL AU 8", text: "Reste niveau 8 et roule pour tes 2★", why: "Plan B : vise le top 4, le niveau 9 attendra." }
      : { action: "SAVE GOLD", big: "RESTE 8", text: "Reste niveau 8, garde ton or et roule seulement si tu perds", why: "Plan B : vise le top 4. Niveau 9 seulement si tu es parmi les deux premiers." };
    return null;
  }

  function guide(input = {}) {
    const stage = input.stage || "2-1";
    const s = stageNum(stage);
    const idx = STAGES.indexOf(stage);
    const ranked = scoreComps(input);
    const chosen = input.compId ? comp(input.compId) : null;
    // Directions proposées : jouables et pas trop loin de la meilleure (sinon une compo C sans rapport passe)
    const playable = ranked.filter((r) => r.playable);
    const options = playable.filter((r, i) => i === 0 || (r.score >= playable[0].score - 3 && r.comp.tier !== "C")).slice(0, 3).map((r) => r.comp);
    const c = chosen || options[0] || ranked[0].comp;
    const avail = availability(input);
    // Niveau : saisi, sinon le parcours du style (niveau d'arrivée = celui visé au stage précédent)
    // Compo pas encore choisie : rythme fast 8 standard, sans suivre le style de la piste
    const plan0 = ["A", "B"].includes(input.plan) ? input.plan : null;
    const style = chosen || (s >= 4.2 && !plan0) ? c.style : "fast8";
    // Plan A/B : seulement pour les compos fast (un reroll suit déjà son propre rythme)
    const plan = !style.startsWith("reroll") ? plan0 : null;
    const path = planPath(style, plan);
    const onPath = input.level == null && idx >= 0;
    // Niveau saisi : pas de montée proposée, mais les règles de PV s'appliquent à ce niveau
    const target = onPath ? path[idx] : input.level ?? null;
    // PV bas au 4-1 : le joueur est resté niveau 7 (« roll au 7 »), il monte au 8 au 4-2
    const stayed7 = !style.startsWith("reroll") && stage === "4-2" && input.hp != null && input.hp <= 35;
    const arrive = onPath ? (stayed7 ? Math.min(path[idx - 1], 7) : idx ? path[idx - 1] : 3) : target;
    // PV saisis : stabiliser au lieu de suivre le parcours (compos fast ; les reroll roulent déjà)
    const hp = input.hp;
    const fast = !style.startsWith("reroll");
    let rescue = null;
    if (target != null && hp != null) {
      const up = fast && target > arrive && target <= 8; // jamais le niveau 9 à PV bas ; un reroll roule à son niveau
      if (hp <= 35 && (s >= 4.2 || (!fast && s >= STYLES[style].rollFrom))) rescue = { big: up ? `NIVEAU ${target} + ROLL TOUT` : "ROLL TOUT", text: up ? `Monte niveau ${target} puis roule tout ton or` : "Reste à ton niveau et roule tout ton or", why: hp <= 15 ? "Dernières vies : tu peux être éliminé ce round. Roule tout pour le plateau le plus fort possible." : "PV bas : chaque défaite peut te sortir. Vise le Top 4, pas la 1re place.", level: up ? target : arrive };
      else if (fast && s >= 4.1 && s < 4.2 && hp <= 35) rescue = { big: "ROLL AU 7", text: "Roule au niveau 7 maintenant, pas de niveau 8", why: "PV bas au 4-1 : stabilise d'abord, tu monteras au 8 plus tard.", level: Math.min(target, 7) };
      else if (fast && s >= 3.2 && s < 4.1 && hp <= 65 && input.state !== "win") rescue = { big: target > arrive ? `NIVEAU ${target} + ROLL` : "ROLL", text: `${target > arrive ? `Monte niveau ${target} et roule` : "Roule"} jusqu'à un plateau qui tient, garde 20 or si possible`, why: "PV sous 65 au stage 3 : renforce ton plateau maintenant (paires → 2★), sinon tu arrives niveau 8 sans PV.", level: target };
      else if (s >= 4.2 && hp <= 65 && target >= 9 && arrive < 9 && input.state !== "win") rescue = { big: "ROLL AU 8", text: "Reste niveau 8 et roule : pas de niveau 9", why: "PV moyens : le niveau 9 attendra, stabilise au 8.", level: 8 };
      else if (!fast && s >= 3.2 && s < STYLES[style].rollFrom && hp <= 35) rescue = { big: "STABILISE", text: "Roule un peu pour passer tes paires en 2★, garde 20 or", why: "PV bas avant ton stage de reroll : sans plateau, tu n'arriveras pas au roll.", level: target };
    }
    // Plan choisi au 2-1 : conseil propre au plan ; les PV bas passent devant (sauf au 3-2 du plan B, qui roule déjà)
    const pe = plan && idx >= 0 && (input.level == null || input.level <= path[idx]) && (!rescue || (plan === "B" && stage === "3-2")) ? planEco(plan, stage, input, rescue, style) : null;
    // Série de défaites volontaire (PV hauts) avant le stage 4 : on ne monte pas, sauf au 3-2
    const holdLoss = onPath && !rescue && !plan && input.state === "lose" && (hp == null || hp > 65) && s < 4.1 && stage !== "3-2" && target > arrive && fast;
    const lvl = input.level ?? pe?.level ?? (pe ? null : rescue?.level) ?? (holdLoss ? arrive : target) ?? defaultLevel(s, style);
    const comps0 = input.components || [];

    const ask = [];
    if (s >= 2.5) ask.push("result", "hp");
    if (AUG_STAGES.includes(stage)) ask.push("augment");
    if (s < 4.1) ask.push("components");

    const actions = [];
    // 1. La compo : plusieurs directions ouvertes jusqu'au 4-1, puis une seule
    if (!chosen) {
      if (s < 4.1) actions.push({ kind: "comp", text: "Reste ouvert : prends ce qui sert à ces compos", comps: options.length ? options.map((o) => o.id) : [c.id] });
      else if (s < 4.5) actions.push({ kind: "choose", text: `Choisis ta compo maintenant : ${c.name}`, comps: options.length ? options.map((o) => o.id) : [c.id] });
    }
    // Déblocage à préparer bientôt (avant l'or et les objets, qu'il peut changer) : niveau atteint ou presque ; sans niveau, seulement avant le stage 4
    // « avant le carrousel du stage N » : trop tard à partir du N-4
    const late = (u) => { const m = /avant .*stage (\d)/.exec(u.unlock.cond); return m && s >= Number(m[1]) + 0.4; };
    const soon = (u) => !late(u) && (u.unlock.level ? u.unlock.level <= lvl + 2 : s < 4.1);
    const lock = [...new Set([...coreUnits(c), ...c.board])].find((id) => !avail(id) && unit(id).unlock && soon(unit(id)));
    // Composant demandé par le déblocage (ex. Cotte de mailles pour Alistar) : réservé, pas fabriqué
    const lockU = lock && chosen ? unit(lock) : null;
    const reserved = lockU ? (input.components || []).find((n) => item(n)?.kind === "component" && lockU.unlock.cond.includes(`(${n})`)) || null : null;
    const shopUnlock = lockU && /Actualiser la boutique/.test(lockU.unlock.cond);
    const comps = reserved ? (() => { const x = [...comps0]; x.splice(x.indexOf(reserved), 1); return x; })() : comps0;
    // 2. Niveau et or
    const d = rollLevel({ ...input, stage, style, compId: chosen ? c.id : null, level: lvl });
    const isRollStage = onPath && stage === rollStage(style);
    if (pe) actions.push({ kind: "eco", ...pe, plan: true });
    else if (holdLoss) actions.push({ kind: "eco", action: "SAVE GOLD", big: "ÉCO", text: "Série de défaites : ne monte pas, garde ton or", why: `Tes PV sont hauts : économise pour les intérêts et la série. Tu monteras niveau ${target} au stage suivant.` });
    else if (rescue) actions.push({ kind: "eco", action: rescue.big === "STABILISE" ? "STABILISE" : "ROLL", big: rescue.big, text: rescue.text, why: rescue.why, rescue: true });
    else if (onPath && (target > arrive || isRollStage)) {
      const up = target > arrive ? `Monte niveau ${target}` : "";
      const roll = isRollStage ? (style.startsWith("reroll") ? "actualise l'or au-dessus de 50 pour tes 3★" : "actualise jusqu'à tes 2★") : "";
      const slow = isRollStage && style.startsWith("reroll");
      actions.push({ kind: "eco", action: slow ? "SLOW ROLL" : isRollStage ? "ROLL" : "LEVEL UP", big: slow ? (target > arrive ? `NIVEAU ${target} + SLOW ROLL` : "SLOW ROLL") : undefined, text: [up, roll].filter(Boolean).join(" et ").replace(/^a/, (m) => (up ? m : "A")),
        why: slow ? "Reroll : roule seulement l'or au-dessus de 50 à chaque round jusqu'aux 3★, garde tes intérêts." : isRollStage ? `C'est le moment de rouler${chosen ? ` pour ${c.name}` : ""} : niveau ${STYLES[style].rollLevel}, puis économise de nouveau.` : `Rythme ${STYLES[style].label} : niveau ${target} en ${stage}.` });
    } else if (shopUnlock && s < 2.4) actions.push({ kind: "eco", action: "ROLL", big: "ACTUALISE ×4", text: `Actualise 4 fois (8 or) pour débloquer ${lockU.name}, puis garde ton or`, why: lockU.unlock.cond });
    else if (s < 3 && d.action === "SAVE GOLD") actions.push({ kind: "eco", action: "SAVE GOLD", text: "N'actualise pas : garde ton or pour les intérêts", why: "Stage 2 : chaque tranche de 10 or rapporte 1 or par round." });
    else actions.push(ecoAction(d, lvl));
    // 3. Achats : ouverture avant le stage 4 (unités à 3★ d'abord en reroll), cibles de roll ensuite
    const stab = (!!rescue || pe?.action === "ROLL") && s < 4.1;
    const rolling = !!rescue || pe?.action === "ROLL" || isRollStage || ["ROLL", "SLOW ROLL", "STABILISE"].includes(d.action) || s >= 4.1;
    if (rolling) {
      const r = rollPlan({ ...input, stage, compId: c.id, level: lvl });
      let targets = r.targets;
      // Stabiliser au stage 3 : des 2★ d'unités à 1-3 or, pas les 4-coûts de la compo finale
      if (stab) {
        const owned = starsMap(input);
        const cheap = [...new Set([...boardAtLevel(c, lvl, avail).units, ...earlyBoard(c)])].filter((id) => avail(id) && unit(id).cost <= 3 && (owned.get(id) || 0) < 2);
        targets = cheap.slice(0, 4).map((id) => ({ id, have: owned.get(id) || 0, target: 2, kind: owned.has(id) ? "upgrade" : "first" }));
      }
      if (targets.length) actions.push({ kind: "buy", text: "Achète en priorité", targets, stop: stab ? "Arrête dès que ton plateau gagne ou à 20 or." : r.stop.board });
    } else {
      const owned = starsMap(input);
      const pool = c.style.startsWith("reroll") ? c.board.filter((id) => isStar3(c, id) && unit(id).cost <= ROLL_CAP2[Math.min(lvl + 1, 11)]) : [];
      // Nouveautés du plateau de ce niveau d'abord, puis le reste du plateau, puis l'ouverture
      const nowB = boardAtLevel(c, Math.max(lvl, 4), avail).units;
      const before = lvl > 4 ? boardAtLevel(c, lvl - 1, avail).units : [];
      // Tes unités de la compo d'abord, puis ce que la boutique propose vraiment à ce niveau
      const mine = [...owned.keys()].filter((id) => c.board.includes(id) || (c.early || []).some((e) => e.u === id) || nowB.includes(id));
      const L = Math.min(Math.max(lvl, 1), 11);
      const all = [...new Set([...mine, ...pool, ...nowB.filter((id) => !before.includes(id)), ...nowB, ...earlyBoard(c), ...boardAtLevel(c, Math.max(lvl + 1, 4), avail).units])]
        .filter((id) => avail(id) && (owned.get(id) || 0) < (isStar3(c, id) ? 3 : 2));
      const cheap = all.filter((id) => mine.includes(id) || unit(id).cost <= ROLL_CAP2[L]);
      const ids = (cheap.length >= 2 ? cheap : all.filter((id) => unit(id).cost <= ROLL_CAP1[L])).slice(0, 4);
      if (ids.length) actions.push({ kind: "buy", text: pool.length ? "Garde toutes les copies de" : "Achète et garde les paires de", targets: ids.map((id) => ({ id, have: owned.get(id) || 0, target: isStar3(c, id) && c.style.startsWith("reroll") ? 3 : unit(id).cost <= ROLL_CAP2[L] || owned.has(id) ? 2 : 1, kind: owned.has(id) ? "upgrade" : "first" })) });
    }
    // 4. Objets : sans compo avant le 4-1, l'objet le plus polyvalent ; sinon la recette de la compo
    const holdItems = plan === "B" && s < 3.2 && (hp == null || hp > 65);
    if (holdItems && comps.length) actions.push({ kind: "craft", slam: true, text: "Garde tes composants", item: null, why: "Plan B : tu perds exprès. Fabrique tout au 3-2, objet de tank d'abord." });
    const slams = !chosen && s < 4.1 && !holdItems ? slamAll(comps) : [];
    const slam = slams[0] || null;
    if (!chosen && s < 4.1 && !holdItems) {
      if (slam) actions.push({ kind: "craft", slam: true, text: `Fabrique ${slam.item.name}`, item: slam.item.name, recipe: slam.recipe, on: null, profile: slam.tank ? "ton unité de devant la plus solide" : "ta meilleure unité", why: slam.why,
        list: slams.map((p) => ({ item: p.item.name, recipe: p.recipe, on: null, tank: p.tank, why: p.why })) });
      else if (s <= 3.2) actions.push({ kind: "craft", slam: true, text: "Fabrique un objet ce round", item: null, why: "Un objet de tank (Warmog, Gargouille, Vœu du protecteur, Gilet épineux, Griffe du dragon) va dans toutes les compos. Ajoute tes composants (Détails › Affiner) pour savoir lequel." });
    }
    const cp = chosen || s >= 4.1 ? craftPlan(c, comps, input.items || [], avail) : null;
    // Objets de la compo d'abord, puis le reste du stock en objets polyvalents (tank surtout)
    const crafts = cp ? [...cp.plan.filter((p) => p.from === "craft"),
      ...slamAll(cp.leftover).filter((p) => p.tank || p.dir === "MIX" || (c.tags || []).includes(p.dir)).map((p) => ({ name: p.item.name, recipe: p.recipe, on: null, for: null, extra: p.tank ? "objet de tank, sur ton unité de devant" : "objet en plus, sur ta meilleure unité" }))] : [];
    const craft = crafts[0];
    if (slam || (!chosen && s < 4.1) || holdItems) { /* conseil d'objet déjà donné */ }
    else if (craft) actions.push({ kind: "craft", text: crafts.length > 1 ? `Fabrique ${crafts.length} objets` : `Fabrique ${craft.name}`, item: craft.name, recipe: craft.recipe, on: craft.on, for: craft.for,
      list: crafts.map((p) => ({ item: p.name, recipe: p.recipe, on: p.on, for: p.for, extra: p.extra || null })) });
    else if (comps.length >= 2) {
      // Pas d'objet idéal : le conseil « maintenant ou attendre » sur la première recette possible
      let best = null;
      for (let i = 0; i < comps.length && !best; i++) for (let j = i + 1; j < comps.length && !best; j++) {
        const a = craftAdvice(comps[i], comps[j], { ...input, stage, compId: c.id });
        if (a) best = a;
      }
      if (best && best.verdict === "maintenant") actions.push({ kind: "craft", text: `Fabrique ${best.item.name}`, item: best.item.name, recipe: best.recipe, on: best.holderNow, for: best.transfer ? best.finalHolder : null, why: best.reason, profile: best.profile });
      else actions.push({ kind: "craft", text: "Garde tes composants pour l'instant", item: null, why: best?.reason || "" });
    }
    if (comps.length === 1 && !holdItems && !actions.some((a) => a.kind === "craft" && a.item)) {
      const i = actions.findIndex((a) => a.kind === "craft");
      const one = { kind: "craft", slam: !chosen, text: "Garde ton composant", item: null, why: "Un seul composant : fabrique l'objet dès que tu as le 2e (carrousel ou round PvE)." };
      if (i >= 0) actions[i] = one; else actions.push(one);
    }
    if (lock && chosen) actions.push({ kind: "unlock", text: `Prépare le déblocage de ${unit(lock).name}`, unit: lock, cond: unit(lock).unlock.cond, tip: reserved ? `Garde ta ${item(reserved)?.fr || reserved} pour ça : elle n'est pas comptée dans les objets à fabriquer.` : unit(lock).unlock.tip || null });
    // 6. Série : quoi faire du résultat du round avant le stage 4
    if (s >= 2.5 && s < 4.1 && input.state) {
      actions.push({ kind: "streak", text: input.state === "win" ? "Tu gagnes : renforce ton plateau pour garder la série" : input.state === "lose" ? "Tu perds : garde ton or (intérêts), roule seulement si tes PV sont bas" : "Plateau stable : économise" });
    }
    return { stage, prev: STAGES[idx - 1] || null, next: STAGES[idx + 1] || null, comp: c, chosen: !!chosen, options, ask, actions, decision: d, level: lvl,
      plan, askPlan: !style.startsWith("reroll") && !plan && s < 3.1,
      path: STAGES.map((st, i) => ({ stage: st, level: path[i], roll: st === rollStage(style) })),
      shop: shopList(chosen ? [c] : options.length ? options : [c], lvl, avail, rolling) };
  }

  // Objet à fabriquer sans compo : objets de tank d'abord (ils vont sur n'importe quelle unité de
  // devant), puis l'objet de dégâts le plus utilisé, qui indique une direction (AD, AP).
  const TANK_ITEMS = new Set(["Warmog's Armor", "Gargoyle Stoneplate", "Bramble Vest", "Dragon's Claw", "Sunfire Cape", "Protector's Vow", "Crownguard",
    "Spirit Visage", "Adaptive Helm", "Evenshroud", "Ionic Spark", "Steadfast Heart", "Titan's Resolve"]);
  function itemDir(it) {
    const t = new Set(it.tags || []);
    if (t.has("AD") && t.has("AP")) return "MIX";
    return t.has("AP") ? "AP" : t.has("AD") ? "AD" : t.has("AS") ? "AS" : null;
  }
  function slamPlan(components = []) {
    let best = null;
    for (let i = 0; i < components.length; i++) for (let j = i + 1; j < components.length; j++) {
      const it = recipeOf(components[i], components[j]);
      if (!it || it.recipe.some((r) => r === "Spatula" || r === "Frying Pan")) continue;
      const tank = TANK_ITEMS.has(it.name);
      // Objet de dégâts : compos où un carry le porte (les porteurs secondaires ne donnent pas la direction)
      const carriers = db.comps.filter((c) => roles(c).some((r) => r.items.includes(it.name) && (r.role === "carry" || r.role === "carry2")));
      const users = tank ? db.comps.filter((c) => roles(c).some((r) => r.items.includes(it.name))) : carriers.length ? carriers : db.comps.filter((c) => roles(c).some((r) => r.items.includes(it.name)));
      const score = (tank ? 100 : 0) + users.length + 0.5;
      if (!best || score > best.score) best = { item: it, recipe: [components[i], components[j]], tank, users, score };
    }
    if (!best) return null;
    const ORDER = { S: 0, A: 1, B: 2, C: 3 };
    const dir = best.tank ? null : itemDir(best.item);
    const users = [...best.users].sort((a, b) => ORDER[a.tier] - ORDER[b.tier]);
    const DIR = { AP: "l'AP", AD: "l'AD", AS: "la vitesse d'attaque", MIX: "l'AD ou l'AP (objet mixte)" };
    const names = users.slice(0, 3).map((c) => c.name).join(", ");
    const why = best.tank
      ? "Objet de tank : il va dans toutes les compos. Mets-le sur ton unité de devant la plus solide."
      : `Il t'oriente vers ${DIR[dir] || "les compos qui l'utilisent"}${names ? ` : ${names}` : ""}. Mets-le sur ta meilleure unité en attendant.`;
    return { item: best.item, recipe: best.recipe, tank: best.tank, dir, comps: users.slice(0, 3).map((c) => c.id), why };
  }

  // Toutes les recettes à fabriquer avec le stock, la plus polyvalente d'abord
  function slamAll(components = []) {
    const pool = [...components];
    const out = [];
    for (let p = slamPlan(pool); p; p = slamPlan(pool)) {
      out.push(p);
      for (const r of p.recipe) pool.splice(pool.indexOf(r), 1);
    }
    return out;
  }

  // Boutique : unités à prendre si elles apparaissent, sans rien saisir. Compos ouvertes réunies ;
  // une unité utile à plusieurs compos passe devant. Coût limité à ce que le niveau suivant propose.
  function shopList(list, lvl, avail, rolling) {
    const maxCost = MAX_COST[Math.min(lvl + 1, 10)] ?? 7;
    const out = new Map();
    for (const c of list) {
      const key = new Map(roles(c).filter((r) => r.role !== "holder").map((r) => [r.u, r.role]));
      const reroll = c.style.startsWith("reroll");
      const ids = [...(reroll ? c.board.filter((id) => isStar3(c, id)) : []), ...coreUnits(c), ...boardAtLevel(c, Math.min(lvl + 2, 9), avail).units, ...earlyBoard(c)];
      for (const id of new Set(ids)) {
        const u = unit(id);
        if (!u || !avail(id) || u.cost > maxCost) continue;
        const e = out.get(id) || { id, cost: u.cost, comps: [], role: null, target: 1 };
        e.comps.push(c.id);
        if (key.has(id) && !e.role) e.role = key.get(id);
        const pair = u.cost <= 3 || (u.cost === 4 && lvl >= 8);
        const t = reroll && isStar3(c, id) ? 3 : pair && (key.has(id) || rolling) ? 2 : 1;
        e.target = Math.max(e.target, t);
        out.set(id, e);
      }
    }
    const PRIO = { carry: 0, tank: 1, carry2: 2 };
    return [...out.values()].sort((a, b) => b.comps.length - a.comps.length || (PRIO[a.role] ?? 3) - (PRIO[b.role] ?? 3) || a.cost - b.cost).slice(0, 12);
  }

  // Contesté : à quelle compo passer et comment, étape par étape. Rien au-delà de l'or connu.
  function swapPlan(fromId, input = {}) {
    const from = comp(fromId);
    const inp = { ...input, contestedPivot: true, contested: [...new Set([...(input.contested || []), fromId])] };
    const r = bestPivot(fromId, inp);
    const s = input.stage ? stageNum(input.stage) : 3.2;
    const rule = `Change si un autre joueur a déjà ${unit(from.carry.u).name} en 2★ ou plusieurs copies. S'il ne prend qu'une unité secondaire, garde ta compo et remplace seulement cette unité.`;
    if (!r.best) {
      return { from, to: null, rule, stay: { decision: r.stabilize, later: r.later, intermediate: r.intermediate?.comp || null },
        tips: ["Ne roule plus pour les 3★ des unités contestées : vise des 2★.", "Joue les unités que l'autre joueur ne prend pas pour tenir le round."] };
    }
    const p = r.best;
    const PRIO = { carry: 0, tank: 1, carry2: 2, holder: 3 };
    const rank = (id) => { const ro = roles(p.comp).find((x) => x.u === id); return ro ? PRIO[ro.role] : p.comp.board.includes(id) ? 4 : 5; };
    const buy = [...p.toBuy].sort((a, b) => rank(a) - rank(b) || unit(b).cost - unit(a).cost);
    // Carry et tank trop chers pour le niveau actuel : à acheter en montant
    const later = roles(p.comp).filter((r) => r.role !== "holder" && !p.toBuy.includes(r.u) && !p.kept.includes(r.u)).map((r) => r.u);
    const items = p.transfers.map((t) => ({ name: t.name, to: t.to, kind: t.kind }));
    const when = s < 4.1
      ? "Change en douceur : achète les nouvelles unités dans tes boutiques et garde ton plateau tant qu'il gagne. Bascule au 4-1."
      : "Change ce round : achète ces unités en roulant (la première d'abord), puis vends les anciennes.";
    const taken = from.carry.u; // l'unité contestée ne se garde pas
    return { from, to: p.comp, rule, when, keep: p.kept.filter((id) => id !== taken), sell: [...new Set([...p.replaced, ...(p.kept.includes(taken) ? [taken] : [])])], buy: buy.slice(0, 4), later, items, cost: p.goldMin, difficulty: p.difficulty,
      unlocks: p.unlocksLeft.filter((id) => !p.kept.includes(id)), estimated: p.estimated, condition: r.condition, others: r.others.map((o) => o.comp),
      itemsHow: "Vendre une unité renvoie ses objets sur ton banc : donne-les ensuite au nouveau porteur. Pour garder l'unité, utilise un retireur d'objets." };
  }

  return {
    guide, swapPlan, slamPlan,
    unit, item, comp, roles, coreUnits, isStar3, activeTraits, nonUniqueActive, boardAtLevel, earlyBoard, positions,
    scoreComps, itemFit, craftPlan, augmentProfile, augmentInfo, rollLevel, transition, pivots, componentDemand, wantedItems,
    COMPONENTS, availability, smeechRoute, holderFor, itemBreakdown, compareAugments, searchAugments, augmentPlan, augNames,
    rollPlan, craftAdvice, recipeOf, bestPivot, placementAdvice, THREATS, defaultLevel,
  };
}
