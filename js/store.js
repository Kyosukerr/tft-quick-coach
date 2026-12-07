// Stockage local : partie en cours, favoris, déblocages, historique, rang.
// Tout reste sur l'appareil (localStorage). Lecture/écriture protégées : en navigation
// privée l'appli fonctionne, sans mémoire.
const KEY = "tqc:";

function read(k, fallback) {
  try { const v = localStorage.getItem(KEY + k); return v == null ? fallback : JSON.parse(v); } catch { return fallback; }
}
function write(k, v) {
  try { localStorage.setItem(KEY + k, JSON.stringify(v)); } catch { /* stockage indisponible */ }
}

export const newGame = () => ({
  dirs: [], components: [], items: [], champs: [], augments: [], contested: [],
  stage: null, level: null, hp: null, gold: null, state: null, style: null, compId: null, unlocked: [],
  tool: "roll", done: [], stale: false, gdone: [], undecided: false, plan: null, planChecks: [],
});

// Ancienne partie : un seul augment (« augment ») → liste « augments »
const migrate = (g) => {
  if (!Array.isArray(g.augments)) g.augments = g.augment ? [g.augment] : [];
  delete g.augment;
  return g;
};

export const store = {
  game: migrate(Object.assign(newGame(), read("game", {}))),
  favs: read("favs", []),
  history: read("history", []),
  rank: read("rank", { tier: "Gold", division: "II", lp: 0, goal: "Diamond" }),
  ui: read("ui", {}),
  undoStack: read("undo", []),
  saveGame() { write("game", this.game); },
  resetGame() { this.game = newGame(); this.undoStack = []; write("undo", []); this.saveGame(); },
  // Annuler la dernière saisie : instantané de la partie avant chaque modification
  pushUndo() {
    this.undoStack = [...this.undoStack, JSON.stringify(this.game)].slice(-20);
    write("undo", this.undoStack);
  },
  undo() {
    const last = this.undoStack.pop();
    write("undo", this.undoStack);
    if (!last) return false;
    this.game = migrate(Object.assign(newGame(), JSON.parse(last)));
    this.saveGame();
    return true;
  },
  toggleFav(id) {
    this.favs = this.favs.includes(id) ? this.favs.filter((x) => x !== id) : [...this.favs, id];
    write("favs", this.favs);
  },
  addGame(entry) { this.history = [entry, ...this.history]; write("history", this.history); },
  removeGame(ts) { this.history = this.history.filter((g) => g.ts !== ts); write("history", this.history); },
  saveRank() { write("rank", this.rank); },
  saveUi() { write("ui", this.ui); },
};
