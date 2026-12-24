import {
  createTrainer,
  getState,
  stepOnce,
  runToEnd,
  greedyPath,
  rewardsPerEpisode,
  trajectories,
  qChanges,
} from "./train.js";
import { epsilonAt } from "./qtable.js";
import { START, GOAL, WIDTH, HEIGHT } from "./world.js";
import {
  drawBoard,
  drawPolicy,
  drawQTable,
  setQFlash,
  drawEpsilonCurve,
  drawRewardChart,
  refreshPalette,
} from "./draw.js";
import { renderHow, drawHow } from "./explain.js";

/* the repository link in the header. while this is empty the mark renders plain,
   unclickable and unanimated, so a build with no repo never ships a dead link. */
const GITHUB_URL = "https://github.com/bettercall-gautam/monte-carlo-gridworld";

const el = (id) => document.getElementById(id);

const boardC = el("board");
const policyC = el("policy");
const rewardC = el("reward");
const epsC = el("eps");
const qBox = el("qtable");
const listBox = el("trajectories");

const sliders = {
  gamma: el("gamma"),
  episodes: el("episodes"),
  decay: el("decay"),
  speed: el("speed"),
};

const SPEED_MAX = 1000;   /* top of the log slider, in multiples of the base step */
const SLIDER_MAX = 100;
const FRAME_MS = 1000 / 60;
const FAST_DELAY = 16;    /* per-step delays below this batch several steps per frame */
const PANEL_MS = 90;      /* chart repaint interval while batching */
const BASE_MS = 320;
const DEFAULTS = { gamma: 0.8, episodes: 500, decay: 0.1, speed: 3 };
const THEME_KEY = "gw-theme";
const POSE = ["U", "D", "L", "R"];
const CELEBRATE_MS = 500;
const CELEBRATE_MIN_DELAY = 40;

let mode = "ready";        // ready | watching | training | stopped | done
let lastPanel = 0;
let flash = [];
const FLASH_MS = 520;

/* the Q tab flashes the entries a step just changed: violet up, red down.
   At high speed several updates land in one frame, so the newest one wins. */
function takeFlash(now) {
  if (qChanges.length) {
    for (const c of qChanges) flash.push({ x: c.x, y: c.y, action: c.action, delta: c.delta, t0: now });
    qChanges.length = 0;
    if (flash.length > 120) flash.splice(0, flash.length - 120);
  }
  if (flash.length) {
    const cut = now - FLASH_MS;
    flash = flash.filter((f) => f.t0 >= cut);
  }
  setQFlash(flash, now);
}
let speed = DEFAULTS.speed;
let running = false;
let raf = 0;

let pos = START.slice();
let seg = null;
let pending = null;
let lastEpisode = false;
let phase = "run";
let celebrateT0 = 0;
let celebrateWin = false;
let openEpisode = null;

let view = {
  trail: [START.slice()],
  agent: START.slice(),
  pose: "R",
  ring: null,
};

function opts() {
  return {
    gamma: parseFloat(sliders.gamma.value),
    episodes: parseInt(sliders.episodes.value, 10),
    epsilonDecay: parseFloat(sliders.decay.value),
    delay: delayMs(),
  };
}

/* What the page is showing belongs to the run, not to the sliders. A run keeps
   its own gamma, episodes and decay from the moment it starts (state.opts, set by
   createTrainer, and refreshed on resume), and the status, both charts and the
   epsilon readout all read that. The sliders only describe the next run, so while
   the page is still at "ready" they are what the preview follows. */
function shownOpts() {
  if (mode === "ready") return opts();
  const st = getState();
  return st && st.opts ? st.opts : opts();
}

function delayMs() {
  return BASE_MS / speed;
}

/* the slider is logarithmic: equal travel is an equal multiple, so 1x to 10x
   covers the same distance as 100x to 1000x */
function speedFromSlider(v) {
  const t = Math.max(0, Math.min(SLIDER_MAX, v)) / SLIDER_MAX;
  return Math.max(1, Math.round(Math.pow(10, t * Math.log10(SPEED_MAX))));
}

function sliderFromSpeed(s) {
  const t = Math.log10(Math.max(1, s)) / Math.log10(SPEED_MAX);
  return Math.round(t * SLIDER_MAX);
}

function formatDelay() {
  const d = delayMs();
  if (d >= 10) return Math.round(d) + " ms / step";
  if (d >= 1) return d.toFixed(1) + " ms / step";
  return d.toFixed(2) + " ms / step";
}

const ease = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);

/* ---------- labels ---------- */

function syncLabels() {
  const o = opts();
  el("gammaVal").textContent = o.gamma.toFixed(2);
  el("episodesVal").textContent = o.episodes;
  el("decayVal").textContent = o.epsilonDecay.toFixed(2);
  el("delayVal").textContent = formatDelay();
  el("speed").setAttribute("aria-valuetext", speed + "x, " + formatDelay());
  el("statusLine").querySelector(".st-eps").textContent =
    "epsilon " + currentEpsilon().toFixed(2);
}

function currentEpsilon() {
  const o = shownOpts();
  if (mode === "done") return epsilonAt(Math.max(0, o.episodes - 1), o.epsilonDecay);
  const st = getState();
  return epsilonAt(st ? st.episode : 0, o.epsilonDecay);
}

