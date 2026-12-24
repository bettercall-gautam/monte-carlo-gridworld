import { isGoal, step, WIDTH, HEIGHT, WALLS } from "./world.js";
import { drawBoard, drawEpsilonCurve, drawQCurve } from "./draw.js";

/* One real episode from a run of this page (500 episodes, gamma 0.80, epsilon
   decay 0.10). The cells are the moves the agent actually took, detour and all.
   Every number shown in the explainer is computed from them with the page's own
   rules, so the table, the board and the prose can never drift apart. */
export const HOW = {
  episode: 332,
  gamma: 0.8,
  decay: 0.1,
  episodes: 500,
  cells: [[0, 2], [0, 1], [1, 1], [1, 0], [2, 0], [1, 0], [2, 0], [3, 0], [3, 1], [3, 2], [4, 2]],
  qRow: { up: -4.330903, down: -4.378822, left: -4.521266, right: -4.062924 },
  update: { old: -4.396693, ret: -4.328911 },
  best: [[0, 2], [1, 2], [1, 1], [1, 0], [2, 0], [3, 0], [3, 1], [3, 2], [4, 2]],
  /* two episodes of the same run: both start at (0,2) and both move right */
  pair: {
    quick: { ep: 318, path: [[0, 2], [1, 2], [1, 1], [1, 0], [2, 0], [3, 0], [3, 1], [4, 1], [4, 2]] },
    slow: { ep: 317, path: [[0, 2], [1, 2], [0, 2], [0, 2], [0, 1], [0, 2], [0, 1], [0, 2], [0, 1], [0, 2], [0, 2], [0, 1], [0, 1], [0, 2], [0, 2], [0, 1], [0, 2], [0, 1], [1, 1], [1, 0], [2, 0]] },
  },
  /* 500 episodes of up to 20 steps each: 7,963 steps in this run */
  runSteps: 7963,
};

/* Q(0,2,up) after every episode of the same run, recorded from the page's own
   update rule: gamma 0.80, epsilon 0.90 falling to 0.10, alpha 0.10. */
