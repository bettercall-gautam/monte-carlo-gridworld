const { WIDTH, HEIGHT } = require("./world.js");

const Q = [];
for (let y = 0; y < HEIGHT; y++) {
  for (let x = 0; x < WIDTH; x++) {
    Q.push([0, 0, 0, 0]);
  }
}

function stateIndex(x, y) {
  return y * WIDTH + x;
}

function getRow(x, y) {
  return Q[stateIndex(x, y)];
}

function chooseAction(row, epsilon) {
  if (Math.random() < epsilon) {
    return Math.floor(Math.random() * 4);
  }

  let best = 0;
  for (let a = 1; a < 4; a++) {
    if (row[a] > row[best]) best = a;
  }
  return best;
}

function epsilonAt(episode) {
  return Math.max(0.1, 0.9 - 0.1 * Math.floor(episode / 50));
}

module.exports = { Q, stateIndex, getRow, chooseAction, epsilonAt };

// console.log(Q.length, Q[0].length)
// console.log(stateIndex(0,2))
// console.log(stateIndex(4,2))
// console.log(getRow(4,2))
// console.log(epsilonAt(798))
// console.log(chooseAction([1,1,1,1], 0))
// console.log(chooseAction([1,5,1,1], 0.1))
