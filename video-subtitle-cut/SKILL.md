---
name: video-subtitle-cut
description: >-
  録画動画（Zoom録画・セミナー・解説・トーク動画など）に日本語字幕を自動で焼き込み、
  さらに無音部分を物理カットしてテンポよく仕上げるスキル。動画ファイルを渡されて
  「字幕入れて」「字幕焼き込み」「字幕つけて」「文字起こしして字幕に」「無音カット」
  「間を詰めて」「テンポよくして」「字幕入れて無音も切って」などと言われたら必ずこのスキルを使う。
  Zoom録画URL（us06web.zoom.us/rec/ 形式）を渡されて字幕/編集を求められた場合も、まず
  zoom-aiasobe-archive のダウンロード手順を応用してローカルにmp4を落としてから、この手順に進む。
  BudouXで日本語を自然な位置で改行し、mlx-whisperで文字起こし、Silero VADで幻聴字幕を除外、
  Remotionで焼き込み（YouTuber風＝白太字＋黒フチ）→ ffmpeg silencedetect で無音カットまでを一気に行う。
  字幕・テロップ・無音・ジャンプカット・whisper・文字起こし・SRT といった語が出たらこのスキルを検討すること。
  この後さらにオープニング/見出し/チャプター等で「YouTubeっぽく」したい場合は youtube-finish スキルへ続く。
---

# video-subtitle-cut（字幕焼き込み＋無音カット）

録画素材を「字幕入り・無音カット済み」の状態に仕上げる土台のスキル。出力はそのまま視聴用にも、
`youtube-finish` スキルでさらにYouTube仕様に磨く素材にもなる。**横長/16:9 を主対象**（縦型ショートも可）。

## いつ使うか
- 動画を渡されて「字幕を入れて」「字幕焼き込み」「無音カットして」「間を詰めて」等。
- **Zoom録画URL（`us06web.zoom.us/rec/` 形式）を渡されて字幕/編集を求められた**場合も、まず手順0でダウンロードしてからこの手順に進む。
- 「字幕だけ（焼き込まずSRTだけ）ほしい」場合は `video2sub <動画>`（`--burn` なし）でSRTのみ出して終了。
- オープニング/テーマ見出し/説明欄チャプター/ズーム等まで欲しい → 仕上げは **youtube-finish** スキル。
- 純粋にアーカイブ保存（Google Drive＋バイブリーへ登録）だけが目的なら **zoom-aiasobe-archive** スキル。

## 手順0: Zoom録画URLが渡された場合（ローカルにダウンロード）
動画ファイルではなく Zoom録画URL を渡されたら、**zoom-aiasobe-archive スキルのダウンロード手順（STEP 1〜3）を応用**して
先にローカルmp4を取得し、それを `$V` としてこの後の手順1へ進む。

```sh
mkdir -p /tmp/zoom_download
cd /tmp/zoom_download
yt-dlp -o "%(title)s.%(ext)s" "【ZoomのURL】"
```
- ダウンロード後、`【タイトル】_YYYYMMDD.mp4`（収録日。不明なら作業日）にリネームする＝動画命名ルール準拠。
- 日付はZoomページ表示／メタデータ／コンテキストから判定（zoom-aiasobe-archive STEP 2 と同じ）。
- パスワード保護や404（URL失効）はユーザーに確認する。
- `yt-dlp` は `~/.local/bin/yt-dlp` または `/usr/local/bin/yt-dlp`。未導入なら `pipx install yt-dlp`。
- このスキルは「字幕＋編集」が目的なのでGoogle Drive保存・バイブリー登録は不要（アーカイブ登録も要るなら別途 zoom-aiasobe-archive を実行）。

## 前提ツール（ユーザー環境に導入済み）
- `video2sub`（`~/.local/bin/video2sub`、自作。形式自動判定＋whisper＋VAD＋BudouX改行＋焼き込み）。
- Remotion焼き込みプロジェクト `~/Desktop/CC/subtitle-burner/`（コンポジション `Subtitles`。字幕スタイルは
  `src/Subtitles.tsx` に実装＝YouTuber風がデフォルト）。
- `ffmpeg`/`ffprobe`（Homebrew）。無音カット補助スクリプト `subtitle-burner/youtube-pipeline/silence_cut.py`。

## 手順

`PIPE=~/Desktop/CC/subtitle-burner/youtube-pipeline` とする。動画パスを `$V`、拡張子を除いた名前を `$STEM`。

