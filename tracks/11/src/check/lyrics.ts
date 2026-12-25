import { execFileSync } from "node:child_process";
import { env, pipeline } from "@huggingface/transformers";
import { grid } from "../form.ts";

env.cacheDir = process.env.HF_CACHE ?? "/tmp/hf";
const PHRASES: ReadonlyArray<readonly [from: number, to: number, text: string]> = [
  [14, 21, "改札を抜ける階段を降りる車輪が歌う橋が震える歓声が跳ねる地面が眠る"],
  [21, 28, "僕らは歩く歩いて揺らす誰も気づかない針だけ知ってる星が震えてる地面が眠る"],
  [28, 35, "君のスニーカー二段とばしで駆けあがる音僕のドアの前止まる音がするまた来週ね"],
  [35, 42, "月曜が来なかった火曜も来なかった水曜も木曜も金曜も"],
  [43, 45, "And every day is Sunday"],
  [45, 47, "部屋で耳をすましてる"],
  [47, 49, "And every day is Sunday"],
  [49, 51, "時計だけが歩いてる"],
  [51, 53, "And every day is Sunday"],
  [53, 55, "遠い音が近くなる"],
  [55, 59, "この静けさの半分は君の足音だった"],
  [75, 83, "冷蔵庫が歌ってる天井を裸足がわたるとなりのピアノは同じところでつまずく"],
  [83, 91, "やかんが鳴るまえの静けさを聞いてる遠い海の底の揺れが昼間に届く"],
  [91, 98, "ずっと鳴ってたんだね聞こえなかっただけでずっとそこにいたんだねいたんだね"],
  [99, 101, "And every day is Sunday"],
  [101, 103, "君も窓を開けている"],
  [103, 105, "And every day is Sunday"],
  [105, 107, "壁のむこう笑ってる"],
  [107, 109, "And every day is Sunday"],
  [109, 111, "地球ひとつ鳴っている"],
  [111, 115, "この静けさの半分は君の足音だった"],
  [117, 119, "揺れていたのは"],
  [121, 123, "地面じゃなくて"],
  [125, 129, "僕らのほうだった"],
  [137, 139, "君が歩き出す"],
  [140, 142, "And every day was Sunday"],
  [142, 144, "街が靴を履いている"],
  [144, 146, "And every day was Sunday"],
  [146, 148, "道がみんな歌いだす"],
  [148, 150, "And every day was Sunday"],
  [150, 152, "僕は耳を忘れない"],
  [152, 156, "この騒がしさのどこかに君の足音がある"],
  [159, 161, "And every day was Sunday"],
  [161, 166, "改札を抜ける階段を降りる車輪が歌う橋が震える歓声が跳ねる"],
  [166, 168, "And every day was Sunday"],
  [168, 173, "僕らは歩く歩いて揺らす誰も気づかない針だけ知ってる星が震えてる"],
  [173, 175, "また来週ね"],
  [175, 179, "君のスニーカー二段とばしで駆けあがる音僕のドアの前"],
];
const SPELLINGS: ReadonlyArray<readonly [string, string]> = Object.entries({ 僕: "ぼく", 君: "きみ", 誰: "だれ", 眠: "ねむ", 震: "ふる", 窓: "まど", 開け: "あけ", 隣: "となり", 静けさ: "しずけさ", 足音: "あしおと", 唄: "歌", 降り: "おり", 前: "まえ", "2段": "二段", 飛ば: "とば", 向こう: "むこう", 鳴る: "なる", 鳴って: "なって", 駆け: "かけ", 上が: "あが", 出す: "だす", 歩き出: "歩きだ", 澄ま: "すま", 済ま: "すま", 渡る: "わたる", 届く: "とどく", 聴: "聞", 裸足: "はだし", 一つ: "ひとつ", 感性: "歓声", 完成: "歓声" });
const plain = (text: string): string => SPELLINGS.reduce((made, [from, to]) => made.replaceAll(from, to), text.replaceAll(/[\s.,!?、。「」…・]/gu, "").toLowerCase());

const [file = new URL("../../.cache/draft.wav", import.meta.url).pathname, ...bars] = process.argv.slice(2);
const hear = (model: string) => pipeline("automatic-speech-recognition", "onnx-community/" + model, { dtype: { encoder_model: "q8", decoder_model_merged: "q8" } as never, device: "cpu" });
const chosen = PHRASES.filter(([bar]) => bars.length === 0 || bars.includes(String(bar)));
const isEnglish = (text: string): boolean => /^[a-z]/iu.test(text);
for (const english of [false, true]) {
  const lines = chosen.filter(([, , text]) => isEnglish(text) === english);
  if (lines.length === 0) continue;
  const listen = await hear(english ? "whisper-small.en" : "whisper-large-v3-turbo");
  for (const [from, to, text] of lines) {
    const start = Math.max(0, grid.sec(from * 16) - (english ? 0 : 0.15));
    const cut = ["-v", "error", "-ss", String(start), "-t", String((to - from) * grid.barSec + (english ? -0.05 : 0.35)), "-i", file, "-ac", "1", "-ar", "16000", "-f", "f32le", "-"];
    const raw = execFileSync("ffmpeg", cut, { maxBuffer: 1 << 30 });
    const { text: got } = (await listen(new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)), (english ? {} : { language: "japanese", task: "transcribe" }) as never)) as { text: string };
    console.log(String(from).padStart(4) + (plain(got) === plain(text) ? "  読める  " : "  違う    ") + got.trim() + (plain(got) === plain(text) ? "" : "  ←  " + text));
  }
  await listen.dispose();
}
