const song = (await import("../song.ts")).default as any;
for (const arg of process.argv.slice(2)) {
  const bar = Number(arg);
  console.log("== bar " + bar);
  for (const [name, part] of Object.entries(song.parts) as any) {
    const ev = (part.events ?? []).filter((e: any) => e.step < (bar + 1) * 16 && e.step + (e.len ?? 0.01) > bar * 16 && e.step >= bar * 16 - 16);
    if (ev.length === 0) continue;
    console.log("  " + (part.stem + "/" + name).padEnd(24), ev.map((e: any) => (e.step - bar * 16).toFixed(e.step % 1 === 0 ? 0 : 1) + (e.len ? "+" + Number(e.len).toFixed(1).replace(".0", "") : "")).join(" "));
  }
}
