---
name: html-explainer-video
description: 記事・LP(HTML)・docx・テキストなどの内容を、手書きCanvasの「解説動画(MP4)」に変換する。__seek(t)の決定論的タイムライン＋headless Chrome＋ffmpegで、シーン構成・カード・数字・比較・たとえ話などを自由レイアウトで作る。縦9:16/横16:9の両対応。任意でGemini TTSナレーション＋Lyria BGMをsns-title-videoの音声pipelineで合成できる。「解説動画にして」「この記事/LP/資料を動画に」「縦型/横型の動画を作って」「ナレーションを入れて」等でトリガー。
---

# HTML 解説動画ジェネレーター

テキスト・記事・LP・docx を渡されたら、**情報を整理した「解説動画」**に変換する。
`sns-title-video`（短いSNSタイトル動画の config 駆動エンジン）とは別物で、こちらは
**シーンを手書き Canvas で自由レイアウト**する。表・グリッド・N段フロー・たとえ話・
2カラム比較・大きな数字など、**長め(39〜70秒)の解説**に向く。縦横どちらも作れる。

最重要の品質基準は **①見やすさ（見切れ・はみ出し・重なりゼロ）②情報を追える間（ホールド）
③強いインパクト（主役のglow・具体数字・たとえ話）**。すべての判断をこの3点に従わせる。

## 前提（必須ツール）
- Node.js + `puppeteer-core` + ローカル Chrome（`CHROME_PATH` で上書き可）。
  puppeteer-core が無ければ `export NODE_PATH=~/Desktop/CC/opus48-video/node_modules`。
- `ffmpeg` / `ffprobe`。
- 音声を入れる場合のみ：`GEMINI_API_KEY`（`~/.config/hassin/.env`）＋
  Python3 + numpy + scipy。詳細は `references/audio.md`。

## ワークフロー
1. **入力を理解 → 要点抽出 → 骨子化**（`references/content-extraction.md`）。
   docx は XML 抽出、LP は serve してブラウザレンダリング、記事はたとえ話・数字・固有名詞を優先。
2. **作業フォルダを用意しエンジンをコピー**：
   ```bash
   WORK=~/Desktop/CC/<topic>-video; mkdir -p "$WORK"; cd "$WORK"
   cp ~/.claude/skills/html-explainer-video/assets/{engine.html,render.js} .
   export NODE_PATH=~/Desktop/CC/opus48-video/node_modules   # puppeteer-core
   ```
3. **向きを決める**（縦9:16 = SNS/Shorts、横16:9 = YouTube/サイト/説明会）。
   `engine.html` の `W,H` を設定。両方欲しい場合は file を2本に分け、向き別レイアウトで書く。
4. **`engine.html` の VIDEO CONFIG を書く**（= 動画の中身）。`C`(パレット)・`SCENES`(時刻)・
   各 `drawXxx` シーン関数・`DRAWERS` を編集する。**ENGINE ブロックは絶対に触らない**。
   → **書く前に必ず `references/design-rules.md` を読む**（文字幅予算・ホールド・絵文字禁止・向き別構図）。