const QCURVE = [
  -1.314,-1.661,-1.79,-2.102,-2.102,-2.102,-2.378,-2.629,-3.225,-3.198,-3.372,-3.529,-3.794,
  -3.909,-4.029,-4.029,-3.806,-4.016,-4.016,-4.016,-4.1,-4.1,-4.184,-4.184,-4.182,-4.182,
  -4.306,-4.369,-4.389,-4.445,-4.369,-4.405,-4.405,-4.405,-4.442,-4.442,-4.442,-4.491,-4.552,
  -4.552,-4.492,-4.492,-4.382,-4.449,-4.449,-4.449,-4.449,-4.492,-4.283,-4.346,-4.346,-4.346,
  -4.445,-4.483,-4.483,-4.428,-4.428,-4.479,-4.479,-4.211,-4.165,-4.33,-4.141,-4.312,-4.375,
  -4.475,-4.475,-4.522,-4.556,-4.596,-4.582,-4.582,-4.59,-4.543,-4.577,-4.577,-4.577,-4.642,
  -4.514,-4.514,-4.514,-4.403,-4.321,-4.383,-4.438,-4.498,-4.539,-4.515,-4.417,-4.325,-4.325,
  -4.288,-4.24,-4.211,-4.189,-4.106,-3.978,-4.069,-4.157,-4.263,-4.384,-4.412,-4.23,-4.285,
  -4.334,-4.39,-4.49,-4.49,-4.49,-4.535,-4.572,-4.572,-4.484,-4.518,-4.518,-4.544,-4.583,
  -4.583,-4.613,-4.665,-4.715,-4.715,-4.738,-4.706,-4.631,-4.631,-4.631,-4.646,-4.646,-4.646,
  -4.675,-4.675,-4.701,-4.701,-4.721,-4.721,-4.706,-4.729,-4.75,-4.375,-4.359,-4.416,-4.161,
  -4.239,-3.915,-3.83,-3.83,-3.94,-3.993,-3.993,-4.152,-4.223,-4.235,-4.335,-4.396,-4.409,
  -4.363,-4.363,-4.44,-4.478,-4.521,-4.521,-4.521,-4.521,-4.563,-4.601,-4.548,-4.576,-4.586,
  -4.646,-4.646,-4.647,-4.617,-4.571,-4.234,-4.313,-4.407,-4.407,-4.302,-4.339,-4.339,-4.338,
  -4.442,-4.468,-4.379,-4.435,-4.141,-4.29,-4.334,-4.394,-4.448,-4.489,-4.569,-4.637,-4.639,
  -4.595,-4.614,-4.641,-4.458,-4.267,-4.333,-4.394,-4.449,-4.257,-4.325,-4.352,-4.352,-4.443,
  -4.443,-4.207,-4.12,-4.268,-4.335,-4.396,-4.269,-4.337,-4.447,-4.496,-4.536,-4.536,-4.576,
  -4.309,-4.081,-4.009,-4.101,-4.165,-4.243,-4.369,-4.424,-4.554,-4.592,-4.638,-4.638,-4.66,
  -4.66,-4.66,-4.374,-4.431,-4.431,-4.434,-4.457,-4.493,-4.493,-4.538,-4.538,-4.61,-4.423,
  -4.485,-4.527,-4.527,-4.567,-4.567,-4.567,-4.567,-4.567,-4.567,-4.567,-4.567,-4.567,-4.603,
  -4.603,-4.603,-4.603,-4.637,-4.659,-4.659,-4.686,-4.686,-4.686,-4.686,-4.686,-4.686,-4.686,
  -4.686,-4.379,-4.327,-4.514,-4.557,-4.596,-4.63,-4.662,-4.662,-4.69,-4.735,-4.735,-4.735,
  -4.677,-4.692,-4.692,-4.695,-4.695,-4.695,-4.695,-4.736,-4.736,-4.755,-4.755,-4.524,-4.584,
  -4.584,-4.584,-4.619,-4.338,-4.338,-4.376,-4.357,-4.243,-4.328,-4.467,-4.2,-4.215,-4.188,
  -4.235,-4.293,-4.31,-4.165,-4.261,-4.261,-4.23,-4.253,-4.3,-4.336,-4.349,-4.349,-4.36,
  -4.357,-4.316,-4.342,-4.303,-4.404,-4.397,-4.39,-4.433,-4.433,-4.433,-4.433,-4.463,-4.463,
  -4.463,-4.463,-4.463,-4.463,-4.463,-4.463,-4.463,-4.463,-4.463,-4.463,-4.463,-4.463,-4.463,
  -4.463,-4.463,-4.463,-4.463,-4.463,-4.463,-4.463,-4.463,-4.463,-4.463,-4.463,-4.463,-4.463,
  -4.463,-4.463,-4.432,-4.432,-4.432,-4.432,-4.432,-4.432,-4.432,-4.432,-4.432,-4.432,-4.384,
  -4.403,-4.403,-4.403,-4.403,-4.403,-4.403,-4.403,-4.403,-4.403,-4.403,-4.403,-4.403,-4.403,
  -4.403,-4.403,-4.403,-4.403,-4.396,-4.396,-4.396,-4.396,-4.396,-4.396,-4.396,-4.396,-4.396,
  -4.396,-4.396,-4.396,-4.396,-4.396,-4.396,-4.351,-4.351,-4.373,-4.373,-4.373,-4.373,-4.373,
  -4.373,-4.373,-4.373,-4.373,-4.373,-4.373,-4.373,-4.373,-4.373,-4.373,-4.373,-4.373,-4.373,
  -4.373,-4.373,-4.373,-4.373,-4.373,-4.373,-4.373,-4.373,-4.373,-4.373,-4.373,-4.373,-4.373,
  -4.373,-4.373,-4.373,-4.373,-4.373,-4.373,-4.373,-4.373,-4.373,-4.373,-4.373,-4.373,-4.373,
  -4.373,-4.373,-4.373,-4.373,-4.373,-4.373,-4.373,-4.373,-4.373,-4.373,-4.373,-4.373,-4.373,
  -4.373,-4.373,-4.373,-4.373,-4.373,-4.373,-4.373,-4.373,-4.373,-4.373,-4.373,-4.373,-4.331,
  -4.331,-4.331,-4.331,-4.331,-4.331,-4.331,-4.331,-4.331,-4.331,-4.331,-4.331,-4.331,-4.331,
  -4.331,-4.331,-4.331,-4.331,-4.331,-4.331
];

