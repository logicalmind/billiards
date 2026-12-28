# Billiards Simulator

**[Play on GitHub Pages](https://logicalmind.github.io/billiards/)**

A browser pool simulator with a zoomable overhead camera, 3D table and cue, and grounded billiards physics. Play solo challenges in 8-ball and 9-ball, practice in Free play, or take turns on the same device.

## Run locally

Use Node 22.12+ (or a current Node LTS) and a browser with WebGL 2 enabled.

```sh
npm ci
npm run dev
```

Open the URL printed by Vite. For a static deployment, run `npm run build` and serve `dist/`.

## Controls

- Click, tap, or drag on the table to aim. Your aim stays put when you move to the shot controls. Use the left and right arrows beside **Take shot** to adjust aim by 0.025° per press. The **Fine aim** readout shows the adjustment since you last aimed on the table or the game auto-aimed. The next shot starts aimed at the lowest remaining ball in 9-ball, the nearest ball in your group in 8-ball (or the 8 once your group is clear), or the nearest object ball in Free play and on an open 8-ball table.
- Turn on **Full width** above the table for a compact layout that fits the table and shot controls to your screen. Power and fine aim stay beside the shot controls. **Spin** expands below the table and shows the object-ball direction and cue-ball path as you adjust the tip position; it doesn’t change your saved guide settings. **Settings** and **Balls sunk** open on demand. The browser remembers your choice.
- Use **Table style** above the table to pick a look. The browser remembers your choice. **Random per rack** picks a different style when you start a new game or re-rack. Styles do not change the physics.
- **Ball style** independently sets the object balls’ colors, finish, stripes, and number badges. Like the table setting, it saves your choice or can pick a different set each rack. **Balls sunk** matches the selected set; the dotted cue ball stays the same.
- Scroll up over the table to zoom toward the cursor (up to 3×). Hold the right mouse button and drag to pan while zoomed in. The camera keeps its view between shots. Scroll down or choose **Reset view** to return to the full-table view.
- Set **Power** and choose your tip position on the cue-ball diagram or with the **Side spin** and **Follow / draw** sliders. **Center** resets English. Then select **Take shot** below the table.
- Adjust **Aim line length** under **Aim guides**. The line uses the selected power and spin to preview the cue ball’s path, including banks off cushions and pocket jaws. It ends when the cue ball stops, hits another ball, enters a pocket, or reaches the selected length. Turn on **Show collision pointer** to preview the first object ball’s initial direction on a direct hit, including the effect of English. When the aim line is shown, the pointer extends from the contact point so the cue path and pointer together span the selected aim line length. The pointer works even with the aim line hidden.
- Turn on **Show cue ball ricochet** for a tan ring at the cue ball’s impact position and a dotted line showing where it rolls next. **Show all-ball collisions** adds purple paths for moving object balls and rings at predicted ball-to-ball impacts. These independent previews use the live physics, look up to four seconds past the first hit (with a 12-second total limit), and work with the regular aim guide off.
- On ball-in-hand, select a position on the table or nudge the preview with the arrow buttons. Confirm with **Place cue ball**. Breaks begin behind the head string.
- **Scoring** awards 100 points per legally pocketed object ball, +25 per extra ball in the same run, and +50 when the next ball is one number higher or lower. **Balls sunk** shows each run in pocket order, including combos. Misses, fouls, and changes of turn end the run. Fouls and respotted balls earn no points.
- After the break, a legal shot that sinks a ball earns a **distance bonus**: +10 per full 20 cm of starting edge-to-edge gap from the cue ball to the first object ball it hits, up to +100. It stacks with streak bonuses and is awarded once per shot, even if multiple balls drop.
- Choose **Match format** in 8-Ball or 9-Ball. In **8-Ball Solo Group**, the first legal group pocket after the break assigns solids or stripes; clear that group, then sink the 8. In **8-Ball Full Clearance**, clear all 14 object balls before sinking the 8. In **9-Ball Solo**, hit the lowest ball first and win by legally sinking the 9. A foul or illegal 8 ends a solo run without erasing any points already earned. A legal miss only ends the streak.
- **Current score** updates after each shot and shows the higher individual score in two-player games; it does not change the match winner. Free play, both two-player modes, and all three solo challenges each save their own best score in this browser. A new rack resets only the current scores.
- **Sound effects** toggles cue strikes, ball and cushion impacts, pocket drops, spin, and the victory celebration. The cue ball’s six red dots rotate with the ball so you can see its spin. When spin alone delays the next shot, a circular arrow and status message appear even with sound muted. Select **Stop spin** to skip the wait without taking a shot.
- When the rack ends, the result popup shows the balls pocketed in each run, their points, and any distance bonuses. **Re-rack** starts over in the same mode and **Close** keeps the result and pocket history visible. **New rack**, beside **How to play** at the bottom of the page, resets the current mode between shots. **How to play** explains the simplified match rules. There is no opponent AI, networking, or called-pocket/push-out procedure.

The headless engine separates sliding, rolling, and spin decay. It uses swept contacts at a fixed 240 Hz, with friction and torque for ball and cushion contacts. Cloth reduces sidespin by 10 rad/s², and the tip is limited to half a ball radius off-center, a [practical miscue limit](https://drdavepoolinfo.com/faq/sidespin/maximum/). Draw, follow and sidespin are modeled; elevated shots, jumps and masse are not. The collision pointer uses the same cloth and impact model as the shot; it does not predict banks, later collisions, or how far the object ball will roll. The table is sized from [WPA equipment specifications](https://wpapool.com/wp-content/uploads/2024/01/RECOMMENDED-EQUIPMENT-SPECIFICATIONS.pdf).

## Verification

```sh
npm test
npm run build
npx playwright install chromium webkit
npm run test:e2e
```

Unit tests run the physics and rules without WebGL. Browser tests cover desktop Chromium and touch-sized Chromium and WebKit. Break frame timings are logged for comparison; emulated viewport timings do not represent physical phone performance.

## Deployment

The [GitHub Actions workflow](.github/workflows/pages.yml) installs locked dependencies, runs unit tests, and publishes the production build to GitHub Pages on pushes to `main`.

## License and credits

The project’s code, documentation, and original procedural graphics and sound effects are [MIT licensed](LICENSE). No external images, fonts, recordings, or 3D models are bundled. The app uses the viewer’s system fonts.

[Three.js](https://github.com/mrdoob/three.js) is MIT licensed under [its own copyright notice](https://github.com/mrdoob/three.js/blob/r182/LICENSE). The build includes `LICENSE.txt` and `THIRD_PARTY_LICENSES.txt` alongside the game. Build and test tools are not shipped and retain their upstream licenses.

The synthesized spin hiss is informed by [Dr. Dave Alciatore’s analysis of spin resistance](https://drdavepoolinfo.com/technical_proofs/new/TP_B-2.pdf) and [research on continuous friction sounds](https://kronland.fr/publications/perceptual-differences-between-sounds-produced-by-different-continuous-interactions/). It is not a recording of a pool ball.

The linked equipment specifications, rules, and physics references are cited for technical background; their documents and branding are not bundled. This is an independent simulator, not affiliated with or endorsed by any billiards organization or equipment manufacturer.
