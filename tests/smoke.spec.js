import { test, expect } from '@playwright/test';

const FIXTURE_URL = 'https://raw.githubusercontent.com/google-ai-edge/mediapipe-samples-web/main/public/face_model.png';

async function uploadLicensedFixture(page) {
  const response = await fetch(FIXTURE_URL);
  if (!response.ok) throw new Error(`Could not download Apache-2.0 MediaPipe sample portrait: ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  await page.locator('input[type=file]').setInputFiles({
    name: 'mediapipe-face-model.png',
    mimeType: 'image/png',
    buffer: bytes
  });
  await expect(page.getByText('FACE MESH ACTIVE')).toBeVisible({ timeout: 90000 });
  await expect(page.getByTestId('portrait-renderer').locator('canvas')).toBeVisible();
  await expect(page.getByTestId('renderer-error')).toHaveCount(0);
  const canvas = page.getByTestId('portrait-renderer').locator('canvas');
  await expect.poll(async () => canvas.evaluate(el => {
    const gl = el.getContext('webgl2') || el.getContext('webgl');
    if (!gl) return -1;
    const pixel = new Uint8Array(4);
    gl.readPixels(Math.floor(el.width/2), Math.floor(el.height/2), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    return pixel[0] + pixel[1] + pixel[2];
  }), { timeout: 20000 }).toBeGreaterThan(0);
}

test('homepage renders and exposes a commit build identifier', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /bring your face to life/i })).toBeVisible();
  await expect(page.getByText(/Build [a-f0-9]{7,12}|Build local-dev/i)).toBeVisible();
  await expect(page.getByRole('button', { name: /white/i })).toBeVisible();
  await expect(page.getByRole('button', { name: /blue/i })).toBeVisible();
});

test('background controls switch selected state without uploading a portrait', async ({ page }) => {
  await page.goto('/');
  const white = page.getByRole('button', { name: /white/i });
  const blue = page.getByRole('button', { name: /blue/i });
  await expect(white).toHaveAttribute('aria-pressed', 'true');
  await blue.click();
  await expect(blue).toHaveAttribute('aria-pressed', 'true');
  await white.click();
  await expect(white).toHaveAttribute('aria-pressed', 'true');
});

test('licensed test portrait uploads and creates a visible WebGL canvas', async ({ page }) => {
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.goto('/');
  await uploadLicensedFixture(page);
  expect(pageErrors).toEqual([]);
});

test('portrait controls update, background changes and renderer stays alive', async ({ page }) => {
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.goto('/');
  await uploadLicensedFixture(page);

  const smile = page.getByLabel('Smile amount');
  const blink = page.getByLabel('Blink amount');
  await expect(smile).toBeEnabled();
  await smile.fill('100');
  await expect(page.locator('output').filter({ hasText: '100%' }).first()).toBeVisible();
  await blink.fill('100');
  await expect(page.locator('output').filter({ hasText: '100%' }).last()).toBeVisible();

  await page.getByRole('button', { name: /turn left/i }).click();
  await page.screenshot({ path: 'test-results/portrait-left.png' });
  await page.getByRole('button', { name: /turn right/i }).click();
  await page.screenshot({ path: 'test-results/portrait-right.png' });
  await page.getByRole('button', { name: /center/i }).click();
  await page.getByRole('button', { name: /blue/i }).click();
  await expect(page.getByRole('button', { name: /blue/i })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('renderer-error')).toHaveCount(0);
  expect(pageErrors).toEqual([]);
});

test('mobile viewport keeps the upload interface usable without horizontal overflow', async ({ page }) => {
  await page.goto('/');
  const dimensions = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    page: document.documentElement.scrollWidth
  }));
  expect(dimensions.page).toBeLessThanOrEqual(dimensions.viewport + 1);
  await expect(page.getByRole('button', { name: /upload a photo/i })).toBeVisible();
});

test('captures responsive homepage screenshot', async ({ page }, testInfo) => {
  await page.goto('/');
  await page.screenshot({ path: testInfo.outputPath('facemotion-home.png'), fullPage: true });
});
