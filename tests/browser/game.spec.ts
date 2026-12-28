import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#graphics-error')).toBeHidden();
  await expect(page.locator('#stage canvas')).toBeVisible();
});

test('changes and remembers the table style without replacing the canvas', async ({ page }) => {
  const style = page.getByLabel('Table style');
  const active = page.locator('#table-label'), canvas = page.locator('#stage canvas');
  await expect(style).toHaveValue('classic');
  const classic = await canvas.screenshot();
  const originalCanvas = await canvas.elementHandle();
  await style.selectOption('tournament');
  await expect(active).toHaveText('Tournament Blue');
  expect((await canvas.screenshot()).equals(classic)).toBe(false);
  expect(await canvas.evaluate((node, original) => node === original, originalCanvas)).toBe(true);
  await page.getByRole('button', { name: 'New rack' }).click();
  await expect(active).toHaveText('Tournament Blue');
  await page.reload();
  await expect(style).toHaveValue('tournament');
  await expect(active).toHaveText('Tournament Blue');

  await style.selectOption('random');
  await expect(active).not.toHaveText('Tournament Blue');
  const first = await active.textContent();
  await page.getByRole('button', { name: 'New rack' }).click();
  await expect(active).not.toHaveText(first!);
  const second = await active.textContent();
  await page.locator('[data-mode=eight]').click();
  await expect(active).not.toHaveText(second!);
  await page.reload();
  await expect(style).toHaveValue('random');
  await expect(active).not.toBeEmpty();
});

test('applies and remembers ball styles independently of the table', async ({ page }) => {
  const style = page.getByLabel('Ball style'), table = page.getByLabel('Table style');
  const active = page.locator('#ball-label'), canvas = page.locator('#stage canvas');
  await expect(style).toHaveValue('classic');
  await table.selectOption('slate');
  await page.getByLabel('Power').fill('37');
  const classic = await canvas.screenshot();
  await style.selectOption('neon');
  await expect(active).toHaveText('Neon Arcade');
  expect((await canvas.screenshot()).equals(classic)).toBe(false);
  await expect(page.getByLabel('Power')).toHaveValue('37');
  await expect(table).toHaveValue('slate');
  await page.getByRole('button', { name: 'New rack' }).click();
  await expect(active).toHaveText('Neon Arcade');
  await page.reload();
  await expect(style).toHaveValue('neon');
  await expect(active).toHaveText('Neon Arcade');

  await style.selectOption('random');
  await expect(active).not.toHaveText('Neon Arcade');
  const first = await active.textContent();
  await page.getByRole('button', { name: 'New rack' }).click();
  await expect(active).not.toHaveText(first!);
  const second = await active.textContent();
  await page.locator('[data-mode=eight]').click();
  await expect(active).not.toHaveText(second!);
  await expect(table).toHaveValue('slate');
  await page.reload();
  await expect(style).toHaveValue('random');
  await expect(active).not.toBeEmpty();
});

test('plays a break in both match modes and takes a free-play shot', async ({ page }) => {
  const stage = page.locator('#stage');
  for (const mode of ['eight', 'nine'] as const) {
    await page.locator(`[data-mode=${mode}]`).click();
    await expect(page.locator('#status')).toContainText('head string');
    await page.getByRole('button', { name: 'Place cue ball' }).click();
    await expect(page.getByLabel('Power')).toHaveValue('100');
    await expect(page.locator('#power-value')).toHaveText('100%');
    if (mode === 'eight') await page.evaluate(() => {
      const stage = document.querySelector<HTMLElement>('#stage')!;
      const metrics = document.createElement('meta'); metrics.id = 'break-profile'; document.head.append(metrics);
      let start = 0, last = 0;
      const intervals: number[] = [];
      function sample(now: number) {
        if (stage.dataset.phase === 'moving') {
          if (!start) start = now;
          if (last) intervals.push(now - last);
          last = now;
        }
        if (!start || now - start < 1600) requestAnimationFrame(sample);
        else {
          intervals.sort((a,b) => a - b);
          metrics.content = JSON.stringify({ medianMs: intervals[Math.floor(intervals.length / 2)], p95Ms: intervals[Math.floor(intervals.length * .95)] });
        }
      }
      requestAnimationFrame(sample);
    });
    await page.getByRole('button', { name: 'Take shot' }).click();
    await expect(page.getByRole('button', { name: 'Take shot' })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'New rack' })).toBeDisabled();
    await expect(stage).not.toHaveAttribute('data-phase', /^(stroke|moving)$/, { timeout: 20_000 });
    await expect(page.locator('#target')).not.toHaveText('BREAK SHOT');
    if (mode === 'eight') console.info('Headless break frame intervals:', await page.locator('#break-profile').getAttribute('content'));
  }
  await page.locator('[data-mode=free]').click();
  await page.getByLabel('Power').fill('3');
  const take = page.getByRole('button', { name: 'Take shot' });
  await take.click(); await expect(take).toBeDisabled(); await expect(take).toBeEnabled();
  await expect(page.locator('#target')).toHaveText('SOLO PRACTICE');
  await page.getByRole('button', { name: 'New rack' }).click();
  await expect(page.locator('#status')).toHaveText('Practice at your own pace.');
});

function recordSoundStarts() {
  const start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (...args) {
    const root = document.documentElement;
    if (!this.loop) root.dataset.sounds = `${root.dataset.sounds ?? ''} ${this.buffer?.duration.toFixed(3)}`;
    start.apply(this, args);
  };
}

test('plays distinct shot sound effects and remembers mute', async ({ page }) => {
  await page.addInitScript(recordSoundStarts);
  await page.reload();
  await page.evaluate(async () => {
    const url = '/src/rules/match.ts';
    const { Match }: typeof import('../../src/rules/match') = await import(url);
    const tick = Match.prototype.tick;
    Match.prototype.tick = function () {
      const ended = tick.call(this);
      if (ended) this.sim.events.push(
        { kind: 'ball', a: 0, b: 1, time: this.sim.time, speed: 1 },
        { kind: 'rail', ball: 1, time: this.sim.time, speed: 1 },
        { kind: 'pocket', ball: 1, pocket: 0, time: this.sim.time, speed: .3 },
      );
      return ended;
    };
  });
  const soundToggle = page.getByRole('checkbox', { name: 'Sound effects' });
  const html = page.locator('html');
  const shoot = page.getByRole('button', { name: 'Take shot' });
  await expect(soundToggle).toBeChecked();
  await expect(html).not.toHaveAttribute('data-sounds');
  await page.getByLabel('Power').fill('3');
  await shoot.click();
  await expect(html).toHaveAttribute('data-sounds', ' 0.042 0.028 0.050 0.098');
  await soundToggle.uncheck();
  await page.reload();
  await expect(soundToggle).not.toBeChecked();
  await page.getByLabel('Power').fill('3');
  await shoot.click();
  await expect(shoot).toBeDisabled();
  await expect(shoot).toBeEnabled();
  await expect(html).not.toHaveAttribute('data-sounds');
});

