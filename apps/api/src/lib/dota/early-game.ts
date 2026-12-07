export const EARLY_SECONDS = 900;
export const EARLY_REFERENCE_TIME = 16;

const GROUPS = ["economy", "death", "fight", "objective", "vision", "utility"] as const;
const BUDGETS = [
  [37, 24, 22, 8, 4, 5],
  [25, 22, 34, 10, 5, 4],
  [22, 23, 31, 14, 6, 4],
  [9, 22, 32, 8, 17, 12],
  [7, 22, 27, 8, 22, 14],
] as const;

export type EarlyGroupKey = typeof GROUPS[number];
export type EarlyStatus = "pilot" | "no-replay-evidence" | "partial-phase" | "unverified-clock" |
  "unsupported-mode" | "unknown-position" | "no-reference" | "position-changed";
export type EarlyRange = { low: number; high: number };
export interface EarlyMetric {
  key: string;
  value: number | null;
  reference: number | null;
  weight: number | null;
  bonusCap?: number;
  evidence: "observed" | "partial" | "unknown";
  assessment: "scored" | "no-reference" | "diagnostic" | "pending";
  points: EarlyRange | null;
}
export interface EarlyGroup {
  key: EarlyGroupKey;
  weight: number | null;
  coveredWeight: number;
  points: EarlyRange | null;
  metrics: EarlyMetric[];
}
export interface EarlyReferenceRow {
  heroId?: number;
  position: number;
  sampleCount: number;
  networth: number;
  xp: number;
  cs: number;
  kills: number;
  deaths: number;
  assists: number;
  heroDamage: number;
  towerDamage: number;
  healingAllies: number;
  campsStacked: number;
}
export interface EarlyReference {
  month: string;
  versionId: string;
  hero: EarlyReferenceRow[];
  position: EarlyReferenceRow[];
}
export interface EarlyGameResult {
  version: 1;
  windowSeconds: typeof EARLY_SECONDS;
  observedUntil: number | null;
  status: EarlyStatus;
  position: number | null;
  reference: { month: string; versionId: string; bracket: "DIVINE_IMMORTAL";
    cohort: "hero-position" | "position"; sampleCount: number } | null;
  coveredWeight: number;
  points: EarlyRange | null;
  groups: EarlyGroup[];
}

type Snapshot = {
  metrics: Record<string, unknown>;
  baseline: Record<string, unknown>;
  possible: Record<string, unknown>;
  lowerBounds: Set<string>;
};
type Rule = (actual: number) => number;

const asRecord = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
const metricValue = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
const clamp = (value: number, max: number) => Math.min(max, Math.max(0, value));
const round = (value: number) => Math.round(value * 10_000) / 10_000;
const ratio = (mean: number | null, floor = 0): Rule | null =>
  mean !== null && mean > 0 ? value => clamp(value / Math.max(floor, 2 * mean), 1) : null;
const capped = (target: number): Rule => value => clamp(value / target, 1);

function readSnapshot(events: unknown, slot: number, heroId: number) {
  const blob = asRecord(events);
  if (blob.version !== 1 || !Array.isArray(blob.players) || blob.players.length > 10) return null;
  if (blob.status !== "complete" && blob.status !== "partial" && blob.status !== "unverified-clock") return null;
  const end = metricValue(blob.endSecond);
  if (end === null || end > EARLY_SECONDS ||
    (blob.status === "complete" && end !== EARLY_SECONDS) ||
    (blob.status === "partial" && end >= EARLY_SECONDS)) return null;
  const matches = blob.players.map(asRecord).filter(player => player.slot === slot);
  const player = matches.length === 1 ? matches[0] : null;
  if (!player || player.heroId !== heroId) return null;
  return { status: blob.status, end, metrics: asRecord(player.metrics),
    baseline: asRecord(player.baseline), possible: asRecord(player.possible),
    lowerBounds: new Set(Array.isArray(player.lowerBoundMetrics) ? player.lowerBoundMetrics : []) };
}

function groupScore(group: EarlyGroup): EarlyGroup {
  if (group.weight === null) return group;
  const ranges = group.metrics.flatMap(metric => metric.points ? [metric.points] : []);
  if (!ranges.length) return group;
  const end = (key: keyof EarlyRange) => round(clamp(ranges.reduce((sum, range) => sum + range[key], 0), group.weight!));
  return {
    ...group,
    points: { low: end("low"), high: end("high") },
    coveredWeight: round(group.metrics.reduce((sum, metric) =>
      sum + (metric.points && metric.points.low === metric.points.high ? metric.weight ?? 0 : 0), 0)),
  };
}