function setMode(next) {
  mode = next;
  const o = shownOpts();
  const st = getState();
  const head = el("routeHead");
  const status = el("stStatus");
  const epSpan = el("stEpisodes");

  const busy = next === "watching" || next === "training";
  const lgRoute = el("lgRoute");
  if (lgRoute) lgRoute.textContent = next === "watching" ? "Episode trail" : "Learned route";

  if (next === "done") {
    const best = greedyPath(o);
    head.innerHTML =
      '<span class="rh-main">Learned route: ' + best.steps + ' steps</span>' +
      '<span class="rh-dot">\u00b7</span>' +
      '<span class="rh-muted">' + best.totalReward + " reward</span>";
    status.textContent = "Done";
    epSpan.textContent = o.episodes + " / " + o.episodes + " episodes";
  } else if (next === "ready") {
    head.innerHTML = '<span class="rh-main">Ready to train</span>';
    status.textContent = "Not started";
    epSpan.textContent = "0 / " + o.episodes + " episodes";
  } else if (next === "stopped") {
    // a stopped run names the episode it stopped in, not the count it finished
    const stopAt = Math.min((st ? st.episode : 0) + 1, o.episodes);
    head.innerHTML = '<span class="rh-main">Stopped</span>' +
      '<span class="rh-dot">\u00b7</span>' +
      '<span class="rh-muted">episode ' + stopAt + " of " + o.episodes + "</span>";
    status.textContent = "Stopped";
    epSpan.textContent = stopAt + " / " + o.episodes + " episodes";
  } else {
    head.innerHTML = '<span class="rh-main">' + (next === "watching" ? "Watching" : "Training") + "</span>";
    status.textContent = next === "watching" ? "Watching" : "Training";
    epSpan.textContent = "Current episode " + (st ? Math.min(st.episode + 1, o.episodes) : 0) +
      " / " + o.episodes;
  }

  el("stop").disabled = !busy;
  // nothing that changes the run is usable while it is running
  el("watch").disabled = busy;
  el("train").disabled = busy;
  el("resetSettings").disabled = busy;
  el("restart").disabled = busy;
  for (const s of Object.values(sliders)) s.disabled = busy;

  el("statusLine").querySelector(".st-eps").textContent =
    "epsilon " + (next === "done" ? epsilonAt(o.episodes - 1, o.epsilonDecay) : currentEpsilon()).toFixed(2);
}

/* ---------- panels ---------- */

function stepsFor(t) {
  const gamma = opts().gamma;
  const cells = t.path;
  const out = [];
  for (let i = 1; i < cells.length; i++) {
    const a = cells[i - 1];
    const b = cells[i];
    const blocked = a[0] === b[0] && a[1] === b[1];
    let move = "blocked";
    if (!blocked) {
      if (b[1] === a[1] - 1) move = "\u2191 up";
      else if (b[1] === a[1] + 1) move = "\u2193 down";
      else if (b[0] === a[0] - 1) move = "\u2190 left";
      else move = "\u2192 right";
    }
    const reward = b[0] === GOAL[0] && b[1] === GOAL[1] ? 0 : -1;
    out.push({ step: i, cell: a, move: move, reward: reward });
  }
  let g = 0;
  for (let i = out.length - 1; i >= 0; i--) {
    g = out[i].reward + gamma * g;
    out[i].ret = g;
  }
  return out;
}

function detailFor(t) {
  const wrap = document.createElement("div");
  wrap.className = "eps-detail";
  wrap.innerHTML =
    '<div class="steps-head"><span>step</span><span>cell</span><span>move</span>' +
    '<span>reward</span><span>return (g)</span></div>';
  for (const s of stepsFor(t)) {
    const row = document.createElement("div");
    row.className = "steps-row";
    row.innerHTML =
      "<span>" + s.step + "</span>" +
      "<span>" + s.cell[0] + "," + s.cell[1] + "</span>" +
      '<span class="s-move">' + s.move + "</span>" +
      '<span class="s-reward">' + s.reward + "</span>" +
      '<span class="s-return">' + s.ret.toFixed(2) + "</span>";
    wrap.appendChild(row);
  }
  return wrap;
}

function rowFor(t) {
  const row = document.createElement("div");
  row.className = "eps-row";
  row.tabIndex = 0;
  row.setAttribute("role", "button");
  row.setAttribute("aria-expanded", "false");
  row.innerHTML =
    '<span class="ep">' + t.episode + "</span>" +
    '<span class="res ' + (t.success ? "res-goal" : "res-cut") + '">' + (t.success ? "goal" : "cut off") + "</span>" +
    '<span class="steps">' + t.steps + "</span>" +
    '<span class="rew">' + t.reward + "</span>" +
    '<span class="chev">\u25be</span>';

  const toggle = () => {
    const wasOpen = openEpisode === t.episode;
    closeDetail();
    if (wasOpen) return;
    openEpisode = t.episode;
    row.classList.add("is-open");
    row.setAttribute("aria-expanded", "true");
    row.querySelector(".chev").textContent = "\u25b4";
    row.after(detailFor(t));
  };
  row.addEventListener("click", toggle);
  row.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      toggle();
    }
  });
  return row;
}

/* the list holds every episode, newest first, inside a scroll area. New rows are
   prepended as they arrive instead of rebuilding the list, so a 2000 episode run
   stays cheap while it trains. */
let renderedTop = 0;
let renderedRows = 0;

