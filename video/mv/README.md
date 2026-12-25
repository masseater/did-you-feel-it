# 「Thirty a Second」の MV

煤を付けた紙を1本の針で引っかいた線だけで、曲に合わせてその場で描く映像です。ブラウザの WebGL2 で動き、ライブラリは使っていません。絵の決まりは [look.md](../look.md)、場面の組み方は [SCENES.md](SCENES.md)、描画部品の使い方は [stage/README.md](stage/README.md) にあります。

## 動かす

Node.js 26 と ffmpeg が要ります。

```sh
npm install
npm run song
npm run dev
```

`npm run song` は、[2曲目](../../tracks/02/concept.md)の発音時刻と音源から `data/song.bin` を作ります。音源と火山の記録はこのリポジトリに無いので、共有フォルダの `tracks/02/` から読みます。別の場所にあるときは `npm run song -- data/song.bin <2曲目のフォルダ>` と渡します。

静止画は、`npm run dev` を動かしたまま `npm run stills -- --out <フォルダ> --shape wide b36 b36:4 b36-52/0.5 12.5` で書き出します。`b36:4` は36小節目の4つ目の16分音符、数字だけなら秒です。`--shape tall` でスマホの縦画面になります。

## 人の動きを作り直す

`stage/clips.bin` は、記録から歩きや家事の動きを切り出したファイルです。`npm run fetch` で元の記録を取り、`npm run clips` で同じファイルができます。出どころは [SOURCES.md](SOURCES.md) にあります。