const MOVE = { "0,-1": "\u2191 up", "0,1": "\u2193 down", "-1,0": "\u2190 left", "1,0": "\u2192 right" };
const ALPHA = 0.1;

function routeReturn(cells) {
  let g = 0;
  for (let i = cells.length - 1; i > 0; i--) {
    g = (isGoal(cells[i][0], cells[i][1]) ? 0 : -1) + HOW.gamma * g;
  }
  return g;
}

export function howSteps() {
  const cells = HOW.cells;
  const rows = [];
  for (let i = 1; i < cells.length; i++) {
    const a = cells[i - 1];
    const b = cells[i];
    const move = MOVE[(b[0] - a[0]) + "," + (b[1] - a[1])] || "blocked";
    rows.push({ step: i, cell: a, move, reward: isGoal(b[0], b[1]) ? 0 : -1 });
  }
  let g = 0;
  for (let i = rows.length - 1; i >= 0; i--) {
    g = rows[i].reward + HOW.gamma * g;
    rows[i].ret = g;
  }
  return rows;
}

/* the action that carries a into b on this board, found by asking the engine */
function actionFrom(a, b) {
  for (let act = 0; act < 4; act++) {
    const res = step(a, act);
    if (res.next[0] === b[0] && res.next[1] === b[1]) return act;
  }
  return -1;
}

/* the value of a cell under the policy this page actually follows. One move in
   ten is random, and the random move is drawn from all four, so the best number
   keeps (1 - epsilon) + epsilon/4 of the weight and the other three share the
   rest: at epsilon 0.10 that is 0.925 and 0.025. */
export function rowValue(row, epsilon) {
  const best = Math.max(...row);
  const sum = row.reduce((a, b) => a + b, 0);
  const bestWeight = 1 - epsilon + epsilon / row.length;
  const otherWeight = epsilon / row.length;
  return { v: bestWeight * best + otherWeight * (sum - best), best, others: sum - best, bestWeight, otherWeight };
}

/* the Bellman line, applied from the goal backwards along a route */
export function valueLadder(cells) {
  const out = [];
  let v = 0;
  for (let i = cells.length - 2; i >= 0; i--) {
    const a = cells[i];
    const b = cells[i + 1];
    const r = step(a, actionFrom(a, b)).reward;
    const nextV = v;
    v = r + HOW.gamma * nextV;
    out.push({ cell: a, next: b, r, nextV, v });
  }
  return out;
}

const f2 = (v) => (Math.round(v * 100) / 100).toFixed(2);
const f4 = (v) => (Math.round(v * 10000) / 10000).toFixed(4);

function setText(id, text) {
  const node = document.getElementById(id);
  if (node) node.textContent = text;
}