function rowNodes(t) {
  const row = rowFor(t);
  if (openEpisode !== t.episode) return [row];
  row.classList.add("is-open");
  row.setAttribute("aria-expanded", "true");
  row.querySelector(".chev").textContent = "\u25b4";
  return [row, detailFor(t)];
}

function closeDetail() {
  const open = listBox.querySelector(".eps-row.is-open");
  if (open) {
    open.classList.remove("is-open");
    open.setAttribute("aria-expanded", "false");
    open.querySelector(".chev").textContent = "\u25be";
    const next = open.nextElementSibling;
    if (next && next.classList.contains("eps-detail")) next.remove();
  }
  openEpisode = null;
}

function buildEpisodeList() {
  const nodes = [];
  for (const t of trajectories) nodes.push(...rowNodes(t));
  listBox.replaceChildren(...nodes);
  listBox.scrollTop = 0;
  renderedTop = trajectories.length ? trajectories[0].episode : 0;
  renderedRows = trajectories.length;
}

function clearEpisodeList() {
  listBox.replaceChildren();
  renderedTop = 0;
  renderedRows = 0;
  openEpisode = null;
}

/* the list's own scrollbar: sized from the list, moved on scroll, draggable */
const epsBar = el("epsBar");
const epsThumb = el("epsThumb");

function syncScrollbar() {
  const list = listBox;
  const scrollable = list.scrollHeight > list.clientHeight + 1;
  epsBar.hidden = !scrollable;
  if (!scrollable) return;
  const trackH = epsBar.clientHeight;
  const thumbH = Math.max(28, Math.round(trackH * (list.clientHeight / list.scrollHeight)));
  const maxTop = Math.max(0, trackH - thumbH);
  const maxScroll = list.scrollHeight - list.clientHeight;
  const top = maxScroll > 0 ? Math.round((list.scrollTop / maxScroll) * maxTop) : 0;
  epsThumb.style.height = thumbH + "px";
  epsThumb.style.transform = "translateY(" + top + "px)";
}

listBox.addEventListener("scroll", syncScrollbar);

let epsDrag = null;
epsBar.addEventListener("pointerdown", (e) => {
  if (epsBar.hidden) return;
  const trackH = epsBar.clientHeight - epsThumb.clientHeight;
  const maxScroll = listBox.scrollHeight - listBox.clientHeight;
  if (e.target !== epsThumb) {
    // a press on the track jumps, centred on the pointer
    const y = e.clientY - epsBar.getBoundingClientRect().top - epsThumb.clientHeight / 2;
    listBox.scrollTop = trackH > 0 ? (y / trackH) * maxScroll : 0;
  }
  epsDrag = { y: e.clientY, scroll: listBox.scrollTop };
  epsBar.classList.add("is-dragging");
  try { epsBar.setPointerCapture(e.pointerId); } catch (err) {}
  e.preventDefault();
});
epsBar.addEventListener("pointermove", (e) => {
  if (!epsDrag) return;
  const trackH = epsBar.clientHeight - epsThumb.clientHeight;
  const maxScroll = listBox.scrollHeight - listBox.clientHeight;
  const dy = e.clientY - epsDrag.y;
  listBox.scrollTop = epsDrag.scroll + (trackH > 0 ? (dy / trackH) * maxScroll : 0);
});
const endDrag = () => { epsDrag = null; epsBar.classList.remove("is-dragging"); };
epsBar.addEventListener("pointerup", endDrag);
epsBar.addEventListener("pointercancel", endDrag);

function renderEpisodes(full) {
  const top = trajectories.length ? trajectories[0].episode : 0;
  if (full || !renderedRows || top < renderedTop) {
    buildEpisodeList();
    renderBest();
    syncScrollbar();
    return;
  }
  if (top > renderedTop) {
    const fresh = [];
    for (const t of trajectories) {
      if (t.episode <= renderedTop) break;
      fresh.push(t);
    }
    const frag = document.createDocumentFragment();
    for (const t of fresh) for (const n of rowNodes(t)) frag.appendChild(n);
    const heightBefore = listBox.scrollHeight;
    listBox.prepend(frag);
    // keep the rows the reader is looking at where they are
    if (listBox.scrollTop > 0) listBox.scrollTop += listBox.scrollHeight - heightBefore;
    renderedTop = fresh[0].episode;
    renderedRows += fresh.length;
  }
  renderBest();
  syncScrollbar();
}

function renderBest() {
  const box = el("bestLine");
  if (!trajectories.length) {
    box.innerHTML = '<span class="mute">No episodes yet.</span>';
    return;
  }
  let best = trajectories[0];
  for (const t of trajectories) if (t.steps < best.steps) best = t;
  const first = [...trajectories].reverse().find((t) => t.steps === best.steps) || best;
  box.innerHTML =
    "first episode to reach the best step count: <b>episode " + first.episode +
    " \u00b7 " + first.steps + " steps</b>";
}

function paint() {
  drawBoard(boardC, view);
}

/* the policy only exists once an episode has run: before that the tab shows
   the empty board plus a note, and no arrows */
const policyNotes = [el("policyNote"), el("policyNoteWide")];
function paintPolicy() {
  const trained = rewardsPerEpisode.length > 0;
  drawPolicy(policyC, trained);
  for (const n of policyNotes) n.hidden = trained;
}

function drawPanels(o) {
  drawQTable(qBox);
  paintPolicy();
  drawRewardChart(rewardC, rewardsPerEpisode, o.episodes);
  drawEpsilonCurve(epsC, o.episodes, o.epsilonDecay);
}

