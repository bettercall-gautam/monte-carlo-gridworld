import { WIDTH, HEIGHT, START, GOAL, WALLS } from "./world.js";
import { Q, stateIndex } from "./qtable.js";

export const ACTIONS = ["U", "D", "L", "R"];
const ARROW = ["\u2191", "\u2193", "\u2190", "\u2192"];

const cssv = (name, fallback) => {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
};

/* every colour is read from the theme's custom properties, so a theme change
   only needs refreshPalette() and a repaint */
export let C = {};
export function refreshPalette() {
  C = {
    cell: cssv("--c-cell", "#ffffff"),
    grid: cssv("--c-grid", "#a8a59e"),
    ink: cssv("--c-ink", "#0b0b0c"),
    muted: cssv("--c-muted", "#625d5a"),
    violet: cssv("--c-violet", "#6a54d9"),
    area: cssv("--c-area", "#f3f3f3"),
    rule: cssv("--c-rule", "#c9c7c0"),
    startWash: cssv("--c-start-wash", "#f0eefb"),
  };
  return C;
}
refreshPalette();

const FIG_BASE = 38;     // figures are authored at this height, then scaled
let FIG = FIG_BASE;      // figure height in px at the current cell size
let S = 1;               // scale applied to the authored drawing
const HEAD_R = 6.4;      // head radius at the authored size
const HEAD_H = HEAD_R * 2 + 1.6;

// the figures are drawn once at the authored size and scaled to the cell, so
// every limb, arm span and hair curve keeps its proportion at any cell size
function setScale(ch) {
  FIG = Math.min(FIG_BASE, Math.max(18, ch * 0.42));
  S = FIG / FIG_BASE;
}
const FOOT_LIFT = 0.245; // feet this far above the cell bottom, as a share of cell height

const MONO = '"GW Mono", ui-monospace, monospace';

function isWall(x, y) {
  return WALLS.some(([wx, wy]) => wx === x && wy === y);
}

function surface(canvas) {
  const dpr = window.devicePixelRatio || 1;
  const w = Math.max(1, canvas.clientWidth);
  const h = Math.max(1, canvas.clientHeight);
  const bw = Math.round(w * dpr);
  const bh = Math.round(h * dpr);
  if (canvas.width !== bw || canvas.height !== bh) {
    canvas.width = bw;
    canvas.height = bh;
  }
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  return { ctx, w, h };
}

/* ---------- cells ---------- */

function drawGrid(ctx, cw, ch) {
  ctx.fillStyle = C.cell;
  ctx.fillRect(0, 0, cw * WIDTH, ch * HEIGHT);

  // the start cell carries a faint violet wash so it never reads as an ordinary
  // cell; it is laid down before the rules so the grid stays unbroken over it
  ctx.fillStyle = C.startWash;
  ctx.fillRect(START[0] * cw, START[1] * ch, cw, ch);

  ctx.strokeStyle = C.grid;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 0; x <= WIDTH; x++) {
    const px = Math.round(x * cw) + 0.5;
    ctx.moveTo(px, 0);
    ctx.lineTo(px, ch * HEIGHT);
  }
  for (let y = 0; y <= HEIGHT; y++) {
    const py = Math.round(y * ch) + 0.5;
    ctx.moveTo(0, py);
    ctx.lineTo(cw * WIDTH, py);
  }
  ctx.stroke();

  ctx.strokeStyle = C.muted;
  ctx.lineWidth = 1.4;
  ctx.lineCap = "round";
  for (const [wx, wy] of WALLS) {
    const mx = wx * cw + cw / 2;
    const my = wy * ch + ch / 2;
    ctx.beginPath();
    ctx.moveTo(mx - 5.5, my - 5.5);
    ctx.lineTo(mx + 5.5, my + 5.5);
    ctx.moveTo(mx + 5.5, my - 5.5);
    ctx.lineTo(mx - 5.5, my + 5.5);
    ctx.stroke();
  }
}

function coords(ctx, cw, ch) {
  ctx.fillStyle = C.muted;
  ctx.font = Math.min(11, Math.max(8.5, cw * 0.071)).toFixed(1) + 'px ' + MONO;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      // the goal cell's coordinate sits inside its double rule, clear of it
      const goal = x === GOAL[0] && y === GOAL[1];
      ctx.fillText(x + "," + y, x * cw + (goal ? 16 : 7), y * ch + (goal ? 14 : 7));
    }
  }
}

