# 描画部品

煤を付けた紙を針で引っかく絵を、ブラウザの WebGL2 で描く部品です。MV とトレーラーで共有します。ライブラリは使いません。絵の決まりは [look.md](../../look.md) にあります。

## 考え方

- 絵は再生位置だけで決まる。線はすべて、場面を作るときに「紙のどこに、いつ刻まれたか」として用意し、毎コマは生まれた分だけを描く
- 針先は画面の同じ場所に固定する。動くのは紙で、`View.at` に「いま針先の下にある紙の位置」を渡す
- 紙は縦の軸で回る筒に巻いてある。線を少しずつ下げながら描く（らせん）と、前の周の線が自然に上の行になる
- 人は動きの記録から取った姿勢で、打撃が鳴った時刻の姿勢だけを刻む

## 単位

| もの | 単位 |
| --- | --- |
| 紙の座標 | 右と上が正。人の身長 1 m を 330 とする（`SIZE`） |
| 画面の座標 | 左下が原点の画素。`View.tip` は針先の画素位置 |
| 時刻 | 曲の頭からの秒 |
| 姿勢 | m。+x が顔の向き、+y が上、+z が手前（右半身） |

## 部品

| ファイル | 中身 |
| --- | --- |
| `src/stage.ts` | `Stage`。`begin()` で線の描き込みを始め、`trace.draw` と `cast.draw` を重ね、`finish(view, paper)` で紙に焼き付ける |
| `src/view.ts` | `View` と `flatView`、`project`。`drum` を 0 にすると平らな紙、正の値にするとその半径の筒 |
| `src/track.ts` | `Track(from, to, speed, rise, { writings })`。紙の進み方。`x(sec)`、`y(sec)`、`when(x)`、`ground(x)`。ほかに `mix`、`smooth`、`glide` |
| `src/trace.ts` | `Trace` は折れ線。`add(x, y, wave, birth)` と `lift()`。描くときに `swing` で波の高さを決め、`tapered` にすると `wave` が太さの倍率になる。`flat` にすると、重なったところを足さずに明るいほうを取る。遠景で `step: 2` に間引く線は、`lift(4)` で切らないと行の端どうしが横線でつながる |
| `src/cast.ts` | `Cast.expose({ pose, x, y, size, birth, … })` で姿勢を1つ刻む。`CastPainter.draw` に描く番号を順番どおり渡す（後のものほど手前） |
| `src/figure.ts` | `engraved(inner, { prop, fine, head, arms, neck, crown })` が人の線の束を作る。`inner` は胴の内側の線の数。遠景は 2、近景は 6〜9、接写は `fine: 2`。身長が 100 画素を切る豆粒の人は `engraved(0, { fine: 0.4 })`。画面に収まらない大きさの人は、古い姿勢だけ `arms: false` で腕を省くと、輪郭が布の折り目のように並ぶ。顔の接写では `neck: [喉, うなじ]` を渡すと、胴の内側の線が襟で止まり、首が前後の輪郭だけになる。値は輪郭を止める高さで、3.4〜3.9。頭のてっぺんで前後の輪郭の太さが段になるときは `crown` で合わせる。光の当たり方で変わり、寝ている横顔は 0.35、起きている横顔は -0.1 |
| `src/pose.ts` | `strike` で姿勢を取り出し、`nod` で頭の角度を決める（必ず呼ぶ。0.1 が正面、大きいと上向き、負で首から前へ下がる）。`plant` は足を地面の高さに合わせ、`stand` は両足を前後に置いた立ち姿にし、`holdCup`、`sip`、`toFloor`、`swingTool`、`oneHand`、`hang` は持ち物を持たせる |
| `src/people.ts` | `posed(moves, name, place)`。動き、持ち物、頭の角度を組にした人の一覧。`place` は繰り返す動きでは周期の数、1回きりの動きでは秒 |
| `src/prints.ts` | `Prints.press(kind, { sec, x, y, long, turn, side })` が上から見た足跡。`kind` は `shoe`、`small`、`heeled`、`bare`、`paw`、`bird`、`cane`、`blot`。`fill()` を先に `shade: 0.34` で、`trace()` を後に、どちらも `tapered: true` で描く |
| `src/hand.ts` | `write(text)` が手書きの1本線を返す。英字、数字、主な記号を書ける |
| `src/paper.ts` | 煤、紙、灰、針、筒の陰、ニス |
| `mocap/` | CMU の BVH から動きを切り出して1つのファイルに詰める道具 |

