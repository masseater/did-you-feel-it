# 素材の出どころ

音楽生成 AI は使っていない。録音はリポジトリに入れず、`npm run fetch` で下の配布元から1つずつ取り寄せる。ファイルごとの取り寄せ先、版、切り出す長さは [`src/assets.ts`](../src/assets.ts) にある。

| フォルダ | 中身 | 配布元 | 条件 |
| --- | --- | --- | --- |
| `breaks/amen.flac` | アーメンブレイク4小節 | [Sonic Pi のサンプル集](https://github.com/samaaron/supersonic/blob/main/packages/supersonic-scsynth-samples/PROVENANCE.md) の `loop_amen_full`（[元の投稿](http://freesound.org/people/gowers/sounds/202537/)） | 配布元の表示は CC0。原曲は The Winstons「Amen, Brother」（1969年） |
| `drums/kick_heavy.flac` | キックの低い芯 | 同じサンプル集の `drum_heavy_kick` | CC0 |
| `drums/kick_in_*`、`kick_out_*`、`snare_*` | 生のキックとスネア | [karoryfer unruly-drums](https://github.com/sfzinstruments/karoryfer.unruly-drums) | CC0 |
| `drums/crack_*` | スネアの破裂音 | [karoryfer big-rusty-drums](https://github.com/sfzinstruments/karoryfer.big-rusty-drums) | CC0 |
| `drums/ghost_*`、`hat_*`、`ride_*`、`crash_*` | ゴースト、ハット、シンバル | [Virtuosity Drums](https://github.com/sfzinstruments/virtuosity_drums) | CC0 |
| `drums/cymbal_*`、`perc/`、`chimes/` | 吊りシンバル、シェイカー、スリットドラム、ハンドチャイム、ビブラフォン、マークツリー、ゴング | [VCSL](https://github.com/sgossner/VCSL) | CC0 |
| `horn/`、`strings/`、`bows/` | ホルン、トロンボーン、バイオリン、ビオラ（長く弾く音と短く弾く音） | [VSCO 2 Community Edition](https://github.com/sgossner/VSCO-2-CE) | CC0 |
| `air/bd_boom.flac`、`misc_cineboom.flac`、`perc_door.flac` | 噴火の一撃とドア | 上の Sonic Pi のサンプル集 | CC0 |
| `air/crickets.flac`、`wind.flac`、`waves.flac`、`wind-chimes.flac` | 夜の環境音 | [Moodist](https://github.com/remvze/moodist) | Pixabay Content License または CC0 |
| `pressure/majo.f32` | 長野県松代（IU.MAJO）の気圧計、2022年1月15日から21日 | [EarthScope](https://service.iris.edu/fdsnws/dataselect/1/)。`src/pressure-fetch.ts` で取り直せる | 公開データ |

共通基盤から使ったもの。

| もの | 出どころ |
| --- | --- |
| ノックと針の音 | [FSD50K](https://huggingface.co/datasets/Fhrozen/FSD50k) の CC0 の録音（Adam_N、newagesoup） |
| 問いと答えの声 | [Kokoro-82M](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX-timestamped)（Apache-2.0）の読み上げ |