function startLabel(ctx, cw, ch) {
  ctx.fillStyle = C.muted;
  ctx.font = Math.min(10, Math.max(8, cw * 0.065)).toFixed(1) + 'px ' + MONO;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillText("Start", START[0] * cw + 8, (START[1] + 1) * ch - 11);
}

function goalFrame(ctx, cw, ch) {
  const x = GOAL[0] * cw;
  const y = GOAL[1] * ch;
  ctx.strokeStyle = C.violet;
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 5.5, y + 5.5, cw - 11, ch - 11);
  ctx.strokeRect(x + 12, y + 12, cw - 24, ch - 24);
}

/* ---------- figures ---------- */

function limb(ctx, x1, y1, x2, y2, color, width) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

function headOutline(ctx, cx, hy, color) {
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(cx, hy, HEAD_R, 0, Math.PI * 2);
  ctx.stroke();
}

function curveLimb(ctx, x0, y0, qx, qy, x1, y1, color, w) {
  ctx.strokeStyle = color;
  ctx.lineWidth = w;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.quadraticCurveTo(qx, qy, x1, y1);
  ctx.stroke();
}

/**
 * Plain stick figure: outline head, one body line, legs in an A, one arm
 * pointing the way he moves, the other hanging at his side.
 * pose: R | L | U | D | win | fail
 * Drawn at the authored size in a local frame whose origin is the foot centre,
 * then scaled, so proportions hold at every cell size.
 */
function stickman(ctx, cx, footY, pose, color) {
  ctx.save();
  ctx.translate(cx, footY);
  ctx.scale(S, S);

  const top = -FIG_BASE;
  const hy = top + HEAD_H / 2;
  const chin = top + HEAD_H;
  const sy = chin + 1.6;
  const hip = chin + FIG_BASE * 0.26;
  const W = 1.6;

  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (pose === "win") {
    headOutline(ctx, 0, hy, color);
    limb(ctx, 0, chin, 0, hip, color, W);
    limb(ctx, 0, hip, -6, 0, color, W);
    limb(ctx, 0, hip, 6, 0, color, W);
    curveLimb(ctx, -1.4, sy, -12.6, sy - 5.4, -10.2, top - 1.2, color, W);
    curveLimb(ctx, 1.4, sy, 12.6, sy - 5.4, 10.2, top - 1.2, color, W);
    ctx.restore();
    ctx.restore();
    return;
  }

  if (pose === "fail") {
    const cHy = -23;
    const cChin = cHy + HEAD_H;
    const cHip = -10;
    const cSy = cChin + 1.6;
    headOutline(ctx, 0, cHy, color);
    limb(ctx, 0, cChin, 0, cHip, color, W);
    limb(ctx, 0, cHip, -7.5, 0, color, W);
    limb(ctx, 0, cHip, 7.5, 0, color, W);
    limb(ctx, -3.2, cSy, -3.2, -2.5, color, W);
    limb(ctx, 3.2, cSy, 3.2, -2.5, color, W);
    ctx.restore();
    ctx.restore();
    return;
  }

  const dir = pose === "L" ? -1 : 1;

  headOutline(ctx, 0, hy, color);
  limb(ctx, 0, chin, 0, hip, color, W);
  limb(ctx, 0, hip, -6, 0, color, W);
  limb(ctx, 0, hip, 6, 0, color, W);
  limb(ctx, -dir * 3.2, sy, -dir * 3.2, hip + 2.5, color, W);

  if (pose === "R" || pose === "L") {
    limb(ctx, -dir * 0.6, sy, dir * 10.2, sy, color, W);
  } else if (pose === "U") {
    limb(ctx, dir * 1.2, sy + 0.6, dir * 7.9, sy - 2.6, color, W);
    limb(ctx, dir * 7.9, sy - 2.6, dir * 7.9, top + 1.2, color, W);
  } else {
    limb(ctx, dir * 1.2, sy + 0.6, dir * 5.6, sy + 3.0, color, W);
    limb(ctx, dir * 5.6, sy + 3.0, dir * 5.6, hip + 6.6, color, W);
  }
  ctx.restore();
  ctx.restore();
}

