// gen-video.mjs — Gemini Omni Flash Preview で b-roll動画を生成（Interactions API・一発完結）
// 使い方（キーはナレ/BGMと同じ .env を読む。このスキルのキー参照は1箇所に統一）:
//   node --env-file=~/.config/hassin/.env gen-video.mjs "プロンプト" out.mp4 [aspect]
//   aspect: 9:16(既定) | 16:9
// veoと違いポーリング不要。1リクエストで status:"completed" ＋ base64動画データが返る（数十秒程度）。
const KEY = process.env.GEMINI_API_KEY;
if (!KEY) { console.error("GEMINI_API_KEY が未設定"); process.exit(1); }
const MODEL = process.env.OMNI_MODEL || "gemini-omni-flash-preview";
const prompt = process.argv[2];
const out    = process.argv[3] || "broll.mp4";
const aspect = process.argv[4] || "9:16";
if (!prompt) { console.error('usage: node gen-video.mjs "<prompt>" <out.mp4> [9:16|16:9]'); process.exit(1); }

const r = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
  method: "POST",
  headers: { "x-goog-api-key": KEY, "Content-Type": "application/json" },
  body: JSON.stringify({
    model: MODEL,
    input: prompt,
    response_format: { type: "video", aspect_ratio: aspect },
  }),
});
const j = await r.json();
if (j.error) { console.error("生成失敗:", JSON.stringify(j.error).slice(0, 800)); process.exit(1); }

const clip = (j.steps || []).flatMap(s => s.content || []).find(c => c.type === "video");
if (!clip) { console.error("動画データなし:", JSON.stringify(j).slice(0, 800)); process.exit(1); }

const fs = await import("fs");
if (clip.data) {
  // base64 delivery（既定）
  fs.writeFileSync(out, Buffer.from(clip.data, "base64"));
} else if (clip.uri) {
  // delivery:"uri" 指定時
  const v = await fetch(clip.uri, { headers: { "x-goog-api-key": KEY } });
  fs.writeFileSync(out, Buffer.from(await v.arrayBuffer()));
} else {
  console.error("動画の取得方法が不明:", JSON.stringify(clip).slice(0, 400)); process.exit(1);
}
console.log("saved", out, fs.statSync(out).size, "bytes");
