import { describe, expect, it } from "vitest";
import { calculateEarlyGame, type EarlyReference, type EarlyReferenceRow } from "../src/lib/dota/early-game";

const heroId = 50;
const base = {
  sampleCount: 6500, networth: 3108.29, xp: 4493.52, cs: 14.56,
  kills: 2.13, deaths: 3.43, assists: 5.44, heroDamage: 5473.78,
  towerDamage: 80.2, healingAllies: 1638.06, campsStacked: 1.12,
} satisfies Omit<EarlyReferenceRow, "position" | "heroId">;
const reference: EarlyReference = {
  month: "2026-12-01", versionId: "early-fixture",
  hero: [{ heroId, position: 5, ...base }],
  position: [1, 2, 3, 4, 5].map(position => ({ position, ...base })),
};
const metrics = {
  netWorth: 2640, xp: 5321, lastHits: 13, laneLastHits: 13, neutralLastHits: 0, ancientLastHits: 0,
  kills: 2, deaths: 3, assists: 6, heroDamage: 6050, disableSeconds: 79.77, allyHeal: 3499,
  activeDispels: 0, passiveDispels: 0, confirmedSaves: 0, towerDamage: 0,
  observerPoints: 6, dewardUnits: 0, campStacks: 1, lotus: 1, wisdomHome: 0, wisdomEnemy: 0,
  otherRunes: 0,
};
function events(values: Record<string, number | undefined> = metrics, possible: Record<string, number> = {}) {
  return { version: 1, status: "complete", endSecond: 900,
    players: [{ slot: 1, heroId, metrics: values, baseline: { netWorth: 601, xp: 0 }, possible }] };
}
function score(overrides: Partial<Parameters<typeof calculateEarlyGame>[0]> = {}) {
  return calculateEarlyGame({ events: events(), slot: 1, heroId, position: 5, duration: 2000,
    supportedMode: true, reference, ...overrides });
}
const part = (result: ReturnType<typeof score>, key: string) =>
  result.groups.flatMap(group => group.metrics).find(metric => metric.key === key)!;

describe("Early Game pilot score", () => {
  it("keeps the six approved budgets and score bounds for each position", () => {
    const budgets = [[37, 24, 22, 8, 4, 5], [25, 22, 34, 10, 5, 4], [22, 23, 31, 14, 6, 4],
      [9, 22, 32, 8, 17, 12], [7, 22, 27, 8, 22, 14]];
    for (const [i, weights] of budgets.entries()) {
      const result = score({ position: i + 1 });
      expect(result.groups.map(group => group.weight)).toEqual(weights);
      expect(result.reference?.cohort).toBe(i === 4 ? "hero-position" : "position");
      for (const group of result.groups) {
        expect(group.points!.low).toBeGreaterThanOrEqual(0);
        expect(group.points!.low).toBeLessThanOrEqual(group.points!.high);
        expect(group.points!.high).toBeLessThanOrEqual(group.weight!);
      }
      expect(result.points!.high).toBeLessThanOrEqual(100);
    }
  });

  it("keeps observed zero, missing measurements and missing references distinct", () => {
    const complete = score();
    expect(part(complete, "dewardUnits")).toMatchObject({ evidence: "observed", value: 0, points: { low: 0, high: 0 } });
    expect(part(complete, "disableSeconds")).toMatchObject({ evidence: "observed", assessment: "no-reference", value: 79.77 });
    expect(part(complete, "netWorthGain").value).toBe(2039);
    const missing = score({ events: events({ ...metrics, dewardUnits: undefined }) });
    expect(part(missing, "dewardUnits")).toMatchObject({ evidence: "unknown", value: null, points: { low: 0, high: 9.9 } });
    expect(missing.points!.low).toBe(complete.points!.low);
    expect(missing.points!.high).toBeCloseTo(complete.points!.high + 9.9, 3);
    expect(missing.coveredWeight).toBeCloseTo(complete.coveredWeight - 9.9, 3);
  });

  it("keeps a confirmed share and bounds uncertain Deward attribution", () => {
    const result = score({ events: events({ ...metrics, dewardUnits: .1 }, { dewardUnits: .7 }) });
    const metric = part(result, "dewardUnits");
    expect(metric.evidence).toBe("partial");
    expect(metric.points?.low).toBeCloseTo(.495);
    expect(metric.points?.high).toBeCloseTo(3.465);
  });

  it("preserves support Objective capacity and credits active dispels separately", () => {
    const baseline = score();
    const passive = score({ events: events({ ...metrics, towerDamage: 500, passiveDispels: 7 }) });
    expect(passive.points).toEqual(baseline.points);
    expect(part(passive, "towerDamage")).toMatchObject({ value: 500, weight: 0, assessment: "diagnostic" });
    expect(part(passive, "objectiveImpact").points).toEqual({ low: 0, high: 5.6 });
    const active = score({ events: events({ ...metrics, activeDispels: 1 }) });
    expect(active.points!.low - baseline.points!.low).toBeCloseTo(.5, 3);
  });

  it("keeps observed zero tower damage separate from an unverified objective opportunity", () => {
    const observed = part(score({ position: 3 }), "towerDamage");
    expect(observed).toMatchObject({ evidence: "observed", value: 0, assessment: "pending",
      points: { low: 0, high: 9.8 } });
    const positive = part(score({ position: 3, events: events({ ...metrics, towerDamage: 200 }) }), "towerDamage");
    expect(positive.points).toEqual({ low: 4.9, high: 9.8 });
  });

  it("starts Death at the full budget and never benefits from adding a death", () => {
    const group = (deaths: number) => score({ events: events({ ...metrics, deaths }) }).groups[1].points!;
    expect(group(0)).toEqual({ low: 22, high: 22 });
    for (let deaths = 0; deaths < 10; deaths++) {
      expect(group(deaths + 1).low).toBeLessThanOrEqual(group(deaths).low);
      expect(group(deaths + 1).high).toBeLessThanOrEqual(group(deaths).high);
    }
  });

  it("keeps evidence when benchmark, role or full window is unavailable", () => {
    const cases = [
      [{ reference: undefined }, "no-reference"],
      [{ position: null }, "unknown-position"],
      [{ duration: 899, events: { ...events(), status: "partial", endSecond: 899 } }, "partial-phase"],
      [{ events: { ...events(), status: "unverified-clock", endSecond: 0 } }, "unverified-clock"],
      [{ supportedMode: false }, "unsupported-mode"],
    ] as const;
    for (const [input, status] of cases) {
      const result = score(input);
      expect(result).toMatchObject({ status, points: null });
      expect(part(result, "lastHits").value).toBe(13);
    }
    const legacy = score({ events: undefined });
    expect(legacy).toMatchObject({ status: "no-replay-evidence", points: null });
    expect(part(legacy, "lastHits").value).toBeNull();
    expect(score({ heroId: 29 }).points).toBeNull();
  });
});
