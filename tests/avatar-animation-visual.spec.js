import { test, expect } from '@playwright/test';

const FIXTURE_URL = 'https://raw.githubusercontent.com/google-ai-edge/mediapipe-samples-web/main/public/face_model.png';

async function uploadFixture(page) {
  const response = await fetch(FIXTURE_URL);
  expect(response.ok).toBeTruthy();
  await page.locator('input[type=file]').setInputFiles({
    name: 'mediapipe-face-model.png',
    mimeType: 'image/png',
    buffer: Buffer.from(await response.arrayBuffer())
  });
  const canvas = page.getByTestId('portrait-renderer').locator('canvas');
  await expect(canvas).toBeVisible({ timeout: 90000 });
  await expect(page.getByTestId('renderer-error')).toHaveCount(0);
  await expect.poll(() => canvas.evaluate(el => el.closest('[data-rendered="true"]') !== null)).toBe(true);
  return canvas;
}

async function sampleCanvas(canvas) {
  return canvas.evaluate(el => {
    const gl = el.getContext('webgl2') || el.getContext('webgl');
    if (!gl) throw new Error('WebGL context unavailable');
    const w = el.width, h = el.height;
    const pixels = [];
    // Dense face-region samples and a separate outer-frame sample set.
    for (let y = .18; y <= .78; y += .035) {
      for (let x = .28; x <= .72; x += .035) {
        const p = new Uint8Array(4);
        gl.readPixels(Math.floor(w*x), Math.floor(h*(1-y)), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, p);
        pixels.push(...p);
      }
    }
    const outer = [];
    for (let y = .08; y <= .92; y += .08) {
      for (const x of [.06, .12, .88, .94]) {
        const p = new Uint8Array(4);
        gl.readPixels(Math.floor(w*x), Math.floor(h*(1-y)), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, p);
        outer.push(...p);
      }
    }
    return { face: pixels, outer };
  });
}

function changedPixels(a, b, threshold = 12) {
  let changed = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i += 4) {
    const delta = Math.abs(a[i]-b[i]) + Math.abs(a[i+1]-b[i+1]) + Math.abs(a[i+2]-b[i+2]);
    if (delta > threshold) changed++;
  }
  return changed;
}

async function setRange(locator, value) {
  await locator.evaluate((el, next) => {
    el.value = String(next);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }, value);
}

async function expectFaceChanged(canvas, before, minimum = 3) {
  await expect.poll(async () => {
    const after = await sampleCanvas(canvas);
    return changedPixels(before.face, after.face);
  }, { timeout: 5000, intervals: [150, 250, 400] }).toBeGreaterThanOrEqual(minimum);
}

test('creative avatar controls change rendered face pixels while the outer portrait remains stationary', async ({ page }) => {
  test.setTimeout(120000);
  await page.goto('/');
  const canvas = await uploadFixture(page);
  await page.getByRole('button', { name: /original background/i }).click();
  await page.waitForTimeout(500);
  const neutral = await sampleCanvas(canvas);

  await setRange(page.getByLabel('Smile amount'), 100);
  await expectFaceChanged(canvas, neutral);
  await page.waitForTimeout(500);
  const smiling = await sampleCanvas(canvas);
  expect(changedPixels(neutral.outer, smiling.outer, 8)).toBe(0);

  await page.locator('button[title="Reset expressions"]').click();
  await expect.poll(async () => {
    const reset = await sampleCanvas(canvas);
    return changedPixels(neutral.face, reset.face);
  }, { timeout: 5000 }).toBeLessThan(8);

  await setRange(page.getByLabel('Blink amount'), 100);
  await expectFaceChanged(canvas, neutral);
  await page.getByRole('button', { name: /turn left/i }).click();
  await expectFaceChanged(canvas, neutral);
  const left = await sampleCanvas(canvas);
  expect(changedPixels(neutral.outer, left.outer, 8)).toBe(0);

  await page.getByRole('button', { name: /turn right/i }).click();
  await expectFaceChanged(canvas, left);
  await page.getByRole('button', { name: /center/i }).click();

  const beforeAuto = await sampleCanvas(canvas);
  await page.getByRole('button', { name: /auto motion/i }).click();
  await page.waitForTimeout(1800);
  await expectFaceChanged(canvas, beforeAuto);
  await page.getByRole('button', { name: /stop auto/i }).click();
  await page.getByRole('button', { name: 'Reset expressions' }).click();
  await expect(page.getByText('SYNTHETIC PREVIEW', { exact: true })).toBeVisible();
});

test('mouse drag inspects only the experimental 3D view; animation controls remain separate', async ({ page }) => {
  test.setTimeout(120000);
  await page.goto('/');
  await uploadFixture(page);
  await page.getByRole('button', { name: 'Experimental 3D Face' }).click();
  const canvas = page.getByTestId('experimental-3d-head').locator('canvas');
  await expect(canvas).toBeVisible();
  const box = await canvas.boundingBox();
  await page.mouse.move(box.x + box.width * .7, box.y + box.height * .5);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * .3, box.y + box.height * .5, { steps: 8 });
  await page.mouse.up();
  await expect(page.getByLabel('Smile amount')).toBeDisabled();
  await expect(page.getByLabel('Blink amount')).toBeDisabled();
  await expect(page.getByText('SYNTHETIC PREVIEW', { exact: true })).toBeVisible();
});

test('touch pointer gestures do not trigger portrait expression controls', async ({ page }) => {
  test.setTimeout(120000);
  await page.goto('/');
  await uploadFixture(page);
  const canvas = page.getByTestId('portrait-renderer').locator('canvas');
  const before = await sampleCanvas(canvas);
  const box = await canvas.boundingBox();
  // Playwright dispatches untrusted pointer events; stub capture APIs so this
  // test exercises app event routing without pretending to be hardware input.
  await canvas.evaluate(el => {
    el.setPointerCapture = () => {};
    el.releasePointerCapture = () => {};
  });
  await canvas.dispatchEvent('pointerdown', {
    pointerId: 7, pointerType: 'touch', isPrimary: true,
    clientX: box.x + box.width * .5, clientY: box.y + box.height * .5,
    button: 0, buttons: 1
  });
  await canvas.dispatchEvent('pointermove', {
    pointerId: 7, pointerType: 'touch', isPrimary: true,
    clientX: box.x + box.width * .8, clientY: box.y + box.height * .5,
    button: 0, buttons: 1
  });
  await canvas.dispatchEvent('pointerup', {
    pointerId: 7, pointerType: 'touch', isPrimary: true,
    clientX: box.x + box.width * .8, clientY: box.y + box.height * .5,
    button: 0, buttons: 0
  });
  await page.waitForTimeout(400);
  const after = await sampleCanvas(canvas);
  expect(changedPixels(before.face, after.face, 8)).toBe(0);
  await expect(page.getByLabel('Smile amount')).toBeEnabled();
  await expect(page.getByLabel('Blink amount')).toBeEnabled();
});
