const WIDTH = 5;
const HEIGHT = 3;
const START = [0, 2];
const GOAL = [4, 2];
const WALLS = [
  [2, 1],
  [2, 2],
];

function isWall(x, y) {
  return WALLS.some(([wx, wy]) => wx === x && wy === y);
}

function isGoal(x, y) {
  return x === GOAL[0] && y === GOAL[1];
}

function step(state, action) {
  let x = state[0];
  let y = state[1];

  if (action === 0) y -= 1;
  else if (action === 1) y += 1;
  else if (action === 2) x -= 1;
  else if (action === 3) x += 1;

  const offBoard = x < 0 || x >= WIDTH || y < 0 || y >= HEIGHT;
  if (offBoard || isWall(x, y)) {
    return { next: state, reward: -1 };
  }

  const reward = isGoal(x, y) ? 0 : -1;
  return { next: [x, y], reward };
}

module.exports = { WIDTH, HEIGHT, START, GOAL, WALLS, isWall, isGoal, step };

// console.log(step([0, 2], 3));
// console.log(step([1, 2], 3));
// console.log(step([0, 2], 0));
// console.log(step([4,1], 1));