/** same stick construction as the boy, with long hair, both arms at her sides */
function girl(ctx, cx, footY, color) {
  ctx.save();
  ctx.translate(cx, footY);
  ctx.scale(S, S);

  const top = -FIG_BASE;
  const hy = top + HEAD_H / 2;
  const chin = top + HEAD_H;
  const sy = chin + 3.0;      // shoulders sit clear of the hair edge
  const hip = chin + FIG_BASE * 0.26;
  const W = 1.7;

  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  /* bob: one clean mass over the crown and down the sides, ending at the jaw.
     The face is the hollow circle inside it. Nothing hangs below the jaw, so
     the neck, arms, body and legs stay figure at every cell size. */
  const jawY = chin + 0.4;      // hair ends just at the jawline
  const wJaw = 8.2;             // widest at the jaw
  const wMid = 8.5;             // slight outward bow on the way down
  const wTop = 7.9;             // sides drawn in at the crown
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(-wJaw, jawY);
  ctx.bezierCurveTo(-wMid, jawY - 4.2, -wMid, hy + 0.5, -wTop, top + 4.6);
  ctx.bezierCurveTo(-7.4, top + 1.4, -3.9, top, 0, top);
  ctx.bezierCurveTo(3.9, top, 7.4, top + 1.4, wTop, top + 4.6);
  ctx.bezierCurveTo(wMid, hy + 0.5, wMid, jawY - 4.2, wJaw, jawY);
  ctx.quadraticCurveTo(0, chin - 2.6, -wJaw, jawY);   // bottom edge lifts clear of the chin
  ctx.closePath();
  ctx.moveTo(HEAD_R, hy);
  ctx.arc(0, hy, HEAD_R, 0, Math.PI * 2, true);
  ctx.closePath();
  ctx.fill("evenodd");

  headOutline(ctx, 0, hy, color);
  // neck, shoulders, body and legs, all of it clear of the hair
  limb(ctx, 0, chin, 0, sy, color, W);
  limb(ctx, -6.0, sy, 6.0, sy, color, W);
  limb(ctx, 0, sy, 0, hip, color, W);
  limb(ctx, 0, hip, -6, 0, color, W);
  limb(ctx, 0, hip, 6, 0, color, W);

  // she stands still: both arms resting down at her sides, in every state
  limb(ctx, -6.0, sy, -6.0, hip + 2.0, color, W);
  limb(ctx, 6.0, sy, 6.0, hip + 2.0, color, W);

  ctx.restore();
  ctx.restore();
}

/* ---------- world ---------- */

