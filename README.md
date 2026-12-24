# Monte Carlo Gridworld

A Monte Carlo grid simulation, built with plain HTML, CSS and JavaScript in ES modules, no framework and no build step.

![The page running](screenshots/demo.gif)

![Train page, Path tab, 1440 wide](screenshots/train-path-1440.png)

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
