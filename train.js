import { START, step, isGoal } from "./world.js";
import { Q, getRow, chooseAction, epsilonAt, resetQ } from "./qtable.js";

const EPISODES = 500;
const MAX_STEPS = 20;
const GAMMA = 0.8;
const ALPHA = 0.1;

const rewardsPerEpisode = [];
const stepsPerEpisode = [];

function train() {
  resetQ();
  rewardsPerEpisode.length = 0;
  stepsPerEpisode.length = 0;
  function runEpisode(episode) {
    let x = START[0];
    let y = START[1];
    const epsilon = epsilonAt(episode);
    const history = [];
    let totalReward = 0;
    let steps = 0;

    for (let s = 0; s < MAX_STEPS; s++) {
      const row = getRow(x, y);
      const action = chooseAction(row, epsilon);
      const result = step([x, y], action);

      history.push({ x, y, row, action, reward: result.reward });
      totalReward += result.reward;
      steps++;

      x = result.next[0];
      y = result.next[1];

      if (isGoal(x, y)) break;
    }

    let G = 0;
    for (let i = history.length - 1; i >= 0; i--) {
      const item = history[i];
      G = item.reward + GAMMA * G;
      item.row[item.action] =
        item.row[item.action] + ALPHA * (G - item.row[item.action]);
    }

    return { totalReward, steps };
  }

  for (let episode = 0; episode < EPISODES; episode++) {
    const out = runEpisode(episode);
    rewardsPerEpisode.push(out.totalReward);
    stepsPerEpisode.push(out.steps);

    if ((episode + 1) % 50 === 0) {
      console.log(
        "episode",
        episode + 1,
        "| epsilon",
        epsilonAt(episode).toFixed(1),
        "| steps",
        out.steps,
        "| reward",
        out.totalReward,
      );
    }
  }

  console.log(
    "done | last steps",
    stepsPerEpisode[stepsPerEpisode.length - 1],
    "| last reward",
    rewardsPerEpisode[rewardsPerEpisode.length - 1],
  );
}

export { train };

// console.log(Q[9])
