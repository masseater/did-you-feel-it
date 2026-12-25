# 「Thirty a Second」の MV

煤を付けた紙を1本の針で引っかいた線だけで、[2曲目](../../tracks/02/concept.md)の再生に合わせてその場で描く映像です。PC でもスマホの縦画面でも、ブラウザだけで見られます。

## 手元で再生する

Node.js 26 と ffmpeg が要ります。

```sh
npm install
npm run song
npm run dev
```

`http://127.0.0.1:5199/` を開きます。音源と火山の記録はこのリポジトリに無く、共有フォルダの `tracks/02/` から読みます。

### 2曲目を別の場所に置いている

```sh
npm run song -- --track <2曲目のフォルダ>
```

## 1つの HTML にまとめる

```sh
npm run build
```

`dist/mv.html` は、音も入った1つのファイルです。`dist/page/` は、音を隣の `song.mp3` に分けた公開用です。

## 動画に書き出す

[Playwright](https://playwright.dev/) の Chromium と fdkaac が要ります。

```sh
npm run film -- --shape wide --workers 4 --out "Thirty a Second.mp4"
npm run film -- --shape tall --workers 4 --out "Thirty a Second (vertical).mp4"
```

途中で止めても、同じコマンドで続きから描きます。

### 別の機械で続きを描く

```sh
npm run film -- --shape wide --workers 4 --out "Thirty a Second.mp4" --keep <共有フォルダ>
```

4秒ごとの区間が、描けたものから共有フォルダにも入ります。

## 静止画を書き出す

`npm run dev` を動かしたまま、別の端末で書き出します。

```sh
npm run stills -- --out <フォルダ> --shape tall b36 b36:4 b36-52/0.5 12.5
```

`b36` は36小節目の頭、`b36:4` はその4つ目の16分音符、`b36-52/0.5` は半小節おき、数字だけなら秒です。

## 点検する

```sh
npm run check -- all --workers 4
npm run types
```

| 名前 | 確かめること |
| --- | --- |
| `order` | 同じ時刻が、再生位置をどう動かしても同じ絵になる |
| `flash` | 画面全体でも、視野10度ぶんのどの範囲でも、明暗の反転が1秒に3回を超えない |
| `sync` | キック、スネア、ノック、地震、遅い唸りの1発ごとに、2コマ以内で絵が変わる |
| `run` | 全編を通して、描けないコマや1色だけのコマが無い |
| `bright` | 2秒おきのコマが、小さく縮めても見える明るさを持つ |

## 人の動きを作り直す

```sh
npm run fetch
npm run clips
```

`stage/clips.bin` ができます。元の記録の出どころは [SOURCES.md](SOURCES.md) にあります。

## 直す

絵の決まりは [look.md](../look.md)、場面の組み方は [SCENES.md](SCENES.md)、トレーラーと共有する描画部品は [stage/README.md](stage/README.md) にあります。

トレーラーとアルバムのページも、`stage/src/` と `src/player/` などの部品をここから読み込みます。名前や引数を変えたら、トレーラーの型の検査も通します。

```sh
npm --prefix ../trailer run types
```
