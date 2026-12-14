import { test, expect } from '@playwright/test';

const FIXTURE_URL = 'https://raw.githubusercontent.com/google-ai-edge/mediapipe-samples-web/main/public/face_model.png';

async function assertRenderedPhotograph(canvas) {
  await expect.poll(() => canvas.evaluate(el => el.closest('[data-rendered="true"]') !== null), { timeout: 30000 }).toBe(true);
  const stats=await canvas.evaluate(el=>{
    const gl=el.getContext('webgl2')||el.getContext('webgl');
    if(!gl)return {samples:0,unique:0,nonDark:0,nonWhite:0};
    const w=el.width,h=el.height,p=new Uint8Array(4),colors=new Set();let nonDark=0,nonWhite=0,samples=0;
    for(let y=.18;y<.86;y+=.09)for(let x=.18;x<.82;x+=.09){
      gl.readPixels(Math.floor(w*x),Math.floor(h*y),1,1,gl.RGBA,gl.UNSIGNED_BYTE,p);
      const key=[Math.round(p[0]/16),Math.round(p[1]/16),Math.round(p[2]/16)].join(':');colors.add(key);
      if(p[0]+p[1]+p[2]>45)nonDark++;
      if(p[0]+p[1]+p[2]<735)nonWhite++;
      samples++;
    }
    return {samples,unique:colors.size,nonDark,nonWhite};
  });
  expect(stats.samples).toBeGreaterThan(20);
  expect(stats.unique).toBeGreaterThan(5);
  expect(stats.nonDark).toBeGreaterThan(10);
  expect(stats.nonWhite).toBeGreaterThan(10);
}
async function uploadLicensedFixture(page) {
  const response = await fetch(FIXTURE_URL);
  if (!response.ok) throw new Error(`Could not download Apache-2.0 MediaPipe sample portrait: ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  await page.locator('input[type=file]').setInputFiles({name:'mediapipe-face-model.png',mimeType:'image/png',buffer:bytes});
  const canvas=page.getByTestId('portrait-renderer').locator('canvas');
  await expect(canvas).toBeVisible({timeout:90000});
  await expect(page.getByTestId('renderer-error')).toHaveCount(0);
  await assertRenderedPhotograph(canvas);
}
test('homepage renders and exposes a commit build identifier', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /bring your face to life/i })).toBeVisible();
  await expect(page.getByText(/Build [a-f0-9]{7,12}|Build local-dev/i)).toBeVisible();
  await expect(page.getByRole('button', { name: /original background/i })).toBeVisible();
  await expect(page.getByRole('button', { name: /white/i })).toBeVisible();
  await expect(page.getByRole('button', { name: /blue/i })).toBeVisible();
});

test('background controls switch selected state without uploading a portrait', async ({ page }) => {
  await page.goto('/');
  const white = page.getByRole('button', { name: /white/i });
  const blue = page.getByRole('button', { name: /blue/i });
  const original=page.getByRole('button',{name:/original background/i});
  await expect(original).toHaveAttribute('aria-pressed','true');
  await blue.click();
  await expect(blue).toHaveAttribute('aria-pressed','true');
  await original.click();
  await expect(original).toHaveAttribute('aria-pressed','true');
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
  await page.getByRole('button', { name: /original background/i }).click();
  await expect(page.getByRole('button', { name: /original background/i })).toHaveAttribute('aria-pressed', 'true');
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

test('experimental 3D face mode creates an orbitable WebGL surface and wireframe', async ({ page }) => {
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.goto('/');
  await uploadLicensedFixture(page);
  await page.getByRole('button', { name: 'Experimental Mesh Inspection' }).click();
  const surface = page.getByTestId('experimental-3d-head');
  const canvas = surface.locator('canvas');
  await expect(canvas).toBeVisible({ timeout: 30000 });
  await assertRenderedPhotograph(canvas);
  await expect(surface.getByText(/468-LANDMARK FACE SURFACE/i)).toBeVisible();
  await page.screenshot({ path: 'test-results/face-3d-front.png' });
  const box = await canvas.boundingBox();
  await page.mouse.move(box.x + box.width * .72, box.y + box.height * .5);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * .30, box.y + box.height * .5, { steps: 8 });
  await page.mouse.up();
  await page.screenshot({ path: 'test-results/face-3d-left.png' });
  await page.mouse.move(box.x + box.width * .30, box.y + box.height * .5);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * .72, box.y + box.height * .5, { steps: 8 });
  await page.mouse.up();
  await page.screenshot({ path: 'test-results/face-3d-right.png' });
  await page.getByRole('button', { name: 'Wireframe' }).click();
  await expect(page.getByRole('button', { name: 'Wireframe' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('renderer-error')).toHaveCount(0);
  expect(pageErrors).toEqual([]);
});
