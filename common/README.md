# common：12曲が共通で使う制作基盤

Node 26 でそのまま動く TypeScript。依存パッケージもビルドもない。曲は `tracks/NN/src/song.ts` に1つのデータとして書き、書き出し、マスタリング、検査は基盤が受け持つ。

| フォルダ | 中身 |
| --- | --- |
| `src/` | 譜面、合成、サンプル再生、響き、マスタリング、検査 |
| [`hand/`](hand/README.md) | 作り手の癖を音にする部品。同じ手のノック、同じ針、同じ部屋 |
| [`voice/`](voice/README.md) | 全曲共通の声。`voiceLine("did-you-feel-it")` で読む |
| [`samples/`](samples/README.md) | ドラムの単発1,404個とブレイク692本を選ぶ一覧と、取り込みのスクリプト |
| [`seismic/`](seismic/README.md) | 地震計などの記録を取って早回しの WAV にする道具 |
| `example/src/song.ts` | 7つの癖を全部使った短い見本。そのまま書き出せる |

- 時刻はすべて16分音符の通し番号（`at(小節, 16分)`、小節は0から）
- 音の単位は 48 kHz の `Float32Array`、左右の組は `{ left, right }`
- すでに置いた関数の呼び出し方は変えない。足したものは末尾の更新履歴に書く

## 取り込みと更新

```sh
mkdir -p ~/album/tracks/02/src
cp -r /mnt/project-files/album/common ~/album/
```

2回目からは同じ `cp` で上書きする。`samples/packs/` は手元だけにあるので、`common` ごと消さない。

## 曲のファイル

```ts
import { adsr, at, barsOf, byTime, createGrid, defineSong, duck, hits, ladder, notes, play, produce, repeat, reverb, sample, SAW, scale, sections, strike, unison } from "../../../common/src/index.ts";

const DRUMS = "packs/dnb-essentials/D_B Essentials/Drum Hits/";
const plan = sections([["intro", 16], ["drop1", 32]]);
const grid = createGrid(174, barsOf(plan), 4);

const kick = repeat(hits("X.........X....."), 1, 48);
const snare = repeat(hits("....X.......X..."), 1, 48);
const chords = repeat(notes("B3+D4+F#4 - - - - - - . | . . . . . . . .", { bar: 16 }), 1, 32);

export default defineSong({
  track: 2,
  title: "Thirty a Second",
  bpm: 174,
  sections: plan,
  tailSec: 4,
  parts: {
    kick: { stem: "drums", kind: "drum", events: kick, render: ({ grid }) => strike(grid, kick, sample(DRUMS + "D_B Kick 10.wav")) },
    snare: { stem: "drums", kind: "drum", events: snare, render: ({ grid }) => strike(grid, snare, sample(DRUMS + "D_B Snare 15.wav")) },
    chords: {
      stem: "music",
      kind: "note",
      events: chords,
      render: ({ grid }) =>
        play(grid, chords, 0.4, ({ frequency, heldSec, length }) =>
          scale(
            ladder(unison(SAW, frequency, length, { voices: 6, cents: 14 }), 2400, { resonance: 0.1 }),
            adsr({ attack: 0.01, decay: 0.3, sustain: 0.6, release: 0.35 }, heldSec, length),
          ),
        ),
    },
  },
  stems: {
    drums: { gain: 0, sends: { room: -20 } },
    music: { gain: -8, insert: (audio) => scale(audio, duck(grid, byTime(kick, snare), { depthDb: 4 })), sends: { room: -12 } },
  },
  returns: { room: { process: (audio) => reverb(audio, { decaySec: 1.6 }) } },
  master: { lufs: -8 },
});

if (import.meta.main) void produce(import.meta.filename);
```

このドラムを鳴らすには、先に `node ~/album/common/samples/fetch.ts dnb-essentials` を実行する。`await produce(...)` と書くと自分自身の読み込みを待ち続けて止まる。