function buildGroups(snapshot: Snapshot, position: number | null, reference: EarlyReferenceRow | undefined, score: boolean) {
  const budgets = position === null ? null : BUDGETS[position - 1];
  const number = (key: string) => metricValue(snapshot.metrics[key]);
  const mean = (key: keyof EarlyReferenceRow) => metricValue(reference?.[key]);
  const groups: EarlyGroup[] = GROUPS.map((key, index) =>
    ({ key, weight: budgets?.[index] ?? null, metrics: [], coveredWeight: 0, points: null }));
  const [economy, death, fight, objective, vision, utility] = groups;

  function add(group: EarlyGroup, key: string, share: number, options: {
    value?: number | null; upper?: number | null; reference?: number | null;
    rule?: Rule | null; bonus?: number; decreasing?: boolean; unknownOpportunity?: boolean;
  } = {}) {
    const { bonus, rule = null } = options;
    const value = options.value === undefined ? number(key) : options.value;
    const ref = options.reference ?? null;
    const candidate = options.upper === undefined ? metricValue(snapshot.possible[key]) : options.upper;
    const lowerBound = snapshot.lowerBounds.has(key);
    const upper = candidate !== null && candidate >= (value ?? 0) ? candidate : lowerBound ? null : value;
    const weight = group.weight === null ? null : round(group.weight * share);
    const limit = bonus === undefined ? weight : group.weight === null ? null : bonus;
    const scoredSlot = share > 0 || bonus !== undefined;
    const evidence = value === null ? upper === null ? "unknown" : "partial" :
      lowerBound || upper !== value ? "partial" : "observed";
    let points: EarlyRange | null = null;
    if (score && scoredSlot && limit !== null) {
      const bestEvidence = options.decreasing ? value : upper;
      const worstEvidence = options.decreasing ? upper : value;
      const low = worstEvidence !== null && rule ? clamp(rule(worstEvidence), 1) * limit : 0;
      const high = bestEvidence !== null && rule && !options.unknownOpportunity ? clamp(rule(bestEvidence), 1) * limit : limit;
      points = { low: round(low), high: round(high) };
    }
    group.metrics.push({
      key, value, reference: ref, weight, ...(bonus === undefined ? {} : { bonusCap: bonus }), evidence,
      assessment: !scoredSlot || !score ? "diagnostic" :
        !rule ? "no-reference" : evidence !== "observed" || options.unknownOpportunity ? "pending" : "scored",
      points,
    });
  }
  const compare = (group: EarlyGroup, key: string, share: number, field: keyof EarlyReferenceRow, floor = 0) =>
    add(group, key, share, { reference: mean(field), rule: ratio(mean(field), floor) });
  const report = (group: EarlyGroup, ...keys: string[]) => keys.forEach(key => add(group, key, 0));

  compare(economy, "netWorth", .8, "networth");
  compare(economy, "xp", .2, "xp");
  const startWorth = metricValue(snapshot.baseline.netWorth);
  const startXp = metricValue(snapshot.baseline.xp);
  const worth = number("netWorth");
  const xp = number("xp");
  // A loss in worth is possible. This row explains the opening rather than
  // subtracting two STRATZ means that may come from different populations.
  add(economy, "netWorthGain", 0, { value: startWorth === null || worth === null ? null : worth - startWorth });
  add(economy, "xpGain", 0, { value: startXp === null || xp === null || xp < startXp ? null : xp - startXp });
  report(economy, "laneLastHits", "neutralLastHits", "ancientLastHits");
  const core = position !== null && position <= 3;
  const csMean = mean("cs");
  add(economy, "lastHits", 0, { reference: csMean, ...(core ? {
    bonus: 2, rule: csMean !== null && csMean > 0 ? x => clamp(x / csMean - 1, 1) : null,
  } : {}) });

  const deaths = snapshot.lowerBounds.has("deaths") ? null : number("deaths");
  const deathMean = mean("deaths");
  const deathRatio = ratio(deathMean);
  // Use the authoritative count. A missing reward baseline preserves the
  // payout part of the interval for deaths, without penalizing a verified zero.
  add(death, "deaths", .8, {
    upper: null, reference: deathMean, decreasing: true,
    rule: deaths === 0 ? () => 1 : deathRatio ? value => 1 - deathRatio(value) : null,
  });
  for (const [key, share] of [["deathGold", .12], ["deathXp", .08]] as const) {
    const noDeath = deaths === 0;
    add(death, key, share, { value: noDeath ? 0 : number(key), upper: null, rule: noDeath ? () => 1 : null });
  }
  report(death, "lostStreak");

  const killShare = core ? .23 : .14;
  compare(fight, "kills", killShare, "kills");
  compare(fight, "assists", .4 - killShare, "assists");
  compare(fight, "heroDamage", .2, "heroDamage");
  add(fight, "disableSeconds", .2); // Provider's comprehensive duration is unverified.
  compare(fight, "allyHeal", .2, "healingAllies", 200);
  report(fight, "stunSeconds", "healUnderPressure", "saveCandidates", "passiveDispels");
  add(fight, "activeDispels", 0, { bonus: 2, rule: capped(4) });
  add(fight, "confirmedSaves", 0, { bonus: 2, rule: capped(2) });

  if (core) {
    const towerMean = mean("towerDamage");
    // Raw damage can prove contribution. A zero without push-opportunity
    // evidence leaves the capacity open, even for a Core.
    add(objective, "towerDamage", .7, { reference: towerMean, rule: ratio(towerMean, 400), unknownOpportunity: true });
  }
  else {
    report(objective, "towerDamage");
    // Hold this capacity until the extractor can link a support's action
    // to the objective. Proximity and missing evidence grant no lower credit.
    add(objective, "objectiveImpact", .7);
  }
  report(objective, "powerRuneControl", "powerRuneContest", "rotations");
  // Retain the slots pending proof of event identity and qualifying opportunity.
  add(objective, "powerRuneImpact", .2);
  add(objective, "rotationImpact", .1);

  report(vision, "observersPlaced", "sentriesPlaced");
  add(vision, "observerPoints", .55, { rule: capped(12) });
  add(vision, "dewardUnits", .45, { rule: capped(2) });

  compare(utility, "campStacks", .45, "campsStacked", 2);
  add(utility, "lotus", .2, { rule: capped(2) });
  report(utility, "lotusUses", "wisdomPickups");
  const homeWisdom = number("wisdomHome"), enemyWisdom = number("wisdomEnemy");
  report(utility, "wisdomHome", "wisdomEnemy");
  add(utility, "wisdomImpact", .25, {
    value: homeWisdom === null || enemyWisdom === null ? null : homeWisdom + 2 * enemyWisdom,
    rule: capped(2),
  });
  add(utility, "otherRunes", .1, { rule: capped(3) });
  report(utility, "courierKills");
  return groups.map(groupScore);
}

