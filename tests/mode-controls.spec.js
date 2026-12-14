import { test, expect } from '@playwright/test';

// Uses the same upstream fixture documented in tests/fixtures/NOTICE.md.
const FIXTURE_URL='https://raw.githubusercontent.com/google-ai-edge/mediapipe-samples-web/main/public/face_model.png';

test('inspection mode clearly exposes only supported controls', async ({page}) => {
  test.setTimeout(120000);
  await page.goto('/');
  const response=await fetch(FIXTURE_URL);
  expect(response.ok).toBe(true);
  await page.locator('input[type=file]').setInputFiles({
    name:'mediapipe-face-model.png',mimeType:'image/png',
    buffer:Buffer.from(await response.arrayBuffer())
  });
  await expect(page.getByRole('button',{name:'Experimental 3D Face'})).toBeVisible({timeout:90000});
  const smile=page.getByLabel('Smile amount');
  const blink=page.getByLabel('Blink amount');
  await expect(smile).toBeEnabled();
  await expect(blink).toBeEnabled();
  await expect(page.getByText('SYNTHETIC PREVIEW',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Experimental 3D Face'}).click();
  await expect(page.getByText(/3D inspection only/)).toBeVisible();
  await expect(smile).toBeDisabled();
  await expect(blink).toBeDisabled();
  await expect(page.getByRole('button',{name:/turn left/i})).toBeDisabled();
  await expect(page.getByRole('button',{name:/turn right/i})).toBeDisabled();
  await expect(page.getByRole('button',{name:/auto motion/i})).toBeDisabled();
  await expect(page.getByRole('button',{name:/original background/i})).toBeDisabled();
  await expect(page.getByRole('button',{name:/center view/i})).toBeEnabled();
  await expect(page.getByText('SYNTHETIC PREVIEW',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:/center view/i}).click();
  await page.getByRole('button',{name:'2.5D Portrait'}).click();
  await expect(smile).toBeEnabled();
  await expect(blink).toBeEnabled();
  await expect(page.getByRole('button',{name:/turn left/i})).toBeEnabled();
  await expect(page.getByRole('button',{name:/original background/i})).toBeEnabled();
});
