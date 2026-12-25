# seismic：地震計の記録を取って、早回しの音にする

世界中の地震計の生の記録（[FDSN の dataselect](https://www.fdsn.org/webservices/)）を取り、早回しして 48 kHz の WAV にする。できた WAV は自分の曲の `assets/` に置き、`sample("絶対パス")` で読む。同じ名前の JSON に、出どころの URL、局、期間、倍率が残る。

```sh
cd ~/album/common/seismic && npm install
node fetch.ts --net IU --sta KMBO --loc 00 --start 2018-11-11T09:34:00 --end 2018-11-11T10:05:00 --note Bb1 --period 15.64 --out ~/album/tracks/09/assets/kmbo.wav
```

| 指定 | 意味 |
| --- | --- |
| `--net` `--sta` `--loc` `--cha` | 網、局、位置、成分。`--cha` の初めの値は `BHZ`（毎秒20〜40点の上下動）。長い周期や何日分もの記録は `LHZ`（毎秒1点）、速い揺れは `HHZ`（毎秒100点）か `EHZ` |
| `--start` `--end` | 期間（世界標準時） |
| `--speed` | 早回しの倍率。2の n 乗なら n オクターブ上がる |
| `--note` と `--period` | 周期（秒）の揺れがその音名に聞こえる倍率を求める。`--speed` の代わりに使う |
| `--low` `--high` | 残す帯域。早回しする前の Hz で書く |
| `--center` | `earthscope`（初めの値）、`geofon`、`resif`、`geonet`（ニュージーランド）、`scedc` と `ncedc`（カリフォルニア）、`ingv`（イタリア） |

- 局の一覧と動いていた期間は `https://service.earthscope.org/fdsnws/station/1/query?net=IU&cha=BHZ&level=channel&format=text` で調べる。日本から太平洋、南極まで IU と II の網がある。
- 音の上限は、記録の毎秒の点数 × 倍率 ÷ 2。`LHZ` を1000倍しても 500 Hz までしか入らない。
- 遠い局ほど波は遅れて弱く届く。距離の違う局を並べると、同じ揺れの遅れと色の違いがそのまま響きになる。
- `service.iris.edu` の `timeseries`（WAV を直接返す窓口）は廃止されていて使えない。
