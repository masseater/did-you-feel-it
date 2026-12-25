import { render } from "./mixlab.ts";

render(128, 143, {
  base: {},
  "no-crowd": { stems: { crowd: { gain: -99 } } },
  "brighter-growl": { stems: { growl: { eq: [{ kind: "bell", hz: 4200, db: 3, q: 0.7 }] } } },
});
