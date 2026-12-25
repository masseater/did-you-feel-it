# 「Did You Feel It?」のトレーラーとジャケット

アルバムの12曲を2分あまりで紹介する映像を、音に合わせてブラウザでその場で描く。1本の針が1曲を1段ずつ書き、12段がそろった紙がジャケットになる。構図は、PC の横長の画面とスマホの縦長の画面で替わる。

## 手元で再生する

Node.js 26、ffmpeg、[Playwright](https://playwright.dev/) の Chromium が要る。

```sh
npm install
npm run data
npm run bundle
npm run dev
```

`http://127.0.0.1:5299/trailer/` を開く。音はこのリポジトリに無く、共有フォルダの `video/trailer/trailer.wav` から読む。

### 共有フォルダが無い

先に[全曲を作り](../../README.md#全曲を作る)、12曲から切り出した音をこのフォルダに書き出す。

```sh
npm run cut
```

## 1つのページにまとめる

```sh
npm run bundle -- --album <アルバムのページの URL> --video <MV の URL>
```

`dist/page/` の `index.html` と `song.mp3` を、同じ場所に置いて使う。URL を付けなかったリンクは、終わりの画面に出ない。

## 動画に書き出す

fdkaac も要る。

```sh
npm run export -- --shape wide --out "Did You Feel It (Trailer).mp4"
npm run export -- --shape tall --out "Did You Feel It (Trailer, vertical).mp4"
```

途中で止めても、同じコマンドで続きから描く。

## ジャケットを書き出す

```sh
npm run cover -- --size 3000 --out <フォルダ>
```

## 静止画を書き出す

`npm run dev` を動かしたまま、別の端末で書き出す。

```sh
npm run stills -- --out <フォルダ> --shape tall 57.5 0-130/2
```

数字は秒で、`0-130/2` は0秒から130秒まで2秒おきになる。

### 1枚の一覧に並べる

```sh
npm run stills -- --out <フォルダ> --shape wide --sheet 6 --cell 320 0-130/2
```

## 点検する

```sh
npm run check -- --order
npm run check -- "Did You Feel It (Trailer).mp4"
npm run flicker -- --shape wide
npm run flicker -- --shape tall 88-96 118-124
npm run flicker -- --page "/page/lab/song.html?song=3" --shape tall --long 384
npm run titles
npm run types
```

| 名前 | 確かめること |
| --- | --- |
| `check -- --order` | 再生位置をどう動かしても、同じ時刻は同じ絵になる。`npm run dev` を動かしたまま使う |
| `check -- <動画>` | 明滅が `flicker` と同じ限度に収まる。ノックと落ちの絵は音から2コマ以内、動画の音は元の音から2ミリ秒以内 |
| `flicker` | 画面の4分の1以上がそろって明滅するのは、1秒に3回まで（放送の基準 ITU-R BT.1702-3）。紙と一緒に流れる線は基準の対象外で、同じ場所を1秒に3回より多く横切る範囲の広さだけを書き出す。`npm run dev` を動かしたまま使う。`88-96` のように秒で区切るとその間だけ、付けなければ全編を測る。`--page` でアルバムのページの1曲を測る。`--long 384` は、描く大きさを既定の768から半分にして速くする |
| `titles` | 曲名の端が、0.8秒を超えて画面の外に出たままにならない |

## 直す

絵の決まりは [look.md](../look.md)、描画部品は [stage/README.md](../mv/stage/README.md)、素材の出どころは [SOURCES.md](SOURCES.md) にある。
