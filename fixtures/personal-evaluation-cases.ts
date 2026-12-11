// Owner-proxy labels written before implementing the personal projection.
// Each case is a separate invented relationship, not a live evaluation.
export const evaluationCases = [
  ["I want to repair a cassette deck", "Repaired cassette decks for a community radio station", "2022-04-05", true],
  ["I'm organizing a lantern parade", "Led a lantern parade through the old town", "2016-06-15", true],
  ["I need help with dry stone walls", "Built dry stone walls around a school garden", "2019-08-19", true],
  ["I want to fix a flat on my pushbike", "Repaired bicycle tires on a touring expedition", "2026-12-01", true],
  ["I plan to teach beginners to read the night sky", "Taught introductory astronomy at the observatory", "2024-09-01", true],
  ["I'm visiting Kyoto", "Mapped accessible train stations in Kyoto", "2023-04-15", true],
  ["I want to repair a cassette deck", "Recorded cassette deck noises for a short film", "2026-12-01", false],
  ["I'm organizing a lantern parade", "Made lantern parade costumes for one performer", "2026-10-12", false],
  ["I want to learn ceramic glazing", "Teaches ceramic glazing at an art school", "2019-07-02", false],
  ["I'm visiting Kyoto", "Designed the Kyoto brochure for a restaurant", "2025-03-07", false],
  ["I'm organizing a school book exchange", "Organized a stock exchange tour for the school", "2025-03-07", false],
  ["I might start a community radio station", "Built a community radio station", "2026-10-12", false],
] as const;
