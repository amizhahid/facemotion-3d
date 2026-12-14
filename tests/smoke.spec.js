import { test, expect } from '@playwright/test';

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
