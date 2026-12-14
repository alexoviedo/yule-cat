// Renders exact frames of the game in headless Chrome and saves a PNG.
// The cloud sandbox has no GPU, so this uses SwiftShader (software rendering):
// slow, but it catches shader errors and shows what the frame looks like.
//
// Setup (once per sandbox):   npm i --no-save playwright && npx playwright install chromium
// Optional env: SIZE=844x390 (viewport), TOUCH=1 (mobile emulation, shows touch buttons).
// Run (with `npm run preview` serving on 4173):
//   node scripts/screenshot.mjs "http://localhost:4173/?manual&hud=0&tier=high&webgl" shot.png
//   node scripts/screenshot.mjs "http://localhost:4173/?manual&hud=0&tier=high" shot.png webgpu
//
// WebGPU canvases don't show up in page.screenshot() headless, so the image is
// read straight from the canvas in the same task as the render.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import fs from 'node:fs';

const [, , url, out = 'shot.png', mode = 'webgl', frames = '4'] = process.argv;
const args =
  mode === 'webgpu'
    ? ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-webgpu-adapter=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
    : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args });
const [vw, vh] = (process.env.SIZE || '960x540').split('x').map(Number);
const page = await browser.newPage({ viewport: { width: vw, height: vh }, hasTouch: !!process.env.TOUCH, isMobile: !!process.env.TOUCH });
page.on('console', (m) => { if (!m.text().includes('GL Driver')) console.log(`[${m.type()}] ${m.text()}`); });
page.on('pageerror', (e) => console.log(`[pageerror] ${e.message}`));

await page.goto(url);
await page.waitForFunction(() => window.__yule, null, { timeout: 60000 });
console.log('backend:', await page.evaluate(() => window.__yule.backend));
for (let i = 0; i < Number(frames); i++) await page.evaluate(() => window.__yule.step(1 / 30));

const dataUrl = await page.evaluate(async () => {
  window.__yule.step(1 / 30);
  await new Promise((r) => requestAnimationFrame(r));
  window.__yule.step(1 / 30);
  return document.querySelector('canvas').toDataURL('image/png');
});
if (process.env.UI) {
  // Composite the HTML UI over the canvas frame.
  await page.evaluate((src) => {
    const img = document.createElement('img');
    img.src = src;
    img.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:-1';
    document.body.prepend(img);
    document.getElementById('app').style.visibility = 'hidden';
  }, dataUrl);
  await page.waitForTimeout(100);
  await page.screenshot({ path: out });
} else fs.writeFileSync(out, Buffer.from(dataUrl.split(',')[1], 'base64'));
console.log('saved', out);
await browser.close();
