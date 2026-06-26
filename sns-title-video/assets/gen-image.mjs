// Gemini image generator for background visuals (b-roll stills).
//   Reads ./image.json -> writes images/<id>.png
//   Run: node --env-file=<path-to>/.env gen-image.mjs
//
// image.json:
// {
//   "model": "gemini-3-pro-image-preview",   // optional (fallback: gemini-2.5-flash-image)
//   "aspect": "9:16",                          // optional
//   "images": [ { "id":"bg_hook", "prompt":"cinematic vertical photo of ... no text, no words" }, ... ]
// }
// TIP: 背景は「文字を入れない」「暗め・余白多め（中央は静か）」を指示すると上に載るテキストが読みやすい。
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
const KEY = process.env.GEMINI_API_KEY;
if (!KEY) { console.error("❌ GEMINI_API_KEY missing"); process.exit(1); }
const cfg = JSON.parse(readFileSync("image.json", "utf8"));
const MODELS = [cfg.model || "gemini-3-pro-image-preview", "gemini-2.5-flash-image"];
const ASPECT = cfg.aspect || "9:16";
mkdirSync("images", { recursive: true });

async function gen(prompt) {
  for (const model of MODELS) {
    for (const withCfg of [true, false]) {
      const body = { contents: [{ parts: [{ text: prompt }] }],
        generationConfig: withCfg ? { responseModalities: ["IMAGE"], imageConfig: { aspectRatio: ASPECT } }
                                  : { responseModalities: ["IMAGE"] } };
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        { method: "POST", headers: { "x-goog-api-key": KEY, "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (!res.ok) { if (withCfg) continue; console.error(`  ${model} HTTP ${res.status}: ${(await res.text()).slice(0,160)}`); break; }
      const data = await res.json();
      const part = (data?.candidates?.[0]?.content?.parts || []).find(p => p.inlineData?.data);
      if (part) return { model, mime: part.inlineData.mimeType, buf: Buffer.from(part.inlineData.data, "base64") };
      const fr = data?.candidates?.[0]?.finishReason;
      if (fr) console.error(`  ${model} no image (finishReason=${fr})`);
    }
  }
  return null;
}
for (const im of cfg.images) {
  const r = await gen(im.prompt);
  if (!r) { console.error(`❌ ${im.id} failed`); continue; }
  const ext = r.mime.includes("png") ? "png" : (r.mime.includes("jpeg") ? "jpg" : "png");
  const path = `images/${im.id}.${ext}`;
  writeFileSync(path, r.buf);
  console.log(`✅ ${path}  (${(r.buf.length/1024).toFixed(0)}KB, ${r.model})`);
}
