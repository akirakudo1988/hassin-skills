/* html-explainer-video — frame-accurate Canvas capture → MP4
 *
 * Usage:
 *   node render.js engine.html --samples 3 12 22 35      # write samples/*.png at given seconds (verify)
 *   node render.js engine.html out.mp4                   # full render → frames/ → ffmpeg → out.mp4 + meta.json
 *
 * The page must expose:  window.__W, window.__H, window.__DUR, window.__FPS, window.__seek(t)
 * Optional:              window.__SCENES = [{type,in}, ...]   (written to meta.json for the audio pipeline)
 *
 * Chrome path: set CHROME_PATH to override. puppeteer-core must be resolvable
 * (e.g. export NODE_PATH=~/Desktop/CC/opus48-video/node_modules).
 */
const puppeteer = require('puppeteer-core');
const path = require('path');
const fs = require('fs');
const { execFileSync } = require('child_process');

const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const htmlArg = process.argv[2];
if (!htmlArg) { console.error('usage: node render.js <engine.html> [--samples t...] | [out.mp4]'); process.exit(1); }
const HTML = path.resolve(htmlArg);
const rest = process.argv.slice(3);
const sampleMode = rest[0] === '--samples';
const sampleTimes = sampleMode ? rest.slice(1).map(Number) : [];
const outMp4 = sampleMode ? null : (rest[0] || 'out.mp4');
const DIR = process.cwd();

(async () => {
  const browser = await puppeteer.launch({
    executablePath: CHROME, headless: 'new',
    args: ['--no-sandbox', '--force-color-profile=srgb', '--hide-scrollbars', '--disable-gpu-vsync'],
  });
  const page = await browser.newPage();
  const meta0 = { W: 1080, H: 1920 };
  await page.goto('file://' + HTML, { waitUntil: 'networkidle0' });
  const dims = await page.evaluate(() => ({ W: window.__W || 1080, H: window.__H || 1920 }));
  await page.setViewport({ width: dims.W, height: dims.H, deviceScaleFactor: 1 });
  await page.goto('file://' + HTML, { waitUntil: 'networkidle0' });
  await page.evaluate(() => window.__stop && window.__stop());
  await page.evaluate(async () => { if (document.fonts && document.fonts.ready) await document.fonts.ready; });
  const m = await page.evaluate(() => ({ DUR: window.__DUR, FPS: window.__FPS, SCENES: window.__SCENES || [] }));

  if (sampleMode) {
    const sdir = path.join(DIR, 'samples');
    fs.mkdirSync(sdir, { recursive: true });
    for (const t of sampleTimes) {
      await page.evaluate(tt => window.__seek(tt), t);
      await new Promise(r => setTimeout(r, 80));
      const fp = path.join(sdir, `t_${t}.png`);
      await page.screenshot({ path: fp });
      console.log('sample', fp);
    }
    await browser.close();
    return;
  }

  const OUT = path.join(DIR, 'frames');
  fs.mkdirSync(OUT, { recursive: true });
  for (const f of fs.readdirSync(OUT)) if (f.endsWith('.png')) fs.unlinkSync(path.join(OUT, f));
  const total = Math.round(m.DUR * m.FPS), t0 = Date.now();
  for (let i = 0; i < total; i++) {
    await page.evaluate(tt => window.__seek(tt), i / m.FPS);
    await page.screenshot({ path: path.join(OUT, String(i).padStart(5, '0') + '.png'), optimizeForSpeed: true });
    if (i % 60 === 0) {
      const pct = ((i / total) * 100).toFixed(0);
      const eta = ((Date.now() - t0) / (i + 1) * (total - i) / 1000).toFixed(0);
      console.log(`frame ${i}/${total} (${pct}%) eta ${eta}s`);
    }
  }
  console.log(`captured ${total} frames in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  await browser.close();

  // meta.json for the audio pipeline (sns-title-video gen-voice/gen-bgm/mix)
  fs.writeFileSync(path.join(DIR, 'meta.json'),
    JSON.stringify({ dur: m.DUR, fps: m.FPS, scenes: m.SCENES }, null, 2));

  // encode
  execFileSync('ffmpeg', ['-y', '-framerate', String(m.FPS), '-i', path.join(OUT, '%05d.png'),
    '-c:v', 'libx264', '-crf', '17', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', outMp4],
    { stdio: 'inherit' });
  console.log(`✅ ${outMp4}  (${dims.W}x${dims.H} ${m.FPS}fps ${m.DUR}s) + meta.json`);
})();