test('sounds moving spin before the spin-only wait and keeps the indicator visible when muted', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.evaluate(async () => {
    const url = '/src/rules/match.ts', geometryUrl = '/src/table/geometry.ts';
    const { Match }: typeof import('../../src/rules/match') = await import(url);
    const { R }: typeof import('../../src/table/geometry') = await import(geometryUrl);
    const release = Match.prototype.release;
    Match.prototype.release = function (shot) {
      release.call(this, { ...shot, power: 0 });
      const stage = document.querySelector<HTMLElement>('#stage')!;
      stage.dataset.releases = String(Number(stage.dataset.releases ?? 0) + 1);
      this.cue.v.x = .18;
      this.cue.w.y = .18 / R;
      this.cue.w.z = 28;
    };
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (this.loop) {
        const root = document.documentElement;
        root.dataset.spinStarts = String(Number(root.dataset.spinStarts ?? 0) + 1);
        this.addEventListener('ended', () => { root.dataset.spinEnded = 'true'; }, { once: true });
      }
      start.apply(this, args);
    };
  });
  const shoot = page.getByRole('button', { name: 'Take shot' });
  const stopSpin = page.getByRole('button', { name: 'Stop spin' });
  const status = page.locator('#status'), indicator = status.locator('.spin-indicator'), html = page.locator('html');
  await shoot.click();
  await expect(html).toHaveAttribute('data-spin-starts', '1');
  await expect(status).toHaveText('Shot in progress…');
  await expect(indicator).toBeHidden();
  await expect(stopSpin).toBeHidden();
  await expect(status).toHaveText('Cue ball still spinning…');
  await expect(stopSpin).toBeVisible();
  await expect(indicator).toBeVisible();
  await expect(indicator).toHaveCSS('animation-name', 'none');
  await expect(shoot).toBeDisabled();
  await expect(html).toHaveAttribute('data-spin-starts', '1');
  await expect(shoot).toBeEnabled();
  await expect(indicator).toBeHidden();
  await expect(html).toHaveAttribute('data-spin-ended', 'true');

  await page.getByRole('checkbox', { name: 'Sound effects' }).uncheck();
  await shoot.click();
  await expect(status).toHaveText('Cue ball still spinning…');
  await expect(indicator).toBeVisible();
  await stopSpin.press('Enter');
  await expect(shoot).toBeEnabled();
  await expect(shoot).toBeFocused();
  await expect(indicator).toBeHidden();
  await expect(stopSpin).toBeHidden();
  await expect(page.locator('#stage')).toHaveAttribute('data-phase', 'aim');
  await expect(page.locator('#stage')).toHaveAttribute('data-releases', '2');
  await expect(html).toHaveAttribute('data-spin-starts', '1');
});

test('shows six red cue-ball dots and rotates their surface with sidespin', async ({ page }) => {
  await page.evaluate(async () => {
    const matchUrl = '/src/rules/match.ts', sceneUrl = '/src/render/table-scene.ts';
    const { Match }: typeof import('../../src/rules/match') = await import(matchUrl);
    const { TableScene }: typeof import('../../src/render/table-scene') = await import(sceneUrl);
    const release = Match.prototype.release;
    Match.prototype.release = function (shot) {
      release.call(this, { ...shot, power: 0 });
      this.cue.w.z = 12;
    };
    type BallMesh = import('three').Mesh<import('three').BufferGeometry, import('three').MeshPhysicalMaterial>;
    const render = TableScene.prototype.render;
    TableScene.prototype.render = function (...args) {
      render.apply(this, args);
      const { nodes: [{ mesh }], preview } = this as unknown as { nodes: { mesh: BallMesh }[]; preview: BallMesh };
      const data = this.canvas.dataset, phase = this.canvas.parentElement?.dataset.phase;
      if (!data.cueDots) {
        const texture = mesh.material.map?.image;
        if (!(texture instanceof HTMLCanvasElement)) throw new Error('Expected a canvas texture on the cue ball');
        const context = texture.getContext('2d')!;
        const isRed = (u: number, v: number) => {
          const [r, g, b] = context.getImageData(Math.round(u * texture.width), Math.round(v * texture.height), 1, 1).data;
          return r > 140 && g < 80 && b < 90;
        };
        data.cueDots = String([0, .25, .5, .75].every(u => isRed(u, .5)) &&
          isRed(.125, .04) && isRed(.125, .96) && !isRed(.125, .5));
      }
      if (phase === 'place') data.dottedPreview = String(preview.visible && preview.material.map === mesh.material.map);
      if (phase === 'aim') data.cueRest = mesh.quaternion.toArray().join(',');
      if (phase === 'moving' && data.cueRest !== mesh.quaternion.toArray().join(',')) data.cueTurned = 'true';
    };
  });
  const canvas = page.locator('#stage canvas');
  await expect(canvas).toHaveAttribute('data-cue-dots', 'true');
  await page.locator('[data-mode=nine]').click();
  await expect(canvas).toHaveAttribute('data-dotted-preview', 'true');
  await page.getByRole('button', { name: 'Place cue ball' }).click();
  await expect(canvas).toHaveAttribute('data-cue-rest', /,/);
  await page.getByRole('button', { name: 'Take shot' }).click();
  await expect(canvas).toHaveAttribute('data-cue-turned', 'true');
});

test('centers Take shot and Place cue ball between their arrow buttons', async ({ page }) => {
  const footer = page.locator('.table-footer');
  const canvas = page.locator('#stage canvas');
  const rack = page.locator('.site-footer').getByRole('button', { name: 'New rack' });
  await expect(footer.getByRole('button', { name: 'New rack' })).toHaveCount(0);
  const checkPosition = async (name: string, arrowLabel: string) => {
    const action = footer.getByRole('button', { name });
    const left = page.getByRole('button', { name: `${arrowLabel} left` });
    const right = page.getByRole('button', { name: `${arrowLabel} right` });
    await expect(action).toBeVisible();
    const [table, button, rackButton, shotFooter, leftArrow, rightArrow] = await Promise.all([
      canvas.boundingBox(), action.boundingBox(), rack.boundingBox(), footer.boundingBox(), left.boundingBox(), right.boundingBox(),
    ]);
    expect(button!.y).toBeGreaterThanOrEqual(table!.y + table!.height);
    expect(Math.abs(button!.x + button!.width / 2 - (table!.x + table!.width / 2))).toBeLessThan(1);
    expect(leftArrow!.x + leftArrow!.width).toBeLessThan(button!.x);
    expect(rightArrow!.x).toBeGreaterThan(button!.x + button!.width);
    for (const arrow of [leftArrow!, rightArrow!]) {
      expect(arrow.y).toBeCloseTo(button!.y, 0);
      expect(arrow.width).toBeGreaterThanOrEqual(44);
      expect(arrow.height).toBeGreaterThanOrEqual(44);
    }
    expect(rackButton!.height).toBeGreaterThanOrEqual(44);
    expect(rackButton!.y).toBeGreaterThan(shotFooter!.y + shotFooter!.height);
  };
  await checkPosition('Take shot', 'Aim');
  await page.locator('[data-mode=nine]').click();
  await checkPosition('Place cue ball', 'Move cue ball');
  await rack.click();
  await expect(footer.getByRole('button', { name: 'Place cue ball' })).toBeFocused();
});

