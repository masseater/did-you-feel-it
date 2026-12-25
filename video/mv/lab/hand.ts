import { write } from "../stage/src/hand.ts";

const query = new URLSearchParams(location.search);
const canvas = document.getElementById("c") as HTMLCanvasElement;
canvas.width = Number(query.get("w") ?? 1920);
canvas.height = Number(query.get("h") ?? 1080);
const context = canvas.getContext("2d", { willReadFrequently: true })!;
context.fillStyle = "#0b0a09";
context.fillRect(0, 0, canvas.width, canvas.height);
const lines = (query.get("text") ?? "Did you feel|Thirty a Second|Ten-Kilometre Clarinet|Fourteen Months  Saturated|Seven Passes  Nine Days  P′|Caused by Dancing  Still Ringing|Twelve Bars Off Mayotte|Two Slips a Day  Every Day Sunday|Proof Mass  quick jazz box").split("|");
const scale = Number(query.get("scale") ?? 46);
lines.forEach((line, row) => {
  const script = write(line, { seed: row + 3 });
  const y0 = (row + 0.72) * (canvas.height / lines.length);
  context.lineCap = "round";
  context.lineJoin = "round";
  for (let index = 1; index < script.path.length; index++) {
    const a = script.path[index - 1]!;
    const b = script.path[index]!;
    context.strokeStyle = b.up ? "#553" : "#e7e5e2";
    context.lineWidth = b.up ? 0.7 : 3;
    context.beginPath();
    context.moveTo(60 + a.x * scale, y0 - a.y * scale);
    context.lineTo(60 + b.x * scale, y0 - b.y * scale);
    context.stroke();
  }
  context.strokeStyle = "#e7e5e2";
  context.lineWidth = 3;
  for (const extra of script.extras) {
    context.beginPath();
    extra.points.forEach(([x, y], index) => (index ? context.lineTo(60 + x * scale, y0 - y * scale) : context.moveTo(60 + x * scale, y0 - y * scale)));
    context.stroke();
  }
});
(window as unknown as { done: boolean }).done = true;
