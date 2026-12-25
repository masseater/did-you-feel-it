# 「Did You Feel It?」のアルバムのページ

ジャケットの段を押すと、その曲が鳴り、針が続きを書く。12曲ぶんの記録紙を発音時刻のデータからその場で描き、続けて聴くときの曲間もアルバムと同じ長さになる。スマホ、タブレット、PC で使える。

## 手元で再生する

Node.js 26、ffmpeg、[Playwright](https://playwright.dev/) の Chromium が要る。

```sh
npm --prefix ../trailer install
npm --prefix ../trailer run data
npm run songs
npm run bundle
npm run dev
```

`http://127.0.0.1:5299/page/dist/page/` を開く。曲の音はこのリポジトリに無く、[全曲を作った](../../README.md#全曲を作る)あとの `release/` か、共有フォルダから読む。

### 1曲だけ差し替える

```sh
npm run songs -- 8
npm run bundle
```

## 1つのページにまとめる

```sh
npm run bundle -- --trailer <トレーラーの URL> --video <MV の URL>
```

`dist/page/` の中身を、同じ並びのまま静的なサーバーに置く。URL を付けなかったリンクは、ページに出ない。

### 決まった曲の段を選んで開く

```text
<ページの URL>#nine-days
```

## 静止画を書き出す

`npm run dev` を動かしたまま、別の端末で書き出す。

```sh
npm --prefix ../trailer run stills -- --page "/page/lab/song.html?song=8" --out <フォルダの絶対パス> --shape tall 170-180/1
```

`song=8` が曲の番号、`170-180/1` は170秒から180秒まで1秒おきになる。

## 点検する

```sh
npm run words
npm run people
npm --prefix ../trailer run flicker -- --page "/page/lab/song.html?song=3" --shape tall
```

`words` は、手書きの問いが書き終わったあと、横長と縦長のどちらの画面でも全文が0.9秒以上見えているかを、12曲すべてで確かめる。`people` は、拍が鳴っている区切りに人が1人もいない所を探し、6打のフィルで6人が画面に入った回数を数える。`flicker` は[明滅の限度](../trailer/README.md#点検する)を測る。どれも `npm run dev` を動かしたまま使う。

## 直す

絵の決まりは [look.md](../look.md)、12曲の解説文は [liner-notes.md](../../liner-notes.md)、素材の出どころは [SOURCES.md](../trailer/SOURCES.md) にある。