test('fits the wide table and shot controls without resetting the shot and remembers the layout', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 950 });
  const table = page.locator('#stage canvas');
  const controls = page.getByRole('complementary', { name: 'Shot controls' });
  const toggle = page.getByRole('checkbox', { name: 'Full width' });
  await expect(toggle).not.toBeChecked();
  const compact = (await table.boundingBox())!;
  expect((await controls.boundingBox())!.x).toBeGreaterThan(compact.x + compact.width);
  await page.getByLabel('Power').fill('37');

  await toggle.check();
  await expect(page.getByLabel('Power')).toHaveValue('37');
  const wide = (await table.boundingBox())!;
  expect(wide.width).toBeGreaterThan(compact.width + 250);
  expect(wide.width).toBeGreaterThan(1500);
  await expect(controls).toBeHidden();
  await expect(page.getByRole('button', { name: 'Take shot' })).toBeInViewport({ ratio: 1 });
  await expect(page.getByLabel('Power')).toBeInViewport({ ratio: 1 });

  await page.evaluate(async () => {
    const url = '/src/render/table-scene.ts';
    const { TableScene }: typeof import('../../src/render/table-scene') = await import(url);
    const render = TableScene.prototype.render;
    TableScene.prototype.render = function (...args) {
      render.apply(this, args);
      const { collisionArrow, ricochetContact } = this as unknown as {
        collisionArrow: { visible: boolean; rotation: { z: number } };
        ricochetContact: { visible: boolean };
      };
      this.canvas.dataset.spinPointer = collisionArrow.visible ? collisionArrow.rotation.z.toFixed(5) : 'hidden';
      this.canvas.dataset.spinContact = String(ricochetContact.visible);
    };
  });
  const spin = page.getByRole('button', { name: 'Spin', exact: true });
  await expect(table).toHaveAttribute('data-spin-pointer', 'hidden');
  await spin.click();
  await expect(table).toHaveAttribute('data-spin-contact', 'true');
  await expect(table).toHaveAttribute('data-spin-pointer', '0.00000');
  const spinPanel = page.getByRole('region', { name: 'Spin' });
  await spinPanel.getByLabel('Side spin').fill('25');
  await expect(table).toHaveAttribute('data-spin-pointer', /^0\.0+[^0]/);
  await expect(page.getByRole('button', { name: 'Take shot' })).toBeEnabled();
  await expect(table).toBeInViewport({ ratio: 1 });
  expect((await spinPanel.boundingBox())!.y).toBeGreaterThan((await table.boundingBox())!.y + (await table.boundingBox())!.height);
  await spin.click();
  await expect(spinPanel).toBeHidden();
  await expect(spin).toHaveAttribute('aria-expanded', 'false');
  await expect(table).toHaveAttribute('data-spin-pointer', 'hidden');

  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const settings = page.getByRole('dialog', { name: 'Settings' });
  await expect(settings.getByLabel('Table style')).toBeVisible();
  await expect(settings.getByLabel('Show aim guide')).toBeVisible();
  await settings.getByRole('heading', { name: 'Settings' }).click();
  await expect(settings).toBeVisible();
  await page.mouse.click(2, 2);
  await expect(settings).toBeHidden();

  await page.getByRole('button', { name: 'Balls sunk', exact: true }).click();
  const history = page.getByRole('dialog', { name: 'Rack history' });
  await expect(history.getByText('No balls sunk yet.')).toBeVisible();
  await page.mouse.click(2, 2);
  await expect(history).toBeHidden();

  await page.setViewportSize({ width: 1600, height: 480 });
  const short = (await table.boundingBox())!;
  expect(short.height).toBeLessThan(wide.height);
  expect(short.height).toBeGreaterThan(220);
  await expect(table).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('button', { name: 'Take shot' })).toBeInViewport({ ratio: 1 });
  await expect(page.getByLabel('Power')).toBeInViewport({ ratio: 1 });
  await expect(spin).toBeInViewport({ ratio: 1 });
  await page.locator('[data-mode=nine]').click();
  await expect(page.getByRole('button', { name: 'Place cue ball' })).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('button', { name: 'Move cue ball down' })).toBeInViewport({ ratio: 1 });
  await expect(page.getByLabel('Power')).toBeInViewport({ ratio: 1 });
  await page.locator('[data-mode=free]').click();
  await page.setViewportSize({ width: 1600, height: 950 });

  await page.reload();
  await expect(toggle).toBeChecked();
  expect((await table.boundingBox())!.width).toBeCloseTo(wide.width, 0);
  await page.setViewportSize({ width: 390, height: 844 });
  expect((await table.boundingBox())!.width).toBeGreaterThan(360);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await expect(page.getByLabel('Power')).toBeInViewport({ ratio: 1 });
  await expect(spin).toBeInViewport({ ratio: 1 });
  await page.setViewportSize({ width: 390, height: 480 });
  await spin.click();
  await expect(spinPanel.getByLabel('Follow / draw')).toBeInViewport({ ratio: 1 });
  await expect(table).toBeInViewport({ ratio: 1 });
  await spin.click();

  await page.setViewportSize({ width: 1600, height: 950 });
  await toggle.uncheck();
  expect((await table.boundingBox())!.width).toBeCloseTo(compact.width, 0);
});

test('keeps the full-width table stable across two shots and draws the cue over the rail', async ({ page }, info) => {
  await page.setViewportSize(info.project.name.startsWith('touch') ? { width: 390, height: 480 } : { width: 1600, height: 480 });
  await page.getByRole('checkbox', { name: 'Full width' }).check();
  await page.getByRole('button', { name: 'Spin', exact: true }).click();
  const stage = page.locator('#stage');
  await page.evaluate(async () => {
    const matchUrl = '/src/rules/match.ts', sceneUrl = '/src/render/table-scene.ts';
    const { Match }: typeof import('../../src/rules/match') = await import(matchUrl);
    const { TableScene }: typeof import('../../src/render/table-scene') = await import(sceneUrl);
    const release = Match.prototype.release, render = TableScene.prototype.render;
    let shots = 0;
    Match.prototype.release = function (shot) {
      release.call(this, { ...shot, power: 0 });
      if (++shots === 1) {
        this.sim.put(0, { x: -1.235, y: 0 });
        this.sim.put(1, { x: -.7, y: 0 });
        this.sim.balls.find(ball => ball.id === 15)!.pocket = 0;
        this.sim.events.push({ kind: 'pocket', ball: 15, pocket: 0, time: 0 });
      }
      this.cue.v.x = .12;
    };
    TableScene.prototype.render = function (...args) {
      render.apply(this, args);
      const { cue } = this as unknown as { cue: { visible: boolean; position: { x: number }; children: { material: { depthTest: boolean } }[] } };
      this.canvas.dataset.cueOverRail = String(cue.visible && cue.position.x < -1.27 && cue.children.every(mesh => !mesh.material.depthTest));
    };
  });
  const aimSize = await stage.evaluate(stage => {
    const size = () => `${stage.clientWidth}x${stage.clientHeight}`;
    let shot = 0;
    new MutationObserver(() => {
      const phase = (stage as HTMLElement).dataset.phase;
      if (phase === 'stroke') shot++;
      if (phase) stage.setAttribute(`data-size-${phase}-${shot}`, size());
    }).observe(stage, { attributes: true, attributeFilter: ['data-phase'] });
    return size();
  });
  const shoot = page.getByRole('button', { name: 'Take shot' });
  for (const shot of [1, 2]) {
    await shoot.click();
    for (const phase of ['stroke', 'moving', 'aim']) await expect(stage).toHaveAttribute(`data-size-${phase}-${shot}`, aimSize);
    if (shot === 1) await expect(stage.locator('canvas')).toHaveAttribute('data-cue-over-rail', 'true');
  }
});

