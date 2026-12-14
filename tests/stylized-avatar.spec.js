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
  await expect(page.getByTestId('stylized-avatar')).toHaveAttribute('data-rendered','true');
  return canvas;
}

async function pixels(canvas) {
  // Capture the composited frame, not an already-cleared WebGL drawing buffer.
  const png = await canvas.screenshot();
  return canvas.evaluate(async (el, base64) => {
    const image = new Image();
    image.src = 'data:image/png;base64,' + base64;
    await image.decode();
    const snapshot = document.createElement('canvas');
    snapshot.width = image.width; snapshot.height = image.height;
    const ctx = snapshot.getContext('2d');
    ctx.drawImage(image,0,0);
    const w = snapshot.width, h = snapshot.height;
    const rgba = ctx.getImageData(0,0,w,h).data;
    const sample = (points) => points.flatMap(([x,y]) => {
      const i = 4 * (Math.floor(w*x) + Math.floor(h*y)*w);
      return Array.from(rgba.subarray(i,i+4));
    });
    const head = [];
    for (let y=.25; y<=.58; y+=.035) for (let x=.34; x<=.66; x+=.035) head.push([x,y]);
    // The avatar mouth projects below the old head grid's y=.58 cutoff.
    // Dense feature-specific regions avoid missing narrow cartoon features.
    const mouth = [], eyes = [];
    for (let y=.59; y<=.74; y+=.006) for(let x=.37; x<=.63; x+=.006) mouth.push([x,y]);
    for (let y=.42; y<=.57; y+=.008) for(let x=.32; x<=.68; x+=.008) eyes.push([x,y]);
    const torso = [];
    for (let y=.76; y<=.94; y+=.045) for (let x=.36; x<=.64; x+=.04) torso.push([x,y]);
    const background = [[.04,.08],[.96,.08],[.04,.92],[.96,.92]];
    return { head: sample(head), mouth: sample(mouth), eyes: sample(eyes), torso: sample(torso), background: sample(background) };
  }, png.toString('base64'));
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
  const colors = new Set(Array.from({length:neutral.head.length/4},(_,i)=>neutral.head.slice(i*4,i*4+3).map(v=>Math.round(v/16)).join(',')));
  expect(colors.size).toBeGreaterThan(4);
  await page.getByRole('button',{name:/turn left/i}).click();
  await expect.poll(async()=>changed(neutral.head,(await pixels(canvas)).head),{timeout:5000}).toBeGreaterThan(2);
  const turned=await pixels(canvas);
  expect(changed(neutral.torso,turned.torso,8)).toBe(0);
  expect(changed(neutral.background,turned.background,8)).toBe(0);

  await page.getByRole('button',{name:/center/i}).click();
  await expect.poll(async()=>changed(neutral.head,(await pixels(canvas)).head,18),{timeout:5000}).toBeLessThanOrEqual(2);
  const centered=await pixels(canvas);
  await page.getByRole('button',{name:/smile/i}).last().click();
  await expect(page.getByLabel('Smile amount')).toHaveValue('85');
  await expect.poll(async()=>changed(centered.mouth,(await pixels(canvas)).mouth,24),{timeout:5000}).toBeGreaterThan(8);
  const smiling=await pixels(canvas);
  expect(changed(centered.torso,smiling.torso,8)).toBe(0);
  expect(changed(centered.background,smiling.background,8)).toBe(0);
  await page.getByRole('button',{name:/neutral/i}).click();
  await expect.poll(async()=>changed(neutral.mouth,(await pixels(canvas)).mouth,24),{timeout:5000}).toBeLessThanOrEqual(2);
  const beforeBlink=await pixels(canvas);
  await page.getByRole('button',{name:/blink/i}).last().click();
  await expect(page.getByLabel('Blink amount')).toHaveValue('100');
  await expect.poll(async()=>changed(beforeBlink.eyes,(await pixels(canvas)).eyes,24),{timeout:5000}).toBeGreaterThan(8);
  const blinking=await pixels(canvas);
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
  await page.getByRole('button',{name:/^↔ Center$/i}).click();
  await expect.poll(async()=>changed(before.head,(await pixels(canvas)).head,18),{timeout:5000}).toBeLessThanOrEqual(2);
});