export function drawBoard(canvas, view) {
  const { ctx, w, h } = surface(canvas);
  const cw = w / WIDTH;
  const ch = h / HEIGHT;
  const midX = (x) => x * cw + cw / 2;
  const midY = (y) => y * ch + ch / 2;
  const feetY = (y) => y * ch + ch - ch * FOOT_LIFT;
  setScale(ch);

  drawGrid(ctx, cw, ch);
  goalFrame(ctx, cw, ch);
  coords(ctx, cw, ch);

  const trail = view.trail || [];
  const GAP = cw * 0.25;   // clear length at the figure, so the line never reaches it
  if (trail.length > 1) {
    const pts = trail.map(([x, y]) => [midX(x), midY(y)]);
    if (view.agent) {
      const last = pts[pts.length - 1];
      const prev = pts[pts.length - 2];
      const ax = Math.abs(last[0] - prev[0]);
      const ay = Math.abs(last[1] - prev[1]);
      if (ax >= ay) last[1] = prev[1];
      else last[0] = prev[0];
      const dx = prev[0] - last[0];
      const dy = prev[1] - last[1];
      const d = Math.hypot(dx, dy);
      if (d <= GAP) pts.pop();
      else pts[pts.length - 1] = [last[0] + (dx / d) * GAP, last[1] + (dy / d) * GAP];
    }
    if (pts.length > 1) {
      ctx.strokeStyle = C.violet;
      ctx.lineWidth = 4;
      ctx.lineJoin = "round";
      ctx.lineCap = "butt";
      ctx.beginPath();
      pts.forEach(([px, py], i) => {
        i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
      });
      ctx.stroke();
    }
  }

  if (view.ring) {
    const p = view.ring.p;
    /* a wash over the goal cell and two rings, the second a beat behind */
    ctx.fillStyle = C.violet;
    ctx.globalAlpha = Math.max(0, 0.22 * (1 - p));
    ctx.fillRect(midX(GOAL[0]) - cw / 2, midY(GOAL[1]) - ch / 2, cw, ch);
    for (const [lag, width] of [[0, 3], [0.28, 1.8]]) {
      const q = Math.max(0, p - lag) / (1 - lag);
      if (q <= 0) continue;
      ctx.strokeStyle = C.violet;
      ctx.globalAlpha = Math.max(0, 0.8 * (1 - q));
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.arc(midX(GOAL[0]), midY(GOAL[1]), 9 + q * 54, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  girl(ctx, midX(GOAL[0]) + cw * 0.155, feetY(GOAL[1]), C.ink);

  if (view.agent) {
    // on the goal cell he steps to the left half, so he never collides with her
    const onGoal = view.agent[0] === GOAL[0] && view.agent[1] === GOAL[1];
    const ax = midX(view.agent[0]) - (onGoal ? cw * 0.155 : 0);
    stickman(ctx, ax, feetY(view.agent[1]), view.pose || "R", C.violet);
  }

  startLabel(ctx, cw, ch);
}

/* ---------- learned policy ---------- */

function arrow(ctx, x, y, action, color) {
  const len = 11;
  const head = 6;
  const dx = action === 2 ? -1 : action === 3 ? 1 : 0;
  const dy = action === 0 ? -1 : action === 1 ? 1 : 0;
  const tx = x + dx * len;
  const ty = y + dy * len;

  ctx.strokeStyle = color;
  ctx.lineWidth = 1.8;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(x - dx * len, y - dy * len);
  ctx.lineTo(tx, ty);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(tx - dx * head - dy * head * 0.75, ty - dy * head + dx * head * 0.75);
  ctx.lineTo(tx, ty);
  ctx.lineTo(tx - dx * head + dy * head * 0.75, ty - dy * head - dx * head * 0.75);
  ctx.stroke();
}

export function drawPolicy(canvas, hasPolicy = true) {
  const { ctx, w, h } = surface(canvas);
  const cw = w / WIDTH;
  const ch = h / HEIGHT;
  setScale(ch);

  drawGrid(ctx, cw, ch);
  goalFrame(ctx, cw, ch);
  coords(ctx, cw, ch);

  // a table of zeros is not a policy: draw no arrows until an episode has run
  if (hasPolicy) {
    for (let y = 0; y < HEIGHT; y++) {
      for (let x = 0; x < WIDTH; x++) {
        if (isWall(x, y)) continue;
        if (x === GOAL[0] && y === GOAL[1]) continue;
        const row = Q[stateIndex(x, y)];
        let best = 0;
        for (let a = 1; a < 4; a++) if (row[a] > row[best]) best = a;
        const start = x === START[0] && y === START[1];
        arrow(ctx, x * cw + cw / 2, y * ch + ch * 0.62, best, start ? C.violet : C.ink);
      }
    }
  }

  girl(ctx, GOAL[0] * cw + cw / 2 + cw * 0.155, GOAL[1] * ch + ch - ch * FOOT_LIFT, C.ink);
  startLabel(ctx, cw, ch);
}

/* ---------- q values ---------- */

function selectCell(td, x, y, container) {
  const table = td.parentElement.parentElement;
  table.querySelectorAll("td.is-sel").forEach((c) => c.classList.remove("is-sel"));
  td.classList.add("is-sel");

  const detail = container.querySelector(".qdetail");
  if (!detail) return;
  detail.querySelector(".q-sel").textContent = x + "," + y;

  const row = Q[stateIndex(x, y)];
  let best = 0;
  for (let a = 1; a < 4; a++) if (row[a] > row[best]) best = a;
  const vals = detail.querySelector(".q-vals");
  vals.replaceChildren();
  for (let a = 0; a < 4; a++) {
    const item = document.createElement("span");
    item.className = "q-val";
    const arrow = document.createElement("i");
    arrow.textContent = ARROW[a];
    const v = document.createElement("b");
    v.textContent = row[a].toFixed(1);
    if (a === best) v.className = "q-best";
    item.append(arrow, v);
    vals.appendChild(item);
  }
  detail.hidden = false;
}

let flashList = [];
let flashNow = 0;

export function setQFlash(list, now) {
  flashList = list;
  flashNow = now;
}

const FLASH_MS = 520;

function flashFor(cx, cy, action) {
  if (!flashList.length) return null;
  for (let i = flashList.length - 1; i >= 0; i--) {
    const f = flashList[i];
    if (f.x === cx && f.y === cy && f.action === action) {
      const age = flashNow - f.t0;
      if (age < FLASH_MS) return { delta: f.delta, k: 1 - age / FLASH_MS };
    }
  }
  return null;
}

export function drawQTable(container) {
  const table = document.createElement("table");
  table.className = "qtable";

  for (let y = 0; y < HEIGHT; y++) {
    const tr = document.createElement("tr");
    for (let x = 0; x < WIDTH; x++) {
      const td = document.createElement("td");
      const wall = isWall(x, y);
      const goal = x === GOAL[0] && y === GOAL[1];
      if (wall) td.className = "is-wall";
      else if (goal) td.className = "is-goal";

      if (goal) {
        const frame = document.createElement("span");
        frame.className = "qframe";
        td.appendChild(frame);
      }

      const cell = document.createElement("button");
      cell.type = "button";
      cell.className = "qcell";
      cell.setAttribute("aria-label", "Cell " + x + "," + y);

      const coord = document.createElement("span");
      coord.className = "q-coord";
      coord.textContent = x + "," + y;
      cell.appendChild(coord);

      if (!wall && !goal && x === START[0] && y === START[1]) {
        const startTag = document.createElement("span");
        startTag.className = "q-start";
        startTag.textContent = "Start";
        cell.appendChild(startTag);
      }

      if (wall) {
        const mark = document.createElement("span");
        mark.className = "q-mark";
        mark.textContent = "\u00d7";
        cell.appendChild(mark);
      } else if (goal) {
        const end = document.createElement("span");
        end.className = "q-goal";
        end.textContent = "Goal";
        cell.appendChild(end);
      } else {
        const row = Q[stateIndex(x, y)];
        let best = 0;
        for (let a = 1; a < 4; a++) if (row[a] > row[best]) best = a;
        const names = ["q-up", "q-down", "q-left", "q-right"];
        const letters = ["U", "D", "L", "R"];
        for (const a of [0, 1, 3, 2]) {
          const v = document.createElement("span");
          v.className = names[a] + (a === best ? " q-best" : "");
          const dir = document.createElement("i");
          dir.className = "q-dir";
          dir.textContent = letters[a];
          v.append(dir, row[a].toFixed(1));
          const f = flashFor(x, y, a);
          if (f) {
            v.classList.add(f.delta > 0 ? "q-flash-up" : "q-flash-down");
            /* the best value sits on a filled chip, so it flashes with a ring
               instead of a colour change that would vanish into the chip */
            if (a !== best) v.style.opacity = String(0.25 + 0.75 * f.k);
          }
          cell.appendChild(v);
        }
        const arr = document.createElement("span");
        arr.className = "q-arrow";
        arr.textContent = ARROW[best];
        cell.appendChild(arr);
      }

      cell.addEventListener("click", () => {
        if (wall) return;
        selectCell(td, x, y, container);
      });

      td.appendChild(cell);
      tr.appendChild(td);
    }
    table.appendChild(tr);
  }

  const detail = document.createElement("div");
  detail.className = "qdetail";
  detail.hidden = true;
  detail.innerHTML =
    '<p class="q-cell-label">CELL <span class="q-sel">\u2013</span></p>' +
    '<p class="q-vals"></p>';
  const hintWide = document.createElement("p");
  hintWide.className = "q-hint-wide";
  hintWide.textContent =
    "U up at the top, D down at the bottom, R right and L left at the sides \u00b7 the best one is filled";
  const hint = document.createElement("p");
  hint.className = "q-hint";
  hint.textContent = "U up \u00b7 D down \u00b7 R right \u00b7 L left \u00b7 the best one is filled";

  container.replaceChildren(table, detail, hint, hintWide);
}

/* ---------- charts ---------- */

function chartFrame(canvas) {
  const { ctx, w, h } = surface(canvas);
  const padL = 36;
  const padR = 12;
  const padT = 29;
  const padB = 38;
  return {
    ctx,
    w,
    h,
    padL,
    padT,
    plotW: Math.max(1, w - padL - padR),
    plotH: Math.max(1, h - padT - padB),
  };
}

function axisText(ctx, text, x, y) {
  ctx.fillStyle = C.muted;
  ctx.font = '11px ' + MONO;
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  ctx.fillText(text, x, y);
}

function xLabels(ctx, padL, padT, plotW, plotH, episodes) {
  const total = Math.max(episodes, 100);
  const stepX = Math.max(50, Math.round(total / 5 / 50) * 50);
  ctx.fillStyle = C.muted;
  ctx.font = '11px ' + MONO;
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  for (let e = 0; e <= total; e += stepX) {
    const x = padL + (e / total) * plotW;
    ctx.fillText(String(e), x, padT + plotH + 9);
  }
}

function gridline(ctx, x0, x1, y) {
  ctx.strokeStyle = C.rule;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x0, Math.round(y) + 0.5);
  ctx.lineTo(x1, Math.round(y) + 0.5);
  ctx.stroke();
}

export function drawEpsilonCurve(canvas, episodes, decay, upTo) {
  const { ctx, padL, padT, plotW, plotH } = chartFrame(canvas);

  for (const v of [1, 0.75, 0.5, 0.25, 0]) {
    const y = padT + (1 - v) * plotH;
    axisText(ctx, v.toFixed(2), padL - 8.5, y);
    gridline(ctx, padL, padL + plotW, y);
  }

  xLabels(ctx, padL, padT, plotW, plotH, episodes);

  ctx.strokeStyle = C.ink;
  ctx.lineWidth = 2;
  ctx.lineJoin = "miter";
  const last = Math.max(1, Math.min(episodes - 1, upTo == null ? episodes - 1 : upTo));
  ctx.beginPath();
  for (let e = 0; e <= last; e++) {
    const v = Math.max(0.1, 0.9 - decay * Math.floor(e / 50));
    const x = padL + (e / Math.max(1, episodes - 1)) * plotW;
    const y = padT + (1 - v) * plotH;
    e ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
  }
  ctx.stroke();
}

export function drawQCurve(canvas, values, episodes) {
  const { ctx, padL, padT, plotW, plotH } = chartFrame(canvas);
  const yMax = 0;
  const yMin = -5;

  for (let v = yMax; v >= yMin; v -= 1) {
    const y = padT + ((yMax - v) / (yMax - yMin)) * plotH;
    axisText(ctx, String(v), padL - 8.5, y);
    gridline(ctx, padL, padL + plotW, y);
  }

  xLabels(ctx, padL, padT, plotW, plotH, episodes);

  if (!values.length) return;

  const total = Math.max(episodes, 2);
  ctx.strokeStyle = C.ink;
  ctx.lineWidth = 2;
  ctx.lineJoin = "miter";
  ctx.beginPath();
  values.forEach((v, i) => {
    const x = padL + (i / Math.max(1, total - 1)) * plotW;
    const y = padT + ((yMax - v) / (yMax - yMin)) * plotH;
    i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
  });
  ctx.stroke();
}

export function drawRewardChart(canvas, rewards, episodes) {
  const { ctx, padL, padT, plotW, plotH } = chartFrame(canvas);
  const yMin = -25;
  const yMax = 0;

  for (let v = 0; v >= yMin; v -= 5) {
    const y = padT + ((yMax - v) / (yMax - yMin)) * plotH;
    axisText(ctx, String(v), padL - 8.5, y);
    gridline(ctx, padL, padL + plotW, y);
  }

  xLabels(ctx, padL, padT, plotW, plotH, episodes);

  if (!rewards.length) return;

  const win = 20;
  let sum = 0;
  const avg = [];
  for (let i = 0; i < rewards.length; i++) {
    sum += rewards[i];
    if (i >= win) sum -= rewards[i - win];
    avg.push(sum / Math.min(i + 1, win));
  }

  const total = Math.max(episodes, 2);
  const px = (i) => padL + (i / Math.max(1, total - 1)) * plotW;
  const py = (v) => padT + ((yMax - v) / (yMax - yMin)) * plotH;

  ctx.beginPath();
  ctx.moveTo(px(0), padT + plotH);
  avg.forEach((v, i) => ctx.lineTo(px(i), py(v)));
  ctx.lineTo(px(avg.length - 1), padT + plotH);
  ctx.closePath();
  ctx.fillStyle = C.area;
  ctx.fill();

  ctx.beginPath();
  ctx.strokeStyle = C.ink;
  ctx.lineWidth = 2;
  ctx.lineJoin = "round";
  avg.forEach((v, i) => (i ? ctx.lineTo(px(i), py(v)) : ctx.moveTo(px(i), py(v))));
  ctx.stroke();
}
