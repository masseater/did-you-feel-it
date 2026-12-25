# 素材の出どころと条件

録音、地震計の記録、書き出した曲はこのリポジトリに入れていない。各曲の `npm run fetch` が、下の出どころから直接取る。

## 全曲に共通の素材

| 素材 | 出どころ | 作者 | 条件 |
| --- | --- | --- | --- |
| 語りの声 | [Kokoro-82M](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX-timestamped) に [USGS の質問票](https://earthquake.usgs.gov/data/dyfi/)の問いを読ませた | hexgrad | Apache-2.0 |
| 扉のノック | [FSD50K](https://huggingface.co/datasets/Fhrozen/FSD50k) に入っている Freesound の録音 | Adam_N | CC0 |
| 記録の針（鉛筆の線） | 同上 | newagesoup | CC0 |
| 地震計の記録 | [EarthScope](https://service.earthscope.org/fdsnws/dataselect/1/)、[GEOFON](https://geofon.gfz.de/)、[RESIF](https://seismology.resif.fr/)、[GeoNet](https://www.geonet.org.nz/)、[NCEDC](https://ncedc.org/)、[INGV](https://terremoti.ingv.it/)、[ORFEUS](https://www.orfeus-eu.org/data/eida/) | 各観測網 | 公開データ。NCEDC は[出典の表記](https://doi.org/10.7932/NCEDC)を求めている |
| ドラムの単発 | [MusicRadar の無料素材](https://www.musicradar.com/news/tech/free-music-samples-royalty-free-loops-hits-and-multis-to-download) | Computer Music、Future Music | 曲の中で使うのは自由。素材のままの再配布はできない |

## 曲ごとの素材

1ファイルずつの出どころは、曲名のリンク先にある。

| 曲 | 録音と記録 |
| --- | --- |
| [01 Ten-Kilometre Clarinet](tracks/01/concept.md#素材) | VSCO 2 CE、Virtuosity Drums、VCSL（すべて CC0）、FSD50K のクラリネット（insinger と loofa。CC BY-NC 3.0）と息（otherthings と mariiao2。CC0）、[clean-breaks](https://github.com/yaxu/clean-breaks) のブレイク4本（既存曲「Amen, Brother」「Think」「Funky Drummer」「Eel Oil」の録音）、カメルーンとアルジェリアの地震計の記録 |
| [02 Thirty a Second](tracks/02/concept.md#素材) | Virtuosity Drums、VCSL、Sonic Pi、VSCO 2 CE（すべて CC0）、[Dirt-Samples](https://github.com/tidalcycles/Dirt-Samples)（条件の記載なし）、[リダウト火山の地震計の記録](https://doi.org/10.7914/SN/AV)（アラスカ火山観測所） |
| [03 Saturated](tracks/03/concept.md#素材) | Virtuosity Drums、Frankensnare、Unruly Drums、VCSL、VSCO 2 CE（すべて CC0）、[Stephen P. McGreevy の自然電波の録音](https://space.physics.uiowa.edu/plasma-wave/mcgreevy/)（条件の記載なし）、NCEDC の磁力計の記録 |
| [04 Fourteen Months](tracks/04/assets/SOURCES.md) | Black And Green Guitars、Sneaky Bass、Legato Vocal Tutorial、Swirly Drums、Virtuosity Drums、Frankensnare、Big Rusty Drums、Body Percussion、VCSL、VSCO 2 CE（すべて CC0）、[jRhodes3d](https://github.com/sfzinstruments/jlearman.jRhodes3d)（CC BY 4.0）、Freesound の寝息（CC0）、[PNSN の微動の目録](https://pnsn.org/tremor)と、地中の地震計の記録 |
| [05 Seven Passes](tracks/05/assets/SOURCES.md) | Unruly Drums、Big Rusty Drums、Virtuosity Drums、VCSL、VSCO 2 CE（すべて CC0）、[Sonic Pi](https://github.com/samaaron/supersonic/blob/main/packages/supersonic-scsynth-samples/PROVENANCE.md) のブレイク（配布元の表示は CC0。既存曲「Amen, Brother」の録音）、[Moodist](https://github.com/remvze/moodist) の夜の環境音（Pixabay Content License または CC0）、長野県松代の気圧計の記録 |
| [06 Nine Days](tracks/06/src/material/sources.ts) | VCSL、D. Smolken のコントラバス、Big Rusty Drums、Frankensnare（すべて CC0）、Karoryfer War Tuba（ロイヤリティフリー）、[NOAA PMEL の氷山の唸り](https://www.pmel.noaa.gov/acoustics/sounds.html)（米国政府の著作物）、Freesound の10本（CC0。dheming と jeo の2本は CC BY 4.0）、グリーンランドの地滑りの地震計の記録 |
| [07 P′](tracks/07/assets/samples/SOURCES.md) | Freesound の録音（CC0 と CC BY 3.0。quartertone、eardeer、sandyrb、VEXST、InspectorJ ほか）、VCSL（CC0）、35年分の地震計の記録 |
| [08 Caused by Dancing](tracks/08/assets/SOURCES.md) | [アイオワ大学の楽器の録音](https://theremin.music.uiowa.edu/MIS.html)（制限なし）、VSCO 2 CE（CC0）、[EGFxSet](https://zenodo.org/record/7044411)（CC BY 4.0）、Debian の hydrogen-drumkits（GPL-2、CC0、CC BY-SA 3.0 US）、Sonic Pi（CC0）、Freesound（CC0 と CC BY 3.0）、[Piper](https://github.com/rhasspy/piper) の [VCTK](https://datashare.ed.ac.uk/handle/10283/3443) と [LibriTTS-R](https://www.openslr.org/141/) の声（どちらも CC BY 4.0） |
| [09 Twelve Bars Off Mayotte](tracks/09/concept.md#素材の出どころと条件) | Unruly Drums、Virtuosity Drums、TheHatWithThePhat、gogodze-phu-vol-i、Swirly Drums、VCSL、Body Percussion、D. Smolken のコントラバス（すべて CC0）、[NakedDrums](https://github.com/sfzinstruments/WilkinsonAudio.NakedDrums)（CC BY 4.0）、女声の [VocalSet](https://zenodo.org/records/1442513)（CC BY 4.0）、2018年11月11日の8つの観測点の記録 |
| [10 Two Slips a Day](tracks/10/assets/SOURCES.md) | Big Rusty Drums、Unruly Drums、Virtuosity Drums、Frankensnare、VCSL、Sonic Pi、Freesound（すべて CC0）、NOAA PMEL の氷山と列車の録音（米国政府の著作物）、ウィランズ氷流の地震計の記録 |
| [11 Every Day Sunday](tracks/11/concept.md#声と素材) | 歌声合成の [CHiAKi v1.8.3](https://huggingface.co/chiakic/chiaki-diffsinger)（Vocal: CHiAKi (DiffSinger)。歌声ファイル単体の再配布はできない）、[BigSoundBank](https://bigsoundbank.com/licenses.html)（CC0）、[FreePats のピアノ](https://freepats.zenvoid.org/Piano/acoustic-grand-piano.html)（CC0）、スリランカ、長野県松代、グアムの地震計の記録、[ベルギー王立天文台のブリュッセルの地震計の記録](https://doi.org/10.7914/SN/BE) |
| [12 Still Ringing](tracks/12/concept.md#素材) | VCSL、Big Rusty Drums、Unruly Drums、Frankensnare（すべて CC0）、[DRSKit](https://github.com/sfzinstruments/DrumGizmo.DRSKit)（CC BY 4.0）、[OpenAIR の York Minster の残響](https://webfiles.york.ac.uk/OPENAIR/IRs/)（CC BY 4.0）、35日分の地震計の記録、このアルバムの11曲 |

## 映像の素材

人の動きだけが外から取ったデータで、絵、文字、紙の質感はコードが描く。出どころと、求められている表記は次の一覧にある。

- [MV](video/mv/SOURCES.md)
- [トレーラー、ジャケット、アルバムのページ](video/trailer/SOURCES.md)