/* the board is drawn at a 5:3 cell grid: let it use the height the column has,
   so the card never leaves a hole under the board */
function fitCanvas(c) {
  const holder = c.parentElement;
  if (!holder || holder.hidden) return;
  const pad = parseFloat(getComputedStyle(holder).paddingTop) || 0;
  const w = holder.clientWidth;
  const h = holder.clientHeight - pad;
  if (!w) return;
  c.style.width = "";
  if (h > 0 && h < (w * 3) / 5) c.style.width = Math.round((h * 5) / 3) + "px";
}

function layout() {
  const o = shownOpts();
  fitCanvas(boardC);
  fitCanvas(policyC);
  paint();
  paintPolicy();
  drawRewardChart(rewardC, rewardsPerEpisode, o.episodes);
  drawEpsilonCurve(epsC, o.episodes, o.epsilonDecay, liveUpTo());
}

function liveUpTo() {
  if (mode === "watching" || mode === "training") {
    const st = getState();
    return st ? st.episode : 0;
  }
  return null;
}

function fullRedraw() {
  layout();
  drawQTable(qBox);
  renderEpisodes();
}

/* ---------- run control ---------- */

function halt() {
  running = false;
  if (raf) cancelAnimationFrame(raf);
  raf = 0;
  seg = null;
  pending = null;
  phase = "run";
  view.ring = null;
}

function resetView() {
  view = {
    trail: [pos.slice()],
    agent: pos.slice(),
    pose: POSE[getState().lastAction] || "R",
    ring: null,
  };
}

/* A run that was stopped is resumed, not restarted: the trainer, the Q table,
   the charts and the results table all carry on from the episode the run
   stopped at. Only the restart control (or a run with nothing left to do)
   starts from scratch. */
function resumableRun() {
  const st = getState();
  if (!st) return null;
  if (!st.steps && !st.episode) return null;
  if (st.episode >= opts().episodes) return null;
  return st;
}

function resumeRun(st, o) {
  st.finished = false;
  st.opts = o;                       // the current settings apply from here on
  pos = [st.x, st.y];
  view = {
    trail: route(st.path).map((q) => q.slice()),
    agent: pos.slice(),
    pose: POSE[st.lastAction] || "R",
    ring: null,
  };
}

function startWatch() {
  halt();
  const o = opts();
  const st = resumableRun();
  if (st) {
    resumeRun(st, o);
  } else {
    createTrainer(o);
    pos = START.slice();
    resetView();
    clearEpisodeList();
  }
  running = true;
  lastEpisode = false;
  openEpisode = null;
  setMode("watching");
  renderBest();
  drawPanels(o);
  paint();
  raf = requestAnimationFrame(loop);
}

function route(path) {
  const out = [];
  for (const p of path) {
    const i = out.findIndex((q) => q[0] === p[0] && q[1] === p[1]);
    if (i >= 0) out.length = i + 1;
    else out.push([p[0], p[1]]);
  }
  return out;
}

function trailPoints(path) {
  const cells = route(path);
  const pts = cells.slice(0, Math.max(0, cells.length - 1)).map((p) => p.slice());
  pts.push([pos[0], pos[1]]);
  return pts;
}

/* above roughly 60 steps a second one step per animation frame is the ceiling,
   so past that the run takes several steps per frame and repaints once */
function fastFrame(now, o) {
  const perFrame = Math.max(1, Math.min(4000, Math.round(FRAME_MS / o.delay)));
  const start = performance.now();
  let last = null;
  let trail = null;
  let ended = false;
  let done = false;

  for (let i = 0; i < perFrame; i++) {
    const before = getState().episode;
    const s = stepOnce();
    if (!s) { done = true; break; }
    last = s;
    if (s.episode !== before) {
      ended = true;
      trail = trajectories[0];
    }
    if (s.finished) { done = true; break; }
    if (performance.now() - start > 12) break;
  }

  if (!last) { if (done) finish(); return; }

  pos = [last.x, last.y];
  if (trail) {
    view.trail = route(trail.path).map((q) => q.slice());
    view.agent = pos.slice();
    view.pose = trail.success ? "win" : "fail";
  } else {
    view.trail = trailPoints(last.path);
    view.agent = pos.slice();
    view.pose = POSE[last.lastAction] || "R";
  }

  if (mode === "watching") {
    el("stEpisodes").textContent =
      "Current episode " + Math.min(last.episode + 1, o.episodes) + " / " + o.episodes;
    el("statusLine").querySelector(".st-eps").textContent =
      "epsilon " + epsilonAt(last.episode, o.epsilonDecay).toFixed(2);
  }

  if (ended || now - lastPanel > PANEL_MS) {
    lastPanel = now;
    renderEpisodes();
    drawQTable(qBox);
    paintPolicy();
    drawRewardChart(rewardC, rewardsPerEpisode, o.episodes);
    drawEpsilonCurve(epsC, o.episodes, o.epsilonDecay, liveUpTo());
  }

  paint();
  if (done) finish();
}

