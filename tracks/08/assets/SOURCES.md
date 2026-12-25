# 素材の出どころ

`npm run fetch` で全部を取り直して切り出せる。取った元ファイルは `.raw/` に残り、2回目からは取り直さない。

## 楽器

| フォルダ | 元の録音 | 作者 | ライセンス |
| --- | --- | --- | --- |
| trumpet、alto、trombone、foghorn、upright | [Musical Instrument Samples](https://theremin.music.uiowa.edu/MIS.html) のトランペット、アルトサックス、テナートロンボーン、バストロンボーン、コントラバスのピチカート | アイオワ大学 Electronic Music Studios | 制限なし |
| piano | [VSCO 2 CE](https://github.com/sgossner/VSCO-2-CE) のアップライトピアノ（npm の [@minicut/music-samples-1](https://www.npmjs.com/package/@minicut/music-samples-1) と -2 から） | Versilian Studios | CC0 |
| cello、violin | VSCO 2 CE のチェロとバイオリンの合奏（npm の [@minicut/music-samples-2](https://www.npmjs.com/package/@minicut/music-samples-2) から） | Versilian Studios | CC0 |
| guitar | [EGFxSet](https://zenodo.org/record/7044411) の素の音（[Hugging Face の写し](https://huggingface.co/datasets/taohu/egfxset) から） | Pedroza ほか | CC BY 4.0 |

## ドラム

| ファイル | 元の録音 | 作者 | ライセンス |
| --- | --- | --- | --- |
| kit/ の全部 | ForzeeStereo（Debian の [hydrogen-drumkits](https://packages.debian.org/bookworm/hydrogen-drumkits) から。下の5行も同じ） | Vladimir Sadovnikov、Alexander Belokurov | GPL-2 |
| drum/pearl-rimshot、pearl-kick、sabian-open、sabian-crash、paiste-ride、paiste-bell | The Black Pearl 1.0 | Glen MacArthur | GPL-2 |
| drum/hand-clap | Gimme A Hand 1.0 | Glen MacArthur | GPL-2 |
| drum/millo-snare、millo-clap | Millo_MultiLayered2 | Emiliano Grilli | GPL-2 |
| drum/garage-snare | Audiophob | audiophobdubstep | CC0 |
| drum/pacific-kick | BJA_Pacific | Luc Tunguay | CC BY-SA 3.0 US |
| drum/drum-heavy-kick、bd-haus、drum-snare-hard、sn-generic、drum-cymbal-closed、drum-cymbal-open、drum-splash-hard、hat-cab、hat-metal | [supersonic-scsynth-samples](https://www.npmjs.com/package/supersonic-scsynth-samples) | Sonic Pi | CC0 |

## 足音、食器、観客

[FSD50K](https://huggingface.co/datasets/Fhrozen/FSD50k) に入っている Freesound の録音。ファイル名の数字が Freesound の番号である。

| ファイル | 元の録音 | 作者 | ライセンス |
| --- | --- | --- | --- |
| foot/421141 | [Jump_Metal_1](https://freesound.org/s/421141/) | GiocoSound | CC0 |
| foot/422751 | [Landing_Forest_1](https://freesound.org/s/422751/) | KieranKeegan | CC0 |
| foot/405112 | [WoodType_1_Footstep_LeatherBoot](https://freesound.org/s/405112/) | monte32 | CC0 |
| foot/153310 | [Boots walking](https://freesound.org/s/153310/) | felipelnv | CC BY 3.0 |
| foot/72030 | [FP_Footsteps_Boots_Concrete_Floor](https://freesound.org/s/72030/) | cmusounddesign | CC BY 3.0 |
| foot/85602 | [walk-forest02](https://freesound.org/s/85602/) | JanKoehl | CC BY 3.0 |
| cup/214187、214188、214190、214191 | [ceramicCups1](https://freesound.org/s/214187/)、[6](https://freesound.org/s/214188/)、[4](https://freesound.org/s/214190/)、[3](https://freesound.org/s/214191/) | kikuchiyo | CC0 |
| cup/60467、60470、60472 | [teasounds_click.01](https://freesound.org/s/60467/)、[.04](https://freesound.org/s/60470/)、[.06](https://freesound.org/s/60472/) | thumpmonk | CC0 |
| cup/125065、125069 | [1.wav](https://freesound.org/s/125065/)、[5.wav](https://freesound.org/s/125069/) | connersaw8 | CC0 |
| cup/389432 | [Tea Cup Clank](https://freesound.org/s/389432/) | RossBell | CC0 |
| cup/209013 | [High-pitched bowl impact with vibration](https://freesound.org/s/209013/) | OwlStorm | CC BY 3.0 |
| glass/88820 | [glsh11](https://freesound.org/s/88820/) | lsprice | CC BY 3.0 |
| crowd/shelf | [cups dishes shelf kitchen close rattling shaking tinkling earthquake](https://freesound.org/s/329555/) | luiiiiiiii | CC BY 3.0 |
| crowd/roar | [Crowd](https://freesound.org/s/184833/) | Gauraa | CC0 |
| crowd/cheer-a、cheer-b | [Crowd Cheer](https://freesound.org/s/397434/)、[Crowd Cheer II](https://freesound.org/s/397435/) | FoolBoyMedia | CC0 |
| crowd/cheer-c | [cheering and clapping crowd 2](https://freesound.org/s/221567/) | AlaskaRobotics | CC0 |
| crowd/yell-a、yell-b | [audience ClapYell 01](https://freesound.org/s/189830/)、[02](https://freesound.org/s/189831/) | klankbeeld | CC BY 3.0 |
| crowd/yay | [Crowd.Yay.Applause.25ppl.Short](https://freesound.org/s/139972/) | jessepash | CC0 |

## 声

| フォルダ | 作り方 | 元 | ライセンス |
| --- | --- | --- | --- |
| voices（alone のほか） | 読み上げ [Piper](https://github.com/rhasspy/piper) の [en_GB-vctk-medium](https://huggingface.co/rhasspy/piper-voices/tree/main/en/en_GB/vctk/medium) に、109人の声で7つの言葉を読ませた | [VCTK](https://datashare.ed.ac.uk/handle/10283/3443) | CC BY 4.0 |
| voices/alone | 同じ Piper の [en_US-libritts_r-medium](https://huggingface.co/rhasspy/piper-voices/tree/main/en/en_US/libritts_r/medium) に、904人から8人おきに選んだ109人の声で「Caused by dancing」を読ませた | [LibriTTS-R](https://www.openslr.org/141/) | CC BY 4.0 |
| chant | voices の声を `src/choir.ts` が譜面の音程と長さに合わせ、6人から数百人まで重ねた。`caused-alone` だけが alone の声 | 上の2つ | 同上 |

ノック、針、質問と答えの声は、アルバム共通の `common/hand` と `common/voice` にある。
