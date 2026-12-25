const sideView = (name) => {
  const { frames } = FIGURES.clips[name];
  let dx = 0;
  let dz = 0;
  for (const frame of frames) {
    dx += frame[P.LeftArm * 3] - frame[P.RightArm * 3];
    dz += frame[P.LeftArm * 3 + 2] - frame[P.RightArm * 3 + 2];
  }
  return Math.atan2(dx, -dz) + 0.22;
};

const PROPS = {
  umbrella({ hand, scale, weight, press }) {
    const [x, y] = hand;
    const top = y - 0.78 * scale;
    stroke(x, y + 0.06 * scale, x + 0.03 * scale, top, weight, weight, press);
    let before = null;
    for (let index = 0; index <= 10; index++) {
      const angle = Math.PI * (index / 10);
      const next = [x + 0.03 * scale - Math.cos(angle) * 0.52 * scale, top + 0.3 * scale - Math.sin(angle) * 0.34 * scale];
      if (before !== null) stroke(before[0], before[1], next[0], next[1], weight * 1.5, weight * 1.5, press);
      before = next;
    }
  },
  suitcase({ hand, scale, weight, press, floor }) {
    const [x, y] = hand;
    const top = y + 0.1 * scale;
    const bottom = Math.min(floor - 1, top + 0.36 * scale);
    for (let row = top; row <= bottom; row += Math.max(1.6, 0.045 * scale)) stroke(x - 0.25 * scale, row, x + 0.25 * scale, row, weight * 0.8, weight * 0.8, press);
    stroke(x - 0.05 * scale, top, x, y, weight, weight, press);
    stroke(x, y, x + 0.05 * scale, top, weight, weight, press);
  },
  broom({ hand, other, scale, weight, press, floor }) {
    const dx = hand[0] - other[0];
    const dy = hand[1] - other[1];
    const [low, high] = dy > 0 ? [hand, other] : [other, hand];
    const lean = Math.max(-0.7, Math.min(0.7, (low[0] - high[0]) / Math.max(6, Math.abs(dy)))) || dx * 0;
    const reach = floor - low[1];
    const end = [low[0] + lean * reach + 0.12 * scale, floor - 0.02 * scale];
    stroke(high[0] - lean * 0.2 * scale, high[1] - 0.2 * scale, end[0], end[1] - 0.1 * scale, weight, weight, press);
    for (let index = -2; index <= 2; index++) stroke(end[0], end[1] - 0.12 * scale, end[0] + index * 0.045 * scale, end[1], weight * 0.7, weight * 0.7, press);
  },
  phone({ hand, scale, weight, press }) {
    stroke(hand[0] - 0.02 * scale, hand[1] - 0.09 * scale, hand[0] + 0.03 * scale, hand[1] + 0.09 * scale, weight * 2.6, weight * 2.6, press);
  },
  baby({ hand, other, scale, weight, press }) {
    const x = (hand[0] + other[0]) / 2;
    const y = (hand[1] + other[1]) / 2 - 0.06 * scale;
    for (let row = -2; row <= 2; row++) {
      const half = Math.sqrt(1 - (row / 2.6) ** 2) * 0.2 * scale;
      stroke(x - half, y + row * 0.034 * scale, x + half, y + row * 0.034 * scale - 0.03 * scale, weight * 0.9, weight * 0.9, press);
    }
    stroke(x + 0.22 * scale, y - 0.07 * scale, x + 0.225 * scale, y - 0.07 * scale, weight * 3.6, weight * 3.6, press);
  },
  headphones({ crown, scale, weight, press }) {
    let before = null;
    for (let index = 0; index <= 8; index++) {
      const angle = Math.PI * (index / 8);
      const next = [crown[0] - Math.cos(angle) * 0.13 * scale, crown[1] + 0.03 * scale - Math.sin(angle) * 0.15 * scale];
      if (before !== null) stroke(before[0], before[1], next[0], next[1], weight * 1.2, weight * 1.2, press);
      before = next;
    }
    for (const side of [-1, 1]) stroke(crown[0] + side * 0.13 * scale, crown[1] + 0.02 * scale, crown[0] + side * 0.13 * scale, crown[1] + 0.09 * scale, weight * 2.6, weight * 2.6, press);
  },
  cloth({ hand, scale, weight, press }) {
    stroke(hand[0] + 0.03 * scale, hand[1] - 0.07 * scale, hand[0] + 0.03 * scale, hand[1] + 0.07 * scale, weight * 2.6, weight * 2.2, press);
  },
};
const CARRY = { umbrella: "umbrella", suitcase: "suitcase", sweep: "broom", phone: "phone", baby: "baby", headphones: "headphones", window: "cloth" };

