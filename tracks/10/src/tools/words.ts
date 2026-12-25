import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";

const NAME = "sherpa-onnx-whisper-small.en";
const sources = new URL("../../.sources/", import.meta.url).pathname;
const model = sources + NAME + "/";
mkdirSync(sources, { recursive: true });
if (!existsSync(model)) {
  const response = await fetch("https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/" + NAME + ".tar.bz2");
  if (!response.ok) throw new Error(String(response.status) + " " + NAME);
  writeFileSync(sources + NAME + ".tar.bz2", new Uint8Array(await response.arrayBuffer()));
  execFileSync("tar", ["xjf", sources + NAME + ".tar.bz2", "-C", sources]);
}

const { OfflineRecognizer } = createRequire(import.meta.url)("sherpa-onnx-node");
const recognizer = new OfflineRecognizer({
  featConfig: { sampleRate: 16000, featureDim: 80 },
  modelConfig: {
    whisper: { encoder: model + "small.en-encoder.int8.onnx", decoder: model + "small.en-decoder.int8.onnx" },
    tokens: model + "small.en-tokens.txt",
    numThreads: 2,
    provider: "cpu",
  },
});

const [path, ...spans] = process.argv.slice(2);
if (path === undefined || spans.length === 0) throw new Error("node src/tools/words.ts 音声 始まりの秒-終わりの秒 …");
for (const span of spans) {
  const [from, to] = span.split("-").map(Number);
  const pcm = execFileSync("ffmpeg", ["-v", "error", "-ss", String(from), "-t", String(to! - from!), "-i", path, "-ac", "1", "-ar", "16000", "-f", "f32le", "-"], { maxBuffer: 1 << 26 });
  const stream = recognizer.createStream();
  stream.acceptWaveform({ sampleRate: 16000, samples: new Float32Array(Uint8Array.from(pcm).buffer) });
  recognizer.decode(stream);
  console.log(span + " " + String(recognizer.getResult(stream).text).trim());
}
