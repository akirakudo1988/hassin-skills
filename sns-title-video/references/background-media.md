# 背景メディア（b-roll動画 / 静止画）合成

指定シーンの背面に「内容連動のビジュアル」を敷いて“映像作品”化するための手順。前景の文字は別レイヤーで合成する。

> ⚠️ **重要な前提**：これは **“イメージ映像”であって実写・事実ではない**。雰囲気を補強する背景であり、
> 具体的な事実は前景の文字テロップで担保すること。可読性のため背景は必ず暗め＋中央を静かに。

## 0. いつ使う
- もっと上質にしたい時。効くシーン（hook / 数字 / CTA / “理由”のカード等）の背面だけに入れると費用対効果が高い。
- まず **1〜2シーン**から。全シーンに入れるほど生成コスト（時間・クレジット）が増える。
- 向き：抽象・象徴（データセンター、青緑黄の流体、回路、粒子…）は得意。特定実在物・正確な数値表示・実在ロゴは不向き（誤情報・崩れの元）。

## ★ 使い分け方針（既定デフォルト）
- **抽象＝安全・ブランド感**：情報シーン（数字・対象・比較など）や“地”はこちら。読みやすく、青緑黄の世界観も保てる。
- **実写＝臨場感・共感**：**hook / CTA など“感情を動かす1〜2点”だけ**に実写を入れる。リアルで没入感が出る。
- 原則 **実写は1本動画あたり1〜2シーンに絞る**（多用は可読性・コスト・くどさのリスク）。情報密度が高いシーンは抽象/地のまま。
- 実写の被写体は **手元・モノ・風景・環境**が安全。**顔のアップ・実在ロゴ・読める画面文字は避ける**（崩れ・不自然・誤情報の元）。

## ★ 明るさ・トーンを内容で選ぶ
暗め一辺倒にしない。**内容と感情に合わせて明暗を選ぶ**：
- **暗め**：高級感・集中・夜・シリアス・テック・緊張（例：今回のClaude Code）。可読性は出しやすい。
- **明るめ**：前向き・オープン・日中・親しみ・初心者向け・成長/解放・自然。希望や軽さを出したい時。
- 生成プロンプトに **時間帯・明るさ・トーン**（例：「明るい朝の光」「日中の窓辺」「柔らかい自然光」）を明示する。
- **明るい実写は文字が乗りにくい**ので必ず：(a) 文字が来る位置に**余白/暗部**を確保するよう指示、(b) グレーディングで暗くしすぎず、代わりに**テキスト側へ半透明の座布団・ドロップシャドウ**を足す、(c) スタイルは `daylight/breeze/mono` 等の明るい系と合わせると統一感が出る。

## 1. 素材を生成

### 動画 b-roll ＝ Gemini Omni Flash Preview（標準・Interactions API・一発完結）
**Gemini Omni Flash Preview**（`gemini-omni-flash-preview`）で b-roll を直接生成する。鍵 `GEMINI_API_KEY` は**ナレ/BGMと同じ `.env`**（`~/.config/hassin/.env`）を `--env-file` で読む（このスキルのキー参照は1箇所に統一）。`assets/gen-video.mjs` が1リクエストで完結する（非同期ポーリング不要）。
```bash
ENV=~/.config/hassin/.env
node --env-file=$ENV ~/.claude/skills/sns-title-video/assets/gen-video.mjs \
  "オーバーレイ用のシネマティック背景。内容に合った映像。暗くムーディー、画面中央は静かで余白多め、文字・ロゴ・人物なし、なめらかなスローカメラ。" \
  broll/omni_01.mp4 9:16
```
- 引数: `<プロンプト> <出力.mp4> [9:16|16:9]`。縦型は `9:16`、横型(`?orient=h`)は `16:9`。
- 内部は **Interactions API**（`POST /v1beta/interactions`）。`response_format:{type:"video",aspect_ratio:...}` を指定すると `status:"completed"` で即座にbase64動画データが返る（実測：9:16で720×1280・10秒クリップ、数十秒で完了）。
- 解像度は現状720p固定。より高解像度が必要なら veo（`veo-3.1-lite-generate-preview`・`predictLongRunning`・1080p対応）に切替可（詳細: https://ai.google.dev/gemini-api/docs/omni ）。
- プロンプトには必ず「**文字なし・中央静か・暗め（or 内容に合う明るさ）**」を入れる（後で文字を重ねるため）。グレーディング以降は手順3〜4の流れで合成する。

