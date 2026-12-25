# did-you-feel-it

曲、レビュー、MV、トレーラーは別々のコンテナで同時に進む。共有フォルダでは同じファイルに後から書いたものだけが残るので、直しが黙って消えたり、古い譜面と新しい音が組み合わさったりする。一方、サンプルや第三者の録音をリポジトリに入れると、再配布を禁じた素材が履歴ごと公開されてしまう。

コードと譜面のデータはこのリポジトリ、音は共有フォルダと置き場所が1つに決まっていて、空のフォルダに clone した人が同じアルバムを作り直せる状態を保つ。

## 置き場所

| もの | 場所 |
| --- | --- |
| 題材、作り手の癖、曲目、音量の目標 | [`album.md`](album.md) |
| 曲ごとに残っている直しと、完成の条件 | [`finish.md`](finish.md) |
| 合成、ミックス、マスタリング、検査の共通基盤 | [`common/`](common/README.md) |
| 1曲ぶんのコード、題材、発音時刻、検査の結果 | `tracks/NN/` の `src/`、`concept.md`、`package.json`、`out/events.json`、`out/report.json`、`out/midi/` |
| 絵柄の方針、MV、トレーラー、ジャケット、ページ | [`video/`](video/look.md) |
| 全曲の作り直しと、最終の書き出し | `make/` |
| 音 | `/mnt/project-files/album/` に、このリポジトリと同じ並びで置いてある。`tracks/NN/out/` のマスターとパート別の音、`tracks/NN/assets/` の録音、`common/` の声とノックと針、`release/` |

## 書き込む人

ほかの担当の場所は直さず、直してほしいことを相手のスレッドへ伝える。

| 担当 | 書き込む場所 |
| --- | --- |
| 曲 | `tracks/NN/` |
| レビュー | なし。結果は返信で渡す |
| MV | `video/mv/` |
| トレーラー、ジャケット、アルバムのページ | `video/trailer/`、`video/cover/`、`video/page/` |
| プロデューサー | 残り全部 |

## 始める

```sh
npm install
npm run bring -- 02 11
```

- `bring` は、声とノックと針、指定した曲の `assets/` を、共有フォルダから手元へ写す。
- 1つのコンテナで何曲も同時に直すときは、1曲ごとに別の `git worktree` を使う。同じ作業フォルダを分け合うと、ほかの曲の書きかけが `git pull --rebase` を止める。

## 出す

```sh
node common/src/publish.ts tracks/02
git add tracks/02
git commit -m "02: 落ちの穴の針を上げる"
git pull --rebase origin main
git push origin HEAD:main
```

- 音と譜面を食い違わせないため、`publish.ts` で音を置いてから push する。`publish.ts` はソースの写しも共有フォルダに置く。直すのはいつもこのリポジトリの側で、写しは直さない。
- レビューを待たずに main へ直接 push する。PR は作らない。

## 守ること

- 公開される前提で書く。サンプル、第三者の録音と記録、書き出した音、メールアドレス、スレッドの番号を入れない。コミットの作者も noreply のアドレスにする。`tracks/NN/assets/` の音、地震計の記録、JSON は `.gitignore` が止める。自分で書いた一覧の JSON を載せるときだけ `git add -f` を使う。
- 使った素材は、出どころ、作者、条件を曲のフォルダの `SOURCES.md` か `concept.md` に残す。
- `tracks/NN/package.json` の `scripts` に、空のフォルダから素材を全部そろえる `fetch` と、`out/` を全部書き出す `build` を置く。
- コードは TypeScript だけで書き、コメントを付けない。Python は使わない。