test('keeps the table in place when the target changes or a foul gives ball-in-hand', async ({ page }, info) => {
  await page.setViewportSize(info.project.name.startsWith('touch') ? { width: 390, height: 480 } : { width: 1024, height: 480 });
  await page.getByRole('checkbox', { name: 'Full width' }).check();
  await page.locator('[data-mode=nine]').click();
  await page.getByRole('button', { name: 'Place cue ball' }).click();
  await page.evaluate(async () => {
    const url = '/src/rules/match.ts';
    const { Match }: typeof import('../../src/rules/match') = await import(url);
    const release = Match.prototype.release;
    let shots = 0;
    Match.prototype.release = function (shot) {
      release.call(this, { ...shot, power: 0 });
      if (++shots === 1) {
        this.sim.balls.find(ball => ball.id === 1)!.pocket = 0;
        this.sim.events.push({ kind: 'ball', a: 0, b: 1, time: 0 }, { kind: 'pocket', ball: 1, pocket: 0, time: .1 });
      } else {
        this.sim.events.push({ kind: 'ball', a: 0, b: 3, time: 0 });
      }
    };
  });
  const stage = page.locator('#stage'), shoot = page.getByRole('button', { name: 'Take shot' });
  const before = await stage.boundingBox();
  await shoot.click();
  await expect(page.locator('#target')).toHaveText('FIRST HIT · 2');
  expect(await stage.boundingBox()).toEqual(before);
  await shoot.click();
  await expect(page.getByRole('button', { name: 'Place cue ball' })).toBeVisible();
  expect(await stage.boundingBox()).toEqual(before);
});

test('resizes and redraws the WebGL buffer in the same frame', async ({ page }) => {
  const canvas = page.locator('#stage canvas');
  const originalWidth = await canvas.getAttribute('width');
  await page.evaluate(async () => {
    const url = '/src/render/table-scene.ts';
    const { TableScene }: typeof import('../../src/render/table-scene') = await import(url);
    const render = TableScene.prototype.render;
    const observed = new WeakSet<object>();
    let frame = 0, drawing = false;
    TableScene.prototype.render = function (...args) {
      const { renderer } = this as unknown as { renderer: import('three').WebGLRenderer };
      if (!observed.has(renderer)) {
        observed.add(renderer);
        const resize = renderer.setDrawingBufferSize, draw = renderer.render;
        let resizedAt = 0;
        renderer.setDrawingBufferSize = (...size) => {
          resizedAt = drawing ? frame : -1;
          resize.apply(renderer, size);
        };
        renderer.render = (...scene) => {
          draw.apply(renderer, scene);
          if (resizedAt) this.canvas.dataset.resizeRedrawn = String(resizedAt === frame);
        };
        this.canvas.dataset.watchResize = 'true';
      }
      frame++;
      drawing = true;
      try { render.apply(this, args); } finally { drawing = false; }
    };
  });
  await expect(canvas).toHaveAttribute('data-watch-resize', 'true');
  await page.setViewportSize({ width: 750, height: 610 });
  await expect(canvas).not.toHaveAttribute('width', originalWidth!);
  await expect(canvas).toHaveAttribute('data-resize-redrawn', 'true');
});

test('groups pocketed balls in order and counts combos individually', async ({ page }) => {
  await page.evaluate(async () => {
    const url = '/src/rules/match.ts';
    const { Match }: typeof import('../../src/rules/match') = await import(url);
    const drops = [[12, 4], [3], [], [5]], { prepare, release } = Match.prototype;
    Match.prototype.prepare = function () {
      if (drops.length === 3) this.sim.put(1, { x: this.cue.p.x + 1.3, y: this.cue.p.y });
      return prepare.call(this);
    };
    Match.prototype.release = function (shot) {
      release.call(this, { ...shot, power: 0 });
      const longShot = drops.length === 3;
      this.sim.events = (drops.shift() ?? []).map((ball, time) => {
        this.sim.balls.find(b => b.id === ball)!.pocket = 0;
        return { kind: 'pocket', ball, pocket: 0, time: time + 1 };
      });
      if (longShot) this.sim.events.unshift({ kind: 'ball', a: 0, b: 1, time: 0 });
    };
  });
  const empty = page.getByText('No balls sunk yet.');
  const balls = page.getByRole('list', { name: 'Balls sunk' }).locator('.pocket-ball');
  const streak = page.locator('#streaks');
  const score = page.locator('#rack-score'), best = page.locator('#best-score');
  const shoot = page.getByRole('button', { name: 'Take shot' });
  await expect(empty).toBeVisible();
  await expect(score).toHaveText('0');
  await expect(best).toHaveText('0');
  await shoot.click();
  await expect(balls).toHaveText(['12', '4']);
  await expect(score).toHaveText('225');
  await expect(streak).toHaveText('2-ball streak');
  await page.getByLabel('Ball style').selectOption('neon');
  await expect(balls).toHaveText(['12', '4']);
  await expect(balls.first().locator('b')).toHaveCSS('background-color', 'rgb(33, 25, 54)');
  await expect(streak).toHaveText('2-ball streak');
  await shoot.click();
  await expect(balls).toHaveText(['12', '4', '3']);
  await expect(streak).toHaveText('3-ball streak');
  await expect(score).toHaveText('460');
  await expect(best).toHaveText('460');
  await expect(page.locator('.run-points').first()).toHaveText('460 pts · +60 for distance');
  await expect(page.locator('#score-comparison')).toHaveText('New personal best!');
  await shoot.click();
  await expect(streak).toBeEmpty();
  await shoot.click();
  await expect(balls).toHaveText(['12', '4', '3', '5']);
  await expect(page.getByRole('list', { name: '3 in a row' }).getByRole('listitem')).toHaveText(['12', '4', '3']);
  await expect(score).toHaveText('560');
  await expect(page.getByRole('list', { name: '1 ball', exact: true }).getByRole('listitem')).toHaveText(['5']);
  await page.getByRole('button', { name: 'New rack' }).click();
  await expect(empty).toBeVisible();
  await expect(balls).toHaveCount(0);
  await expect(score).toHaveText('0');
  await expect(best).toHaveText('560');
  await page.reload();
  await expect(score).toHaveText('0');
  await expect(best).toHaveText('560');
});