`Paper` の主な値。

| 値 | 意味 |
| --- | --- |
| `bottom`、`top`、`soft` | 煤が付いている範囲（紙の座標）と、端のぼけ幅。外は白い紙 |
| `ash` | 0 で煤の黒い紙に白い傷、1 で白い紙に黒い灰の線 |
| `fall` | `ash` が 1 のとき、0 から 1 へ上げると灰が積もって黒へ戻る。線の白黒は紙に合わせて自動で入れ替わる |
| `front` | 白く吹き飛ばす爆発の輪。中心と半径 |
| `gain` | 傷の濃さ。小さいほど細い線が明るい。引きの絵で下げる |
| `needle` | 角度、大きさ、浮き、揺れ。`show: 0` で消える |
| `lamp` | 筒の陰。環境光、横からの光、正面の光、部屋の明るさ |
| `glaze` | 琥珀色のニス。`far: 1` で、遠景に合う大きなむらの流れ際になる |
| `tide` | 下から満ちてくる煤の高さ。`ash` が 1 の紙を、線を残したまま下から黒へ戻す |
| `sides` | 左右の煤の切れ目（紙の座標）。平らな1枚の紙として見せるときに使う |
| `layer` | 平らに折り返した紙で、指定した区間の行だけを白い灰の層にする |

## 最小の例

```ts
const stage = new Stage(canvas);
const moves = readMoves(await (await fetch("clips.bin")).arrayBuffer());
const track = new Track(0, 10, () => 460);
const line = new Trace();
for (let i = 0; i < track.count; i++) line.add(track.xs[i]!, track.ys[i]!, 0, i / track.rate);
const cast = new Cast();
for (const sec of [1, 2, 3]) cast.expose({ pose: posed(moves, "sweeper", sec / 2), x: track.x(sec) - 140, y: 0, size: 330, birth: sec, until: sec + 0.02, bold: 2.8, thin: 1.9, fade: 0.35, body: 0.8 });
const mesh = engraved(5, { prop: "broom" });
const points = line.table(stage.gl);
const poses = cast.table(stage.gl);

const view = { tip: [1350, 250], at: [track.x(now), 0], zoom: 1, drum: 1290, turn: 0.4, lean: 0.1, reach: 6450 };
const shared = { view, size: stage.size, now, grain: stage.grain.texture };
stage.begin();
stage.trace.draw({ ...shared, points, first: 0, last: line.upTo(now), line: { width: 1.8, press: 0.3, shade: 1 } });
stage.cast.draw({ ...shared, poses, mesh, which: [0, 1, 2], ink: { width: 1, veil: 0.85, press: 0.42 }, light: [-0.6, 0.4, 0.5] });
stage.finish(view, { bottom: -600, top: 700, soft: 34, ash: 0, needle: { angle: 0.13, scale: 1, lift: 0, show: 1 } });
```

## 1曲を1枚の紙に収める

筒を切り開いた1枚の紙は、長い1本の線を決まった幅で折り返して作ります。MV の最後の引きは [`../src/strata.ts`](../src/strata.ts) がそれで、`foldOf(around, end, margin)` が紙の座標を行へ折り返し、`strata` が曲全体の波形と人を行の上に並べ、`lods` が見る距離ごとに人の線の数を変え、`between` が1点を固定したまま引きます。1曲を1行にするトレーラーの紙も、`around` を1曲の長さにすれば同じ部品で組めます。

## 見え方のこつ

- 1発を1つの姿勢だけで刻むより、少し後の姿勢を4〜7個、弱く先に重ねると、揺れの余韻と動きの向きが出る
- 重ねる順は、弱い姿勢が先、主の姿勢が最後。`Cast` は渡した番号の順に描く
- 引きの絵では線が1画素を切って暗くなる。`ink.width` と線の太さを `zoom ** -0.64` 倍し、`gain` を 0.5 まで下げる
- 白い余白が画面に入ると黒が締まる。煤の範囲は行のすぐ外で終わらせる
- 顔が手前や奥を向く姿勢は `nod` が横顔へ寄せる。体ごと正面を向く区間は避ける

## 決まり

- 乱数は使わず、必要なら番号から計算する。同じ時刻は必ず同じ絵になる
- `Date` や前のコマの状態を絵に使わない
- コードにコメントを書かない
