# voice：全曲に共通の語りの声

USGS の質問票「Did You Feel It?」の問いと答えを、1人の声が読む。問いの文は[質問票](https://earthquake.usgs.gov/data/dyfi/)の原文どおり。

- 声は [Kokoro-82M](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX-timestamped)（Apache-2.0）の `bf_emma` 5、`bf_isabella` 3、`af_nicole` 2 の割合で混ぜた1人
- `common/voice/*.wav` は電話越しの音、`common/voice/dry/*.wav` は加工していない音。どちらも 48 kHz 24 bit、ピーク -3 dBFS
- `lines.json` に、文、長さ、単語ごとの始まりと終わり（秒）がある。読み上げモデルが返した値で、実際の発音より0.1秒ほど遅い。語ごとに切るときは、波形から測る
- `*.wav` は 4 kHz より上がないので、混ざった音の中では子音を聞き違えられやすい（most が but になる）。`dry/` の同じ文から子音の高い成分だけを足すと読めるようになる
- 曲では `voiceLine("did-you-feel-it")`、加工していない音は `voiceLine("dry/did-you-feel-it")` で読む

加工（切り刻み、逆再生、残響）は自由にしてよい。声の高さは ±3 半音までにして、同じ人だと分かるようにする。

```sh
npm install
node make.ts
node make.ts were-you-asleep
```

作り直すと、全部の行を Whisper small で文字起こしして原文と比べる。1語だけの答えは、単独では聞き違いが出る。