### 静止画 ＝ GPT‑Image2
`assets/gen-image.mjs`（`image.json` を読む）。動かしたい場合はエンジンの `media`（CSSケンバーンズ）で静止画を背景にしてもよい（この場合は外部合成不要）。

## 2. レイヤーを書き出す（エンジンの compositing モード）
`render.js` に実装済みのフラグを使う。
```bash
# 背景のみ（grid/blob等の地。文字なし・不透明）
NODE_PATH=<node_modules> node render.js video.html bg_only.mp4 --layer bg
# 文字のみ（透過PNG連番。背景・粒子・ビネット・ティッカーは消える）
NODE_PATH=<node_modules> node render.js video.html --frames frames_text --layer text --transparent
```
`meta.json` に各シーンの `in`/`out` が出る → 差し込むシーンの時刻を取得。

## 3. b-roll をグレーディング（可読性＆ブランド統一）
```bash
ffmpeg -y -i broll/<src>.mp4 -an -t <SEG秒> \
  -vf "scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,fps=30,eq=brightness=-0.12:saturation=0.95:contrast=1.03,gblur=sigma=1.4,vignette=PI/4.2" \
  -c:v libx264 -crf 18 -pix_fmt yuv420p broll/broll_graded.mp4
```
暗すぎ/明るすぎは `brightness` で調整。元素材が短ければ `-stream_loop -1` でループ。
**明るい素材を活かす**場合は `brightness` を下げすぎず（例 -0.04〜0）、代わりに文字が来る帯にだけ暗いグラデを足す（`gradients` で生成して overlay）か、テキスト側に半透明の座布団/ドロップシャドウを付けて可読性を確保する。

## 4. 合成（背景に b-roll を“シーン区間だけ”重ね、前景文字を最前面、音声多重化）
`<IN>`/`<OUT>` は対象シーンの開始/終了秒、`<SEG>`=`OUT-IN`。
```bash
ffmpeg -y -i bg_only.mp4 -i broll/broll_graded.mp4 -framerate 30 -i frames_text/%05d.png -i mix_voice_bgm.wav \
 -filter_complex "[1]format=yuva420p,fade=t=in:st=0:d=0.45:alpha=1,fade=t=out:st=$(echo '<SEG>-0.45'|bc):d=0.45:alpha=1,setpts=PTS+<IN>/TB[b1];[0][b1]overlay=0:0:enable='between(t,<IN>,<OUT>)':eof_action=pass[bgc];[bgc][2]overlay=0:0:format=auto[v]" \
 -map "[v]" -map 3:a -c:v libx264 -profile:v high -crf 17 -preset slow -pix_fmt yuv420p -movflags +faststart -r 30 -c:a aac -b:a 256k -shortest out.mp4
```
- `setpts=PTS+<IN>/TB` で b-roll を IN 秒へ遅延、`enable='between(t,IN,OUT)'` でそのシーンだけ表示、`fade ... :alpha=1` で前後をクロスフェード。
- 透過文字 `frames_text/%05d.png` を最前面に重ね（`format=auto` でアルファ保持）。
- 複数シーンに入れる場合は `[1]`を素材ごとに増やし、`overlay ... enable` を連結する。

