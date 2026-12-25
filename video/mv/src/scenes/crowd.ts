import type { Kit, Layout, Scene } from "../frame.ts";
import { fray } from "./fray.ts";
import { street } from "./street.ts";
import { zoetrope } from "./zoetrope.ts";

type Block = { from: number; draw: (now: number, layout: Layout) => void };

const LANES = [
  { y: 0, phase: 0 },
  { y: 760, phase: 0.33 },
  { y: -760, phase: 0.66 },
];

export const crowd = (kit: Kit): Scene => {
  const { from, to } = kit.song.section("drop2b");
  const either = (wide: Block, tall: Block): Block => ({ from: wide.from, draw: (now, layout) => (layout.tall ? tall : wide).draw(now, layout) });
  const runner = { bar: 140, name: "runner", cycle: 9, aim: "ground", speed: [1006, 1006, 1006], ahead: 190 } as const;
  const dancer = { bar: 142, name: "dancer", cycle: 16, aim: "ground", speed: [260, 900, 1300], flip: -1 } as const;
  const walker = { bar: 144, name: "walker", cycle: 12, aim: "cup" } as const;
  const blocks: Block[] = [
    street(kit),
    either(fray(kit, { ...runner, speed: [1006, 1006, 1006], zoom: 1.2 }), fray(kit, { ...runner, speed: [1006, 1006, 1006], zoom: 0.78, rows: LANES, before: 1.2 })),
    either(fray(kit, { ...dancer, speed: [260, 900, 1300], zoom: 1.25, before: 2.4 }), fray(kit, { ...dancer, speed: [260, 900, 1300], zoom: 0.78, rows: LANES, before: 2.4 })),
    either(fray(kit, { ...walker, speed: [70, 330, 560], zoom: 3.2, before: 4 }), fray(kit, { ...walker, speed: [40, 190, 330], zoom: 3.4, before: 2.2 })),
    zoetrope(kit),
  ];
  return { from, to, draw: (now, layout) => blocks.findLast((block) => now >= block.from - 1e-4)!.draw(now, layout) };
};
