import { test, expect } from '@playwright/test';

// Same upstream test fixture and provenance as tests/smoke.spec.js.
// Never use a user's uploaded portrait as a repository fixture.
const FIXTURE_URL = 'https://raw.githubusercontent.com/google-ai-edge/mediapipe-samples-web/main/public/face_model.png';

async function readNeutralComparison(canvas, fixtureBase64) {
  return canvas.evaluate(async (el, base64) => {
    const gl = el.getContext('webgl2') || el.getContext('webgl');
    if (!gl || gl.isContextLost() || !el.width || !el.height) return null;
    // The upload handler clears the file input; decode the same fixture bytes locally.
    const blob = await (await fetch('data:image/png;base64,' + base64)).blob();
    const bitmap = await createImageBitmap(blob);
    try {
      const source = document.createElement('canvas');
      source.width = bitmap.width;
      source.height = bitmap.height;
      const ctx = source.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(bitmap, 0, 0);
      // FaceStudio fits the full image into an orthographic viewport with 8% padding.
      // Use the actual canvas drawing-buffer dimensions, not CSS dimensions.
      const scale = Math.min(el.width / bitmap.width, el.height / bitmap.height) / 1.08;
      const fw = bitmap.width * scale, fh = bitmap.height * scale;
      const left = (el.width - fw) / 2, top = (el.height - fh) / 2;
      const pixel = new Uint8Array(4), bins = new Set(), expectedBins = new Set();
      let count = 0, close = 0, errorSum = 0;
      // Compare a central image region against the uploaded source, rather than
      // counting arbitrary background colors or merely checking canvas dimensions.
      for (let v = .20; v <= .72; v += .055) {
        for (let u = .25; u <= .75; u += .055) {
          const ref = ctx.getImageData(Math.floor(u * bitmap.width), Math.floor(v * bitmap.height), 1, 1).data;
          if (ref[3] < 245) continue;
          const x = Math.floor(left + u * fw), y = el.height - 1 - Math.floor(top + v * fh);
          gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
          const error = (Math.abs(ref[0] - pixel[0]) + Math.abs(ref[1] - pixel[1]) + Math.abs(ref[2] - pixel[2])) / 3;
          if (error <= 35 && pixel[3] >= 245) close++;
          errorSum += error; count++;
          bins.add([pixel[0], pixel[1], pixel[2]].map(x => x >> 4).join(':'));
          expectedBins.add([ref[0], ref[1], ref[2]].map(x => x >> 4).join(':'));
        }
      }
      return { count, closeFraction: count ? close / count : 0, meanError: count ? errorSum / count : 255, colors: bins.size, sourceColors: expectedBins.size };
    } finally { bitmap.close(); }
  }, fixtureBase64);
}

async function assertOriginalPortrait(canvas, fixtureBase64) {
  await expect(canvas).toBeVisible({ timeout: 90000 });
  await expect.poll(async () => {
    const s = await readNeutralComparison(canvas, fixtureBase64);
    return !!s && s.count >= 30 && s.sourceColors > 8 && s.colors > 8 && s.closeFraction >= .80 && s.meanError <= 30;
  }, { timeout: 40000, message: 'Neutral canvas must reproduce the central source-photo pixels, not a blank/background-only frame' }).toBe(true);
}

async function assertNonblank(canvas) {
  await expect(canvas).toBeVisible({ timeout: 30000 });
  await expect.poll(() => canvas.evaluate(el => {
    const gl = el.getContext('webgl2') || el.getContext('webgl');
    if (!gl || gl.isContextLost()) return 0;
    const pixel = new Uint8Array(4), bins = new Set();
    for (let y = .22; y <= .78; y += .07) for (let x = .22; x <= .78; x += .07) {
      gl.readPixels(Math.floor(el.width*x),Math.floor(el.height*y),1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
      if (pixel[3] >= 245) bins.add([pixel[0],pixel[1],pixel[2]].map(n=>n>>4).join(':'));
    }
    return bins.size;
  }), { timeout: 30000 }).toBeGreaterThan(8);
}

test('neutral portrait matches uploaded photo after background and mode switching', async ({ page }, testInfo) => {
  test.setTimeout(180000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  const response = await fetch(FIXTURE_URL);
  expect(response.ok).toBe(true);
  const fixture = Buffer.from(await response.arrayBuffer());
  const fixtureBase64 = fixture.toString('base64');
  await page.locator('input[type=file]').setInputFiles({
    name: 'mediapipe-face-model.png',
    mimeType: 'image/png',
    buffer: fixture
  });
  const portrait = page.getByTestId('portrait-renderer').locator('canvas');
  const original = page.getByRole('button', { name: /original background/i });
  await expect(original).toHaveAttribute('aria-pressed', 'true', { timeout: 90000 });
  await assertOriginalPortrait(portrait, fixtureBase64);
  await testInfo.attach('neutral-source-match', { body: await portrait.screenshot(), contentType: 'image/png' });

  // Wait for the newly mounted canvas, not a stale rendered attribute on its host.
  const beforeBlue = await portrait.elementHandle();
  await page.getByRole('button', { name: /blue/i }).click();
  await expect.poll(() => beforeBlue.evaluate(el => el.isConnected)).toBe(false);
  await beforeBlue.dispose();
  await assertNonblank(portrait);
  await testInfo.attach('blue-background-or-safe-fallback', { body: await portrait.screenshot(), contentType: 'image/png' });
  const beforeOriginal = await portrait.elementHandle();
  await original.click();
  await expect.poll(() => beforeOriginal.evaluate(el => el.isConnected)).toBe(false);
  await beforeOriginal.dispose();
  await assertOriginalPortrait(portrait, fixtureBase64);

  await page.getByRole('button', { name: 'Experimental 3D Face' }).click();
  const head = page.getByTestId('experimental-3d-head').locator('canvas');
  await assertNonblank(head);
  await testInfo.attach('experimental-head-front', { body: await head.screenshot(), contentType: 'image/png' });
  await page.getByRole('button', { name: '2.5D Portrait' }).click();
  await assertOriginalPortrait(portrait, fixtureBase64);
  await testInfo.attach('neutral-after-mode-switch', { body: await portrait.screenshot(), contentType: 'image/png' });
  await expect(page.getByTestId('renderer-error')).toHaveCount(0);
  expect(errors).toEqual([]);
});