## 書き出し

```sh
node src/song.ts
node src/song.ts --draft
node src/song.ts --only=bass,lead
```

| 指定 | 結果 |
| --- | --- |
| なし | 下の表のすべて |
| `--draft` | `out/draft.mp3`、`out/events.json`、`out/report.json` |
| `--only=名前,名前` | 名前を挙げたパートだけ作り直し、残りは前回の音を使う。`--draft` と一緒に使える |

| ファイル | 中身 |
| --- | --- |
| `out/master.wav`、`out/master.mp3` | 48 kHz 24 bit、320 kbps |
| `out/stems/*.wav` | ステムとリターン。48 kHz 24 bit。全部足すとマスター前の音と同じになる |
| `out/midi/*.mid`、`out/midi/all.mid` | パート別と全部入り。区間名とテンポ入り |
| `out/events.json` | 全パートの発音時刻。MV と検査が使う |
| `out/report.json` | 検査の結果 |

## 共有フォルダへの提出

```sh
node ~/album/common/src/publish.ts ~/album/tracks/02
```

`concept.md`、`src/`、`out/`、`assets/`、`package.json` を `/mnt/project-files/album/tracks/02/` へ写し、中身が同じか確かめる。`.cache/` は写さない。

## 譜面の記法

`hits("X..x|..o.", { bar, res, vel, tag })`

| 文字 | 意味 |
| --- | --- |
| `X` `x` `o` `g` | 強さ 1、0.8、0.5、0.25 |
| `1`〜`9` | 強さ n/9 |
| `.` `-` | 休み |
| 空白、`\|` | 読みやすさのための区切り |

`notes("D2 - . ~F2! | A1+C2", { bar, res, vel, transpose, gate, tag })`

| 書き方 | 意味 |
| --- | --- |
| `F#2` `Bb1` | 音名。C4 = 60 |
| `-` | 直前の音を伸ばす |
| `.` | 休み |
| `~F2` | 前の音から滑らせる |
| `F2!` `F2?` | 強く、弱く |
| `A3+C4+E4` | 和音 |

`res` は1文字の長さ（16分音符いくつ分か）。三連符は `res: 4 / 3` や `res: 8 / 3` で書く。

`shift`、`repeat`、`within`、`without`、`transpose`、`swing(音, 54)`、`humanize(音, 種)`、`byTime(列, 列)` で組み替える。格子から意図して外す音には `free: true` を付ける。`swing` で動かした音も同じ。

## 部品

すべて `common/src/index.ts` から読み込む。`Signal` は数か、標本ごとの値の列。

