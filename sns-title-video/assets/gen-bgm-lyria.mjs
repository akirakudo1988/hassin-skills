// Lyria 3 BGM generator.
//   Reads ./bgm.json -> writes lyria_raw.<ext>
//   Run: node --env-file=<path-to>/.env gen-bgm-lyria.mjs
//
// bgm.json:
// {
//   "model": "lyria-3-pro-preview",   // optional
//   "prompt": "Uplifting premium electro ... Instrumental only, no vocals. Tempo ~122 BPM. ~34s.",
//   "retries": 5                       // optional (default 5)
// }
// GOTCHAS (see references/audio-pipeline.md):
//  - Do NOT set responseFormat/mime_type (400). Use responseModalities ["AUDIO","TEXT"].
//  - Lyria sometimes returns finishReason OTHER with a COPYRIGHT filter and NO audio
//    ("may contain material that resembles existing copyrighted works"). This script then
//    auto-retries with an "original / royalty-free" guard + prompt variations. If it still
//    fails, make the prompt more generic (avoid artist/era/song cues) and rerun.
//  - Lyria ignores requested length and often returns 60-75s; mix.py picks the best 33s window.
import { readFileSync, writeFileSync } from "node:fs";
const KEY = process.env.GEMINI_API_KEY;
if (!KEY) { console.error("❌ GEMINI_API_KEY missing"); process.exit(1); }
const cfg = JSON.parse(readFileSync("bgm.json", "utf8"));
const MODEL = cfg.model || "lyria-3-pro-preview";
if (!cfg.prompt) { console.error("❌ bgm.json needs a 'prompt'"); process.exit(1); }
const RETRIES = cfg.retries || 5;
const GUARD = "100% original, royalty-free instrumental composition. Do NOT imitate, sample or resemble any existing song, recording or artist; avoid any recognizable melody or hook. ";

function pcmToWav(pcm, sr, ch = 2, bits = 16) {
  const ba = (ch * bits) / 8, br = sr * ba, h = Buffer.alloc(44);
  h.write("RIFF", 0); h.writeUInt32LE(36 + pcm.length, 4); h.write("WAVE", 8);
  h.write("fmt ", 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(ch, 22);
  h.writeUInt32LE(sr, 24); h.writeUInt32LE(br, 28); h.writeUInt16LE(ba, 32); h.writeUInt16LE(bits, 34);
  h.write("data", 36); h.writeUInt32LE(pcm.length, 40); return Buffer.concat([h, pcm]);
}
const url = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`;
async function call(prompt) {
  const res = await fetch(url, { method: "POST", headers: { "x-goog-api-key": KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseModalities: ["AUDIO", "TEXT"] } }) });
  if (!res.ok) return { httpErr: `${res.status}: ${(await res.text()).slice(0,300)}` };
  return await res.json();
}

console.log(`🎼 Lyria (${MODEL}) generating...`);
let saved = false;
for (let i = 0; i < RETRIES; i++) {
  // attempt 0 = as written; later attempts add the originality guard + a neutral variation cue
  const prompt = i === 0 ? cfg.prompt
    : GUARD + cfg.prompt + ` (fresh original take, variation ${i}, distinct from any prior work)`;
  const data = await call(prompt);
  if (data.httpErr) { console.error(`attempt ${i+1}/${RETRIES} HTTP ${data.httpErr}`); continue; }
  const cand = data?.candidates?.[0];
  const audio = (cand?.content?.parts || []).find(p => p.inlineData?.data);
  if (audio) {
    const mime = String(audio.inlineData.mimeType || "audio/mpeg").toLowerCase();
    const raw = Buffer.from(audio.inlineData.data, "base64");
    let out = raw, name;
    if (mime.includes("wav")) name = "lyria_raw.wav";
    else if (mime.includes("mpeg") || mime.includes("mp3")) name = "lyria_raw.mp3";
    else if (mime.includes("l16") || mime.includes("pcm") || mime.includes("linear")) {
      const rate = (mime.match(/rate=(\d+)/) || [, 44100])[1] | 0, ch = (mime.match(/channels=(\d+)/) || [, 2])[1] | 0;
      out = pcmToWav(raw, rate, ch, 16); name = "lyria_raw.wav";
    } else name = "lyria_raw.audio";
    writeFileSync(name, out);
    console.log(`✅ ${name}  ${(out.length/1024/1024).toFixed(2)}MB  mime=${mime}  (attempt ${i+1})`);
    saved = true; break;
  }
  const reason = cand?.finishReason || "?", msg = (cand?.finishMessage || "").slice(0, 180);
  console.error(`attempt ${i+1}/${RETRIES}: no audio (finishReason=${reason}). ${msg}`);
}
if (!saved) { console.error("❌ Lyria failed. Make bgm.json prompt more generic (avoid artist/era/song cues) and rerun."); process.exit(1); }
