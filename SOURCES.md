# 素材の出どころと条件

録音、地震計の記録、書き出した曲はこのリポジトリに入れていない。各曲の `npm run fetch` が、下の出どころから直接取る。

## 全曲に共通の素材

| 素材 | 出どころ | 作者 | 条件 |
| --- | --- | --- | --- |
| 語りの声 | [Kokoro-82M](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX-timestamped) に [USGS の質問票](https://earthquake.usgs.gov/data/dyfi/)の問いを読ませた | hexgrad | Apache-2.0 |
| 扉のノック | [FSD50K](https://huggingface.co/datasets/Fhrozen/FSD50k) に入っている Freesound の録音 | Adam_N | CC0 |
| 記録の針（鉛筆の線） | 同上 | newagesoup | CC0 |
| 地震計の記録 | [EarthScope](https://service.earthscope.org/fdsnws/dataselect/1/)、[GEOFON](https://geofon.gfz.de/)、[RESIF](https://seismology.resif.fr/)、[GeoNet](https://www.geonet.org.nz/)、[NCEDC](https://ncedc.org/)、[INGV](https://terremoti.ingv.it/) | 各観測網 | 公開データ。NCEDC は[出典の表記](https://doi.org/10.7932/NCEDC)を求めている |
| ドラムの単発 | [MusicRadar の無料素材](https://www.musicradar.com/news/tech/free-music-samples-royalty-free-loops-hits-and-multis-to-download) | Computer Music、Future Music | 曲の中で使うのは自由。素材のままの再配布はできない |

## 曲ごとの素材

1ファイルずつの出どころは、曲名のリンク先にある。

| 曲 | 録音と記録 |
| --- | --- |
| [03 Saturated](tracks/03/concept.md#素材) | Virtuosity Drums、Frankensnare、Unruly Drums、VCSL、VSCO 2 CE（すべて CC0）、[Stephen P. McGreevy の自然電波の録音](https://space.physics.uiowa.edu/plasma-wave/mcgreevy/)（条件の記載なし）、NCEDC の磁力計の記録 |
| [06 Nine Days](tracks/06/src/material/sources.ts) | VCSL、D. Smolken のコントラバス、Big Rusty Drums、Frankensnare（すべて CC0）、Karoryfer War Tuba（ロイヤリティフリー）、[NOAA PMEL の氷山の唸り](https://www.pmel.noaa.gov/acoustics/sounds.html)（米国政府の著作物）、Freesound の10本（CC0。dheming と jeo の2本は CC BY 4.0）、グリーンランドの地滑りの地震計の記録 |
| [07 P′](tracks/07/assets/samples/SOURCES.md) | Freesound の録音（CC0 と CC BY 3.0。quartertone、eardeer、sandyrb、VEXST、InspectorJ ほか）、VCSL（CC0）、35年分の地震計の記録 |
| [08 Caused by Dancing](tracks/08/assets/SOURCES.md) | [アイオワ大学の楽器の録音](https://theremin.music.uiowa.edu/MIS.html)（制限なし）、VSCO 2 CE（CC0）、[EGFxSet](https://zenodo.org/record/7044411)（CC BY 4.0）、Debian の hydrogen-drumkits（GPL-2、CC0、CC BY-SA 3.0 US）、Sonic Pi（CC0）、Freesound（CC0 と CC BY 3.0）、[Piper](https://github.com/rhasspy/piper) の VCTK の声（CC BY 4.0） |
| [10 Two Slips a Day](tracks/10/assets/SOURCES.md) | Big Rusty Drums、Unruly Drums、Virtuosity Drums、Frankensnare、VCSL、Sonic Pi、Freesound（すべて CC0）、NOAA PMEL の氷山と列車の録音（米国政府の著作物）、ウィランズ氷流の地震計の記録 |
| [12 Still Ringing](tracks/12/concept.md#素材) | VCSL、Big Rusty Drums、Unruly Drums、Frankensnare（すべて CC0）、[DRSKit](https://github.com/sfzinstruments/DrumGizmo.DRSKit)（CC BY 4.0）、[OpenAIR の York Minster の残響](https://webfiles.york.ac.uk/OPENAIR/IRs/)（CC BY 4.0）、35日分の地震計の記録、このアルバムの11曲 |
