// Tests du moteur : node tests/engine.test.mjs
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { createEngine, STAGES, planVerdict, planPath } from "../js/engine.js";

const load = (f) => JSON.parse(readFileSync(new URL(`../data/${f}`, import.meta.url)));
const db = { champions: load("champions.json"), traits: load("traits.json"), items: load("items.json"), augments: load("augments.json"), comps: load("comps.json").comps };
const E = createEngine(db);
let n = 0;
const t = (name, fn) => { fn(); n++; console.log("ok -", name); };

t("intégrité : unités, objets, augments référencés existent", () => {
  for (const c of db.comps) {
    for (const id of [...c.board, ...(c.flex || []), ...(c.early || []).map((e) => e.u)]) assert.ok(E.unit(id), `${c.id}: unité ${id}`);
    for (const r of E.roles(c)) { assert.ok(E.unit(r.u), `${c.id}: rôle ${r.u}`); for (const i of r.items) assert.ok(E.item(i), `${c.id}: objet ${i}`); }
    for (const a of c.augments || []) assert.ok(db.augments.some((x) => x.name === a), `${c.id}: augment ${a}`);
    for (const id of E.coreUnits(c)) assert.ok(c.board.includes(id) || (c.flex || []).includes(id), `${c.id}: ${id} hors plateau`);
  }
});
t("94 unités, 47 traits, 36 déblocages", () => {
  assert.equal(db.champions.length, 94); assert.equal(db.traits.length, 47);
  assert.equal(db.champions.filter((c) => c.unlock).length, 36);
});
t("Quick Flex : AP → top 3 tous AP", () => {
  const r = E.scoreComps({ dirs: ["AP"] }).slice(0, 3);
  for (const x of r) assert.ok(x.comp.tags.includes("AP"), x.comp.id);
});
t("Quick Flex : Reroll + AD → reroll AD", () => {
  const r = E.scoreComps({ dirs: ["REROLL", "AD"] })[0];
  assert.ok(r.comp.style.startsWith("reroll") && r.comp.tags.includes("AD"), r.comp.id);
});
t("les recommandations changent avec les composants", () => {
  const a = E.scoreComps({ components: ["Needlessly Large Rod", "Tear of the Goddess", "Sparring Gloves"] })[0].comp.id;
  const b = E.scoreComps({ components: ["B.F. Sword", "Sparring Gloves", "Recurve Bow", "Recurve Bow"] })[0].comp.id;
  assert.notEqual(a, b);
  assert.ok(E.comp(a).tags.includes("AP")); assert.ok(!E.comp(b).tags.includes("AP") || E.comp(b).tags.includes("AD"));
});
t("contesté : la compo disparaît et les compos au même carry baissent", () => {
  const r = E.scoreComps({ contested: ["goth-baddie"] });
  assert.ok(!r.some((x) => x.comp.id === "goth-baddie"));
  assert.ok(r.find((x) => x.comp.id === "vlad-romance").reasons.includes("Partage un carry contesté"));
});
t("plateaux par niveau : taille = niveau, sans 7-coûts avant 9", () => {
  for (const c of db.comps) for (let l = 3; l <= 10; l++) {
    const b = E.boardAtLevel(c, l).units;
    assert.ok(b.length <= l, `${c.id} niv ${l}`);
    assert.equal(new Set(b).size, b.length);
    if (l < 9) assert.ok(!b.some((id) => E.unit(id).cost >= 7), `${c.id} niv ${l} 7-coûts`);
    if (l >= 5) assert.ok(b.length >= Math.min(l, c.board.length) - 1, `${c.id} niv ${l} trop vide (${b.length})`);
  }
});
t("positions : cases uniques sur 4×7", () => {
  for (const c of db.comps) {
    const pos = E.positions(c, c.board);
    const keys = Object.values(pos).map((p) => p.join(","));
    assert.equal(new Set(keys).size, keys.length, c.id);
    for (const [r, col] of Object.values(pos)) assert.ok(r >= 0 && r < 4 && col >= 0 && col < 7);
  }
});
t("Roll/Level : décisions attendues", () => {
  assert.equal(E.rollLevel({ stage: "4-2", state: "stable", style: "fast8", level: 7, gold: 50 }).action, "LEVEL UP");
  assert.equal(E.rollLevel({ stage: "4-1", state: "lose", hp: 20, style: "fast8", gold: 40 }).action, "ROLL");
  assert.equal(E.rollLevel({ stage: "3-5", state: "stable", style: "reroll1", level: 5, gold: 62 }).action, "SLOW ROLL");
  assert.equal(E.rollLevel({ stage: "5-1", state: "win", hp: 70, style: "fast9", level: 8, gold: 80 }).action, "PUSH LEVEL 9");
  assert.equal(E.rollLevel({ stage: "3-2", state: "win", style: "fast9", level: 6, gold: 44 }).action, "SAVE GOLD");
  for (const s of STAGES) for (const st of ["win", "stable", "lose"]) for (const style of ["reroll1", "reroll2", "reroll3", "fast8", "fast9"]) {
    const r = E.rollLevel({ stage: s, state: st, style });
    assert.ok(["ROLL", "LEVEL UP", "SAVE GOLD", "STABILISE", "SLOW ROLL", "PUSH LEVEL 9"].includes(r.action), `${s} ${st} ${style}`);
    assert.ok(r.why.length);
  }
});
t("transition : achats/gardes/ventes cohérents", () => {
  const r = E.transition({ stage: "4-1", level: 7, champs: [{ id: "ziggs", stars: 2 }, { id: "kobuko", stars: 2 }, { id: "sett", stars: 1 }], components: ["Recurve Bow", "Needlessly Large Rod", "Chain Vest", "Negatron Cloak"] });
  assert.equal(r.comp.id, "hyperpop-reroll");
  assert.ok(r.keep.includes("ziggs") && !r.keep.includes("sett"));
  assert.ok(r.sell.includes("sett") || r.holdTemp.includes("sett"));
  assert.ok(r.craft.plan.some((p) => p.name === "Guinsoo's Rageblade" && p.on === "ziggs"));
  assert.ok(r.craft.plan.some((p) => p.name === "Gargoyle Stoneplate" && p.on === "kobuko"));
});
t("transition avec un seul critère", () => {
  assert.ok(E.transition({ stage: "3-2" }).comp);
  assert.ok(E.transition({ items: ["Rabadon's Deathcap"] }).comp.tags.includes("AP"));
});
t("pivots : carry différent, objets transférés", () => {
  const p = E.pivots("goth-baddie");
  assert.ok(p.length > 3);
  assert.ok(p.every((x) => x.comp.carry.u !== "zeri"));
  assert.ok(p[0].transfers.length);
});
t("augment Light Up the Sky → Ionic Spark", () => {
  const info = E.augmentInfo("Light Up the Sky");
  assert.equal(info.good[0].comp.id, "ionic-spark");
  assert.ok(info.bad.some((x) => x.comp.id === "kda-reroll"));
});
t("augment Sword Overflow → compos AD", () => {
  const info = E.augmentInfo("Sword Overflow");
  assert.ok(info.aug.gives.includes("B.F. Sword"));
  assert.ok(info.good.slice(0, 3).every((x) => x.comp.tags.includes("AD")));
});
t("traits actifs calculés (Jazz actif sur Goth Baddie)", () => {
  const c = E.comp("goth-baddie");
  const tr = E.activeTraits(c.board);
  assert.ok(tr.find((x) => x.name === "Jazz").active);
  console.log("   traits non uniques actifs Goth Baddie :", E.nonUniqueActive(tr));
});