function loop(now) {
  raf = requestAnimationFrame(loop);
  if (!running) return;

  const o = opts();
  takeFlash(now);
  if (flash.length && !el("viewQ").hidden) drawQTable(qBox);

  if (o.delay < FAST_DELAY) {
    fastFrame(now, o);
    return;
  }

  if (phase === "celebrate") {
    const p = Math.min(1, (now - celebrateT0) / CELEBRATE_MS);
    view.ring = celebrateWin ? { p } : null;
    paint();
    if (p < 1) return;

    view.ring = null;
    if (lastEpisode) {
      finish();
      return;
    }
    phase = "run";
    pos = START.slice();
    resetView();
    view.pose = "R";
    paint();
    return;
  }

  if (!seg) {
    const before = getState().episode;
    const s = stepOnce();
    if (!s) return;

    const ended = s.episode !== before;
    const t = ended ? trajectories[0] : null;
    const target = ended ? t.path[t.path.length - 1] : [s.x, s.y];

    seg = {
      from: pos.slice(),
      to: target.slice(),
      path: ended ? t.path.slice() : s.path.slice(),
      pose: POSE[s.lastAction] || "R",
      t0: now,
      dur: o.delay,
    };

    if (ended) {
      pending = t;
      renderEpisodes();
      drawQTable(qBox);
      paintPolicy();
      drawRewardChart(rewardC, rewardsPerEpisode, o.episodes);
      drawEpsilonCurve(epsC, o.episodes, o.epsilonDecay, liveUpTo());
      if (s.finished) lastEpisode = true;
    }

    if (mode === "watching") {
      el("stEpisodes").textContent =
        "Current episode " + Math.min(s.episode + 1, o.episodes) + " / " + o.episodes;
      el("statusLine").querySelector(".st-eps").textContent =
        "epsilon " + epsilonAt(s.episode, o.epsilonDecay).toFixed(2);
    }
  }

  const p = Math.min(1, (now - seg.t0) / seg.dur);
  const e = ease(p);
  pos = [
    seg.from[0] + (seg.to[0] - seg.from[0]) * e,
    seg.from[1] + (seg.to[1] - seg.from[1]) * e,
  ];

  view.agent = pos;
  view.pose = seg.pose;
  view.trail = trailPoints(seg.path);
  paint();

  if (p < 1) return;

  pos = seg.to.slice();
  seg = null;

  if (!pending) return;

  const t = pending;
  pending = null;

  if (o.delay >= CELEBRATE_MIN_DELAY) {
    phase = "celebrate";
    celebrateT0 = now;
    celebrateWin = t.success;
    view.trail = route(t.path).map((q) => q.slice());
    view.agent = pos.slice();
    view.pose = t.success ? "win" : "fail";
    paint();
    return;
  }

  if (lastEpisode) {
    finish();
    return;
  }

  pos = START.slice();
  resetView();
  view.pose = "R";
  paint();
}

function finish() {
  halt();
  const o = shownOpts();
  const t = trajectories[0];
  const end = t ? t.path[t.path.length - 1] : START;
  const best = greedyPath(o);

  view = {
    trail: t ? route(t.path).map((q) => q.slice()) : [START.slice()],
    agent: end.slice(),
    pose: "R",
    ring: null,
  };
  paint();
  renderEpisodes();
  flash = [];
  setQFlash(flash, 0);
  drawQTable(qBox);
  setMode("done");
}

function trainFast() {
  halt();
  const o = opts();
  const st = resumableRun();
  running = true;
  lastEpisode = false;
  openEpisode = null;
  setMode("training");
  if (st) {
    resumeRun(st, o);
  } else {
    createTrainer(o);
    clearEpisodeList();
  }

  setTimeout(() => {
    if (!running) return;
    runToEnd();
    running = false;
    renderEpisodes();
    drawPanels(o);
    finish();
  }, 30);
}

function stopRun() {
  if (!running) return;
  halt();
  renderEpisodes();
  flash = [];
  setQFlash(flash, 0);
  drawQTable(qBox);
  setMode("stopped");
}

/* ---------- ready / restart ---------- */

function goReady() {
  halt();
  const o = opts();
  createTrainer(o);
  pos = START.slice();
  resetView();
  openEpisode = null;
  clearEpisodeList();
  renderBest();
  drawPanels(o);
  paint();
  setMode("ready");
  hideConfirm();
}

function resetSettings() {
  sliders.gamma.value = DEFAULTS.gamma;
  sliders.episodes.value = DEFAULTS.episodes;
  sliders.decay.value = DEFAULTS.decay;
  setSpeed(DEFAULTS.speed, false);
  syncLabels();
  for (const s of Object.values(sliders)) s.dispatchEvent(new Event("input"));
  const o = shownOpts();
  drawEpsilonCurve(epsC, o.episodes, o.epsilonDecay);
  drawRewardChart(rewardC, rewardsPerEpisode, o.episodes);
  if (mode === "done") setMode("done");
  else if (mode === "ready") setMode("ready");
}

/* ---------- theme ---------- */

function applyTheme(theme, persist) {
  document.documentElement.dataset.theme = theme;
  el("themeToggle").setAttribute("aria-checked", String(theme === "dark"));
  if (persist) {
    try { localStorage.setItem(THEME_KEY, theme); } catch (e) { /* file:// with storage blocked */ }
  }
  refreshPalette();
  fullRedraw();
  if (howVisible()) drawHow();
}

function initTheme() {
  let saved = null;
  try {
    saved = localStorage.getItem(THEME_KEY);
  } catch (e) {
    saved = null;
  }
  const system = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
  applyTheme(saved === "dark" || saved === "light" ? saved : system, false);
}

/* ---------- tabs ---------- */

