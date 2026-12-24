import { START, step, isGoal } from "./world.js";
import { getRow, chooseAction, epsilonAt, resetQ } from "./qtable.js";

export const MAX_STEPS = 20;
export const ALPHA = 0.1;

export const rewardsPerEpisode = [];
export const stepsPerEpisode = [];
export const trajectories = [];
/* every Q entry the last updates touched, so the Q tab can flash them */
export const qChanges = [];

let state = null;

export function createTrainer(opts) {
  resetQ();
  rewardsPerEpisode.length = 0;
  stepsPerEpisode.length = 0;
  trajectories.length = 0;

  state = {
    x: START[0],
    y: START[1],
    episode: 0,
    steps: 0,
    totalReward: 0,
    path: [[START[0], START[1]]],
    history: [],
    finished: false,
    opts,
  };
  return state;
}

export function getState() {
  return state;
}

function finishEpisode() {
  let G = 0;
  for (let i = state.history.length - 1; i >= 0; i--) {
    const item = state.history[i];
    G = item.reward + state.opts.gamma * G;
    const before = item.row[item.action];
    item.row[item.action] = before + ALPHA * (G - before);
    qChanges.push({ x: item.x, y: item.y, action: item.action, delta: item.row[item.action] - before });
    if (qChanges.length > 400) qChanges.splice(0, qChanges.length - 400);
  }

  rewardsPerEpisode.push(state.totalReward);
  stepsPerEpisode.push(state.steps);
  trajectories.unshift({
    episode: state.episode + 1,
    steps: state.steps,
    reward: state.totalReward,
    success: isGoal(state.x, state.y),
    path: state.path.slice(),
  });
  if (trajectories.length > 6) trajectories.pop();

  state.episode++;
  state.x = START[0];
  state.y = START[1];
  state.steps = 0;
  state.totalReward = 0;
  state.path = [[START[0], START[1]]];
  state.history = [];

  if (state.episode >= state.opts.episodes) state.finished = true;
}

export function stepOnce() {
  if (!state || state.finished) return state;

  const epsilon = epsilonAt(state.episode, state.opts.epsilonDecay);
  const row = getRow(state.x, state.y);
  const action = chooseAction(row, epsilon);
  const result = step([state.x, state.y], action);

  state.history.push({ row, action, reward: result.reward, x: state.x, y: state.y });
  state.totalReward += result.reward;
  state.steps++;

  state.x = result.next[0];
  state.y = result.next[1];
  state.path.push([state.x, state.y]);
  state.lastAction = action;

  const reachedGoal = isGoal(state.x, state.y);
  if (reachedGoal || state.steps >= MAX_STEPS) finishEpisode();

  return state;
}

/* run whatever is left of the current trainer, without touching what it has
   already learned: this is what a paused run continues with */
export function runToEnd() {
  while (state && !state.finished) {
    stepOnce();
  }
  return { rewardsPerEpisode, stepsPerEpisode, trajectories };
}

export function trainAll(opts) {
  createTrainer(opts);
  return runToEnd();
}

export function greedyPath(opts) {
  let x = START[0];
  let y = START[1];
  const path = [[x, y]];
  let totalReward = 0;
  let steps = 0;

  for (let s = 0; s < MAX_STEPS; s++) {
    const row = getRow(x, y);
    const action = chooseAction(row, 0);
    const result = step([x, y], action);
    totalReward += result.reward;
    steps++;
    x = result.next[0];
    y = result.next[1];
    path.push([x, y]);
    if (isGoal(x, y)) break;
  }
  return { path, steps, totalReward };
}