test('shows the current score and saves an independent best for each mode', async ({ page }) => {
  await page.evaluate(async () => {
    const url = '/src/rules/match.ts';
    const { Match }: typeof import('../../src/rules/match') = await import(url);
    const release = Match.prototype.release;
    Match.prototype.release = function (shot) {
      release.call(this, { ...shot, power: 0 });
      const count = this.mode === 'free' ? 3 : this.mode === 'eight' ? 2 : 1;
      this.sim.events = [{ kind: 'ball', a: 0, b: 1, time: 0 }];
      for (let id = 1; id <= count; id++) {
        this.sim.balls.find(ball => ball.id === id)!.pocket = 0;
        this.sim.events.push({ kind: 'pocket', ball: id, pocket: 0, time: id });
      }
    };
  });
  const score = page.locator('#rack-score'), best = page.locator('#best-score');
  const players = page.locator('#player-scores');
  const modes = [['free', 'Free play', '450'], ['eight', '8-Ball', '275'], ['nine', '9-Ball', '100']] as const;
  for (const [mode, name, points] of modes) {
    if (mode !== 'free') await page.locator(`[data-mode=${mode}]`).click();
    await expect(page.locator('#best-score-label')).toHaveText(`${name} best`);
    await expect(score).toHaveText('0');
    await expect(best).toHaveText('0');
    if (mode !== 'free') await page.getByRole('button', { name: 'Place cue ball' }).click();
    await page.getByRole('button', { name: 'Take shot' }).click();
    await expect(score).toHaveText(points);
    await expect(best).toHaveText(points);
    if (mode !== 'free') await expect(players).toHaveText(`Player 1: ${points} · Player 2: 0`);
  }
  await page.reload();
  for (const [mode, , points] of modes) {
    if (mode !== 'free') await page.locator(`[data-mode=${mode}]`).click();
    await expect(score).toHaveText('0');
    await expect(best).toHaveText(points);
  }
});

test('keeps separate solo challenge records and ends a solo run on a foul', async ({ page }) => {
  await page.evaluate(async () => {
    const url = '/src/rules/match.ts';
    const { Match }: typeof import('../../src/rules/match') = await import(url);
    const release = Match.prototype.release;
    Match.prototype.release = function (shot) {
      release.call(this, { ...shot, power: 0 });
      if (!this.opening) {
        this.sim.events = [{ kind: 'ball', a: 0, b: 3, time: 0 }];
        return;
      }
      const count = this.mode === 'nine' ? 1 : this.format === 'solo' ? 2 : 3;
      this.sim.events = [{ kind: 'ball', a: 0, b: 1, time: 0 }];
      for (let id = 1; id <= count; id++) {
        this.sim.balls.find(ball => ball.id === id)!.pocket = 0;
        this.sim.events.push({ kind: 'pocket', ball: id, pocket: 0, time: id });
      }
    };
  });
  const format = page.getByLabel('Match format'), best = page.locator('#best-score'), score = page.locator('#rack-score');
  const shoot = page.getByRole('button', { name: 'Take shot' });
  const challenges = [
    ['eight', 'solo', '8-Ball Solo Group', '275'],
    ['eight', 'clearance', '8-Ball Full Clearance', '450'],
    ['nine', 'solo', '9-Ball Solo', '100'],
  ] as const;
  for (const [mode, variant, name, points] of challenges) {
    await page.locator(`[data-mode=${mode}]`).click();
    await format.selectOption(variant);
    await expect(page.locator('#match-title')).toHaveText(name);
    await expect(page.locator('#best-score-label')).toHaveText(`${name} best`);
    await expect(best).toHaveText('0');
    await expect(page.locator('#player-scores')).toBeHidden();
    await page.getByRole('button', { name: 'Place cue ball' }).click();
    await shoot.click();
    await expect(score).toHaveText(points);
    await expect(best).toHaveText(points);
    if (variant === 'clearance') await expect(page.locator('#target')).toHaveText('CLEAR 11 BEFORE THE 8');
  }
  await shoot.click();
  const banner = page.getByRole('dialog', { name: 'Solo Run Over' });
  await expect(banner).toBeVisible();
  await expect(banner.getByText('Wrong ball first. Solo run over.')).toBeVisible();
  await expect(banner).toContainText('Rack score: 100');
  await banner.getByRole('button', { name: 'Re-rack' }).click();
  await expect(format).toHaveValue('solo');
  await expect(score).toHaveText('0');
  await expect(best).toHaveText('100');

  await page.reload();
  for (const [mode, variant, , points] of challenges) {
    await page.locator(`[data-mode=${mode}]`).click();
    await format.selectOption('versus');
    await expect(best).toHaveText('0');
    await format.selectOption(variant);
    await expect(best).toHaveText(points);
  }
});

for (const [mode, title, action] of [
  ['free', 'You Win!', 'Backdrop'],
  ['eight', 'Player 2 Wins!', 'Escape'],
  ['nine', 'Player 1 Wins!', 'Re-rack'],
] as const) test(`shows and dismisses the ${mode} victory banner`, async ({ page }) => {
  await page.evaluate(recordSoundStarts);
  if (action === 'Re-rack') {
    await page.getByLabel('Table style').selectOption('random');
    await page.getByLabel('Ball style').selectOption('random');
  }
  if (mode === 'free') {
    await page.setViewportSize({ width: 390, height: 380 });
    await page.getByLabel('Ball style').selectOption('neon');
  }
  const muted = mode === 'eight';
  if (muted) await page.getByRole('checkbox', { name: 'Sound effects' }).uncheck();
  await page.evaluate(async () => {
    const matchUrl = '/src/rules/match.ts', sceneUrl = '/src/render/table-scene.ts';
    const { Match }: typeof import('../../src/rules/match') = await import(matchUrl);
    const { TableScene }: typeof import('../../src/render/table-scene') = await import(sceneUrl);
    const release = Match.prototype.release;
    Match.prototype.release = function (shot) {
      release.call(this, { ...shot, power: 0 });
      const finalBalls = this.mode === 'free' ? this.situation.onTable : this.mode === 'eight' ? [8] : [9];
      this.sim.events.push({ kind: 'ball', a: 0, b: 1, time: 0 });
      for (const id of finalBalls) {
        this.sim.balls.find(b => b.id === id)!.pocket = 0;
        this.sim.events.push({ kind: 'pocket', ball: id, pocket: 0, time: 0 });
      }
    };
    const render = TableScene.prototype.render;
    TableScene.prototype.render = function (...args) {
      this.canvas.dataset.tableBalls = args[0].filter(b => b.pocket === undefined).map(b => b.id).join(',');
      return render.apply(this, args);
    };
  });
  if (mode !== 'free') {
    await page.locator(`[data-mode=${mode}]`).click();
    await page.getByRole('button', { name: 'Place cue ball' }).click();
    if (mode === 'eight') {
      // The opening 8 is respotted, then pocketing it on the open table loses.
      await page.getByRole('button', { name: 'Take shot' }).click();
      await expect(page.locator('#status')).toContainText('respotted');
      await expect(page.getByRole('dialog')).toHaveCount(0);
    }
  }
  await page.getByRole('button', { name: 'Take shot' }).click();
  const stage = page.locator('#stage'), canvas = stage.locator('canvas');
  const banner = page.getByRole('dialog', { name: title });
  await expect(banner).toBeVisible();
  const recap = banner.getByRole('list', { name: 'Balls sunk & points' });
  const balls = recap.locator('.pocket-ball'), points = recap.locator('.run-points');
  if (mode === 'free') {
    await expect(balls).toHaveText(Array.from({ length: 15 }, (_, i) => String(i + 1)));
    await expect(points).toHaveText('2,550 pts');
    await expect(recap.locator('.pocket-run-balls small').last()).toHaveText('+175 pts');
    await expect(balls.first().locator('b')).toHaveCSS('background-color', 'rgb(33, 25, 54)');
    expect(await banner.evaluate(dialog => dialog.scrollHeight > dialog.clientHeight)).toBe(true);
    await balls.last().scrollIntoViewIfNeeded();
    await expect(balls.last()).toBeInViewport();
  } else if (mode === 'eight') {
    await expect(balls).toHaveText(['8', '8']);
    await expect(recap.getByText('Respotted')).toBeVisible();
    await expect(points).toHaveText(['0 pts', '0 pts']);
  } else {
    await expect(balls).toHaveText('9');
    await expect(recap.locator('.pocket-run-balls small')).toHaveText('+100 pts');
    await expect(banner.getByText('Player 1: 100 pts · Player 2: 0 pts')).toBeVisible();
  }
  const html = page.locator('html');
  if (muted) await expect(html).not.toHaveAttribute('data-sounds');
  else await expect(html).toHaveAttribute('data-sounds', ' 0.042 0.560');
  await expect(canvas).toHaveAttribute('data-table-balls', '0');
  const active = page.locator('#table-label'), activeBalls = page.locator('#ball-label');
  const styleBefore = await active.textContent(), ballsBefore = await activeBalls.textContent();
  if (action === 'Escape') await page.keyboard.press('Escape');
  else if (action === 'Backdrop') await page.mouse.click(2, 2);
  else await banner.getByRole('button', { name: action }).click();
  await expect(banner).toBeHidden();
  if (!muted) await expect(html).toHaveAttribute('data-sounds', ' 0.042 0.560');
  if (action === 'Re-rack') {
    await expect(active).not.toHaveText(styleBefore!);
    await expect(activeBalls).not.toHaveText(ballsBefore!);
    await expect(stage).toHaveAttribute('data-phase', 'place');
    await expect(page.locator('#rack-score')).toHaveText('0');
    await expect(page.locator('#best-score')).toHaveText('100');
    await expect(canvas).toHaveAttribute('data-table-balls', '0,1,2,3,4,5,6,7,8,9');
    await expect(page.getByText('No balls sunk yet.')).toBeVisible();
  } else {
    await expect(stage).toHaveAttribute('data-phase', 'over');
    await expect(canvas).toHaveAttribute('data-table-balls', '0');
    await expect(page.getByRole('button', { name: 'Take shot' })).toBeDisabled();
    await expect(page.getByRole('list', { name: 'Balls sunk' })).toBeVisible();
  }
});

