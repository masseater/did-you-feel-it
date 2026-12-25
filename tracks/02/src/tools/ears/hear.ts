import { pipeline } from "@huggingface/transformers";
import { lowpass, readAudio, seconds, slice, toMono, varispeed } from "../../../../../common/src/index.ts";
const hear = await pipeline("automatic-speech-recognition", "onnx-community/whisper-small.en", { dtype: "q8", device: "cpu" });
for (const job of process.argv.slice(2)) {
  const [file = "", from = "0", to = "0"] = job.split(":");
  const audio = readAudio(file);
  const cut = Number(to) > 0 ? slice(audio, seconds(Number(from)), seconds(Number(to))) : audio;
  const small = varispeed(lowpass(toMono(cut), 7600, 48), 3);
  const heard = (await hear(small)) as { text: string };
  console.log(file.split("/").at(-1), from + "-" + to, "→", heard.text);
}
