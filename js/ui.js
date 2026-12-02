// Petits composants d'affichage (chaînes HTML) partagés par les vues.
import { STYLES } from "./engine.js";
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const initials = (name) => name.replace(/\(.*\)/, "").split(/[\s&.'-]+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
export const starsTxt = (n) => (n ? "★".repeat(n) : "");

export function makeUi(E) {
  function portrait(id, { size = "", stars = 0, showLock = false } = {}) {
    const u = E.unit(id);
    if (!u) return "";
    const img = u.icon ? `<img src="${u.icon}" alt="">` : `<span class="ini">${esc(initials(u.name))}</span>`;
    return `<span class="portrait ${size} cost-${u.cost}" title="${esc(u.name)}">${img}${stars ? `<span class="stars">${starsTxt(stars)}</span>` : ""}${showLock && u.unlock ? `<span class="lock">🔒</span>` : ""}</span>`;
  }
  function itemIco(name, cls = "") {
    const it = E.item(name);
    if (it?.icon) return `<img class="item-ico ${cls}" src="${it.icon}" alt="${esc(name)}" title="${esc(name)}">`;
    const label = it?.kind === "emblem" ? "EMB" : (name || "?").slice(0, 3);
    return `<span class="item-ico ph ${cls}" title="${esc(name)}">${esc(label)}</span>`;
  }
  function unitInline(id, extra = "") {
    const u = E.unit(id);
    return `<span class="u-inline">${portrait(id, { size: "sm", showLock: true })}${esc(u?.name || id)}${extra}</span>`;
  }
  function traitsHtml(list) {
    return `<div class="traits">${list.map((t) => `<span class="trait ${t.active ? "t" + Math.min(t.tier, 3) : ""}" title="Paliers ${t.breakpoints.join("/")}">${esc(t.name)} ${t.count}${t.active && !t.max && t.next ? `<span class="dim">/${t.next}</span>` : ""}</span>`).join("")}</div>`;
  }
  // Plateau hexagonal 4×7 vu comme en jeu : rangée du haut = devant (côté adversaire), bas = arrière.
  // level : niveau affiché (null = plateau final). Les 3★ du plan n'apparaissent qu'à partir du niveau
  // de roll de la compo, les objets à partir du niveau 5. stars : étoiles réelles de la partie (id → ★).
  function board(comp, unitIds, { temp = [], showItems = true, highlight = [], override = null, swaps = null, level = null, stars = null } = {}) {
    const late = level == null || level >= (STYLES[comp.style]?.rollLevel ?? 8);
    const pos = { ...E.positions(comp, unitIds), ...(swaps || {}), ...(override || {}) };
    const at = {};
    for (const [id, [r, c]] of Object.entries(pos)) at[`${r},${c}`] = id;
    const itemsOf = {};
    if (showItems && (level == null || level >= 5)) for (const r of E.roles(comp)) itemsOf[r.u] = r.items;
    let html = `<div class="board" aria-label="Plateau">`;
    for (let row = 0; row < 4; row++) {
      html += `<div class="hrow ${row % 2 ? "" : "odd"}">`;
      for (let col = 0; col < 7; col++) {
        const id = at[`${row},${col}`];
        if (!id) { html += `<div class="hex-slot"><div class="hex"></div></div>`; continue; }
        const u = E.unit(id);
        const img = u.icon ? `<img src="${u.icon}" alt="${esc(u.name)}">` : `<span class="ini">${esc(initials(u.name))}</span>`;
        const star = stars?.[id] > 1 ? "★".repeat(stars[id]) : late && !stars?.[id] && E.isStar3(comp, id) ? "★★★" : "";
        const its = (itemsOf[id] || []).map((n) => itemIco(n)).join("");
        html += `<div class="hex-slot" title="${esc(u.name)}">${star ? `<span class="st">${star}</span>` : ""}<div class="hex filled ${temp.includes(id) ? "temp" : ""} ${highlight.includes(id) ? "moved" : ""}" style="--hexc: var(--c${u.cost})"><div class="in">${img}</div></div>${its ? `<div class="its">${its}</div>` : ""}</div>`;
      }
      html += `</div>`;
    }
    return html + `</div><div class="board-legend"><span>↑ Devant (tanks)</span><span>Arrière (carries) ↓</span></div>`;
  }
  return { portrait, itemIco, unitInline, traitsHtml, board };
}
