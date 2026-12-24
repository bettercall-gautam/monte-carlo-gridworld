import { WIDTH, HEIGHT } from "./world.js";

export const Q = [];
for (let y = 0; y < HEIGHT; y++) {
  for (let x = 0; x < WIDTH; x++) {
    Q.push([0, 0, 0, 0]);
  }
}

export function stateIndex(x, y) {
  return y * WIDTH + x;
}

export function getRow(x, y) {
  return Q[stateIndex(x, y)];
}

export function resetQ() {
  for (let i = 0; i < Q.length; i++) {
    Q[i][0] = 0;
    Q[i][1] = 0;
    Q[i][2] = 0;
    Q[i][3] = 0;
  }
}

export function chooseAction(row, epsilon) {
  if (Math.random() < epsilon) return Math.floor(Math.random() * 4);
  let best = 0;
  for (let a = 1; a < 4; a++) {
    if (row[a] > row[best]) best = a;
  }
  return best;
}

export function epsilonAt(episode, decay = 0.1) {
  const blocks = Math.floor(episode / 50);
  return Math.max(0.1, 0.9 - decay * blocks);
}
