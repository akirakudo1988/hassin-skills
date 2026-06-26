/* Generic frame-accurate renderer for the SNS title template.
   Renders <input.html> via headless Chrome, then encodes to MP4 with ffmpeg.
   Also writes meta.json (duration, fps, scene boundaries) for audio sync.

   Usage:
     node render.js video.html out.mp4            # full render + encode
     node render.js video.html --frames frames    # frames only (no encode)
     node render.js video.html --samples 2 6 11   # quick PNG checks -> samples/

   Requires: puppeteer-core (npm i puppeteer-core) + a local Chrome.
*/
const puppeteer = require('puppeteer-core');
const path = require('path');
const fs = require('fs');
const { execFileSync } = require('child_process');

const CHROME = process.env.CHROME_PATH ||
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const W = 1080, H = 1920;

function findChrome() {
  const cands = [CHROME,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'];
  for (const c of cands) if (fs.existsSync(c)) return c;
  throw new Error('No Chrome found. Set CHROME_PATH env var.');
}

(async () => {
  const args = process.argv.slice(2);
  if (!args[0]) { console.error('usage: node render.js <input.html> [out.mp4 | --frames dir | --samples t...]'); process.exit(1); }
  const htmlPath = path.resolve(args[0]);
  // optional: --style <name> / --accent <hex> / --layer text|bg (compositing) / --transparent (alpha PNGs)
  const qp = [];
  const si = args.indexOf('--style');
  if (si >= 0) { qp.push('style=' + encodeURIComponent(args[si + 1])); args.splice(si, 2); }
  const ai = args.indexOf('--accent');
  if (ai >= 0) { qp.push('accent=' + encodeURIComponent(args[ai + 1].replace('#', ''))); args.splice(ai, 2); }
  const li = args.indexOf('--layer');
  if (li >= 0) { qp.push('layer=' + encodeURIComponent(args[li + 1])); args.splice(li, 2); }
  const ti = args.indexOf('--transparent');
  const transparent = ti >= 0;
  if (ti >= 0) args.splice(ti, 1);
  const url = 'file://' + htmlPath + (qp.length ? '?' + qp.join('&') : '');
  const dir = path.dirname(htmlPath);

  const browser = await puppeteer.launch({
    executablePath: findChrome(), headless: 'new',
    args: ['--no-sandbox', '--force-color-profile=srgb', '--hide-scrollbars', '--disable-gpu-vsync'],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: W, height: H, deviceScaleFactor: 1 });
  await page.goto(url, { waitUntil: 'networkidle0' });
  await page.evaluate(() => window.__stop && window.__stop());
  await page.evaluate(async () => { if (document.fonts && document.fonts.ready) await document.fonts.ready; });
  const meta = await page.evaluate(() => ({
    DUR: window.__DUR, FPS: window.__FPS,
    scenes: (window.VIDEO.scenes || []).map(s => ({ type: s.type, in: +s._in.toFixed(3), out: +s._out.toFixed(3) })),
  }));
  const FPS = meta.FPS, DUR = meta.DUR;

  // SAMPLE MODE
  if (args[1] === '--samples') {
    const sdir = path.join(dir, 'samples'); fs.mkdirSync(sdir, { recursive: true });
    for (const a of args.slice(2)) {
      await page.evaluate((t) => window.__seek(+t), +a);
      await new Promise(r => setTimeout(r, 60));
      await page.screenshot({ path: path.join(sdir, `t_${a}.png`), omitBackground: transparent });
      console.log('sample', `samples/t_${a}.png`);
    }
    await browser.close(); return;
  }

  // FRAMES
  const framesDir = (args[1] === '--frames' && args[2]) ? path.resolve(args[2]) : path.join(dir, 'frames');
  fs.mkdirSync(framesDir, { recursive: true });
  for (const f of fs.readdirSync(framesDir)) if (f.endsWith('.png')) fs.unlinkSync(path.join(framesDir, f));
  const total = Math.round(DUR * FPS);
  const t0 = Date.now();
  for (let i = 0; i < total; i++) {
    await page.evaluate((t) => window.__seek(t), i / FPS);
    await page.screenshot({ path: path.join(framesDir, String(i).padStart(5, '0') + '.png'), optimizeForSpeed: true, omitBackground: transparent });
    if (i % 60 === 0) console.log(`frame ${i}/${total} (${(i/total*100).toFixed(0)}%)`);
  }
  fs.writeFileSync(path.join(dir, 'meta.json'), JSON.stringify({ dur: DUR, fps: FPS, frames: total, scenes: meta.scenes }, null, 2));
  console.log(`frames done: ${total} in ${((Date.now()-t0)/1000).toFixed(1)}s`);
  await browser.close();

  // ENCODE (if out.mp4 given)
  if (args[1] && args[1] !== '--frames') {
    const out = path.resolve(args[1]);
    console.log('encoding', out);
    execFileSync('ffmpeg', ['-y', '-framerate', String(FPS), '-i', path.join(framesDir, '%05d.png'),
      '-c:v', 'libx264', '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-crf', '17', '-preset', 'slow',
      '-movflags', '+faststart', '-r', String(FPS), out], { stdio: 'inherit' });
    console.log('✅ wrote', out);
  }
})();
