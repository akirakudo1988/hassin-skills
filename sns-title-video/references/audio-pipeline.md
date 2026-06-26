# Audio Pipeline — Narration (Gemini TTS) + BGM (Lyria 3)

ナレーションとBGMを入れるときの参照。SKILL.md 手順6〜8で使う。
鍵は `GEMINI_API_KEY`（Google AI Studio）。あなたの `~/.config/hassin/.env`（PROLOGUEで作成） を
`node --env-file=<その.env>` で読み込む。

## 0. 利用可否とモデル名の確認
```bash
node --env-file=<.env> -e "fetch('https://generativelanguage.googleapis.com/v1beta/models',{headers:{'x-goog-api-key':process.env.GEMINI_API_KEY}}).then(r=>r.json()).then(d=>{const m=(d.models||[]).map(x=>x.name.replace('models/',''));console.log('TTS',m.filter(n=>/tts/i.test(n)));console.log('LYRIA',m.filter(n=>/lyria/i.test(n)))})"
```
想定: TTS=`gemini-3.1-flash-tts-preview`（無ければ `gemini-2.5-flash-preview-tts`）、BGM=`lyria-3-pro-preview`。

## 1. ナレーション（gen-voice.mjs ← narration.json）
### 声の選び方（内容に合わせて最適化）
prebuilt voice 名を `voice` に入れる。日本語OK。
- **Fenrir** … テンション高め・ハイプな男性（プレミアム発表/ティザー向け・既定）
- **Zephyr** … 明るく勢いのある女性（SNSで親しみ・ワクワク）
- **Charon** … 落ち着いた信頼感のある男性（権威・解説）
- **Kore** … ニュートラルでクリアなプロアナウンサー風
（他にも Puck/Leda/Autonoe/Iapetus 等。内容のトーンで選ぶ。）

### 原稿の鉄則（重要）
- **画面テキストをそのまま読まない**。音声ONユーザーの興味を引くため、**意訳・口語化**して“語りかけ”にする。
  例: 画面「価格はそのまま ⅓」→ ナレ「価格そのまま、なんと三分の一。」
- 1行は**短く**。実測は想定よりやや遅い（句点「。」で間が空く）。各行に `fit`(目標秒) を入れると
  mix.py が `atempo`（ピッチ不変）で**速める方向のみ**詰めるので勢いが保てる。fit を超えない行はそのまま。
- 各シーン頭の少し後に `start`。**フックとCTAは必ず声を入れる**。全シーンに入れず“間”を残すと聴きやすい。
- 数字は読み間違い防止に**漢数字/かな**（「三分の一」「七十五万行」「一点五倍」）。
- スタイル指示文（"Say excitedly:"等）は前置きしない（読み上げてしまう恐れ）。声の個性＋句読点で勢いを出す。

### narration.json テンプレ
```json
{
  "voice": "Fenrir",
  "lines": [
    { "id":"v1", "start":0.45,  "fit":3.1, "text":"その“最強”、もう型落ち？" },
    { "id":"v2", "start":4.55,  "fit":3.3, "text":"きました、主役の名前。ついに登場。" },
    { "id":"v3", "start":8.75,  "fit":3.3, "text":"ベネフィットを一言で、強く。" },
    { "id":"v4", "start":12.90, "fit":3.7, "text":"驚きの具体例を、ワクワクさせて。" },
    { "id":"v8", "start":28.70, "fit":3.6, "text":"試さなきゃ、置いてかれる。フォローを。" }
  ]
}
```
`start` は `meta.json` の各シーン `in` を見て、その +0.1〜0.3 に置くと映像と噛み合う。

## 2. BGM（gen-bgm-lyria.mjs ← bgm.json）
### テイストの最適化
内容のトーンに合わせて prompt を書く（英語が効く）。必ず **instrumental only / no vocals** と、
**voiceover用に中域を空ける**指示を入れる。テンポと簡単なタイムライン（drop位置）も書くと整いやすい。
```json
{
  "prompt": "Uplifting, premium modern electronic track for a tech/AI product launch teaser. Energetic and momentum-building yet clean; leaves clear midrange space for a voiceover (no busy lead). Four-on-the-floor kick, warm sub bass, bright detuned supersaw chords, light arps, tasteful impacts. Confident, hopeful, escalating to a euphoric finish. ~122 BPM. Instrumental only, absolutely no vocals. [0:00-0:04] anticipatory build. [0:04-0:12] main drop. [0:12-0:17] short breakdown. [0:17-0:25] re-drop, rising. [0:25-0:33] euphoric peak then clean end. ~34s."
}
```
テイスト指針: プレミアム発表=高揚感エレクトロ / 解説=ミニマルテック / 情緒=シネマティック / カジュアル=Lo-Fi。

### 注意点
- `responseFormat`/mime_type を指定しない（400）。`responseModalities:["AUDIO","TEXT"]`。
- **著作権フィルタ**: Lyriaは `finishReason:"OTHER"`＋「may contain material that resembles existing copyrighted works」
  で音声を返さないことがある（確率的）。`gen-bgm-lyria.mjs` は**「100%オリジナル/ロイヤリティフリー、既存曲を模倣しない」ガード文＋
  バリエーション**を付けて自動リトライ（既定5回）するので、たいてい数回で通る。それでも落ちる場合は prompt を
  **より一般的に**（特定アーティスト/年代/曲名を連想させる語を避ける）して再実行する。
- **Lyriaは尺指定を無視して60〜75秒返すことが多い** → 正常。mix.py が良い33s窓を自動選択する
  （Lyriaの最大エネルギー上昇＝drop を映像の reveal に合わせる）。手動指定したいときは `bgm.json` に `"offset": 13` 等。

## 3. ミックス（mix.py）
- `meta.json`（尺/シーン境界）・`voice/manifest.json`・`lyria_raw.*` を読む。
- 処理: BGM窓の自動選択 → 各ナレを atempo で fit → ナレを各 start に配置 →
  **ナレの存在に応じてBGMをサイドチェイン・ダッキング**（声の下で約−14dB）→ ナレ前面(−1.5dB) → リミット/正規化。
- 出力 `mix_voice_bgm.wav`。ナレ無し（BGMのみ）でも動く（voice/manifest.json を空 `[]` にすればよい）。

## 4. 多重化（mux）と検証
```bash
ffmpeg -y -i "<無音版>.mp4" -i mix_voice_bgm.wav -c:v copy -c:a aac -b:a 256k -ar 44100 -ac 2 -shortest "<出力>_ナレーション_$(date +%Y%m%d).mp4"
ffmpeg -i "<出力>.mp4" -af volumedetect -f null - 2>&1 | grep -E 'mean_volume|max_volume'  # max≤0dB
```
- **自分では音声を試聴できない**ので、声色・読み・声とBGMの音量バランスは**ユーザーに聴いてもらい**、
  要望（声変更/音量/テンポ/読み間違い修正）で該当ファイルだけ再生成→再mixする。
- スペクトログラム目視で確認したい場合は matplotlib で envelope+spectrogram を描くと
  「dropが reveal に来ているか」「声がBGMの上に出ているか」を非聴取でも検証できる。