test('keeps the selected aim while moving to Take shot', async ({ page }, info) => {
  await page.evaluate(async () => {
    const url = '/src/rules/match.ts';
    const { Match }: typeof import('../../src/rules/match') = await import(url);
    const release = Match.prototype.release;
    Match.prototype.release = function (shot) {
      document.querySelector<HTMLElement>('#stage')!.dataset.releasedAngle = String(shot.angle);
      release.call(this, shot);
    };
  });
  const stage = page.locator('#stage');
  const canvas = stage.locator('canvas');
  await canvas.scrollIntoViewIfNeeded();
  const table = (await canvas.boundingBox())!;
  const x = table.x + table.width * .5;
  const top = table.y + table.height * .25;
  const bottom = table.y + table.height * .75;
  const take = page.getByRole('button', { name: 'Take shot' });
  if (info.project.name.startsWith('touch')) {
    await page.touchscreen.tap(x, top);
    await take.tap();
  } else {
    await page.mouse.move(x, bottom);
    await page.mouse.down();
    await page.mouse.move(x, top, { steps: 5 });
    await page.mouse.up();
    await page.mouse.move(x, bottom, { steps: 5 });
    await take.click();
  }
  // The shot should travel toward the upper half, not the last hovered point.
  await expect.poll(async () => Number(await stage.getAttribute('data-released-angle'))).toBeLessThan(-.1);
});

test('shows cue ricochet and all-ball collision overlays independently', async ({ page }) => {
  await page.evaluate(async () => {
    const url = '/src/render/table-scene.ts';
    const { TableScene }: typeof import('../../src/render/table-scene') = await import(url);
    const render = TableScene.prototype.render;
    TableScene.prototype.render = function (...args) {
      const result = render.apply(this, args);
      const { ricochetGuide, ricochetContact, objectGuides, impactMarkers } = this as unknown as {
        ricochetGuide: { visible: boolean }; ricochetContact: { visible: boolean };
        objectGuides: { visible: boolean }; impactMarkers: { visible: boolean; count: number };
      };
      this.canvas.dataset.testRicochet = String(ricochetGuide.visible);
      this.canvas.dataset.testCueContact = String(ricochetContact.visible);
      this.canvas.dataset.testObjects = String(objectGuides.visible);
      this.canvas.dataset.testImpacts = String(impactMarkers.visible ? impactMarkers.count : 0);
      return result;
    };
  });
  const ricochet = page.getByRole('checkbox', { name: 'Show cue ball ricochet' });
  const collisions = page.getByRole('checkbox', { name: 'Show all-ball collisions' });
  const canvas = page.locator('#stage canvas');
  await expect(ricochet).not.toBeChecked();
  await expect(collisions).not.toBeChecked();
  await page.getByRole('checkbox', { name: 'Show aim guide' }).uncheck();
  const power = page.getByLabel('Power');
  await power.fill('3');
  await ricochet.check();
  await expect(canvas).toHaveAttribute('data-test-cue-contact', 'false');
  await power.fill('55');
  await expect(canvas).toHaveAttribute('data-test-ricochet', 'true');
  await expect(canvas).toHaveAttribute('data-test-cue-contact', 'true');
  await expect(canvas).toHaveAttribute('data-test-objects', 'false');
  await expect(canvas).toHaveAttribute('data-test-impacts', '0');
  await collisions.check();
  await expect(canvas).toHaveAttribute('data-test-objects', 'true');
  await expect.poll(async () => Number(await canvas.getAttribute('data-test-impacts'))).toBeGreaterThan(1);
  await ricochet.uncheck();
  await expect(canvas).toHaveAttribute('data-test-ricochet', 'false');
  await expect(canvas).toHaveAttribute('data-test-cue-contact', 'false');
  await expect(canvas).toHaveAttribute('data-test-objects', 'true');
  await page.getByRole('button', { name: 'Take shot' }).click();
  await expect(canvas).toHaveAttribute('data-test-objects', 'false');
  await expect(canvas).toHaveAttribute('data-test-impacts', '0');
  await page.reload();
  await expect(collisions).toBeChecked();
  await expect(ricochet).not.toBeChecked();
});