### 4.5 全シーンにb-rollを敷く（＝連続b-roll）＋ 黒/白トランジション（既定）
**b-rollが全シーンで連続する場合、下地(bg_only)の地色がフェードの隙間から覗いて“変な色のトランジション”になる**（例：lagoonの青がシーン境界で見える）。これを避けるため、**下地をスタイル背景ではなく単色（黒 or 白）に置き換える**＝シーン切り替えが単色ディップになりクリーンに繋がる（ユーザー明示・2026-07-02）。
- **色の選び方**：b-rollが暗め/暖色/シリアス＝**黒ディップ**。b-rollが明るい/ハイキー/清潔感＝**白ディップ**。内容に合わせて最適化する。
- 手順：`bg_only.mp4` を作らず、合成の入力0を **lavfi単色**にする（黒＝`color=c=black`、白＝`color=c=white`）。各b-rollは今まで通り 0.3〜0.4秒のalphaフェードで前後を繋ぐ＝境界だけ単色に沈む。
- グレーディング済みb-rollは各シーン尺で個別に用意（alphaフェード内包・`qtrle`のmov推奨＝アルファ保持）。窓は**シーンの`in`時刻で背中合わせ**に割る（例：0→4.05→8.4→…）。
```bash
# 全6シーンにb-rollを敷く例（黒ディップ）。g1..g6=各シーン尺でグレーディング&alphaフェード済みmov
ffmpeg -y -f lavfi -i color=c=black:s=1080x1920:r=30:d=<総尺> \
 -i broll/g1.mov -i broll/g2.mov -i broll/g3.mov -i broll/g4.mov -i broll/g5.mov -i broll/g6.mov \
 -framerate 30 -i frames_text/%05d.png -i audio.m4a \
 -filter_complex "\
[1]setpts=PTS+0/TB[b1];[0][b1]overlay=0:0:enable='between(t,0,4.05)':eof_action=pass[c1];\
[2]setpts=PTS+4.05/TB[b2];[c1][b2]overlay=0:0:enable='between(t,4.05,8.4)':eof_action=pass[c2];\
[3]setpts=PTS+8.4/TB[b3];[c2][b3]overlay=0:0:enable='between(t,8.4,11.95)':eof_action=pass[c3];\
[4]setpts=PTS+11.95/TB[b4];[c3][b4]overlay=0:0:enable='between(t,11.95,16.5)':eof_action=pass[c4];\
[5]setpts=PTS+16.5/TB[b5];[c4][b5]overlay=0:0:enable='between(t,16.5,20.25)':eof_action=pass[c5];\
[6]setpts=PTS+20.25/TB[b6];[c5][b6]overlay=0:0:enable='between(t,20.25,27.75)':eof_action=pass[bgc];\
[bgc][7]overlay=0:0:format=auto[v]" \
 -map "[v]" -map 8:a -c:v libx264 -profile:v high -crf 17 -preset slow -pix_fmt yuv420p -movflags +faststart -r 30 -c:a aac -b:a 256k -shortest out.mp4
```
- **白文字が乗るように**：連続b-rollは暗めスタイル（`lagoon`/`wave`/`azure`等＝cream文字）を選び、b-rollは`brightness=-0.15〜-0.18`＋vignetteで沈める。白ディップにする時は逆に明るいスタイル＋暗い文字。
- 各シーン尺グレーディングの例（alphaフェード込み・qtrle）:
```bash
DUR=4.05
ffmpeg -y -i broll/01.mp4 -t $DUR \
 -vf "scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,fps=30,eq=brightness=-0.17:saturation=0.88:contrast=1.02,gblur=sigma=1.1,vignette=PI/4.2,format=yuva420p,fade=t=in:st=0:d=0.35:alpha=1,fade=t=out:st=$(echo "$DUR-0.35"|bc):d=0.35:alpha=1,setpts=PTS-STARTPTS" \
 -an -c:v qtrle broll/g1.mov
```
- 検証は**シーン境界の時刻**（各 `in` 秒）でもフレーム抽出し、境界が単色ディップになっている（地色が覗いていない）ことを確認する。

## 5. 検証
- 対象シーンのフレームを抽出して「背景動画が出ているか／文字が読めるか」を確認。
- 非対象シーンが従来どおり（地のまま）かも確認。
- `volumedetect` で `max_volume ≤ 0dB`。

## 注意（再掲）
- 背景は“感じさせる”用途。読ませない。前景文字で事実を伝える。
- 生成は毎回ブレる。狙いと違えば作り直し（数分＋クレジット）で寄せる。
- 静止画(GPT‑Image2)＋ケンバーンズは安価・確実。動画(Seedance)は最も映像的だがコスト大。ハイブリッド推奨。