export function renderHow() {
  const box = document.getElementById("howSteps");
  if (!box || box.dataset.built === "1") return;

  const rows = howSteps();
  const q = HOW.qRow;

  setText("howQup", f2(q.up));
  setText("howQdown", f2(q.down));
  setText("howQleft", f2(q.left));
  setText("howQright", f2(q.right));

  setText("howStepBest", f2(q.right));
  setText("howStepNext", "1,2");

  const head = document.createElement("div");
  head.className = "steps-head";
  head.innerHTML = "<span>step</span><span>cell</span><span>move</span><span>reward</span><span>return (g)</span>";
  box.appendChild(head);

  for (const r of rows) {
    const row = document.createElement("div");
    row.className = "steps-row";
    row.innerHTML =
      "<span>" + r.step + "</span>" +
      "<span>" + r.cell[0] + "," + r.cell[1] + "</span>" +
      '<span class="s-move">' + r.move + "</span>" +
      '<span class="s-reward">' + r.reward + "</span>" +
      '<span class="s-return">' + f2(r.ret) + "</span>";
    box.appendChild(row);
  }

  const gap = HOW.update.ret - HOW.update.old;
  setText("howUpdOld", f4(HOW.update.old));
  setText("howUpdRet", f4(HOW.update.ret));
  setText("howUpdGap", (gap >= 0 ? "+" : "") + f4(gap));
  setText("howUpdTen", (ALPHA * gap >= 0 ? "+" : "") + f4(ALPHA * gap));
  setText("howUpdNew", f4(HOW.update.old + ALPHA * gap));

  setText("howRetA", f2(rows[rows.length - 2].ret));
  setText("howRetB", f2(rows[rows.length - 3].ret));
  setText("howRetC", f2(rows[1].ret));
  setText("howRetD", f2(rows[0].ret));
  setText("howRetD2", f2(rows[0].ret));
  setText("howBestRet", f2(routeReturn(HOW.best)));

  /* section 1: the value of a cell under the policy this page follows */
  const rv = rowValue([q.up, q.down, q.left, q.right], 0.1);
  setText("howVw1", rv.bestWeight.toFixed(3));
  setText("howVw2", rv.otherWeight.toFixed(3));
  setText("howVbest", f4(rv.best));
  setText("howVothers", f4(rv.others));
  setText("howV", f4(rv.v));
  setText("howStates", String(WIDTH * HEIGHT - WALLS.length));
  setText("howActions", "4");
  setText("howGamma", f2(HOW.gamma));
  setText("howRunSteps", String(HOW.runSteps).replace(/\B(?=(\d{3})+(?!\d))/g, ","));

  /* section 4: the ladder, from the goal back to the start cell */
  const ladder = document.getElementById("howLadder");
  const lad = valueLadder(HOW.best);
  if (ladder && !ladder.dataset.built) {
    const head = document.createElement("div");
    head.className = "ladder-head";
    head.innerHTML = "<span>cell</span><span>value</span><span>the rule, from the cell it lands in</span>";
    ladder.appendChild(head);
    for (const r of lad) {
      const row = document.createElement("div");
      row.className = "ladder-row";
      row.innerHTML =
        '<span class="l-cell">' + r.cell[0] + "," + r.cell[1] + "</span>" +
        '<span class="l-v">' + f2(r.v) + "</span>" +
        '<span class="l-rule">= ' + r.r + " + " + HOW.gamma.toFixed(2) + " &times; " + f2(r.nextV) + "</span>";
      ladder.appendChild(row);
    }
    ladder.dataset.built = "1";
  }
  const startRow = lad[lad.length - 1];
  setText("howActNext", f4(startRow.nextV));
  setText("howActNext2", f4(startRow.nextV));
  setText("howActQ", f4(startRow.v));

  /* section 6: two episodes, one move, two returns */
  const pairBox = document.getElementById("howPair");
  if (pairBox && !pairBox.dataset.built) {
    const quick = HOW.pair.quick;
    const slow = HOW.pair.slow;
    pairBox.innerHTML =
      '<div class="pair-card"><i>episode ' + quick.ep + '</i><b>' + f2(routeReturn(quick.path)) + '</b><span>return &middot; goal in ' + (quick.path.length - 1) + " steps</span></div>" +
      '<div class="pair-mid"><i>stored for this move</i><b>' + f2(q.right) + '</b></div>' +
      '<div class="pair-card"><i>episode ' + slow.ep + '</i><b>' + f2(routeReturn(slow.path)) + '</b><span>return &middot; cut off at ' + (slow.path.length - 1) + " steps</span></div>";
    pairBox.dataset.built = "1";
  }

  box.dataset.built = "1";
}

export function drawHow() {
  const ep = document.getElementById("howBoardEp");
  const best = document.getElementById("howBoardBest");
  const eps = document.getElementById("howEps");

  if (ep && ep.clientWidth > 0) {
    drawBoard(ep, { trail: HOW.cells, agent: null, pose: "R", ring: null });
  }
  if (best && best.clientWidth > 0) {
    drawBoard(best, { trail: HOW.best, agent: null, pose: "R", ring: null });
  }
  if (eps && eps.clientWidth > 0) {
    drawEpsilonCurve(eps, HOW.episodes, HOW.decay, null);
  }
  const qc = document.getElementById("howQcurve");
  if (qc && qc.clientWidth > 0) {
    drawQCurve(qc, QCURVE, HOW.episodes);
  }
}