### 1. 字幕生成＋焼き込み
```sh
video2sub --burn "$V"
```
- 形式（縦/横）は自動判定（横長→youtubeプリセット＝全角18字×最大2行）。
- 出力: 元と同じ場所に `STEM.srt` と、焼き込み動画 `STEM_字幕_YYYYMMDD.mp4`（日付ルール準拠）。
- **精度優先がデフォルト**（ユーザー方針＝速度より精度。誤認識を極力減らす）: `--model mlx-community/whisper-large-v3`（非turbo）と
  `--prompt "AI、ChatGPT、Claude、Gemini、Notion、Cowork、御三家、AIあそ部…"` を**常時付ける**。turbo既定（large-v3-turbo）は速いが
  取り違えが増えるので、精度がどうでもいい下書き用途のときだけturboにする。新ネタの固有名詞・専門語・話者の口癖や
  例え（「競い合い」等）は都度プロンプトに足す。最高精度が要る回はさらに時間がかかってもlarge-v3で通す。
- **同音異義語に注意**：「御三家(ごさんけ)」→「誤算計／5,3家」、「背比べ」→「性比べ」、「競い合い」→「基礎居合用」等に化けやすい。よく出る語はプロンプトに入れて予防する。
- 内部で `subtitle-burner/props.json`（cues入り）が作られる。youtube-finish スキルはこれを再利用する。
- **文脈校正は焼き込み「前」に必ず通す（デフォルト）**: 焼き込み後に誤りに気づくと再焼き込み＝高コストな手戻りになる
  （実例: 81分動画で焼き込み後に「競い合い／チラッと言いました」の誤りが見つかり、チャンク再焼き込みになった）。
  なので**先にSRTだけ出して**（`video2sub "$V" --model … --prompt …`、`--burn` なし）→ 校正 → `--report` を目視 → その後に焼き込む。
  `python3 "$PIPE/proofread_srt.py" --in STEM.srt --out STEM.srt --report /tmp/proof.txt`
  ＝確定辞書(`name_fixes.json`)＋`claude -p`の文脈校正の二段。`--report`の変更点を必ず目視（過剰修正検知）。
  書き出し前に固有名詞・一度きりの言い回しもサッと目視するのが最終防波堤。

### 2. 無音カット
焼き込み済み動画を直接カットする（字幕は喋っている間しか出ないので、無音を切っても字幕は途切れない）。
```sh
python3 "$PIPE/silence_cut.py" \
  --in  "STEM_字幕_YYYYMMDD.mp4" \
  --srt "STEM.srt" \
  --out "STEM_字幕_無音カット_YYYYMMDD.mp4"
```
- 既定は **-35dB / 1.5秒以上 / 声の前後0.2秒を残す**（後述）。カット後に同期したSRTも `--out` の隣に出る。
- 強さを変えたい時: `--min-d 1.0`（テンポ重視）/ `--min-d 2.0`（最安全）。

### 3. 確認して渡す
`ffprobe` で尺を確認し、繋ぎ目を数フレーム抜いて目視チェックすると安心。最終物（焼き込み＋無音カットmp4とSRT）を伝える。

### 4. 中間生成物を削除して容量を確保（納品後・必須）
**最終物の納品・検証が済んだら**、再生成できる中間ファイルを消して容量を空ける（ユーザー明示方針）。
最終納品物（無音カット済みmp4＋同期SRT）は残す。
```sh
rm -rf ~/Desktop/CC/subtitle-burner/frames/ ~/Desktop/CC/subtitle-burner/out/chunk_*.mp4
rm -f  ~/Desktop/CC/subtitle-burner/public/input.mp4 /tmp/*_check.png
rm -rf /tmp/zoom_download   # 手順0でZoom URLからDLした場合
```
- この後 **youtube-finish** に続ける予定があるなら、`props.json`・焼き込み前の元動画・元SRTは**消さずに残す**
  （youtube-finish が再利用する）。youtube-finish 側にも納品後クリーンアップの手順がある。

## 既定値とルール（理由つき）
- **無音判定 -35dB**: 素材の声は平均約-24dB・最大約-0.1dBと十分大きい。-35dBは声よりずっと下なので、
  これ未満を「無音」とすれば喋りを誤って切ることがない。確実に途切れている所だけ切れる。
- **1.5秒以上**: 自然な間（息継ぎ・文間）まで切ると慌ただしくなる。1.5秒以上の沈黙だけを「途切れ」とみなす。
- **前後0.2秒を残す**: 語頭・語尾やフェードを巻き込まないための余白。ブツ切り感を防ぐ。
- **出力命名**: 動画は末尾に `_YYYYMMDD`（収録日。不明なら作業日）。例 `AIあそ部_字幕_無音カット_20260529.mp4`。
- 字幕の見た目（箱なし・白太字＋黒フチ＋影）は `subtitle-burner/src/Subtitles.tsx` の Caption で調整可能。

## トラブル対応
- 固有名詞が変な表記 → 手順1を `--prompt` 付きでやり直す（or youtube-finish の名称正規化で後修正）。
- 焼き込みが特定フレームでエラー → `Subtitles.tsx` の interpolate inputRange が厳密増加か確認
  （短いcueでキーフレーム衝突 → fade計算は `floor((dur-1)/2)`＋fade=0時はopacity1 で対処済み）。
- 無音カットが効きすぎ/弱い → `--min-d` と `--noise` を調整。