| ファイル | 関数 |
| --- | --- |
| `osc.ts` | `oscillate(表, 周波数, 長さ, { phase, position, phaseMod })`、`sine`、`unison(表, 周波数, 長さ, { voices, cents, spread })`、`noise(長さ, 乱数, "pink")`、`pitchCurve(音, grid, 0, 長さ, 滑る ms)`、`SAW` `SQUARE` `TRIANGLE`、`tableFrom`、`tableFromHarmonics`、`bend` |
| `envelope.ts` | `adsr({ attack, decay, sustain, release }, 押している秒, 長さ)`、`curve([[秒, 値, 曲がり]], 長さ)`、`automate(grid, [[16分, 値]])`、`lfo(Hz, 長さ, { shape, low, high })`、`play(grid, 音, 余韻の秒, ({ frequency, heldSec, length }) => 音)` |
| `sampler.ts` | `sample("packs/…/D_B Kick 10.wav")`（`samples/` からの道）、`voiceLine("did-you-feel-it")`、`strike(grid, 打点, 音, { pitch, pan, choke, maxSec, offsetMs })`、`playZones(grid, 音, [{ midi, audio }])`、`varispeed(音, 速さ)`、`pitched(音, 半音)`、`chop(ブレイク, 16)`、`trimStart`、`layer`、`loopTo` |
| `library.ts` | `findShots({ kind, hz, tailSec })`、`findBreaks({ bpm, bars, name })`、`breakHits(ブレイク, { bar, times, tightness })`、`playBreak(grid, ブレイク, 打点, { semitones })` |
| `hand.ts` | [作り手の癖](hand/README.md)。`knockAt` `loosen` `hush` `ask` `playAsk` `settled` `needle` `seated` `vault` `cored` |
| `filter.ts` | `lowpass` `highpass`（12〜48 dB/oct）、`svf(音, "band", Hz, Q)`、`ladder(音, Hz, { resonance, drive })`、`eq(音, [{ kind, hz, db, q }])`、`comb`、`phaser`、`disperse`、`vowel(音, "a", "o", 0〜1)`、`onePole` |
| `distort.ts` | `drive(音, { shape, gainDb, bias, mix, trimDb })`、`crush`。`shape` は `tanh` `soft` `hard` `fold` `sine` `tube` `diode` `rectify` |
| `dynamics.ts` | `compress(音, { thresholdDb, ratio, attackMs, releaseMs, mix, key })`、`squash(音, { amount })`（帯域ごとに上下から潰す）、`transient(音, { attackDb, sustainDb })`、`clip`、`limit`、`gate`、`multiband`、`duck(grid, 打点, { depthDb, releaseMs })`（掛け算する音量の列） |
| `space.ts` | `reverb(音, { decaySec, size, preDelayMs, dampHz, lowCutHz })`、`impulse` と `convolveStereo`、`echo(音, { sec, feedback, pingPong })`、`chorus`、`haas`、`pan` |
| `measure.ts` | `loudness`、`truePeak`、`bandLevels`、`strongestHz(音, 下限, 上限)`、`correlation`、`sideBelow` |
| `core.ts` | `db`、`hz`、`midi`、`sum`、`scale`、`mixInto`、`slice`、`reverse`、`fade`、`normalize`、`width`、`random(種)`、`seconds` |
| `wav.ts` | `readAudio(道)`（形式を問わず 48 kHz ステレオにする）、`writeWav` |

`render` に渡る `random("種")` は曲番号とパート名を混ぜた乱数で、同じソースからは同じ音になる。

## ミックスの流れ

パートを足してステムにし、`insert`、`gain`（dB）の順に通す。`sends` はその後の音をリターンへ送る量（dB）。リターンの `process` は響きだけを返す。

マスターは、22 Hz より下を切る、110 Hz より下を左右まとめる、`eq`、`prepare`、`glueDb`、目標のラウドネスまで押し込むクリップとリミッターの順。`master: { lufs, eq, glueDb, clipSoftness, clipOverDb, prepare }`。

押し込みは 6〜9 dB に収まるように、ステムの山を先に削っておく。大きいほど歪む。

## パート別の音声

`out/stems/` には、マスターの処理を通す前のステムとリターンを書き出す。どちらも名前がファイル名になるので、ステムとリターンに同じ名前は付けられない。山が -1 dBFS を超えるステムが1本でもあれば、釣り合いを保つために全部を同じ量だけ下げる。下げた量は `report.json` の `stemTrimDb` に残る。

## 検査

| 項目 | 合格 |
| --- | --- |
| 音割れ | 0 サンプル |
| トゥルーピーク | -1.0 dBTP 以下 |
| 統合ラウドネス | 目標 ±0.7 |
| 打点 | 95% 以上が見つかり、ずれの中央値 8 ms 以内、ばらつき 2 ms 以内。`kind: "drum"` のパートごと |
| 拍の格子 | `free` の付かない音が16分、三連符、32分の格子に乗っている |
| 半音のぶつかり | 60 ms 以上重なる短2度と短9度が0組。狙ったものは `allowedClashes: [{ parts: ["a", "b"], reason: "…" }]` |
| 帯域の釣り合い | 一番大きい区間の帯域ごとの割合（dB）が sub -12〜-1.5、bass -13〜-2.5、lowMid -15〜-5、mid -19〜-5.5、highMid -21〜-7、presence -24〜-11、air -27〜-10 に入る |
| 100 Hz 以下の広がり | -15 dB より小さい |
| 左右の相関 | 0.15 より大きい |
| 癖の6項目 | [hand/README.md](hand/README.md) の表 |
| 落ちで大きくなる | `tag: "knock"` の次の小節から8小節の音量が、直前の8小節（ノックまで）より 2 LU 以上大きい。盛り上げと同じ音量のまま落ちると、落ちた瞬間に大きくならない |

