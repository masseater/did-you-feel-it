import { clip, drive, eq, highpass, layer, lowpass, pitched, transient, type Stereo } from "../../../../common/src/index.ts";
import { aligned, asset, evened, field, pieces } from "../tools.ts";

const STARTS = {
  concrete: [0.69, 1.32, 1.945, 2.565, 3.17, 4.39, 5.635, 6.225, 9.24, 9.845, 11.01, 11.63, 12.775, 13.33, 13.95, 14.525, 15.13, 15.715, 16.91, 17.535, 18.77, 19.35, 19.915, 20.49, 21.025, 21.64],
  stairs: [0.31, 1.05, 4.84, 5.535, 6.165, 8.275, 8.89],
  barefoot: [0.685, 1.695, 2.605, 4.305, 8.935, 9.405, 9.555],
} as const;

const RECORDING = { concrete: "steps-concrete", stairs: "stairs-shoes", barefoot: "stairs-barefoot" } as const;

export type Shoe = keyof typeof STARTS | "heavy" | "overhead" | "running";

const cut = (name: keyof typeof STARTS, lengthSec: number, keepMs: number): Stereo[] =>
  aligned(evened(pieces(field(RECORDING[name]), STARTS[name], lengthSec, { preMs: 14, fadeSec: lengthSec * 0.5 })), keepMs, -9);

const made = new Map<Shoe, Stereo[]>();

const make = (shoe: Shoe): Stereo[] => {
  if (shoe === "heavy") {
    const thumps = [3, 5, 6, 7, 8].map((index) => pitched(asset("kit/kick-room-" + String(index)), 5));
    return cut("stairs", 0.2, 0.6).map((step, index) =>
      clip(
        drive(
          layer(
            { audio: transient(highpass(step, 160, 12), { attackDb: 5, sustainDb: -4 }), gainDb: 1 },
            { audio: highpass(thumps[index % thumps.length]!, 90, 24), gainDb: -3 },
            { audio: highpass(asset("kit/snare-room-" + String(1 + (index % 5))), 420, 12), gainDb: -9 },
          ),
          { shape: "tube", gainDb: 6, trimDb: -4 },
        ),
        { ceilingDb: -1, softness: 0.4 },
      ),
    );
  }
  if (shoe === "overhead") {
    return cut("barefoot", 0.24, 0.8).map((step) =>
      drive(eq(lowpass(step, 420, 24), [{ kind: "bell", hz: 95, db: 7, q: 0.9 }]), { shape: "tube", gainDb: 5, trimDb: -1 }),
    );
  }
  if (shoe === "running") {
    return cut("barefoot", 0.24, 0.8).map((step) =>
      drive(eq(lowpass(transient(step, { attackDb: 5, sustainDb: -3 }), 1900, 12), [{ kind: "bell", hz: 110, db: 6, q: 0.9 }]), { shape: "tube", gainDb: 6, trimDb: -1 }),
    );
  }
  if (shoe === "stairs") return cut("stairs", 0.28, 0.6).map((step) => transient(highpass(step, 70, 12), { attackDb: 3, sustainDb: 0 }));
  return cut("concrete", 0.2, 0.6).map((step) => highpass(step, 140, 12));
};

export const feet = (shoe: Shoe): Stereo[] => {
  const known = made.get(shoe);
  if (known !== undefined) return known;
  const pool = make(shoe);
  made.set(shoe, pool);
  return pool;
};

export const crowdOf = (shoe: Shoe, people: number, seedMs: readonly number[]): Stereo[] => {
  const pool = feet(shoe);
  return pool.map((_, index) =>
    layer(
      ...Array.from({ length: people }, (__, person) => ({
        audio: pitched(pool[(index + person * 5) % pool.length]!, ((person * 7) % 5) - 2),
        gainDb: person === 0 ? 0 : -3 - person,
        delayMs: seedMs[(index + person) % seedMs.length]! * Math.min(1, person),
      })),
    ),
  );
};