export function calculateEarlyGame(params: {
  events: unknown; slot: number; heroId: number; position: number | null;
  duration: number; supportedMode: boolean; reference?: EarlyReference;
}): EarlyGameResult {
  const { slot, heroId } = params;
  const position = params.position !== null && Number.isInteger(params.position) && BUDGETS[params.position - 1]
    ? params.position : null;
  const roleFormat = params.reference?.hero.find(row =>
    row.heroId === heroId && row.position === position && row.sampleCount > 0);
  const reference = roleFormat ?? params.reference?.position.find(row => row.position === position && row.sampleCount > 0);
  const snapshot = readSnapshot(params.events, slot, heroId);
  let status: EarlyStatus = "pilot";
  if (!params.supportedMode) status = "unsupported-mode";
  else if (!snapshot) status = "no-replay-evidence";
  else if (snapshot.status === "unverified-clock") status = "unverified-clock";
  else if (params.duration < EARLY_SECONDS || snapshot.status === "partial") status = "partial-phase";
  else if (position === null) status = "unknown-position";
  else if (!reference) status = "no-reference";

  const groups = buildGroups(snapshot ?? { metrics: {}, baseline: {}, possible: {}, lowerBounds: new Set() },
    position, reference, status === "pilot");
  const points = status === "pilot" ? {
    low: round(clamp(groups.reduce((sum, group) => sum + (group.points?.low ?? 0), 0), 100)),
    high: round(clamp(groups.reduce((sum, group) => sum + (group.points?.high ?? 0), 0), 100)),
  } : null;
  return {
    version: 1, windowSeconds: EARLY_SECONDS, observedUntil: snapshot?.end ?? null, status, position,
    reference: reference && params.reference ? { month: params.reference.month, versionId: params.reference.versionId,
      bracket: "DIVINE_IMMORTAL", cohort: roleFormat ? "hero-position" : "position", sampleCount: reference.sampleCount } : null,
    coveredWeight: round(groups.reduce((sum, group) => sum + group.coveredWeight, 0)), points, groups,
  };
}
