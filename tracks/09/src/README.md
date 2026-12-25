# 作り直し方

リポジトリの根元で `npm install` を済ませてから、`tracks/09` で動かす。要る道具は[リポジトリの README](../../../README.md) にある。

## 曲を書き出す

```sh
npm run build
```

`out/` に WAV、MP3、パート別の音声、MIDI、発音時刻、検査の結果ができる。検査に落ちると終了コードが 1 になる。

## 素材を取り直す

```sh
npm run fetch
```

`assets/` がないときだけ使う。録音の配布元から約 3.6 GB を `raw/` に落とし、曲で使う打と音を切り出す。出どころと条件は [`concept.md`](../concept.md) にある。

## 一部のパートだけ作り直して聴く

```sh
npm run draft -- --only=bass,zither
```

`out/draft.mp3` ができる。ほかのパートは前回の書き出しを使う。

## 曲を変える

| 変えるもの | 場所 |
| --- | --- |
| 構成、リフ、和音、打点、声の置き場所 | `music.ts` |
| 音量、音色、残響、マスター | `song.ts` の `stems` と `master` |
| ドラムの1打の音 | `kit.ts` |
| 太鼓、シェイカー、手拍子の1打の音 | `hands.ts` |
| 16分と3連の間の揺れ | `warp.ts` と `music.ts` の `CYCLES` |
| 演奏のゆれ | `human.ts` |
| 使う録音の種類 | `prepare/drums.ts`、`prepare/strings.ts`、`prepare/women.ts` |

## 書き出したあとに測る

共通の検査では分からない3つを、直前の書き出しの中間ファイルから測る。

| コマンド | 測るもの |
| --- | --- |
| `node src/check/timing.ts` | 打楽器の1打ごとのずれ。共通の検査は中央値だけを見るので、数打だけの大きなずれを見逃す |
| `node src/check/voice.ts` | 声が周りの音より何 dB 大きいか |
| `node src/check/punch.ts` | 帯域ごとの強弱の幅を市販28曲と比べた値。高域が14 dB まで狭まると、刻みが鳴りっぱなしに聞こえる |
