# 記録と録音の出どころ

| 置き場所 | 中身 | 取得元 | 条件 |
| --- | --- | --- | --- |
| tremor/detections.json | 微動の発生時刻、緯度、経度、エネルギー 12018 件 | https://tremorapi.pnsn.org/api/v3.0/events?starttime=2025-09-16T07:00:00&endtime=2025-10-19T09:55:06&format=csv | 太平洋北西部地震観測網（PNSN）の公開目録 |
| tremor/west.flac | 地中の地震計 PB.B003 の上下動を 150 倍速にした音 | https://service.earthscope.org/fdsnws/dataselect/1/query?net=PB&sta=B003&loc=--&cha=EHZ&starttime=2025-10-03T07:47:00&endtime=2025-10-03T09:38:00 | EarthScope の公開記録 |
| tremor/center.flac | 地中の地震計 PB.B005 の上下動を 150 倍速にした音 | https://service.earthscope.org/fdsnws/dataselect/1/query?net=PB&sta=B005&loc=--&cha=EHZ&starttime=2025-10-03T07:47:00&endtime=2025-10-03T09:38:00 | EarthScope の公開記録 |
| tremor/east.flac | 地中の地震計 PB.B001 の上下動を 150 倍速にした音 | https://service.earthscope.org/fdsnws/dataselect/1/query?net=PB&sta=B001&loc=--&cha=EHZ&starttime=2025-10-03T07:47:00&endtime=2025-10-03T09:38:00 | EarthScope の公開記録 |
| breath/*.flac | 眠っている人の寝息 | https://freesound.org/s/318611/ | CC0 |
