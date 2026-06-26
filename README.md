# 発信自動化スキル集（hassin-skills）

動画講座『発信自動化』受講者向けの **Claude Code スキル集**です。
音声メモ1本から、記事・SNS・図解・縦型動画までを"半自動"で展開するためのスキル（手順・フレームワーク）をまとめています。

> このリポジトリに入っているのは**やり方の型（フレームワーク）だけ**です。「あなたの口調」「あなたのネタ」といった中身は、講座のCHAPTER 1で作る**あなた自身の口調プロファイル**と、各スキル実行時に渡すあなたの素材で反映されます。

---

## 動作環境
- **動作保証：Apple Silicon 搭載 Mac**（M1〜M4）。
- Windows は動作保証外です。つまずいた箇所は PREMIUM のサポートで一緒に解決を目指します（伴走。動作保証ではありません）。
- 前提：Claude（Claude Code が使える環境）／一部スキルは `GEMINI_API_KEY`（Gemini API・有料/従量）が必要。
- 環境構築の手順は講座 **PROLOGUE** で解説しています。先にそちらを完了してください。

## 導入方法
Claude Code に次のようにお願いするか、コマンドを実行してください：

```
npx skills@latest add akirakudo1988/hassin-skills -g
```

導入後、Claude Code から各スキルを呼び出せます。

## APIキー（GEMINI_API_KEY）の置き場所
ナレーション/BGM/AI処理を使うスキルは、APIキーを次の場所の `.env` から読みます：

```
~/.config/hassin/.env
```

中身の例：
```
GEMINI_API_KEY=あなたのキー
```
※キーの取得・保存手順は PROLOGUE L0-5 を参照。キーは外部に共有しないでください。

---

## 収録スキル
| スキル | 用途 | 対応CHAPTER |
|---|---|---|
| video-subtitle-cut | 音声/動画の文字起こし・字幕・無音カット | CH1 |
| note-writing | note記事の執筆サポート | CH2 |
| copywriting-psychology | 心理学ベースのコピー改善 | CH2 |
| metaphor-catalog | 例え話・比喩のアイデア | CH2 |
| threads-post-workshop | Threads/X 投稿の研究→作成→改善 | CH2 |
| chibi-manga-ainews | Instagramカルーセル用ちびキャラ解説マンガ | CH3 |
| html-explainer-video | 横型/縦型の解説動画（任意でナレ＋BGM） | CH3 |
| sns-title-video | SNS用 縦型タイトル動画（任意でナレ＋BGM） | CH3 |

> 今後、自動化スキルを追加していきます（アップデート時は再度 `add` で取得できます）。

---

## 注意・免責
- スキルは各サービスのUI/仕様変更で動作しなくなる場合があります。その際は Claude Code にエラーごと相談してください。
- 本スキルの利用に伴う各外部サービスの料金（Claudeサブスク、Gemini API 等）は利用者の負担です。
- 受講目的での利用を想定しています。再配布はご遠慮ください。

*発信自動化スキル集 ／ 著：工藤晶*