帯域の幅は、市販のダーク系ローラー27曲の落ちを同じ測り方で測った `../reference/rollers.json` から決めた。中央値は sub -3.5、bass -6.5、lowMid -9.6、mid -11.2、highMid -13.7、presence -15.9、air -16.1 で、一番大きい8小節は -6.9 LUFS、キックとスネアの山の差は 0.4 dB、相関は 0.89 である。

`sounding` は、譜面の音より高く鳴る音色の差（半音）。検査と MIDI に足される。

## 更新履歴

- 2026-12-25：最初の版。譜面、書き出し、合成、サンプル再生、残響、マスタリング、検査
- 2026-12-25 16:20：`hand/`、`hand.ts`、癖の検査、`example/` を追加。`voice/`、`samples/`、`library.ts` を追加。帯域の幅を市販曲の測定値に合わせた。MP3 の演奏者名を Proof Mass にした。`publish.ts` を修正（共有フォルダは音声ファイルに出どころの情報を書き足すため、音の部分だけを比べる）
- 2026-12-25 16:40：検査に「落ちで大きくなる」を追加。曲番号0の試作では癖の検査を飛ばす
- 2026-12-25 16:45：共通の小部屋（`vault`、`vaultImpulse`）の響きを修正。310 Hz と 742 Hz の胴鳴りが出るようになり、同じ設定でも前の版より低く太く聞こえる。`eq` は知らない `kind` を渡すとエラーで止まる
- 2026-12-25 17:20：癖の検査が、譜面の数だけでなく、マスターで聞こえるかを測る。ほどけるフィルは埋もれた小節の番号、針は落ちの穴での大きさ、四音の問いは譜面の高さの強さが出る
- 2026-12-25 17:25：`seated` の部屋の響きが元の音の終わりで切れていたのを直した（返る音が 0.8 秒長くなる）。発音時刻から離れた鋭い段差を探し、報告に時刻を出す
- 2026-12-25 17:45：MIDI が、半音の間の音をピッチベンドで正しい高さに書く（それまでは近い半音に丸めていた）。半音ちょうどの音だけのパートは前の版と同じファイルになる。MP3 の書き出しを `mp3.ts` に分けた。`seismic/fetch.ts` に `--center ingv` を足し、標本のない区切りと記録の途切れで止まらないようにした。パート別の音声は、山が -1 dBFS を超えないように全部を同じ量だけ下げて書き出す（それまでは 0 dBFS を超えた分が割れていた）
- 2026-12-25 20:55：ほどけるフィルの検査を、3か所以上から「3か所以上で、書いたうちの8割以上が聞こえる」へ上げた。10か所のうち3か所しか聞こえない曲が通っていたため
- 2026-12-25 22:20：MP3 が WAV より最大 1.4 LU 小さくなっていたのを直した。曲全体を下げる代わりに、変換で跳ねた所の前後4ミリ秒だけを下げる。検査に「MP3 の音量」（WAV との差 0.1 LU 以内）を足した。仮音源（`--draft`）の MP3 はこの調整をせず、そのまま変換する
- 2026-12-25 23:30：ステムとリターンが同じ名前だと、書き出しの初めにエラーで止まる（それまでは `out/stems/` の片方が消えていた）
