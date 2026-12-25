import { execFileSync } from "node:child_process";
import { pipeline, env } from "@huggingface/transformers";

env.cacheDir = process.env.HF_CACHE ?? "/tmp/hf";
const model = process.env.ASR ?? "onnx-community/whisper-large-v3-turbo";
const asr = await pipeline("automatic-speech-recognition", model, {
  dtype: { encoder_model: "q8", decoder_model_merged: "q8" } as never,
  device: "cpu",
});
const [lang, ...files] = process.argv.slice(2);
for (const f of files) {
  const raw = execFileSync("ffmpeg", ["-v", "error", "-i", f, "-ac", "1", "-ar", "16000", "-f", "f32le", "-"], { maxBuffer: 1 << 30 });
  const audio = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
  const t0 = performance.now();
  const out = await asr(audio, { language: lang, task: "transcribe", chunk_length_s: 30, return_timestamps: audio.length > 30 * 16000 } as never);
  console.log(f, ((performance.now() - t0) / 1000).toFixed(1) + "s", JSON.stringify((out as { text: string }).text));
}