const TABS = [
  ["tabPath", "viewPath"],
  ["tabPolicy", "viewPolicy"],
  ["tabQ", "viewQ"],
];

const boardPanel = document.querySelector(".board-panel");
let wideBoard = false;
const WIDE_BOARD_MIN = 760;

if (window.ResizeObserver) {
  new ResizeObserver((entries) => {
    for (const e of entries) setWideBoard(e.contentRect.width >= WIDE_BOARD_MIN);
  }).observe(boardPanel);
}

let activeTab = "tabPath";

/* On a wide board card the path and the policy are both shown, side by side, so
   the policy tab has nothing left to switch to and goes away. On a narrow card
   the tabs behave exactly as before. */
function syncViews() {
  const wide = boardPanel.classList.contains("is-wide");
  for (const [tabId] of TABS) {
    const on = tabId === activeTab;
    el(tabId).classList.toggle("is-on", on);
    el(tabId).setAttribute("aria-selected", String(on));
  }
  el("viewPath").hidden = activeTab !== "tabPath";
  el("viewPolicy").hidden = wide ? activeTab !== "tabPath" : activeTab !== "tabPolicy";
  el("viewQ").hidden = activeTab !== "tabQ";
  const legend = document.querySelector(".legend");
  if (legend) legend.hidden = activeTab === "tabQ";
}

function showTab(id) {
  activeTab = id;
  if (boardPanel.classList.contains("is-wide") && id === "tabPolicy") activeTab = "tabPath";
  syncViews();
  fullRedraw();
}

/* the side-by-side layout follows the board card's own width: two 5:3 canvases
   need about 760px of card before they are worth splitting for */
function setWideBoard(next) {
  if (next === wideBoard) return;
  wideBoard = next;
  boardPanel.classList.toggle("is-wide", next);
  el("tabPolicy").hidden = next;
  const policy = el("viewPolicy");
  if (next) {
    policy.setAttribute("role", "group");
    policy.setAttribute("aria-label", "Policy");
    policy.removeAttribute("aria-labelledby");
  } else {
    policy.setAttribute("role", "tabpanel");
    policy.setAttribute("aria-labelledby", "tabPolicy");
    policy.removeAttribute("aria-label");
  }
  if (next && activeTab === "tabPolicy") activeTab = "tabPath";
  syncViews();
  fullRedraw();
}

/* ---------- page nav ---------- */

const howRoot = el("howRoot");

function howVisible() {
  return howRoot && !howRoot.hidden;
}

/* ---------- the reading lens on the How page ---------- */

/* Each word of the How page's prose becomes its own inline-block, so it can grow
   without touching the layout: no line moves and nothing reflows. Only the word
   under the pointer grows, and it eases back to exactly 1 the moment the pointer
   leaves it. No falloff, no neighbours, no colour. Pointer devices only. */
const LENS_MAX = 1.2;

const lens = (() => {
  const root = el("howRoot");
  const fine = window.matchMedia("(hover: hover) and (pointer: fine)");
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
  const SEL = "p, li";
  let words = [];
  let built = false;
  let frame = 0;
  let pending = null;

  function active() {
    return fine.matches && !calm.matches;
  }

  function unsplit() {
    for (const s of root.querySelectorAll("span.mw")) {
      s.replaceWith(document.createTextNode(s.textContent));
    }
    for (const b of root.querySelectorAll(SEL)) b.normalize();
    words = [];
    built = false;
    frame = 0;
    pending = null;
  }

  function split() {
    for (const block of root.querySelectorAll(SEL)) {
      const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT, null);
      const nodes = [];
      let n;
      while ((n = walker.nextNode())) if (n.nodeValue && /\S/.test(n.nodeValue)) nodes.push(n);
      for (const node of nodes) {
        const frag = document.createDocumentFragment();
        for (const part of node.nodeValue.split(/(\s+)/)) {
          if (!part) continue;
          if (/^\s+$/.test(part)) {
            frag.appendChild(document.createTextNode(part));
            continue;
          }
          const w = document.createElement("span");
          w.className = "mw";
          w.textContent = part;
          frag.appendChild(w);
        }
        node.replaceWith(frag);
      }
    }
    built = true;
  }

  function measure() {
    const sx = window.scrollX;
    const sy = window.scrollY;
    words = [];
    for (const s of root.querySelectorAll("span.mw")) {
      const r = s.getBoundingClientRect();
      if (!r.width) continue;
      words.push({ el: s, l: r.left + sx, r: r.right + sx, t: r.top + sy, b: r.bottom + sy, s: 1 });
    }
  }

  /* the word the pointer is over, or the nearest one when it is sitting in the
     gap between two words, so crossing a space does not make the text flicker */
  function pick(x, y) {
    let best = null;
    let bestDx = 12;
    for (const w of words) {
      if (y < w.t || y > w.b) continue;
      const dx = x < w.l ? w.l - x : x > w.r ? x - w.r : 0;
      if (dx === 0) return w;
      if (dx < bestDx) {
        bestDx = dx;
        best = w;
      }
    }
    return best;
  }

  function paint(x, y) {
    const hit = pick(x, y);
    for (const w of words) {
      const s = w === hit ? LENS_MAX : 1;
      if (s === w.s) continue;
      w.s = s;
      w.el.style.transform = s > 1.001 ? "scale(" + s.toFixed(3) + ")" : "";
    }
  }

  function tick() {
    frame = 0;
    if (!pending) return;
    paint(pending.x, pending.y);
    pending = null;
  }

  function settle() {
    pending = null;
    if (frame) {
      cancelAnimationFrame(frame);
      frame = 0;
    }
    for (const w of words) {
      if (w.s !== 1) {
        w.s = 1;
        w.el.style.transform = "";
      }
    }
  }

  /* listen on the document, not on the prose: a trailing move can arrive after
     the leave event, and it must not leave one word grown behind the pointer */
  document.addEventListener("pointermove", (e) => {
    if (!active()) return;
    const box = root.getBoundingClientRect();
    const inside = !root.hidden && e.clientX >= box.left && e.clientX <= box.right &&
      e.clientY >= box.top && e.clientY <= box.bottom;
    if (!inside) {
      settle();
      return;
    }
    if (!built) {
      split();
      measure();
    }
    pending = { x: e.clientX + window.scrollX, y: e.clientY + window.scrollY };
    if (!frame) frame = requestAnimationFrame(tick);
  }, { passive: true });
  root.addEventListener("pointerleave", settle);
  window.addEventListener("resize", () => {
    if (built) measure();
  });
  fine.addEventListener("change", refresh);
  calm.addEventListener("change", refresh);

  function refresh() {
    if (!active()) {
      if (built) unsplit();
      return;
    }
    if (!howVisible()) {
      settle();
      return;
    }
    if (built && !root.querySelector("span.mw")) built = false;
    if (!built) split();
    measure();
  }

  return { refresh, settle };
})();