const marey = (frame, { x, y, scale, weight, press, view, prop }) => {
  const c = Math.cos(view);
  const s = Math.sin(view);
  const root = frame[P.Hips * 3] * c + frame[P.Hips * 3 + 2] * s;
  const place = (name) => {
    const index = P[name] * 3;
    return [x + (frame[index] * c + frame[index + 2] * s - root) * scale, y - frame[index + 1] * scale];
  };
  const chain = (names, w0, w1, force) => {
    for (let index = 1; index < names.length; index++) {
      const a = place(names[index - 1]);
      const b = place(names[index]);
      stroke(a[0], a[1], b[0], b[1], w0, w1, force);
    }
  };
  chain(["LeftArm", "LeftForeArm", "LeftHand"], weight * 0.62, weight * 0.55, press * 0.78);
  chain(["LeftUpLeg", "LeftLeg", "LeftFoot", "LeftToeBaseEnd"], weight * 0.72, weight * 0.62, press * 0.8);
  const neck = place("Neck1");
  const hips = place("Hips");
  const spine = place("Spine1");
  stroke(hips[0], hips[1], spine[0], spine[1], weight * 2, weight * 1.9, press);
  stroke(spine[0], spine[1], neck[0], neck[1], weight * 1.9, weight * 1.6, press);
  const nearLeg = place("RightUpLeg");
  const nearArm = place("RightArm");
  stroke(hips[0], hips[1], nearLeg[0], nearLeg[1], weight * 1.5, weight * 1.5, press);
  stroke(neck[0], neck[1], nearArm[0], nearArm[1], weight * 1.3, weight * 1.3, press);
  chain(["RightUpLeg", "RightLeg", "RightFoot", "RightToeBaseEnd"], weight * 1.45, weight * 1.1, press);
  chain(["RightArm", "RightForeArm", "RightHand"], weight * 1.2, weight * 0.95, press);
  for (const name of ["RightLeg", "RightFoot", "RightForeArm"]) {
    const [px, py] = place(name);
    stroke(px - 0.3, py, px + 0.3, py, weight * 2.1, weight * 2.1, press);
  }
  const top = place("HeadEnd");
  const crown = [neck[0] + (top[0] - neck[0]) * 0.86, neck[1] + (top[1] - neck[1]) * 0.86];
  const radius = Math.max(weight * 4.4, scale * 0.062);
  if (scale < 260) {
    stroke(neck[0], neck[1], crown[0], crown[1], weight * 1.2, weight * 1.1, press);
    stroke(crown[0] - 0.3, crown[1], crown[0] + 0.3, crown[1], radius, radius, press);
  } else {
    const tilt = Math.atan2(crown[1] - neck[1], crown[0] - neck[0]);
    const chin = [crown[0] - Math.cos(tilt) * radius * 1.35, crown[1] - Math.sin(tilt) * radius * 1.35];
    stroke(neck[0], neck[1], chin[0], chin[1], weight * 1.2, weight * 1.1, press);
    let before = null;
    for (let index = 0; index <= 18; index++) {
      const angle = (index / 18) * Math.PI * 2;
      const long = Math.cos(angle) * radius * 1.32;
      const wide = Math.sin(angle) * radius * 1.02;
      const next = [crown[0] + Math.cos(tilt) * long - Math.sin(tilt) * wide, crown[1] + Math.sin(tilt) * long + Math.cos(tilt) * wide];
      if (before !== null) stroke(before[0], before[1], next[0], next[1], weight * 0.95, weight * 0.95, press);
      before = next;
    }
  }
  if (prop !== undefined) PROPS[prop]({ hand: place("RightHand"), other: place("LeftHand"), crown, scale, weight, press, floor: y });
};

