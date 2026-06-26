# 音声（ナレーション + BGM）— sns-title-video の pipeline を再利用

このスキルは音声生成を**自前で持たず**、`sns-title-video` スキルの音声スクリプトを呼ぶ。
重複実装しないこと。render.js が書き出す `meta.json` がそのまま入力になる。

## 前提
- `GEMINI_API_KEY`：`~/.config/hassin/.env` を `--env-file` で読む。
- Python3 + numpy + scipy（`pip install --break-system-packages numpy scipy`）。
- スクリプトの所在：`~/.claude/skills/sns-title-video/assets/{gen-voice.mjs,gen-bgm-lyria.mjs,mix.py}`
- モデル確認：`references` のコマンドで `gemini-3.1-flash-tts-preview` / `lyria-3-pro-preview` を確認。

## 手順
```bash
# 0) 作業フォルダ(動画と同じ)に音声スクリプトをコピー
cp ~/.claude/skills/sns-title-video/assets/{gen-voice.mjs,gen-bgm-lyria.mjs,mix.py} .
ENV=~/.config/hassin/.env

# 1) meta.json は render.js が既に書き出し済み（dur / fps / scenes[{type,in}]）
#    mix.py は scenes の type=='reveal' を BGMドロップ合わせに使う → 山場のシーンに reveal を付けておく

# 2) narration.json と bgm.json を書く（下記） → 生成
node --env-file=$ENV gen-voice.mjs        # voice/*.wav + voice/manifest.json
node --env-file=$ENV gen-bgm-lyria.mjs    # lyria_raw.<ext>（著作権フィルタ時は自動リトライ）

# 3) BGMが動画尺より短ければ atempo で軽く伸ばす（ピッチ変化は知覚されない範囲）
#    例: 61.5s の素材を 63s 動画に：atempo = 61.5/63 ≈ 0.965
ffmpeg -y -i lyria_raw.mp3 -filter:a "atempo=0.965" -c:a libmp3lame -q:a 2 _s.mp3
mv lyria_raw.mp3 lyria_raw_orig.mp3 && mv _s.mp3 lyria_raw.mp3

# 4) ミックス（声を前面・BGMをサイドチェインダッキング）→ mux
python3 mix.py                            # mix_voice_bgm.wav
ffmpeg -y -i "無音版.mp4" -i mix_voice_bgm.wav -c:v copy -c:a aac -b:a 256k -ar 44100 -ac 2 -shortest \
  "出力_ナレーション_$(date +%Y%m%d).mp4"

# 5) 検証
ffmpeg -i 出力.mp4 -af volumedetect -f null - 2>&1 | grep -E 'mean_volume|max_volume'  # max≤0dB
```

## narration.json（声の選定＋原稿の鉄則）
```json
{
  "model": "gemini-3.1-flash-tts-preview",
  "voice": "Charon",
  "lines": [
    { "id":"v1", "start":0.9,  "fit":3.2, "text":"フックの問いかけ。" },
    { "id":"v2", "start":7.0,  "fit":3.2, "text":"主役を、語りかけで。" }
  ]
}
```
- **声**：Fenrir(ハイプ男性)／Zephyr(明るい女性)／**Charon(落ち着いた信頼男性=解説向き)**／Kore(中立)。
  内容のトーンで選ぶ。やさしい解説＝Charon、プレミアム発表＝Fenrir。
- **画面テキストを棒読みしない**。意訳・口語化して「語りかけ」に。
- 1行は**短く**。`start`=各シーン `in`+0.1〜0.4。`fit`=目標秒（mix.py が atempo で**速める方向のみ**詰める）。
- **数字は漢字/かな**（「四日」「十週間」「三分の一」）。**英字は読みを書く**（AI→「エーアイ」）。
- **フックと締め(CTA)は必ず声を入れる**。全シーンに詰めず「間」を残すと聴きやすい。
- 行同士が重ならないよう `start[i+1] ≥ start[i] + fit[i]` を確認。

## bgm.json（テイストは内容に最適化。ただし「ボーカル無し」「途切れ無し＝1本通し」は絶対）
```json
{ "prompt": "Warm, calm, hopeful explainer underscore. Soft felt piano + warm pads, gentle steady pulse. Leaves clear midrange for a calm male voiceover (no busy lead). ~88 BPM. Begin immediately at full energy with NO slow intro ramp; hold one steady continuous level all the way through; do NOT fade out, taper or wind down at the end (loopable, ends as full as it starts). Absolutely no silent gaps, drops or breaks at any point. Instrumental only, absolutely no vocals, no vocal chops, no spoken word, no choir. A seamless continuous loop, about 90 seconds." }
```
- 指針：解説=温かいミニマル / プレミアム発表=高揚エレクトロ / 情緒=シネマ / カジュアル=Lo-Fi。
- **【絶対①ボーカル禁止】** prompt に必ず `Instrumental only, absolutely no vocals, no vocal chops, no spoken word, no choir` を明示（語尾の一言だけにせず、はっきり書く）。
- **【絶対②途切れ禁止＝1本通し】** 無音・フェード・減衰を作らせない語を必ず入れる：`NO intro ramp` `do NOT fade out / taper / wind down at the end` `no silent gaps or breaks` `seamless continuous loop`。
  さらに**長尺(>動画尺)を狙うより、エネルギー一定の短め(~90s)ループ素材を狙う**方が安全。Lyria は長尺だと終端に5秒前後のアウトロ減衰を焼きがちで、それが**動画の途中**（特に締めシーン）に乗って「BGMが途切れた」に見える。mix.py が `-stream_loop` で動画尺まで自動ループするので、短くて連続したベッドで全編をカバーできる。
- **生成直後に必ず無音谷を検査**（焼き込みの無音ブレイク／イントロ／アウトロ減衰を検出）:
  ```bash
  ffmpeg -y -i lyria_raw.* -ar 44100 -ac 1 _chk.wav
  python3 -c "import numpy as np,math;from scipy.io import wavfile;sr,x=wavfile.read('_chk.wav');x=x.astype(float)/32768;w=int(sr*0.5);v=[(round(i/sr,1),round(20*math.log10(np.sqrt(np.mean(x[i:i+w]**2))+1e-9),1)) for i in range(0,len(x)-w,w)];print('tracklen',round(len(x)/sr,1),'| <-30dB:',[p for p in v if p[1]<-30])"; rm -f _chk.wav
  ```
  本体（両端0.5s除く）に `<-30dB` の谷が出たら**作り直す**（より一般的な prompt で再生成）。終端だけ減衰している長尺も作り直し対象。
- **mix 後も再検査**：`mix_voice_bgm.wav` を同手法で見て、本編に `<-30dB` の穴が無いことを確認する。ナレ多めの動画は `mix.py` の duck を 0.55 程度に下げ、BGM を常時聴こえる音量に保つ（既定 0.80 は深すぎ）。
- `responseFormat`/mime は指定しない。著作権フィルタで落ちたら prompt をより一般的に（特定アーティスト/曲名を連想させる語を避ける）。

## 試聴のお願い（必須）
**自分では音声を再生できない。** 声色・読み・声とBGMの音量バランスは**ユーザーに試聴してもらい**、
要望（声変更・音量・テンポ・読み間違い修正）で該当ファイルだけ再生成 → 再 mix → 再 mux する。
