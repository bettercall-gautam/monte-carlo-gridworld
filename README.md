# Monte Carlo Gridworld

A Monte Carlo grid simulation, built with plain HTML, CSS and JavaScript in ES modules, no framework and no build step.

https://bettercall-gautam.github.io/monte-carlo-gridworld/

![The page running](screenshots/demo.gif)

[![Watch the product tour](screenshots/tour-poster.png)](screenshots/product-tour.mp4)

![Train page, Path tab, 1440 wide](screenshots/train-path-1440.png)

## Features

- Watch it learn episode by episode, with the trail drawn on the board as it goes.
- Train fast runs every episode at once and lands on the learned route.
- Path, Policy and Q values tabs: the route, one arrow per cell, the four numbers per cell.
- Average reward and epsilon decay charts.
- Recent episodes table, one row per episode with its steps and reward.
- Gamma, max episodes and epsilon decay as controls.
- Watch speed as a log slider, 1x (320 ms per step) to 1000x, batching steps per frame at the top end.
- How it works page with the worked numbers for one update.
- Light and dark themes.

## Files

| File | What it is |
| --- | --- |
| `index.html` | The whole page in one file: markup, CSS, JavaScript and fonts inlined. |
| `world.js` | The board, the step function and the reward rule. |
| `qtable.js` | The Q table, epsilon decay and the greedy action. |
| `train.js` | The training loop. |
| `draw.js` | The canvas drawing: cells, figures, trail, arrows, charts, Q grid. |
| `explain.js` | The How it works text and the numbers it derives. |
| `main.js` | Page state, controls, run loop, tabs, theme. |
| `skin.js` | Fills the range tracks to their thumbs. |
| `style.css` | All styling, both themes, the responsive rules. |
| `fonts/` | The two typefaces, four files. |
| `package.json` | `"type": "module"` for the source files. |
| `screenshots/` | The demo above and the still below. |

## Credit

Built by Gautam Jaiswal.
