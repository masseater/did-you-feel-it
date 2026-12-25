# Did You Feel It?

地球全体を揺らしたのに、人の体ではほとんど気づけなかった揺れを、1曲に1つずつ受け持つ12曲のドラムンベースのアルバム。作曲、音作り、ミックス、マスタリング、MV を TypeScript のコードで書いている。音楽生成 AI と動画生成 AI は使っていない。

12曲の解説は [liner-notes.md](liner-notes.md)、制作の決まりは [album.md](album.md)、素材の出どころと条件は [SOURCES.md](SOURCES.md) にある。

## 全曲を作る

Node.js 26、ffmpeg、git、curl、unzip、tar、dpkg-deb が要る。素材を取りに行くので、ネットワークにつながった場所で動かす。

```sh
git clone https://github.com/masseater/did-you-feel-it
cd did-you-feel-it
npm install
npm run all
```

`release/` に、曲間まで決めた12曲の WAV と MP3、曲ごとのパート別の音（FLAC）と MIDI をまとめた ZIP ができる。

## 1曲だけ作る

```sh
npm run all -- 03
```

`tracks/03/out/` に、マスター、パート別の音、MIDI、発音時刻のデータ、検査の結果ができる。

## 映像を作る

全曲を作ってから、それぞれの手順で再生ページと動画を書き出す。

- [「Thirty a Second」の MV](video/mv/README.md)
- [アルバムの紹介トレーラーとジャケット](video/trailer/README.md)
- [アルバムのページ](video/page/README.md)