function showPage(id) {
  const train = id !== "how";
  el("navTrain").classList.toggle("is-on", train);
  el("navTrain").setAttribute("aria-selected", String(train));
  el("navHow").classList.toggle("is-on", !train);
  el("navHow").setAttribute("aria-selected", String(!train));
  el("trainRoot").hidden = !train;
  howRoot.hidden = train;
  if (train) {
    lens.settle();
    fullRedraw();
  } else {
    renderHow();
    drawHow();
    lens.refresh();
  }
}

/* ---------- nav motion ---------- */

/* each label becomes one span per letter, so the hover wave can stagger them.
   the button keeps its own accessible name, so the split is invisible to it. */
/* the two nav glyphs: the board itself (5 by 3 cells, the wall column filled) and a
   question mark drawn as a path so both sit at the same stroke weight as the label */
const NAV_BOARD_ICON =
  '<svg class="nav-ico" viewBox="0 0 18 10.8" aria-hidden="true" focusable="false">' +
  '<g fill="none" stroke="currentColor" stroke-width="0.9">' +
  '<rect x="0.45" y="0.45" width="17.1" height="9.9"/>' +
  '<path d="M3.6 0.45v9.9M7.2 0.45v9.9M10.8 0.45v9.9M14.4 0.45v9.9"/>' +
  '<path d="M0.45 3.6h17.1M0.45 7.2h17.1"/>' +
  '</g>' +
  '<path d="M7.2 3.6h3.6v3.6H7.2zM7.2 7.2h3.6v3.6H7.2z" fill="currentColor"/>' +
  '</svg>';

const NAV_HELP_ICON =
  '<svg class="nav-ico" viewBox="0 0 10 11" aria-hidden="true" focusable="false">' +
  '<path d="M2.35 3.1a2.65 2.65 0 1 1 4.55 1.6c-.55.6-1.15.95-1.55 1.5-.25.35-.3.6-.3 1.05v.35" ' +
  'fill="none" stroke="currentColor" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round"/>' +
  '<circle cx="5.05" cy="9.55" r="0.72" fill="currentColor"/>' +
  '</svg>';

function buildNav() {
  for (const btn of document.querySelectorAll(".navlink")) {
    if (btn.dataset.built) continue;
    const label = btn.textContent.trim();
    const tipText = btn.dataset.tip || "";
    btn.dataset.built = "1";
    btn.setAttribute("aria-label", label);

    const ico = document.createElement("span");
    ico.className = "nav-ico-wrap";
    ico.innerHTML = btn.id === "navTrain" ? NAV_BOARD_ICON : NAV_HELP_ICON;

    const word = document.createElement("span");
    word.className = "nav-word";
    word.setAttribute("aria-hidden", "true");
    let i = 0;
    for (const ch of label) {
      const l = document.createElement("span");
      l.className = "ltr";
      l.style.setProperty("--i", String(i++));
      l.textContent = ch === " " ? "\u00a0" : ch;
      word.appendChild(l);
    }

    const tip = document.createElement("span");
    tip.className = "tip";
    tip.id = "tip-" + btn.id;
    tip.setAttribute("role", "tooltip");
    tip.textContent = tipText;

    const face = document.createElement("span");
    face.className = "nav-face";
    face.append(ico, word);

    btn.replaceChildren(face, tip);
    btn.setAttribute("aria-describedby", tip.id);
  }
}

buildNav();

/* ---------- github mark ---------- */

function wireGithubMark() {
  const mark = el("ghMark");
  if (!mark || !GITHUB_URL) return;
  const link = document.createElement("a");
  link.className = "gh";
  link.href = GITHUB_URL;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.setAttribute("aria-label", "GitHub repository");
  link.innerHTML = mark.innerHTML;
  mark.replaceWith(link);
}

wireGithubMark();

/* ---------- confirm ---------- */