test('fine aim adjusts the preview and shot after auto-aiming at the nearest ball', async ({ page }) => {
  await page.evaluate(async () => {
    const url = '/src/rules/match.ts', sceneUrl = '/src/render/table-scene.ts';
    const { Match }: typeof import('../../src/rules/match') = await import(url);
    const { TableScene }: typeof import('../../src/render/table-scene') = await import(sceneUrl);
    const render = TableScene.prototype.render;
    TableScene.prototype.render = function (...args) {
      const angle = args[4]?.angle;
      if (angle !== undefined) this.canvas.dataset.previewAngle = String(angle);
      render.apply(this, args);
    };
    const release = Match.prototype.release;
    let shots = 0;
    Match.prototype.release = function (shot) {
      if (++shots === 1) {
        release.call(this, { ...shot, power: 0 });
        this.sim.put(0, { x: 0, y: 0 });
        this.sim.put(1, { x: .08, y: 0 });
        this.sim.balls.find(b => b.id === 1)!.pocket = 0;
        this.sim.events.push({ kind: 'pocket', ball: 1, pocket: 0, time: 0 });
        this.sim.put(2, { x: .2, y: -.15 });
      } else {
        document.querySelector<HTMLElement>('#stage')!.dataset.releasedAngle = String(shot.angle);
        release.call(this, shot);
      }
    };
  });
  const shoot = page.getByRole('button', { name: 'Take shot' });
  const right = page.getByRole('button', { name: 'Aim right' });
  const left = page.getByRole('button', { name: 'Aim left' });
  const feedback = page.locator('#fine-aim'), canvas = page.locator('#stage canvas');
  await right.click();
  await expect(feedback).toHaveText('Fine aim: +0.025°');
  await shoot.click();
  await expect(page.getByRole('list', { name: 'Balls sunk' }).locator('.pocket-ball')).toHaveText('1');
  const auto = Math.atan2(-.15, .2), step = .025 * Math.PI / 180;
  const previewAngle = async () => Number(await canvas.getAttribute('data-preview-angle'));
  await expect(feedback).toHaveText('Fine aim: 0.000°');
  await expect.poll(previewAngle).toBeCloseTo(auto, 6);
  await left.click();
  await expect(feedback).toHaveText('Fine aim: -0.025°');
  await expect.poll(previewAngle).toBeCloseTo(auto - step, 6);
  await right.click();
  await expect(feedback).toHaveText('Fine aim: 0.000°');
  await right.click();
  await expect(feedback).toHaveText('Fine aim: +0.025°');
  await expect.poll(previewAngle).toBeCloseTo(auto + step, 6);
  await shoot.click();
  await expect.poll(async () => Number(await page.locator('#stage').getAttribute('data-released-angle')))
    .toBeCloseTo(auto + step, 6);
});

test('fine aim nudges in hundredths of a degree', async ({ page }) => {
  await page.evaluate(async () => {
    const url = '/src/rules/match.ts';
    const { Match }: typeof import('../../src/rules/match') = await import(url);
    const release = Match.prototype.release;
    Match.prototype.release = function (shot) {
      document.querySelector<HTMLElement>('#stage')!.dataset.releasedAngle = String(shot.angle * 180 / Math.PI);
      release.call(this, shot);
    };
  });
  const right = page.getByRole('button', { name: 'Aim right' });
  await right.click();
  await right.click();
  await page.getByRole('button', { name: 'Aim left' }).click();
  await page.getByRole('button', { name: 'Take shot' }).click();
  const stage = page.locator('#stage');
  await expect.poll(async () => Number(await stage.getAttribute('data-released-angle'))).toBeCloseTo(.025, 6);
});

test('wheel zoom and right-drag pan preserve aim and persist through cue impact until reset', async ({ page }, info) => {
  test.skip(info.project.name.startsWith('touch'), 'Physical mouse-wheel interaction');
  const canvas = page.locator('#stage canvas');
  await canvas.scrollIntoViewIfNeeded();
  await page.evaluate(async () => {
    const url = '/src/render/table-scene.ts';
    const { TableScene }: typeof import('../../src/render/table-scene') = await import(url);
    const render = TableScene.prototype.render;
    TableScene.prototype.render = function (...args) {
      const rect = this.canvas.getBoundingClientRect();
      const point = this.world(Math.round(rect.left + rect.width * .68), Math.round(rect.top + rect.height * .4));
      const width = this.world(rect.right, rect.top).x - this.world(rect.left, rect.top).x;
      const height = this.world(rect.left, rect.bottom).y - this.world(rect.left, rect.top).y;
      const view = JSON.stringify({ ...point, width, height, angle: args[4]?.angle });
      this.canvas.dataset.testView = view;
      const phase = this.canvas.parentElement?.dataset.phase;
      if (phase === 'stroke') this.canvas.dataset.testStrokeView ??= view;
      if (phase === 'moving') this.canvas.dataset.testMovingView ??= view;
      return render.apply(this, args);
    };
  });
  const readView = async () => JSON.parse((await canvas.getAttribute('data-test-view')) ?? '{}') as {
    x: number; y: number; width: number; height: number; angle: number;
  };
  await expect(canvas).toHaveAttribute('data-test-view', /width/);
  const full = await readView(), box = (await canvas.boundingBox())!;
  await page.mouse.move(Math.round(box.x + box.width * .68), Math.round(box.y + box.height * .4));
  await page.mouse.wheel(0, -900);
  await expect.poll(async () => (await readView()).width).toBeCloseTo(full.width / 3, 5);
  const zoomed = await readView();
  expect(zoomed.x).toBeCloseTo(full.x, 5);
  expect(zoomed.y).toBeCloseTo(full.y, 5);
  expect(zoomed.angle).toBe(full.angle);
  await page.mouse.wheel(0, 900);
  await expect.poll(readView).toEqual(full);

  const x = Math.round(box.x + box.width * .68), y = Math.round(box.y + box.height * .4);
  const dx = 42, dy = -24;
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(x + dx, y + dy);
  await page.mouse.up({ button: 'right' });
  expect(await readView()).toEqual(full);

  await canvas.evaluate(node => {
    node.addEventListener('contextmenu', e => { node.setAttribute('data-menu-suppressed', String(e.defaultPrevented)); });
  });
  await page.mouse.move(x, y);
  await page.mouse.wheel(0, -900);
  await expect.poll(async () => (await readView()).width).toBeCloseTo(full.width / 3, 5);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(x + dx, y + dy, { steps: 3 });
  await expect.poll(async () => (await readView()).x).toBeCloseTo(zoomed.x - dx * zoomed.width / box.width, 5);
  const panned = await readView();
  expect(panned.y).toBeCloseTo(zoomed.y - dy * zoomed.height / box.height, 5);
  expect(panned.width).toBeCloseTo(zoomed.width, 5);
  expect(panned.angle).toBe(full.angle);
  await page.mouse.up({ button: 'right' });
  await expect(canvas).toHaveAttribute('data-menu-suppressed', 'true');
  await expect(canvas).not.toHaveAttribute('data-panning');
  await page.mouse.move(x, y);
  await page.getByRole('button', { name: 'Take shot' }).press('Enter');
  await expect(canvas).toHaveAttribute('data-test-stroke-view', /width/);
  await expect(canvas).toHaveAttribute('data-test-moving-view', /width/);
  const stroke = JSON.parse((await canvas.getAttribute('data-test-stroke-view'))!);
  const moving = JSON.parse((await canvas.getAttribute('data-test-moving-view'))!);
  expect(stroke.width).toBeCloseTo(full.width / 3, 5);
  expect(moving.width).toBeCloseTo(zoomed.width, 5);
  expect(moving.x).toBeCloseTo(panned.x, 5);
  expect(moving.y).toBeCloseTo(panned.y, 5);
  await page.getByRole('button', { name: 'Reset view' }).click();
  await expect.poll(async () => (await readView()).width).toBeCloseTo(full.width, 5);
  await expect.poll(async () => (await readView()).x).toBeCloseTo(full.x, 5);
  expect((await readView()).y).toBeCloseTo(full.y, 5);
});

