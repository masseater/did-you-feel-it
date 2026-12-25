export type Line = { id: string; kind: "question" | "answer"; text: string; say?: string; speed?: number };

const SPOKEN: Record<string, { say?: string; speed?: number }> = {
  "Were you asleep?": { speed: 1 },
  "Was it difficult to stand and/or walk?": { say: "Was it difficult to stand, and, or walk?" },
};

const QUESTIONS = [
  "Did you feel it?",
  "What was your situation during the earthquake?",
  "Were you asleep?",
  "Did others nearby feel it?",
  "How would you describe the shaking?",
  "How did you react?",
  "How did you respond?",
  "Was it difficult to stand and/or walk?",
  "Did you notice any swinging of doors or other free-hanging objects?",
  "Did you hear creaking or other noises?",
  "Did objects rattle, topple over, or fall off shelves?",
  "Did pictures on walls move or get knocked askew?",
  "Did any furniture or appliances slide, topple over, or become displaced?",
  "Was there any damage to the building?",
  "At what time did you feel the earthquake?",
] as const;

const ANSWERS = [
  "No others felt it.",
  "Some felt it, most did not.",
  "Most felt it.",
  "Everyone, or almost everyone, felt it.",
  "Slept through it.",
  "Woke up.",
  "Inside a building.",
  "Not felt.",
  "Weak.",
  "Moderate.",
  "Strong.",
  "Violent.",
  "Yes.",
  "No.",
] as const;

const idOf = (text: string): string =>
  text
    .toLowerCase()
    .replaceAll("and/or", "and or")
    .replaceAll(/[^a-z]+/gu, "-")
    .replaceAll(/^-|-$/gu, "");

export const LINES: readonly Line[] = [
  ...QUESTIONS.map((text): Line => ({ id: idOf(text), kind: "question", text, ...SPOKEN[text] })),
  ...ANSWERS.map((text): Line => ({ id: idOf(text), kind: "answer", text, speed: 0.86 })),
];