function showConfirm() {
  el("restart").hidden = true;
  el("confirmWrap").hidden = false;
  el("confirmRestart").focus();
}

function hideConfirm() {
  el("restart").hidden = false;
  el("confirmWrap").hidden = true;
}

/* ---------- speed ---------- */

function setSpeed(next, redraw) {
  speed = next;
  sliders.speed.value = String(sliderFromSpeed(next));
  paintRange(sliders.speed);
  el("delayVal").textContent = formatDelay();
  sliders.speed.setAttribute("aria-valuetext", speed + "x, " + formatDelay());
  if (redraw && mode === "ready") setMode("ready");
}

/* ---------- wiring ---------- */

/* the hairline slider shows its value as a filled segment, so the fill has to be
   repainted whenever the value changes */
function paintRange(input) {
  const min = parseFloat(input.min);
  const max = parseFloat(input.max);
  const v = parseFloat(input.value);
  const f = max > min ? (v - min) / (max - min) : 0;
  input.style.setProperty("--fill", (f * 100).toFixed(3) + "%");
  input.style.setProperty("--f", f.toFixed(5));
}

for (const s of Object.values(sliders)) {
  paintRange(s);
  s.addEventListener("input", () => paintRange(s));
}

/* ---------- relative drag ----------
   A native range jumps to the pointer on press, so a stray click can move a
   setting and read as a bug. Pressing now only arms the drag: the value moves
   by the pointer's travel from where the press landed, never to the pointer
   itself. Keyboard use is untouched. */
function relativeDrag(input) {
  let live = false;
  let id = null;
  let startX = 0;
  let startValue = 0;
  let width = 1;
  let moved = false;

  const snap = (v) => {
    const min = parseFloat(input.min);
    const max = parseFloat(input.max);
    const step = parseFloat(input.step) || 1;
    const n = Math.round((Math.min(max, Math.max(min, v)) - min) / step);
    return Math.min(max, Math.max(min, min + n * step));
  };

  const set = (v) => {
    const next = String(Number(snap(v).toFixed(6)));
    if (next !== input.value) {
      input.value = next;
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }
  };

  input.addEventListener("pointerdown", (e) => {
    if (input.disabled || e.button !== 0) return;
    e.preventDefault();
    live = true;
    moved = false;
    id = e.pointerId;
    startX = e.clientX;
    startValue = parseFloat(input.value);
    width = input.getBoundingClientRect().width || 1;
    input.classList.add("is-dragging");
    try { input.setPointerCapture(id); } catch (err) {}
    input.focus({ preventScroll: true });
  });

  input.addEventListener("pointermove", (e) => {
    if (!live || e.pointerId !== id) return;
    const dx = e.clientX - startX;
    if (Math.abs(dx) >= 1) moved = true;
    const min = parseFloat(input.min);
    const max = parseFloat(input.max);
    set(startValue + (dx / width) * (max - min));
  });

  const end = (e) => {
    if (!live || (e && e.pointerId !== id)) return;
    live = false;
    input.classList.remove("is-dragging");
    try { input.releasePointerCapture(id); } catch (err) {}
    if (moved) input.dispatchEvent(new Event("change", { bubbles: true }));
    id = null;
  };

  input.addEventListener("pointerup", end);
  input.addEventListener("pointercancel", end);
}

for (const s of Object.values(sliders)) relativeDrag(s);

sliders.gamma.addEventListener("input", () => {
  syncLabels();
  if (mode === "done") setMode("done");
});

sliders.episodes.addEventListener("input", () => {
  syncLabels();
  const o = shownOpts();
  drawEpsilonCurve(epsC, o.episodes, o.epsilonDecay);
  drawRewardChart(rewardC, rewardsPerEpisode, o.episodes);
  if (mode === "done" || mode === "ready") setMode(mode);
});

sliders.decay.addEventListener("input", () => {
  syncLabels();
  const o = shownOpts();
  drawEpsilonCurve(epsC, o.episodes, o.epsilonDecay);
  if (mode === "done" || mode === "ready") setMode(mode);
});

el("watch").addEventListener("click", startWatch);
el("train").addEventListener("click", trainFast);
el("stop").addEventListener("click", stopRun);

el("resetSettings").addEventListener("click", resetSettings);

el("restart").addEventListener("click", showConfirm);
el("cancelRestart").addEventListener("click", hideConfirm);
el("confirmRestart").addEventListener("click", goReady);

sliders.speed.addEventListener("input", () => {
  speed = speedFromSlider(parseInt(sliders.speed.value, 10));
  el("delayVal").textContent = formatDelay();
  sliders.speed.setAttribute("aria-valuetext", speed + "x, " + formatDelay());
  paintRange(sliders.speed);
});

el("themeToggle").addEventListener("click", () => {
  applyTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark", true);
});

for (const [tabId] of TABS) {
  el(tabId).addEventListener("click", () => showTab(tabId));
}

el("navTrain").addEventListener("click", () => showPage("train"));
el("navHow").addEventListener("click", () => showPage("how"));

window.addEventListener("resize", () => {
  layout();
  syncScrollbar();
  if (howVisible()) drawHow();
});

/* ---------- boot ---------- */

initTheme();
syncLabels();
goReady();

if (document.fonts && document.fonts.ready) {
  document.fonts.ready.then(() => {
    fullRedraw();
    if (howVisible()) drawHow();
    if (mode === "ready") setMode("ready");
  });
}