test('supports keyboard aim, sliders and placement without pointer input', async ({ page }) => {
  await page.locator('[data-mode=nine]').press('Enter');
  await page.getByRole('button', { name: 'Move cue ball up' }).press('Enter');
  await page.getByRole('button', { name: 'Place cue ball' }).press('Enter');
  await expect(page.locator('#fine-aim')).toHaveText('Fine aim: 0.000°');
  await page.getByRole('button', { name: 'Aim right' }).press('Enter');
  await expect(page.locator('#fine-aim')).toHaveText('Fine aim: +0.025°');
  await page.getByLabel('Side spin').press('ArrowRight');
  await expect(page.getByLabel('Side spin')).toHaveAttribute('aria-valuetext', '1% right');
  await page.getByLabel('Follow / draw').press('ArrowLeft');
  await expect(page.getByLabel('Follow / draw')).toHaveAttribute('aria-valuetext', '1% draw');
  await page.getByRole('button', { name: 'Center', exact: true }).press('Enter');
  await expect(page.getByLabel('Side spin')).toHaveValue('0');
  await page.getByLabel('Power').press('Home');
  await expect(page.locator('#power-value')).toHaveText('3%');
  await page.getByRole('button', { name: 'Take shot' }).press('Enter');
  await expect(page.locator('#stage')).toHaveAttribute('data-phase', 'place', { timeout: 8_000 });
  await expect(page.locator('#status')).toContainText('Ball-in-hand for Player 2');
});

test('adjusts aim line length and previews the object ball independently', async ({ page }) => {
  const stage = page.locator('#stage');
  const length = page.getByRole('slider', { name: 'Aim line length' });
  const pointer = page.getByRole('checkbox', { name: 'Show collision pointer' });
  await expect(length).toHaveValue('55');
  await expect(pointer).not.toBeChecked();
  await page.evaluate(async () => {
    const url = '/src/render/table-scene.ts';
    const { TableScene }: typeof import('../../src/render/table-scene') = await import(url);
    const render = TableScene.prototype.render;
    TableScene.prototype.render = function (...args) {
      render.apply(this, args);
      const { guide, collisionArrow } = this as unknown as {
        guide: { visible: boolean; geometry: import('three').BufferGeometry };
        collisionArrow: { visible: boolean; rotation: { z: number }; children: { position: { x: number } }[] };
      };
      const data = document.querySelector<HTMLElement>('#stage')!.dataset;
      data.line = 'hidden';
      data.bank = 'false';
      if (guide.visible) {
        const position = guide.geometry.getAttribute('position');
        let total = 0, left = false, right = false;
        for (let j = 0; j < guide.geometry.drawRange.count; j += 6) {
          const dx = (position.getX(j + 2) + position.getX(j + 5) - position.getX(j) - position.getX(j + 1)) / 2;
          const dy = (position.getY(j + 2) + position.getY(j + 5) - position.getY(j) - position.getY(j + 1)) / 2;
          total += Math.hypot(dx, dy);
          left ||= dx < -.000001;
          right ||= dx > .000001;
        }
        data.line = total.toFixed(2);
        data.bank = String(left && right);
        const end = guide.geometry.drawRange.count - 1;
        data.endY = ((position.getY(end) + position.getY(end - 3)) / 2).toFixed(2);
      }
      data.pointer = collisionArrow.visible ? collisionArrow.rotation.z.toFixed(3) : 'hidden';
      data.arrow = collisionArrow.visible ? collisionArrow.children[1].position.x.toFixed(2) : 'hidden';
    };
  });
  await length.press('Home');
  await expect(length).toHaveAttribute('aria-valuetext', '10 centimeters');
  await expect(stage).toHaveAttribute('data-line', '0.10');
  await length.press('End');
  await expect(stage).toHaveAttribute('data-line', '1.30'); // stops at the rack
  await expect(stage).toHaveAttribute('data-pointer', 'hidden');
  await pointer.press('Space');
  await expect(stage).toHaveAttribute('data-pointer', '0.000');
  // The 3.00 m setting is carried through: the 1.30 m cue path plus the pointer.
  await expect(stage).toHaveAttribute('data-arrow', /^1\.7/);
  await page.getByRole('checkbox', { name: 'Show aim guide' }).uncheck();
  await expect(stage).toHaveAttribute('data-line', 'hidden');
  await expect(length).toBeDisabled();
  await page.getByLabel('Side spin').press('End');
  await expect(stage).toHaveAttribute('data-pointer', /^0\.0[1-9]/);
  await page.getByLabel('Power').press('Home');
  await expect(stage).toHaveAttribute('data-pointer', 'hidden');
  await page.getByRole('checkbox', { name: 'Show aim guide' }).check();
  await expect(stage).toHaveAttribute('data-line', 'hidden'); // minimum power stops inside the cue-ball marker
  await page.getByLabel('Power').press('End');
  await page.getByRole('button', { name: 'Center', exact: true }).click();
  const canvas = stage.locator('canvas');
  const table = (await canvas.boundingBox())!;
  await canvas.click({ position: { x: table.width * .12, y: table.height * .5 } });
  await expect(stage).toHaveAttribute('data-bank', 'true');
  const centerEnd = await stage.getAttribute('data-end-y');
  await page.getByLabel('Side spin').press('End');
  await expect(stage).toHaveAttribute('data-bank', 'true');
  await expect(stage).not.toHaveAttribute('data-end-y', centerEnd!);
  await length.press('Home');
  await expect(stage).toHaveAttribute('data-line', '0.10');
  await expect(stage).toHaveAttribute('data-bank', 'false');
  await length.press('End');
  await page.reload();
  await expect(length).toHaveValue('300');
  await expect(pointer).toBeChecked();
});

test('maps a resized table and supports tap or click on the strike face', async ({ page }, info) => {
  const touch = info.project.name.startsWith('touch');
  await page.setViewportSize({ width: touch ? 375 : 990, height: 850 });
  const face = page.locator('#face');
  const box = await face.boundingBox();
  if (!box) throw new Error('No strike control');
  await face.scrollIntoViewIfNeeded();
  const actual = (await face.boundingBox())!;
  const point = { x: actual.x + actual.width * .70, y: actual.y + actual.height * .32 };
  if (touch) await page.touchscreen.tap(point.x, point.y); else await page.mouse.click(point.x, point.y);
  expect(Number(await page.getByLabel('Side spin').inputValue())).toBeGreaterThan(30);
  expect(Number(await page.getByLabel('Follow / draw').inputValue())).toBeGreaterThan(30);
  if (!touch) {
    const start = await page.getByLabel('Side spin').inputValue();
    await page.mouse.move(actual.x + actual.width * .3, actual.y + actual.height * .6); await page.mouse.down();
    await face.evaluate(node => node.dispatchEvent(new PointerEvent('pointercancel', { pointerId: 1 })));
    await page.mouse.up();
    await expect(page.getByLabel('Side spin')).toHaveValue(start);
  }
  await page.locator('[data-mode=eight]').click();
  const canvas = page.locator('#stage canvas');
  await canvas.scrollIntoViewIfNeeded();
  const table = (await canvas.boundingBox())!;
  const tap = async (fraction: number) => {
    const x = table.x + table.width * fraction, y = table.y + table.height * .48;
    if (touch) await page.touchscreen.tap(x,y); else await page.mouse.click(x,y);
  };
  await tap(.58); await expect(page.getByRole('button', { name: 'Place cue ball' })).toBeDisabled();
  await tap(.22); await expect(page.getByRole('button', { name: 'Place cue ball' })).toBeEnabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
