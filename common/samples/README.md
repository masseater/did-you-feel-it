# samples：ドラムの単発とブレイク

[MusicRadar の無料素材](https://www.musicradar.com/news/tech/free-music-samples-royalty-free-loops-hits-and-multis-to-download)7袋を取り込み、全部の音を測って選べるようにした。

```sh
node fetch.ts dnb-essentials drums
```

| 袋の名前 | 中身 | 大きさ |
| --- | --- | --- |
| `drums` | 生ドラムと電子ドラムの単発。キットごとに強さ違いがそろう | 343 MB |
| `dnb-essentials` | ドラムンベース用の単発とブレイク、効果音 | 280 MB |
| `breaks` | 73〜132 BPM の生ブレイク。加工なしと加工済み | 170 MB |
| `jungle90s` | 158〜172 BPM のジャングルのブレイク | 166 MB |
| `bespoke` | 120、130、140、170 BPM のブレイク | 126 MB |
| `household` | 台所や部屋の打音 | 98 MB |
| `dnb170` | 170 BPM のドラムンベースのブレイク | 73 MB |

名前を付けずに実行すると全部取る。`packs/` は共有フォルダへ写さず、各自のコンテナで取る。

- 使ってよいのは、単発、効果音、ドラムだけのブレイクである。袋にあるベース、シンセ、パッド、旋律のループは使わない。音色と旋律はコードで作る。
- 条件は「曲に使うのは自由（商用も可）、素材としての再配布は不可」。渡すソースコードには素材を入れず、`fetch.ts` で取り直す形にする。
- 共有フォルダで選んだ単発を渡し合うことはできる。使ったファイルの名前は `concept.md` に残す。

## 選び方

```ts
import { breakHits, findBreaks, findShots, playBreak, sample, strike } from "../../../common/src/index.ts";

const kicks = findShots({ kind: "kick", hz: [45, 60], tailSec: [0.1, 0.25] });
const audio = strike(grid, kick, sample(kicks[0]!.file));

const row = findBreaks({ name: "Drum_Break01(" })[0]!;
const loop = playBreak(grid, row, breakHits(row, { bar: 8, times: 4, tightness: 0.7 }), { semitones: 3 });
```

`findShots` は `shots.json`（1,404個）から、`findBreaks` は `breaks.json`（692本）から探す。

| 値 | 意味 |
| --- | --- |
| `kind` | `kick` `snare` `hat` `hat-open` `hat-pedal` `ride` `crash` `cymbal` `rim` `sidestick` `flam` `tom` `clap` `shaker` `tambourine` `perc` `fx` `other` |
| `hz` | 一番強い周波数。キックとスネアの音程合わせに使う |
| `centroidHz` | 明るさ |
| `tailSec` | 山から 30 dB 下がるまでの長さ |
| `attackMs` | 立ち上がりの長さ。5 を超えると打点の検査で遅れて見える |
| `width` | 左右の広がり。0 がモノラル |

ブレイクの `hits` は、打点ごとの秒、16分音符での位置、キック・スネア・ハットの別、強さである。`breakHits` に渡す `tightness` は、1で完全に格子へ寄せ、0で元の揺れのまま鳴らす。`playBreak` は1打ずつ切って鳴らすので、並べ替えても、テンポを変えても音程が変わらない。

測った中で芯がはっきりしていたもの。

| 種類 | ファイル（`packs/` から） |
| --- | --- |
| キック | `dnb-essentials/D_B Essentials/Drum Hits/` の `D_B Kick 10`、`D_B Kick 01`、`Jungle Kick 06`、`Jungle Kick 16`、`Jump Up Kick 04` |
| スネア | 同じフォルダの `D_B Snare 15`、`D_B Snare 14`、`Jungle Snare 16`、`Jungle Snare 02` |
| 生のスネア | `drums/musicradar-drum-samples/Drum Kits/` の `Kit 3 - Acoustic/CyCdh_K3Snr-09`、`Kit 14 - Acoustic/CYCdh_K5-Snr02` |

曲どうしで同じ単発ばかりにならないように、上の表から選ぶときも重ねる相手や音程を変える。

`node catalog.ts` で `shots.json` と `breaks.json` を測り直せる（全部の袋が要る）。