// --- Audit P0.1 : jamais d'action impossible
const SPENDING = ["ROLL", "LEVEL UP", "PUSH LEVEL 9", "SLOW ROLL", "STABILISE"];
t("P0.1 : 4-2, Fast 9, Je perds, 0 or → aucune dépense", () => {
  const r = E.rollLevel({ stage: "4-2", state: "lose", gold: 0, style: "fast9" });
  assert.ok(!SPENDING.includes(r.action), r.action);
  assert.ok(r.keep == null || r.keep === 0);
  assert.ok(!r.why.some((w) => /Achète/.test(w)));
});
t("P0.1 : 20 PV, 0 or, Fast 8 → pas de ROLL, repli explicite", () => {
  const r = E.rollLevel({ stage: "4-1", state: "lose", hp: 20, gold: 0, style: "fast8" });
  assert.ok(!SPENDING.includes(r.action), r.action);
  assert.ok(r.why.some((w) => /Vends/.test(w)));
  assert.ok(!r.why.some((w) => /Roule jusqu'à/.test(w)));
});
t("P0.1 : 5-1, niveau 8, 60 PV, 40 or, Je perds, Fast 8 → pas de niveau 9", () => {
  const r = E.rollLevel({ stage: "5-1", state: "lose", hp: 60, level: 8, gold: 40, style: "fast8" });
  assert.notEqual(r.action, "PUSH LEVEL 9");
  assert.ok(!r.why.some((w) => /Stable/.test(w)));
});
t("P0.1 : invariant — l'action tient dans l'or disponible", () => {
  for (const s of STAGES) for (const st of ["win", "stable", "lose"]) for (const style of ["reroll1", "reroll2", "reroll3", "fast8", "fast9"])
    for (const hp of [null, 15, 45, 90]) for (const gold of [0, 1, 3, 5, 12, 45, 80]) for (const level of [null, 5, 7, 8]) {
      const r = E.rollLevel({ stage: s, state: st, style, hp, gold, level });
      const tag = JSON.stringify({ s, st, style, hp, gold, level, a: r.action });
      if (gold < 2) assert.ok(!SPENDING.includes(r.action), tag);
      if (gold < 4) assert.ok(!["LEVEL UP", "PUSH LEVEL 9"].includes(r.action), tag);
      if (["LEVEL UP", "PUSH LEVEL 9"].includes(r.action)) assert.ok(r.condition, tag);
      if (["ROLL", "STABILISE", "SLOW ROLL"].includes(r.action)) assert.ok(gold - (r.keep ?? 0) >= 2, tag);
      if (st === "lose" && level === 8) assert.notEqual(r.action, "PUSH LEVEL 9", tag);
    }
});

// --- Audit P0.2 : déblocages
t("P0.2 : Jinx verrouillé n'est ni acheté, ni cherché, ni équipé ; porteur proposé", () => {
  const r = E.transition({ stage: "3-2", level: 6, items: ["Infinity Edge"], compId: "ionic-spazz", state: "stable", gold: 30 });
  assert.ok(!r.buy.includes("jinx"));
  assert.ok(!r.decision.look.some((l) => l.id === "jinx"));
  assert.ok(!r.craft.plan.some((p) => p.on === "jinx"));
  const prep = r.prepare.find((p) => p.id === "jinx");
  assert.ok(prep && prep.cond && prep.holder && E.availability({}).call(null, prep.holder));
  assert.ok(r.craft.plan.some((p) => p.name === "Infinity Edge" && p.for === "jinx" && p.on === prep.holder));
});
t("P0.2 : cocher Jinx (ou le posséder) actualise les conseils", () => {
  for (const extra of [{ unlocked: ["jinx"] }, { champs: [{ id: "jinx", stars: 1 }] }]) {
    const r = E.transition({ stage: "4-2", level: 8, items: ["Infinity Edge"], compId: "ionic-spazz", ...extra });
    assert.ok(!r.prepare.some((p) => p.id === "jinx"));
    assert.ok(r.craft.plan.some((p) => p.name === "Infinity Edge" && p.on === "jinx"));
  }
});
t("P0.2 : carry verrouillé pénalisé dans le classement, puis plus après déblocage", () => {
  const a = E.scoreComps({ dirs: ["AS"] }).find((x) => x.comp.id === "ionic-spazz");
  const b = E.scoreComps({ dirs: ["AS"], unlocked: ["jinx", "smeech"] }).find((x) => x.comp.id === "ionic-spazz");
  assert.ok(b.score > a.score);
  assert.ok(a.reasons.some((x) => x.includes("Jinx")));
});
t("P0.2 : statut incertain signalé à part, pivots comptent les déblocages restants", () => {
  const r = E.transition({ stage: "4-2", level: 8, compId: "goth-baddie" });
  assert.ok(r.uncertain.includes("galio"));
  assert.ok(!r.prepare.some((p) => p.id === "galio"));
  const p1 = E.pivots("goth-baddie").find((x) => x.comp.id === "ionic-spazz");
  const p2 = E.pivots("goth-baddie", { unlocked: ["jinx", "smeech"] }).find((x) => x.comp.id === "ionic-spazz");
  assert.ok(p1.unlocksNeeded > p2.unlocksNeeded);
});

// --- Audit P0.3 : route Smeech vérifiée
t("P0.3 : chaque compo avec Smeech a un plateau de quête à 8 traits non uniques, sans Smeech", () => {
  for (const c of db.comps.filter((x) => x.board.includes("smeech"))) {
    const route = E.smeechRoute(c);
    assert.ok(route.ok, c.id);
    assert.ok(!route.units.includes("smeech") && route.units.length <= 9, c.id);
    assert.ok(E.nonUniqueActive(E.activeTraits(route.units, () => 2)) >= 8, c.id);
    assert.ok(route.added.every((id) => !E.unit(id).unlock), `${c.id} : l'unité ajoutée doit être disponible sans quête`);
  }
  const g = E.smeechRoute(E.comp("goth-baddie"), E.availability({}));
  assert.deepEqual(g.added, ["gragas"]);
});
t("P0.3 : au niveau 9 sans Smeech, le Coach vise le plateau de quête", () => {
  const r = E.transition({ stage: "5-1", level: 9, compId: "goth-baddie" });
  assert.ok(!r.now.units.includes("smeech") && r.now.units.includes("gragas"));
  assert.ok(r.quest?.ok);
  const r2 = E.transition({ stage: "5-1", level: 9, compId: "goth-baddie", unlocked: ["smeech"] });
  assert.ok(r2.now.units.includes("smeech") && !r2.quest);
  assert.ok(!E.transition({ stage: "3-2", level: 6, compId: "goth-baddie" }).quest, "pas de quête Smeech affichée trop tôt");
  const early = E.transition({ stage: "3-2", level: 6, compId: "ionic-spazz", items: ["Bloodthirster"] });
  assert.ok(!early.craft.plan.some((p) => p.for === "smeech"), "objets de Smeech pas confiés à un porteur");
});

// --- Audit P1.2 : faisabilité et détail des objets
t("P1.2 : mêmes objets, situation différente → classement et statut différents", () => {
  const base = { dirs: ["AS"], items: ["Spear of Shojin", "Infinity Edge"] };
  const good = E.scoreComps({ ...base, stage: "4-2", state: "win", hp: 90, gold: 60, level: 8 });
  const bad = E.scoreComps({ ...base, stage: "4-2", state: "lose", hp: 20, gold: 0, level: 6 });
  const gGood = good.find((x) => x.comp.id === "goth-baddie"), gBad = bad.find((x) => x.comp.id === "goth-baddie");
  assert.ok(gGood.playable && !gBad.playable);
  assert.ok(gBad.blockers.some((b) => /fast 9/.test(b)));
  assert.notEqual(good.slice(0, 3).map((x) => x.comp.id).join(), bad.slice(0, 3).map((x) => x.comp.id).join());
});
t("P1.2 : reroll tardif sans ses unités → cible, pas jouable", () => {
  const r = E.scoreComps({ stage: "5-1", level: 8 }).find((x) => x.comp.id === "hyperpop-reroll");
  assert.ok(!r.playable);
  const r2 = E.scoreComps({ stage: "5-1", level: 8, champs: [{ id: "ziggs", stars: 3 }] }).find((x) => x.comp.id === "hyperpop-reroll");
  assert.ok(!r2.blockers.some((b) => /reroll/.test(b)));
});
t("P1.2 : AP + Baguette → 1 composant compatible, 0 recette, pas « objets utiles 1/1 »", () => {
  const r = E.scoreComps({ dirs: ["AP"], components: ["Needlessly Large Rod"] })[0];
  assert.equal(r.itemsDetail.compatible, 1);
  assert.equal(r.itemsDetail.recipes, 0);
  assert.ok(!r.reasons.some((x) => /Objets utiles/.test(x)));
  const r2 = E.scoreComps({ dirs: ["AP"], components: ["Needlessly Large Rod", "Sparring Gloves"] })[0];
  assert.ok(r2.itemsDetail.recipes >= 1, "Baguette + Gants = Jeweled Gauntlet");
});

// --- Audit P1.3 : pivots sur l'inventaire réel
t("P1.3 : sans saisie, pivot marqué comme estimation", () => {
  const p = E.pivots("goth-baddie")[0];
  assert.ok(p.estimated.items && p.estimated.units);
});
t("P1.3 : objets AD réels → pas « proches » d'Ahri (compo AP)", () => {
  const p = E.pivots("goth-baddie", { items: ["Infinity Edge", "Last Whisper"] }).find((x) => x.comp.id === "foxtrot-ahri");
  assert.ok(!p.estimated.items);
  assert.ok(p.transfers.every((t) => t.kind === "aucune" && !t.to), JSON.stringify(p.transfers));
  const ad = E.pivots("goth-baddie", { items: ["Infinity Edge", "Last Whisper"] }).find((x) => x.comp.id === "jhin-flex");
  assert.ok(ad.transfers.filter((t) => t.kind === "validé").length === 2);
});
t("P1.3 : coût minimal = unités manquantes du plateau jouable, déblocages restants listés", () => {
  const p = E.pivots("goth-baddie", { level: 7, champs: [{ id: "galio", stars: 2 }] }).find((x) => x.comp.id === "ionic-spazz");
  assert.ok(p.toBuy.length <= 7 && !p.toBuy.includes("galio") && !p.toBuy.includes("jinx"));
  assert.equal(p.goldMin, p.toBuy.reduce((s, id) => s + E.unit(id).cost, 0));
  assert.ok(p.unlocksLeft.includes("jinx"));
});

// --- Audit P1.4 : données versionnées et cohérentes
t("P1.4 : 32 déblocages officiels + 4 contestés, chacun avec statut et source", () => {
  const locked = db.champions.filter((c) => c.unlock);
  assert.equal(locked.filter((c) => c.unlock.status === "pbe").length, 32);
  assert.deepEqual(locked.filter((c) => c.unlock.status === "contesté").map((c) => c.id).sort(), ["galio", "nasus", "renata-glasc", "syndra"]);
  for (const c of locked) assert.ok(c.unlock.source && c.unlock.cond, c.id);
  const meta = load("meta.json");
  assert.equal(meta.lockedCount.official, 32);
  assert.ok(meta.dataVersion && meta.history?.length);
});
t("P1.4 : paliers cohérents avec les textes (K/DA 21, Ionic Spark 10 marqués PBE)", () => {
  for (const tr of db.traits) {
    assert.deepEqual([...tr.breakpoints].sort((a, b) => a - b), tr.breakpoints, tr.name);
    for (const n of (tr.desc.match(/palier (\d+)/g) || [])) assert.ok(tr.breakpoints.includes(Number(n.split(" ")[1])), `${tr.name} : ${n}`);
    for (const p of tr.pbeOnly || []) assert.ok(tr.breakpoints.includes(p), tr.name);
  }
  assert.ok(db.traits.find((x) => x.name === "K/DA").pbeOnly.includes(21));
});

// --- Audit P2 : augments structurés
t("P2 : chaque augment a un profil structuré et une confiance", () => {
  for (const a of db.augments) {
    assert.ok(["éco", "objets", "combat", "trait", "héros", "augment"].includes(a.kind), a.name);
    assert.ok(Array.isArray(a.gains) && "transforms" in a && "conditions" in a, a.name);
    assert.ok(["texte du jeu", "texte PBE", "inconnu"].includes(a.confidence), a.name);
    if (a.trait) assert.ok(db.traits.some((t) => t.name === a.trait), `${a.name} : trait ${a.trait}`);
    if (a.hero) assert.ok(E.unit(a.hero), `${a.name} : héros ${a.hero}`);
    for (const c of a.components) assert.ok(E.COMPONENTS.includes(c), `${a.name} : ${c}`);
    for (const i of a.items) assert.ok(E.item(i), `${a.name} : ${i}`);
  }
  assert.equal(db.augments.find((a) => a.name === "Light Up the Sky").confidence, "texte PBE");
});
t("catalogue Set 19 complet : augments hors guides, traits et héros", () => {
  assert.ok(db.augments.length >= 350, db.augments.length);
  assert.equal(db.augments.filter((a) => a.kind === "héros").length, 7);
  const dig = db.augments.find((a) => a.name === "Dig on This");
  assert.equal(dig.trait, "Jazz"); assert.deepEqual(dig.champions, ["lucian", "galio"]);
  assert.equal(new Set(db.augments.map((a) => a.id)).size, db.augments.length);
});
t("recherche d'augment : nom, casse, trait, héros, français", () => {
  assert.equal(E.searchAugments("dig on")[0].name, "Dig on This");
  assert.ok(E.searchAugments("JAZZ").some((a) => a.name === "Dig on This"));
  assert.ok(E.searchAugments("sett").some((a) => a.name === "Punch Line"));
  assert.ok(E.searchAugments("épée").length > 0);
});
t("premier augment de trait → compos qui jouent ce trait", () => {
  const info = E.augmentInfo("Dig on This");
  assert.ok(info.good.length >= 2);
  for (const x of info.good) assert.ok(x.comp.board.filter((u) => E.unit(u).traits.includes("Jazz")).length >= 3, x.comp.id);
  const top = E.scoreComps({ augment: "Dig on This" }).slice(0, 3).map((r) => r.comp.id);
  assert.ok(top.some((id) => info.good.some((x) => x.comp.id === id)), top.join());
});
t("plusieurs augments : Dig on This + Management Track → Goth Baddie (3 Jazz + 2 Manager)", () => {
  const r = E.scoreComps({ augments: ["Dig on This", "Management Track"] });
  assert.equal(r[0].comp.id, "goth-baddie");
  assert.ok(r[0].reasons.some((x) => x.includes("Dig on This") && x.includes("Management Track")), r[0].reasons.join());
  // Les deux augments comptent : le score dépasse celui d'un seul
  const one = E.scoreComps({ augments: ["Dig on This"] }).find((x) => x.comp.id === "goth-baddie");
  assert.ok(r[0].score > one.score);
  const plan = E.augmentPlan(E.comp("goth-baddie"), ["Dig on This", "Management Track"]);
  const mt = plan.find((x) => x.aug === "Management Track").lines.join(" ");
  assert.match(mt, /palier 3 actif/); assert.match(mt, /Emblème Manager sur/); assert.match(mt, /Warmog's Armor : sur Dr\. Mundo/);
  const holder = mt.match(/Emblème Manager sur ([^(]+) \(/)[1].trim();
  assert.ok(!E.unit(E.comp("goth-baddie").board.find((id) => E.unit(id).name === holder)).traits.includes("Manager"));
  assert.match(plan.find((x) => x.aug === "Dig on This").lines.join(" "), /Jazz : 3 unités/);
});
t("augments pris comptés dans la comparaison des suivants ; ancien champ « augment » accepté", () => {
  assert.deepEqual(E.augNames({ augment: "Dig on This" }), ["Dig on This"]);
  assert.equal(E.augNames({ augments: ["A", "B", "C", "D"] }).length, 3);
  const r = E.compareAugments(["Management Track", "Sword Overflow"], { augments: ["Dig on This"] });
  assert.equal(r.target.id, "goth-baddie");
  assert.equal(r.pick, "Management Track");
});
t("augment héros → seulement les compos qui jouent ce champion", () => {
  for (const a of db.augments.filter((x) => x.hero)) {
    const info = E.augmentInfo(a.name);
    for (const x of info.good) assert.ok(x.comp.board.includes(a.hero), `${a.name} : ${x.comp.id}`);
    for (const x of info.bad) assert.ok(!x.comp.board.includes(a.hero) || x.fit < 0, `${a.name} : ${x.comp.id}`);
  }
});
t("P2 : Pandora's Bench = transformation du banc + or, pas « champions »", () => {
  const info = E.augmentInfo("Pandora's Bench");
  assert.deepEqual(info.aug.econ, ["or"]);
  assert.ok(/transforment/.test(info.transition));
});
t("P2 : comparer 3 augments selon la compo visée", () => {
  const r = E.compareAugments(["Sword Overflow", "Wand Overflow", "Counting Stars"], { compId: "foxtrot-ahri" });
  assert.equal(r.rows.length, 3);
  assert.equal(r.pick, "Wand Overflow");
  assert.ok(r.rows.find((x) => x.name === "Counting Stars").cons.includes("effet inconnu"));
  const r2 = E.compareAugments(["Sword Overflow", "Wand Overflow"], { compId: "draven-viego" });
  assert.equal(r2.pick, "Sword Overflow");
});

// --- Publication cohérente : le manifeste doit correspondre aux six fichiers
t("manifeste à jour (sinon : npm run manifest)", () => {
  const man = load("manifest.json");
  assert.equal(man.dataVersion, load("meta.json").dataVersion);
  for (const f of ["meta", "champions", "traits", "items", "augments", "comps"]) {
    const h = createHash("sha256").update(readFileSync(new URL(`../data/${f}.json`, import.meta.url))).digest("hex");
    assert.equal(man.files[f], h, `${f}.json a changé : lancer npm run manifest`);
  }
});

// --- Mode « En partie » : scénarios de validation
t("Partie 1 : 4-2, Fast 9, je perds, 0 or → aucune dépense (roll et monter)", () => {
  const input = { compId: "goth-baddie", stage: "4-2", state: "lose", gold: 0, style: "fast9" };
  const r = E.rollPlan(input);
  assert.ok(!["ROLL", "SLOW ROLL", "STABILISE", "LEVEL UP", "PUSH LEVEL 9"].includes(r.decision.action));
  assert.ok(/pas de roll/i.test(r.stop.gold) && r.fallback);
  assert.ok(!["LEVEL UP", "PUSH LEVEL 9"].includes(E.rollLevel(input).action));
});
t("Partie 2 : Ionic Spazz, Jinx verrouillée → ni cible de roll, ni objet sur Jinx ; déblocage + porteur", () => {
  const input = { compId: "ionic-spazz", stage: "4-2", level: 8, state: "stable", gold: 50 };
  const r = E.rollPlan(input);
  assert.ok(!r.targets.some((x) => x.id === "jinx"));
  const rep = r.replacements.find((x) => x.locked === "jinx");
  assert.ok(rep && rep.holder && rep.cond);
  const ie = E.craftAdvice("B.F. Sword", "Sparring Gloves", input);
  assert.equal(ie.finalHolder, "jinx");
  assert.notEqual(ie.holderNow, "jinx");
  assert.ok(ie.transfer);
});
t("Partie 3 : carry déjà 2★ → retiré des cibles, le tank prend sa place", () => {
  const base = { compId: "ionic-spazz", stage: "4-2", level: 8, state: "stable", gold: 50, unlocked: ["jinx"] };
  const a = E.rollPlan(base);
  assert.equal(a.targets[0].id, "jinx");
  const b = E.rollPlan({ ...base, champs: [{ id: "jinx", stars: 2 }] });
  assert.ok(!b.targets.some((x) => x.id === "jinx"));
  assert.equal(b.targets[0].id, "shyvana");
  const c = E.rollPlan({ ...base, done: ["jinx"] });
  assert.ok(!c.targets.some((x) => x.id === "jinx"), "« fait » retire aussi la cible");
  assert.ok(a.targets.length <= 3 && /Arrête|dépenser/.test(a.stop.gold) && /dès que/.test(a.stop.board));
});
t("Partie 4 : deux composants (dont identiques) → recette exacte et porteur ou profil", () => {
  const bow = E.craftAdvice("Recurve Bow", "Recurve Bow", { compId: "kda-kaisa" });
  assert.equal(bow.item.name, "Red Buff");
  assert.ok(bow.holderNow || bow.profile);
  const vest = E.craftAdvice("Chain Vest", "Chain Vest", {});
  assert.equal(vest.item.name, "Bramble Vest");
  assert.ok(vest.profile && vest.reason);
  const jg = E.craftAdvice("Sparring Gloves", "Needlessly Large Rod", { compId: "foxtrot-ahri", stage: "3-2" });
  assert.equal(jg.item.name, "Jeweled Gauntlet");
  assert.equal(jg.finalHolder, "ahri");
  assert.equal(jg.verdict, "maintenant");
  const keep = E.craftAdvice("Chain Vest", "Chain Vest", { compId: "draven-viego", stage: "3-2", state: "stable" });
  assert.equal(keep.verdict, "attendre");
  assert.ok(/Viego/.test(keep.reason));
  const press = E.craftAdvice("Chain Vest", "Chain Vest", { compId: "draven-viego", stage: "3-2", state: "lose" });
  assert.equal(press.verdict, "maintenant");
  const stock = E.craftAdvice("Chain Vest", "Chain Vest", { components: ["B.F. Sword", "Sparring Gloves"] });
  assert.deepEqual(stock.stock.recipes, ["Infinity Edge"]);
  assert.deepEqual(stock.stock.components, ["B.F. Sword", "Sparring Gloves"], "consulter ne consomme pas");
});
t("Partie 5 : contesté avec objets saisis → pivot qui les utilise, coût minimal, faisable", () => {
  const r = E.bestPivot("goth-baddie", { stage: "4-2", gold: 30, items: ["Infinity Edge", "Spear of Shojin"] });
  assert.ok(r.best);
  assert.ok(!r.best.estimated.items);
  assert.ok(r.best.transfers.every((t) => ["Infinity Edge", "Spear of Shojin"].includes(t.name)));
  assert.ok(typeof r.best.goldMin === "number" && r.best.goldMin <= 40);
  const poor = E.bestPivot("goth-baddie", { stage: "4-2", gold: 0 });
  assert.ok(poor.best === null || poor.best.goldMin === 0);
  if (!poor.best) assert.ok(poor.stabilize);
});
t("Partie 6 : 3 augments dont un incertain → incertitude signalée, choix justifié", () => {
  const r = E.compareAugments(["Sword Overflow", "Counting Stars", "Commerce Core"], { compId: "draven-viego", stage: "3-2" });
  const unk = r.rows.find((x) => x.name === "Counting Stars");
  assert.ok(!unk.known && unk.cons.includes("effet inconnu"));
  assert.ok(r.pick && r.pick !== "Counting Stars");
  assert.ok(r.rows.find((x) => x.name === r.pick).pros.length);
});
t("Placement : déplacements sur le plateau, au plus 2, cases valides", () => {
  const c = E.comp("ionic-spazz");
  for (const th of ["left", "right", "dive"]) {
    const r = E.placementAdvice(c, c.board, th);
    assert.ok(r.moves.length >= 1 && r.moves.length <= 2 && r.note);
    for (const m of r.moves) assert.ok(m.to[0] >= 0 && m.to[0] < 4 && m.to[1] >= 0 && m.to[1] < 7 && m.why);
  }
});

t("Contesté : jamais de pivot au-delà de l'or disponible (Ionic Spazz, 4-2, plateau faible, 0 or)", () => {
  const input = { compId: "ionic-spazz", stage: "4-2", state: "lose", gold: 0 };
  const r = E.bestPivot("ionic-spazz", input);
  assert.equal(r.best, null, `pivot proposé : ${r.best?.comp.id} à ${r.best?.goldMin} or`);
  assert.ok(r.later && r.later.missing > 0 && r.later.pivot.goldMin === r.later.missing);
  assert.ok(r.stabilize);
  for (const g of [0, 5, 10, 20, 40]) for (const from of db.comps) {
    const b = E.bestPivot(from.id, { stage: "4-2", gold: g });
    if (b.best) assert.ok(b.best.goldMin <= g, `${from.id} → ${b.best.comp.id} : ${b.best.goldMin} or > ${g}`);
  }
  const unknown = E.bestPivot("ionic-spazz", { stage: "4-2" });
  assert.ok(unknown.best && unknown.condition, "or inconnu : pivot donné sous condition");
});

t("Guide : chaque stage donne une action d'or/niveau et des achats, sans saisie", () => {
  for (const stage of STAGES) {
    const gd = E.guide({ stage });
    assert.ok(gd.actions.some((a) => a.kind === "eco"), `${stage} : action or/niveau`);
    assert.ok(gd.actions.some((a) => a.kind === "buy"), `${stage} : achats`);
    assert.ok(gd.actions.length <= 6, `${stage} : au plus 6 actions`);
    assert.equal(gd.next, STAGES[STAGES.indexOf(stage) + 1] || null);
  }
  const first = E.guide({ stage: "2-1" });
  assert.deepEqual(first.ask, ["augment", "components"], "2-1 : composants et augment seulement");
  assert.ok(first.actions[0].kind === "comp" && first.actions[0].comps.length === 3, "2-1 : trois directions ouvertes");
  assert.equal(E.guide({ stage: "3-5" }).actions[0].kind, "comp", "3-5 : encore ouvert");
  assert.equal(E.guide({ stage: "4-1" }).actions[0].kind, "choose", "4-1 : choisir une compo");
  assert.ok(!E.guide({ stage: "4-1", compId: "kda-kaisa" }).actions.some((a) => a.kind === "choose"), "compo choisie : plus de choix");
});
t("Guide : boutique sans saisie, unités communes devant, coût du niveau", () => {
  for (const stage of STAGES) {
    const gd = E.guide({ stage });
    assert.ok(gd.shop.length >= 4, `${stage} : unités à prendre`);
    const max = { 3: 3, 4: 3, 5: 4, 6: 4, 7: 5 }[gd.level] ?? 7;
    assert.ok(gd.shop.every((e) => e.cost <= max), `${stage} : coût ≤ ${max}`);
    for (let i = 1; i < gd.shop.length; i++) assert.ok(gd.shop[i - 1].comps.length >= gd.shop[i].comps.length, `${stage} : communes d'abord`);
  }
  const one = E.guide({ stage: "4-2", compId: "kda-reroll" });
  assert.ok(one.shop.every((e) => e.comps.length === 1 && e.comps[0] === "kda-reroll"), "compo choisie : ses unités seulement");
  assert.ok(one.shop.some((e) => e.target === 3), "reroll : cibles 3★");
});
t("Guide : rythme de niveaux du style et plateaux donnés par le guide", () => {
  const lv = STAGES.map((st) => E.guide({ stage: st, compId: "backstage-access" }).level);
  assert.deepEqual(lv.slice(0, 6), [4, 5, 6, 7, 7, 8], "fast 8 : 6 en 3-2, 8 en 4-2");
  const roll = E.guide({ stage: "4-2", compId: "backstage-access" });
  assert.equal(roll.actions.find((a) => a.kind === "eco").action, "ROLL", "fast 8 : roule en 4-2");
  assert.ok(roll.path.find((p) => p.stage === "4-2").roll);
  const six = E.boardAtLevel(E.comp("backstage-access"), 6);
  assert.ok(six.given && six.units.includes("gnar") && !six.units.includes("mel"), "niveau 6 : plateau du guide");
});
t("Guide : PV saisis → stabiliser au lieu de suivre le parcours", () => {
  const eco = (inp) => E.guide(inp).actions.find((a) => a.kind === "eco");
  assert.equal(eco({ stage: "3-2", compId: "backstage-access", hp: 80 }).action, "LEVEL UP");
  assert.ok(eco({ stage: "3-2", compId: "backstage-access", hp: 50 }).rescue, "3-2 sous 60 PV : roule");
  assert.ok(!eco({ stage: "3-2", compId: "backstage-access", hp: 50, state: "win" }).rescue, "en série de victoires : pas de roll");
  const low = E.guide({ stage: "4-1", compId: "backstage-access", hp: 25 });
  assert.equal(low.level, 7); assert.equal(low.actions.find((a) => a.kind === "eco").big, "ROLL AU 7");
  assert.equal(eco({ stage: "4-5", compId: "foxtrot-ahri", hp: 20 }).big, "ROLL TOUT");
});
t("Objets sans compo : tank = partout, dégâts = direction", () => {
  const tank = E.slamPlan(["Chain Vest", "Giant's Belt"]);
  assert.ok(tank.tank, "Cotte + Ceinture : objet de tank");
  const ap = E.slamPlan(["Needlessly Large Rod", "Tear of the Goddess"]);
  assert.ok(!ap.tank && /AP/.test(ap.why), "Baguette + Larme : oriente vers l'AP");
  assert.equal(E.slamPlan(["B.F. Sword"]), null);
  const open = E.guide({ stage: "2-1", components: ["Chain Vest", "Giant's Belt"] });
  assert.ok(open.actions.some((a) => a.kind === "craft" && a.slam && a.item), "sans compo : conseil d'objet");
});
t("Retours Jérémy 04/12 : 10 composants, compo non choisie au 4-1", () => {
  const stock = ["B.F. Sword", "B.F. Sword", "B.F. Sword", "Recurve Bow", "Recurve Bow", "Needlessly Large Rod", "Chain Vest", "Negatron Cloak", "Giant's Belt", "Sparring Gloves"];
  const early = E.guide({ stage: "3-2", components: stock }).actions.find((a) => a.kind === "craft");
  assert.equal(early.list.length, 5, "10 composants → 5 objets proposés");
  const g = E.guide({ stage: "4-1", hp: 50, components: stock });
  assert.ok(!/3★/.test(g.actions.find((a) => a.kind === "eco").text), "compo non choisie : pas d'économie de reroll");
  assert.notEqual(g.options[0].tier, "C", "pas une compo C en tête avec un stock AD");
  assert.ok(g.actions.find((a) => a.kind === "craft").list.length >= 4, "objets de la compo + objets en plus");
});
t("Bêta-test 04/12 : conseils de niveau, roll, objets et contesté", () => {
  const eco = (inp) => E.guide(inp).actions.find((a) => a.kind === "eco");
  const buy = (inp) => E.guide(inp).actions.find((a) => a.kind === "buy")?.targets || [];
  // Pas de 2★ de 5-coûts au niveau 8, pas de 4-coûts pour stabiliser au stage 3
  assert.ok(buy({ stage: "4-2", compId: "goth-baddie", hp: 80 }).every((t) => E.unit(t.id).cost < 5 || t.target === 1));
  assert.ok(buy({ stage: "3-5", compId: "backstage-access", hp: 50 }).every((t) => E.unit(t.id).cost <= 3));
  // Niveau 9 interdit avec PV moyens en défaite
  assert.equal(eco({ stage: "5-1", compId: "goth-baddie", hp: 50, state: "lose" }).big, "ROLL AU 8");
  assert.equal(eco({ stage: "6-1", compId: "foxtrot-ahri", hp: 50, state: "lose" }).big, "ROLL AU 8");
  // PV bas : jamais de niveau 9, un reroll roule à son niveau
  for (const st of ["5-1", "6-1"]) assert.ok(!/NIVEAU 9/.test(eco({ stage: st, compId: "goth-baddie", hp: 25 }).big));
  assert.equal(eco({ stage: "4-1", compId: "hyperpop-reroll", hp: 25, state: "lose" }).big, "ROLL TOUT");
  // Reroll 3-coûts à PV bas avant son roll : stabiliser
  assert.equal(eco({ stage: "3-5", compId: "draven-viego", hp: 25, state: "win" }).action, "STABILISE");
  // Série de défaites volontaire à PV hauts : pas de niveau
  assert.equal(eco({ stage: "2-5", compId: "foxtrot-ahri", hp: 80, state: "lose" }).action, "SAVE GOLD");
  // Objets : Soif de sang n'est pas un objet de tank, Gants + Cotte est nommé
  assert.equal(E.slamPlan(["B.F. Sword", "Negatron Cloak"]).tank, false);
  assert.ok(E.slamPlan(["Sparring Gloves", "Chain Vest"])?.tank);
  // Cotte réservée au déblocage d'Alistar
  const mel = E.guide({ stage: "3-5", compId: "backstage-access", components: ["Chain Vest", "Negatron Cloak"] });
  assert.ok(!mel.actions.some((a) => a.kind === "craft" && (a.list || []).some((x) => x.recipe.includes("Chain Vest"))));
  // Contesté : le carry pris n'est ni gardé ni porteur de la nouvelle compo
  const p = E.swapPlan("kda-reroll", { stage: "2-5" });
  if (p.to) { assert.ok(!p.keep.includes("neeko")); assert.ok(!E.coreUnits(p.to).slice(0, 3).includes("neeko")); }
});
t("Guide : recette des composants saisis, porteur ou profil", () => {
  const gd = E.guide({ stage: "3-5", compId: "foxtrot-ahri", components: ["Tear of the Goddess", "Chain Vest"] });
  const craft = gd.actions.find((a) => a.kind === "craft");
  assert.equal(craft.item, "Protector's Vow");
  assert.equal(craft.on, "leona");
  const ap = E.guide({ stage: "2-5", state: "lose", hp: 30, components: ["Needlessly Large Rod", "Tear of the Goddess"] }).actions.find((a) => a.kind === "craft");
  assert.ok(ap.item && (ap.on || ap.profile), "sans objet idéal : recette et porteur ou profil");
});
t("Guide : pas de déblocage déjà manqué (Seraphine après le stage 2)", () => {
  assert.ok(!E.guide({ stage: "4-1", compId: "kda-reroll" }).actions.some((a) => a.kind === "unlock" && a.unit === "seraphine"));
  assert.ok(!E.guide({ stage: "3-2", compId: "kda-reroll" }).actions.some((a) => a.kind === "unlock" && a.unit === "seraphine"), "après le carrousel du stage 2");
  assert.ok(E.guide({ stage: "2-1", compId: "kda-reroll" }).actions.some((a) => a.kind === "unlock" && a.unit === "seraphine"));
});
t("Contesté : plan de changement complet et dans l'or connu", () => {
  const p = E.swapPlan("jhin-flex", { stage: "4-1", gold: 30 });
  assert.ok(p.to && p.to.id !== "jhin-flex");
  assert.ok(p.keep.length && p.sell.length && p.buy.length, "garder, vendre, acheter");
  assert.ok(p.cost <= 30, "coût dans l'or");
  assert.ok(p.items.some((i) => i.to), "au moins un objet redonné");
  assert.match(p.itemsHow, /banc/);
  assert.match(p.when, /ce round/);
  const early = E.swapPlan("jhin-flex", { stage: "3-2" });
  assert.match(early.when, /douceur/);
  const broke = E.swapPlan("foxtrot-ahri", { stage: "4-2", gold: 5 });
  assert.ok(!broke.to && broke.stay.decision && broke.tips.length, "sans or : rester et stabiliser");
});

t("Plan du 2-1 : 2-3 oui → A, 1 → attendre, 0 → B ; question au stage 2 des compos fast", () => {
  assert.equal(planVerdict(["duo", "item"]), "A"); assert.equal(planVerdict(["aug"]), "wait"); assert.equal(planVerdict([]), "B");
  assert.ok(E.guide({ stage: "2-1" }).askPlan);
  assert.ok(!E.guide({ stage: "2-1", plan: "A" }).askPlan);
  assert.ok(E.guide({ stage: "2-5" }).askPlan, "Suivant sans plan : on redemande au 2-5");
  assert.ok(!E.guide({ stage: "3-2" }).askPlan);
  assert.ok(!E.guide({ stage: "2-1", compId: "hyperpop-reroll" }).askPlan, "reroll : pas de plan");
  assert.deepEqual(planPath("fast8", "B").slice(0, 5), [3, 4, 6, 7, 8]);
});
t("Plan A : niveau 4 au 2-1 ; série cassée au 3-2 : on ne repart pas en défaites", () => {
  const eco = (i) => E.guide(i).actions.find((a) => a.kind === "eco");
  assert.equal(eco({ stage: "2-1", plan: "A" }).big, "NIVEAU 4");
  assert.equal(E.guide({ stage: "2-1", plan: "A" }).level, 4);
  assert.match(eco({ stage: "3-2", plan: "A", state: "lose", hp: 80 }).why, /ne repars pas/);
  assert.notEqual(eco({ stage: "2-5", plan: "A", state: "lose", hp: 90 }).big, "ÉCO", "pas d'éco de série de défaites en plan A");
});
t("Plan B : éco au stage 2, niveau 6 + roll au 3-2 (or par tranche), roll au 7 au 4-1 à 50 PV", () => {
  const eco = (i) => E.guide(i).actions.find((a) => a.kind === "eco");
  const b21 = E.guide({ stage: "2-1", plan: "B" });
  assert.equal(b21.level, 3); assert.equal(eco({ stage: "2-1", plan: "B" }).big, "ÉCO");
  const b32 = eco({ stage: "3-2", plan: "B", hp: 55 });
  assert.equal(b32.big, "NIVEAU 6 + ROLL"); assert.match(b32.why, /25-40 or/);
  const g32 = E.guide({ stage: "3-2", plan: "B", hp: 55, compId: "foxtrot-ahri" });
  assert.ok(g32.actions.find((a) => a.kind === "buy").targets.every((x) => E.unit(x.id).cost <= 3), "stabiliser avec des unités bon marché");
  assert.equal(eco({ stage: "4-1", plan: "B", hp: 25, compId: "foxtrot-ahri" }).big, "ROLL AU 7");
  assert.equal(E.guide({ stage: "4-1", plan: "B", hp: 25, compId: "foxtrot-ahri" }).level, 7);
  assert.equal(eco({ stage: "4-1", plan: "B", hp: 50, compId: "foxtrot-ahri" }).big, "NIVEAU 8 + ROLL", "seuil = bouton PV < 35");
  assert.equal(eco({ stage: "4-1", plan: "B", hp: 80, compId: "foxtrot-ahri" }).big, "NIVEAU 8 + ROLL");
  assert.equal(eco({ stage: "3-5", plan: "B", hp: 30, compId: "foxtrot-ahri" }).rescue, true, "PV bas : le sauvetage passe devant le plan");
});
t("Bêta-test plan : roll au 4-2 en A, pas de fast 9 en B, 4-2 après le roll au 7, objets gardés en B", () => {
  const eco = (i) => E.guide(i).actions.find((a) => a.kind === "eco");
  assert.equal(eco({ stage: "4-2", plan: "A", state: "win", hp: 80 }).big, "NIVEAU 8 + ROLL", "plan A sans compo : roll au 4-2");
  const b = E.guide({ stage: "4-2", plan: "B" });
  assert.ok(b.options.every((c) => c.style !== "fast9"), "plan B : pas de piste fast 9");
  assert.ok(!E.guide({ stage: "5-1", plan: "B", hp: 80 }).actions.some((a) => a.kind === "eco" && /9/.test(a.big || a.text)), "plan B sans compo : pas de niveau 9 au 5-1");
  assert.match(eco({ stage: "4-2", plan: "B", hp: 25 }).big, /NIVEAU 8/, "resté au 7 : on remonte au 8");
  assert.match(eco({ stage: "4-2", plan: "B", hp: 50, state: "lose" }).text, /resté au 7/);
  const g25 = E.guide({ stage: "2-5", plan: "B", hp: 80, components: ["Chain Vest", "Giant's Belt", "B.F. Sword"] });
  assert.ok(g25.actions.some((a) => a.kind === "craft" && /Garde tes composants/.test(a.text)), "plan B : composants gardés");
  assert.equal(eco({ stage: "3-2", plan: "B", state: "win" }).big, "NIVEAU 6", "plan B qui gagne : pas de gros roll");
  assert.match(eco({ stage: "3-2", plan: "B", level: 5, hp: 80 }).big, /ROLL/, "niveau saisi : le plan reste");
  assert.match(eco({ stage: "2-5", plan: "A", state: "lose" }).why, /Plan B/);
});

console.log(`\n${n} tests OK`);
