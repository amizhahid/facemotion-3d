import { test, expect } from '@playwright/test';

const FIXTURE_URL = 'https://raw.githubusercontent.com/google-ai-edge/mediapipe-samples-web/main/public/face_model.png';

async function upload(page) {
  const response = await fetch(FIXTURE_URL);
  expect(response.ok).toBeTruthy();
  await page.goto('/');
  await page.locator('input[type=file]').setInputFiles({
    name: 'mediapipe-face-model.png', mimeType: 'image/png',
    buffer: Buffer.from(await response.arrayBuffer())
  });
  await expect(page.getByRole('button', { name: 'Stylized 3D Avatar' })).toBeVisible({ timeout: 90000 });
  await page.getByRole('button', { name: 'Stylized 3D Avatar' }).click();
  const canvas = page.getByTestId('stylized-avatar').locator('canvas');
  await expect(canvas).toBeVisible();
  return canvas;
}

async function pixels(canvas) {
  return canvas.evaluate(el => {
    const gl = el.getContext('webgl2') || el.getContext('webgl');
    if (!gl) throw new Error('WebGL unavailable');
    const w = el.width, h = el.height;
    const sample = (points) => points.flatMap(([x,y]) => {
      const p = new Uint8Array(4);
      gl.readPixels(Math.floor(w*x), Math.floor(h*(1-y)), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, p);
      return [...p];
    });
    const head = [];
    for (let y=.25; y<=.58; y+=.035) for (let x=.34; x<=.66; x+=.035) head.push([x,y]);
    const torso = [];
    for (let y=.76; y<=.94; y+=.045) for (let x=.36; x<=.64; x+=.04) torso.push([x,y]);
    const background = [[.04,.08],[.96,.08],[.04,.92],[.96,.92]];
    return { head: sample(head), torso: sample(torso), background: sample(background) };
  });
}

function changed(a,b,threshold=18) {
  let n=0;
  for(let i=0;i<Math.min(a.length,b.length);i+=4) {
    const d=Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2]);
    if(d>threshold)n++;
  }
  return n;
}

test('stylized avatar expressions and head rotation change rendered head pixels only', async ({page}) => {
  test.setTimeout(120000);
  const canvas=await upload(page);
  await page.waitForTimeout(700);
  const neutral=await pixels(canvas);
  await page.getByRole('button',{name:/turn left/i}).click();
  await expect.poll(async()=>changed(neutral.head,(await pixels(canvas)).head),{timeout:5000}).toBeGreaterThan(2);
  const turned=await pixels(canvas);
  expect(changed(neutral.torso,turned.torso,8)).toBe(0);
  expect(changed(neutral.background,turned.background,8)).toBe(0);

  await page.getByRole('button',{name:/center/i}).click();
  const centered=await pixels(canvas);
  await page.getByRole('button',{name:/smile/i}).last().click();
  await page.waitForTimeout(500);
  const smiling=await pixels(canvas);
  expect(changed(centered.head,smiling.head,8)).toBeGreaterThan(0);
  expect(changed(centered.torso,smiling.torso,8)).toBe(0);

  await page.getByRole('button',{name:/blink/i}).last().click();
  await page.waitForTimeout(500);
  const blinking=await pixels(canvas);
  expect(changed(smiling.head,blinking.head,8)).toBeGreaterThan(0);
  await page.getByRole('button',{name:/auto motion/i}).click();
  await page.waitForTimeout(900);
  const moving=await pixels(canvas);
  expect(changed(blinking.head,moving.head,8)).toBeGreaterThan(0);
  await expect(page.getByText('SYNTHETIC PREVIEW',{exact:true})).toBeVisible();
});

test('pointer drag rotates the stylized head while body stays fixed', async ({page}) => {
  test.setTimeout(120000);
  const canvas=await upload(page);
  await page.waitForTimeout(500);
  const before=await pixels(canvas);
  const box=await canvas.boundingBox();
  await page.mouse.move(box.x+box.width*.5,box.y+box.height*.42);
  await page.mouse.down();
  await page.mouse.move(box.x+box.width*.78,box.y+box.height*.42,{steps:8});
  await page.mouse.up();
  await page.waitForTimeout(400);
  const after=await pixels(canvas);
  expect(changed(before.head,after.head,8)).toBeGreaterThan(2);
  expect(changed(before.torso,after.torso,8)).toBe(0);
  expect(changed(before.background,after.background,8)).toBe(0);
});