5. **サンプルで検証**：
   ```bash
   node render.js engine.html --samples 3 11 20 30 ...   # 各シーンの代表時刻
   ```
   samples/*.png を目視し、**見切れ・はみ出し・重なり・行末1字孤立**が無いことを確認。
6. **本書き出し**（無音版）：
   ```bash
   node render.js engine.html "<topic>_縦型_$(date +%Y%m%d).mp4"   # frames→ffmpeg→mp4 + meta.json
   ```
   1080×1920(or 1920×1080) / 30fps / CRF17 / yuv420p / +faststart。`meta.json` も自動出力。
7. **（任意）ナレーション＋BGM**：`references/audio.md` の手順で `narration.json`/`bgm.json` を書き、
   `sns-title-video` の `gen-voice.mjs`/`gen-bgm-lyria.mjs`/`mix.py` を呼んで合成・mux。
   山場シーンの `type` を `reveal` にしておくと BGM ドロップが合う。
   **BGMは絶対にボーカル無し＆無音ブレイク無しの「1本通し」**：prompt に no vocals / no intro ramp /
   do NOT fade out / seamless loop を明示し、生成直後とmix後に無音谷(<-30dB)を検査して谷があれば作り直す
   （詳細は `references/audio.md`）。
8. **検証して納品**（ファイル名末尾 `_YYYYMMDD`／音声入りは試聴を依頼）。

## エンジンの構造（`assets/engine.html`）
- 3レイヤー：`bg`(背景) / `sc`(シーン) / `fx`(scanline・vignette・fade)。
- `window.__seek(t)`：全要素を時刻 t の純関数で描く決定論的タイムライン。
- `SCENES = {key:{s,e,type}}`：開始/終了秒と type。順に**横スライドで遷移**（クリップ済み `ox` を各 draw に渡す）。
- ヘルパ：`rr`(角丸) `ctxText` `fnt` `glow/glowOff` `line` `icon`(Canvasアイコン) `sectionHead` `drawBG`。
- `render.js` が `window.__W/__H/__DUR/__FPS/__SCENES` を読み、frames 撮影→ffmpeg→`meta.json` を書く。

## 設計の鉄則（詳細は references/design-rules.md。要点）
1. **文字幅予算**：各テキストに「`フォントpx × 文字数 ≤ 収容幅`」をコメントで明記
   （日本語≈1.0× / 英数bold≈0.55×）。可変長（数字＋単位）は `measureText` で**自動縮小**（drawStats 参照）。
2. **ホールド**：各シーンの最終要素出現 + **2〜3秒** を `SCENES.e` に確保（読めない切替を防ぐ）。
3. **絵文字禁止**：`icon()` の Canvas 描画 or Unicode（✓ × ●）。
4. **向き別構図**：縦=1メッセージ/縦積み・大きい文字、横=左右分業/グリッド。色替えだけにしない。
5. **エンジン不可侵**：VIDEO CONFIG だけ編集。`__seek` ループ・トランジションは触らない。
6. **主役にだけ glow**。**配色は内容のイメージに合わせて毎回選ぶ**（既定の暖色に固定しない／背景 `bg0/bg/bg2`・`glow` も `accent` と連動で替える。対応表は design-rules.md「6. 配色」）。ファイル名末尾 `_YYYYMMDD`。

## よくある依頼と対応
- 「サイズを縦/横に」→ `W,H` 変更＋各 draw を向き別レイアウトに書き直し（横は左右2カラム）。
- 「情報が追いきれない」→ ホールド不足。最終要素出現後 2〜3秒を確保し尺を伸ばす。
- 「文字がはみ出す/重なる」→ 文字幅予算の再計算 or 自動縮小 or 言い換えで短縮。
- 「絵文字を使わないで」→ Canvas アイコン / Unicode 記号に置換。
- 「ナレーションとBGMを入れて」→ `references/audio.md`（sns-title-video の音声pipeline）。
- 「○○の解説」等の**特定文言を消して**→ 該当テキストを削除し中立的な副題に差し替え。載せたくない
  ブランド/個人名は事前にユーザーへ確認。

## トラブルシューティング
- フォントは macOS 標準 Hiragino を使用（headless でも確実）。別フォントは避ける。
- `puppeteer-core` 未解決 → `NODE_PATH` を既存 node_modules に向ける。
- BGM が動画尺より短い → `ffmpeg atempo`（0.96前後）で軽く伸ばす（`references/audio.md`）。
- 大きい入力 HTML（画像 base64 込み）で `Read` が拒否 → serve してブラウザ抽出 or grep で必要箇所のみ。
- 詳細：`references/{design-rules, content-extraction, audio}.md`。