const EXTRA = {
  wall() {
    const left = W * Number(query.get("in") ?? 0.045);
    const right = W - left;
    const head = H * Number(query.get("head") ?? 0.075);
    const foot = H * Number(query.get("foot") ?? 0.93);
    const gap = (foot - head) / 12;
    const drop = left + (right - left) * Number(query.get("drop") ?? 0.6);
    const speed = Number(query.get("speed") ?? W * 0.16);
    const scale = gap * Number(query.get("size") ?? 0.54);
    const fine = Math.max(0.5, gap / 150);
    LINES.lines.forEach((line, index) => {
      const y = head + gap * (index + 0.93);
      const points = [];
      const loud = Math.max(0.05, ...line.wave.map(Math.abs));
      for (let x = left; x <= right; x += 1.6) {
        const sec = (x - drop) / speed;
        const quiet = sec > -line.wait && sec < -0.004;
        const place = Math.round((sec + LINES.before) * LINES.rate);
        let value = line.wave.length > 0 ? (line.wave[place] ?? 0) / loud : 0;
        if (line.wave.length === 0) {
          const last = line.hits.filter((hit) => hit <= sec).at(-1);
          value = last === undefined ? 0 : Math.sin((sec - last) * 330) * Math.exp(-(sec - last) * 22);
        }
        if (quiet) {
          const since = sec + line.wait;
          value = 0.35 * Math.sin(since * 210) * Math.exp(-since * 30);
        }
        points.push([x, y + value * gap * 0.085 + (random() - 0.5) * 0.35]);
      }
      trace(points, 0.62 * fine + 0.25, 0.94);
      const clip = FIGURES.clips[line.clip];
      const long = clip.frames.length / clip.fps - 0.1;
      const view = sideView(line.clip);
      line.hits.forEach((hit) => {
        const x = drop + hit * speed;
        if (x < left + 8 || x > right - 8) return;
        const phase = (((hit + LINES.before) * Number(query.get("pace") ?? 0.9)) % long + long) % long;
        const main = Math.abs(hit) < 0.02 || Math.abs(hit + line.wait) < 0.004;
        marey(at(line.clip, phase), { x, y: y - 2, scale, view, prop: CARRY[line.clip], weight: fine * (main ? 1.25 : 0.72), press: main ? 1 : 0.93 });
      });
    });
    return { x: W * 3, y: H * 3 };
  },
  bloom() {
    const y = H * Number(query.get("ground") ?? 0.74);
    const scale = Number(query.get("scale") ?? 620);
    const name = query.get("clip") ?? "lie";
    const from = Number(query.get("from") ?? 0);
    const to = Number(query.get("to") ?? 5);
    const count = Number(query.get("count") ?? 34);
    const view = Number(query.get("view") ?? 0);
    ruled(linesAround(y, H * 0.17), { marks: BAR, phase: 200 });
    const frames = Array.from({ length: count }, (_, index) => at(name, from + ((to - from) * index) / (count - 1)));
    const c = Math.cos(view);
    const s = Math.sin(view);
    const xs = frames.flatMap((frame) => FIGURES.points.map((_, index) => frame[index * 3] * c + frame[index * 3 + 2] * s));
    const middle = (Math.min(...xs) + Math.max(...xs)) / 2;
    frames.forEach((frame, index) => {
      const root = frame[P.Hips * 3] * c + frame[P.Hips * 3 + 2] * s;
      const age = 1 - index / (count - 1);
      marey(frame, { x: W * 0.47 + (root - middle) * scale, y: y - 4, scale, view, weight: index === count - 1 ? 1.9 : 0.95 - 0.35 * age, press: index === count - 1 ? 1 : 0.95 - 0.45 * age });
    });
    const points = [];
    const needle = W * 0.84;
    for (let x = 0; x <= needle; x += 2) {
      const beat = (x / 372) % 1.38;
      points.push([x, y + Math.sin(beat * 120) * Math.exp(-beat * 16) * 16]);
    }
    trace(points, 1.7, 1);
    return { x: needle, y };
  },
};
