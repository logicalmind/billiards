# Top-down web billiards — first release

## Context
Build a realistic, top-down browser pool game with 8-ball, 9-ball, and free play. The player aims a visible cue, sets shot power, and chooses an off-center cue-ball strike for sidespin, follow, or draw. The working directory is empty: no Git repository, app, assets, or tests yet.

## Approach
Build a static Vite + TypeScript app with a Three.js renderer. Use an orthographic camera directly overhead for a true top-down view, with actual 3D geometry and lighting for visual depth. Keep the simulation and rules independent of Three.js, DOM input, and render timing. Confirmed scope: local pass-and-play for 8-ball and 9-ball, solo free play, core rules rather than tournament procedure, and grounded shots only. No AI, networking, jumps, or masse.

### Table, physics, and visuals
- Use meters and seconds internally. Share one geometry definition between collision and rendering: 100 × 50 in between cushion noses, 2¼ in balls, distinct corner/side mouths, angled jaws, and pocket shelves. Capture a ball only when it crosses the pocket throat into the drop region; animate the drop separately. Base geometry on the [WPA equipment specifications](https://wpapool.com/wp-content/uploads/2024/01/RECOMMENDED-EQUIPMENT-SPECIFICATIONS.pdf).
- Model planar ball centers plus three-axis angular velocity and visible 3D roll. Convert power and cue-tip offset into a strike impulse and torque, clamping the offset to a practical envelope. Use cloth-slip friction until natural roll, separate rolling resistance and spin decay, and normal/tangential contact impulses for balls and cushions. Tune for stop, follow, draw, cut shots, and noticeable left/right English on banks. Use [Alciatore's slide-to-roll derivation](https://drdavepoolinfo.com/technical_proofs/TP_4-1.pdf) and [Mathavan et al.'s cushion measurements](https://journals.sagepub.com/doi/10.1243/09544062JMES1964) as calibration references. This is a grounded rigid-ball approximation, not full cue-flex or cloth-deformation modeling.
- Use a fixed simulation step (start at 240 Hz) with swept tests for ball/ball, cushion and jaw contacts, and pocket-entry boundaries. Resolve near-simultaneous rack contacts in stable order with bounded contact iterations. Emit ordered contact, rail, and pocket events for rules; wait for the table to settle before resolving the turn. Rendering interpolates snapshots and never advances gameplay independently; pause cleanly when the tab is hidden.
- Render woven cloth, wood rails with diamond sights, cushion and pocket depth, numbered solids/stripes, soft contact shadows, and reflections on polished balls. Start with procedural materials and original generated ball decals; cap device pixel ratio and shadow cost. Detect missing WebGL 2 and show a clear support message rather than a blank table.

### Controls and match flow
- Mouse/pointer aim at the table; tap or drag to aim on touch; focusable fine-aim controls support the keyboard. Render the cue behind the cue ball, aligned to the selected angle and lateral offset, with a power-scaled backswing and a brief strike animation. Offer a toggleable short aim line that does not promise the full spin trajectory.
- Use a labeled native power slider and separate Shoot button. Show a magnified cue-ball face for tap/drag placement, with native horizontal and vertical offset controls and a Center button as alternatives. Clamp all input paths consistently. Ball-in-hand uses a legal-placement preview with keyboard movement and explicit confirmation. Prevent changing aim or firing twice while a shot is active; show current player, legal target or group, fouls, and winner in ordinary HTML.
- **Shared:** Start breaks behind the head string. A scratch, illegal or missing first contact, or no pocket/no rail after contact gives the next player ball-in-hand. On the break, require an object ball pocketed or four distinct object balls to reach a rail; use ball-in-hand for illegal breaks rather than a tournament decision menu.
- **8-ball:** Rack 15 with the 8 in the center and one stripe and one solid in the back corners. The break leaves the table open; spot an 8 made on the break. After the break, the first legally pocketed group ball (ordered by pocket events if both groups drop) assigns groups. Keep the turn on a legal make from the shooter's group. Pocket the 8 to win only if the shooter's group was clear at the start of the shot and no foul occurred; otherwise lose. No called pockets.
- **9-ball:** Rack 1 at the apex and 9 in the center; hit the lowest remaining ball first. A legal pocket continues the turn; a legal 9 wins, including on a combination or legal break. Respot a 9 made on a foul. No push-outs or three-foul loss.
- **Free play:** Rack 15 for solo practice, with no turn or win enforcement. After a scratch, allow immediate cue-ball placement when motion stops; offer one-click rerack. Display the differences from [WPA rules](https://wpapool.com/wp-content/uploads/2026/10/WPA-Rules-2026-10-21-211.pdf) in concise in-game help.

## Files to modify
- `index.html`, `package.json`, `package-lock.json`, `tsconfig.json` — app shell, dependencies, and scripts.
- `src/main.ts`, `src/styles.css` — match controller, responsive layout, and HTML HUD.
- `src/table/geometry.ts`, `src/table/rack.ts` — table profile, racks, spot/placement helpers.
- `src/physics/simulation.ts`, `src/physics/contacts.ts`, `src/physics/cloth.ts` — strike, time stepping, contact, and rolling models.
- `src/rules/match.ts` — shot summaries, turn and foul resolution, and win handling.
- `src/render/table-scene.ts`, `src/render/materials.ts`, `src/input/shot-controls.ts` — top-down visuals and controls.
- `tests/physics.test.ts`, `tests/rules.test.ts`, `tests/browser/`, `playwright.config.ts`, `README.md` — Vitest and Playwright coverage, supported browsers, launch instructions, and rule/physics notes.

## Reuse
No repository code or assets to reuse. Reuse Three.js meshes/materials and native HTML buttons and ranges, not custom controls inside the canvas. Modern Web Guidance informed the native slider, scoped pointer capture/cancellation, tap and keyboard alternatives, and HTML status outside the canvas; no experimental canvas APIs.

## Steps
- [x] Agree first-release play, rules, and physics scope.
- [x] Scaffold the static app and add shared table geometry and seeded racks.
- [x] Build the headless shot engine and fixtures; calibrate cloth, cushion, and pocket behavior before visual polish.
- [x] Implement match rules and shot lifecycle on top of ordered simulation events; test both early and winning shots and legal respots.
- [x] Render table, balls, and cue; wire pointer/touch/keyboard, power, strike point, and ball-in-hand placement.
- [x] Tune materials and lighting; run end-to-end playthroughs and browser/performance checks.

## Verification
- `npm test`: cover equal-mass velocity transfer, mirrored banks with opposite spin, center versus draw/follow, and monotonic power. Check slide-to-roll time and distance against the analytic model within 2% for isolated shots. Verify slow pocket drops and jaw rebounds, and no tunneling, persistent overlap, or energy growth on max-power rack breaks. Verify identical final outcomes and event order for the same seed and shot at different render rates.
- `npm test`: cover open-table assignment, legal and illegal 8s, low-ball-first and 9-ball combinations, illegal break, scratch/ball-in-hand, foul respots, turn continuation, and free-play behavior.
- `npm run build` and `npm run test:e2e`: verify a production build and scripted play through all modes on desktop and touch-sized layouts. Cover keyboard-only controls, drag cancellation, resize/input alignment, and firing lockout. Manually complete an 8-ball and a 9-ball rack on desktop and run mobile checks in Safari and Chromium.
- Manually review comparable overhead table photos for relative dimensions, stripe readability, cushion lighting, and realistic pocket depth. Profile a full break on desktop and a representative phone; target smooth 60 Hz rendering and reduce visual cost before changing physics fidelity.
