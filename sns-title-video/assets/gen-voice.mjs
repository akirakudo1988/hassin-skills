// Gemini TTS narration generator.
//   Reads ./narration.json -> writes voice/<id>.wav + voice/manifest.json
//   Run: node --env-file=<path-to>/.env gen-voice.mjs
//
// narration.json:
// {
//   "model": "gemini-3.1-flash-tts-preview",   // optional
//   "voice": "Fenrir",                          // Fenrir(hype male) | Zephyr(bright female) | Charon(trust male) | Kore(neutral)
//   "lines": [ { "id":"v1", "start":0.45, "fit":3.1, "text":"その“最強”、もう型落ち？" }, ... ]
// }
//   start = seconds (scene head). fit = target length (sec); mix.py speeds up (atempo) only if longer.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
const KEY = process.env.GEMINI_API_KEY;
if (!KEY) { console.error("❌ GEMINI_API_KEY missing (run with --env-file=<.env>)"); process.exit(1); }
const cfg = JSON.parse(readFileSync("narration.json", "utf8"));
const MODEL = cfg.model || "gemini-3.1-flash-tts-preview";
const VOICE = cfg.voice || "Fenrir";
mkdirSync("voice", { recursive: true });

function pcmToWav(pcm, sr, ch = 1, bits = 16) {
  const ba = (ch * bits) / 8, br = sr * ba, h = Buffer.alloc(44);
  h.write("RIFF", 0); h.writeUInt32LE(36 + pcm.length, 4); h.write("WAVE", 8);
  h.write("fmt ", 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(ch, 22);
  h.writeUInt32LE(sr, 24); h.writeUInt32LE(br, 28); h.writeUInt16LE(ba, 32); h.writeUInt16LE(bits, 34);
  h.write("data", 36); h.writeUInt32LE(pcm.length, 40); return Buffer.concat([h, pcm]);
}
const url = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`;
const manifest = [];
for (const l of cfg.lines) {
  const body = { contents: [{ parts: [{ text: l.text }] }],
    generationConfig: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: l.voice || VOICE } } } } };
  const res = await fetch(url, { method: "POST", headers: { "x-goog-api-key": KEY, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!res.ok) { console.error(`${l.id} ERR ${res.status}: ${(await res.text()).slice(0,300)}`); process.exit(1); }
  const data = await res.json();
  const part = (data?.candidates?.[0]?.content?.parts || []).find(p => p.inlineData?.data);
  if (!part) { console.error(`${l.id} no audio: ${JSON.stringify(data).slice(0,300)}`); process.exit(1); }
  const raw = Buffer.from(part.inlineData.data, "base64");
  const rate = (String(part.inlineData.mimeType).match(/rate=(\d+)/) || [, 24000])[1] | 0;
  writeFileSync(`voice/${l.id}.wav`, pcmToWav(raw, rate, 1, 16));
  const dur = raw.length / 2 / rate;
  manifest.push({ id: l.id, start: l.start, fit: l.fit || dur, dur: +dur.toFixed(2) });
  console.log(`${l.id} start=${l.start} fit=${l.fit} dur=${dur.toFixed(2)}s  "${l.text}"`);
}
writeFileSync("voice/manifest.json", JSON.stringify(manifest, null, 2));
console.log("✅ voice/*.wav + manifest.json  (voice:", VOICE + ")");
