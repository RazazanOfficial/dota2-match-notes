import { describe, expect, it } from "vitest";
import { buildMatchAnalysis } from "../src/lib/dota/match-analysis";
import { calculatePerformanceScore, metricScoreWeight, performanceTone } from "../src/lib/dota/performance-score";

const heroIds = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

function player(index: number) {
  const metric = (raw: number, pct: number) => ({ raw, pct });
  return {
    account_id: 1_000 + index,
    personaname: `Player ${index}`,
    player_slot: index < 5 ? index : 128 + index - 5,
    hero_id: heroIds[index],
    kills: 5 + index,
    deaths: 2 + index,
    assists: 8 + index,
    last_hits: 100 + index * 10,
    denies: index,
    gold_per_min: 400 + index * 10,
    xp_per_min: 500 + index * 10,
    net_worth: 10_000 + index * 500,
    hero_damage: 12_000 + index * 500,
    tower_damage: 800 + index * 100,
    hero_healing: index * 50,
    lane_efficiency_pct: 72 - index,
    times: [0, 60, 120, 180],
    gold_t: [600, 1_000, 1_520, 2_120],
    xp_t: [0, 450, 980, 1_600],
    lh_t: [0, 5, 12, 20],
    dn_t: [0, 0, 1, 1],
    benchmarks: {
      gold_per_min: metric(400 + index * 10, .8),
      xp_per_min: metric(500 + index * 10, .7),
      kills_per_min: metric(.2, .65),
      deaths_per_min: metric(.1, .9),
      assists_per_min: metric(.3, .75),
      last_hits_per_min: metric(5, .6),
      hero_damage_per_min: metric(450, .72),
      hero_healing_per_min: metric(0, .5),
      tower_damage: metric(800, .68),
    },
  };
}

describe("match performance analysis", () => {
  it("projects local Early evidence on the normal response without changing Lane or overall score", () => {
    const rawData = { match_id: 8971123832, start_time: 1_787_000_000, duration: 2_400, radiant_win: true,
      game_mode: 22, lobby_type: 7, players: heroIds.map((_, index) => player(index)) };
    const early_events = { version: 1, status: "complete", endSecond: 900, players: [
      { slot: 0, heroId: 1, metrics: { lastHits: 79, deaths: 0, netWorth: 6900 } },
    ] };
    const params = { replaySource: "local" as const, profileAccountId: 1_000, positionOverrides: { "0": 1 } };
    const baseline = buildMatchAnalysis({ ...params, rawData })!.players[0];
    const measured = buildMatchAnalysis({ ...params, rawData: { ...rawData, early_events } })!.players[0];
    expect(measured.earlyGame).toMatchObject({ status: "no-reference", points: null, position: 1 });
    expect(measured.earlyGame?.groups[0].metrics.find(row => row.key === "lastHits")?.value).toBe(79);
    const { earlyGame: _early, ...existing } = measured;
    expect(existing).toEqual(baseline);
    expect(buildMatchAnalysis({ rawData: { ...rawData, early_events } })?.players[0].earlyGame).toBeUndefined();
  });

  it("uses the requested four percentile bands", () => {
    expect(performanceTone(80)).toBe("elite");
    expect(performanceTone(79.99)).toBe("strong");
    expect(performanceTone(60)).toBe("strong");
    expect(performanceTone(40)).toBe("steady");
    expect(performanceTone(39.99)).toBe("critical");
  });

  it("reduces score weight for low-volume healing and tower damage", () => {
    const lowHeal = { key: "hero_healing_per_min", value: 20 };
    const relevantHeal = { key: "hero_healing_per_min", value: 180 };
    const lowTower = { key: "tower_damage", value: 1_000 };
    const relevantTower = { key: "tower_damage", value: 6_000 };
    expect(metricScoreWeight(lowHeal, 40)).toBeLessThan(metricScoreWeight(relevantHeal, 40));
    expect(metricScoreWeight(lowTower, 40)).toBeLessThan(metricScoreWeight(relevantTower, 40));

    const metric = (key: string, value: number, qualityPercentile: number) => ({
      key, label: key, value, formattedValue: String(value), percentile: qualityPercentile,
      qualityPercentile, tone: performanceTone(qualityPercentile), source: "hero" as const,
    });
    const baseline = [metric("gold_per_min", 500, 50), metric("xp_per_min", 600, 50)];
    const lowVolumeScore = calculatePerformanceScore([...baseline, metric("hero_healing_per_min", 20, 100)], 40);
    const relevantScore = calculatePerformanceScore([...baseline, metric("hero_healing_per_min", 180, 100)], 40);
    expect(lowVolumeScore).toBeLessThan(relevantScore);
  });

  it("builds benchmark and minute timelines for all ten players", () => {
    const analysis = buildMatchAnalysis({
      profileAccountId: 1_000,
      rawData: {
        match_id: 8971123832,
        start_time: 1_787_000_000,
        duration: 2_400,
        radiant_win: true,
        radiant_score: 40,
        dire_score: 30,
        radiant_gold_adv: [0, 200, 500, 900],
        radiant_xp_adv: [0, -100, 200, 600],
        players: heroIds.map((_, index) => player(index)),
      },
    });

    expect(analysis?.players).toHaveLength(10);
    expect(analysis?.coverage).toEqual({ benchmarkPlayers: 10, timelinePlayers: 10, totalPlayers: 10 });
    expect(analysis?.players[0].isProfilePlayer).toBe(true);
    expect(analysis?.players[0].benchmarks).toHaveLength(9);
    expect(analysis?.players[0].benchmarks.every((metric) => metric.source === "hero")).toBe(true);
    expect(analysis?.players[0].laneImpact?.laneEfficiency).toBeNull();
    expect(analysis?.players[0].laneEfficiency?.score).toBeNull();
    expect(analysis?.players[0].benchmarks.some(metric => metric.key === "lane_efficiency_pct")).toBe(false);
    expect(analysis?.players[0].timeline.map((point) => point.minute)).toEqual([0, 1, 2, 3]);
    expect(analysis?.players[0].benchmarks.find((metric) => metric.key === "deaths_per_min")?.qualityPercentile).toBe(90);
    expect(analysis?.players[0].benchmarks.some((metric) => metric.key === "denies_per_min")).toBe(false);
    expect(analysis?.players[0].laneImpact?.deniesAt10).toBe(1);
  });

  it("does not invent a score from the ten-player lobby when global benchmarks are absent", () => {
    const players = heroIds.map((_, index) => {
      const { benchmarks: _benchmarks, ...withoutBenchmarks } = player(index);
      return withoutBenchmarks;
    });
    const analysis = buildMatchAnalysis({ rawData: { match_id: 8971055324, start_time: 1_787_000_000, duration: 2_400, radiant_win: false, players } });
    expect(analysis?.players).toHaveLength(10);
    expect(analysis?.players.every((entry) => entry.benchmarkSource === "unavailable")).toBe(true);
    expect(analysis?.players.every((entry) => entry.benchmarks.length === 0)).toBe(true);
    expect(analysis?.players.every((entry) => entry.performanceScore === undefined)).toBe(true);
  });

  it("keeps low healing in benchmarks without promoting it to strengths", () => {
    const players = heroIds.map((_, index) => player(index));
    players[0].hero_healing = 1_000;
    players[0].benchmarks.hero_healing_per_min = { raw: 25, pct: .98 };
    const analysis = buildMatchAnalysis({
      profileAccountId: 1_000,
      rawData: {
        match_id: 8971123844,
        start_time: 1_787_000_000,
        duration: 2_400,
        radiant_win: true,
        players,
      },
    });
    const profile = analysis?.players[0];
    const healing = profile?.benchmarks.find((metric) => metric.key === "hero_healing_per_min");
    expect(healing?.qualityPercentile).toBe(98);
    expect(healing?.highlightEligible).toBe(false);
    expect(profile?.strengths.some((metric) => metric.key === "hero_healing_per_min")).toBe(false);
  });

  it("leaves replay timeline unavailable without replay arrays", () => {
    const players = heroIds.map((_, index) => {
      const value = player(index);
      const { times: _times, gold_t: _gold, xp_t: _xp, lh_t: _lh, dn_t: _dn, ...withoutTimeline } = value;
      return withoutTimeline;
    });
    const analysis = buildMatchAnalysis({
      rawData: { match_id: 8971629698, start_time: 1_787_000_000, duration: 2_400, radiant_win: true, players },
    });
    expect(analysis?.coverage.timelinePlayers).toBe(0);
    expect(analysis?.players[0].timeline).toHaveLength(0);
    expect(analysis?.players[0].timelineSource).toBe("unavailable");
    expect(analysis?.parsed).toBe(false);
  });

  it("detects the agreed role swap case without changing the assigned journal role", () => {
    const players = heroIds.map((_, index) => player(index));
    players[0].hero_id = 85;
    const positioned = players.map((entry, index) => ({ ...entry, position_est: index === 0 ? 3 : index === 2 ? 1 : (index % 5) + 1 }));
    const analysis = buildMatchAnalysis({
      profileAccountId: 1_000,
      profileAssignedRole: "soft_support",
      rawData: { match_id: 8978303598, start_time: 1_787_000_000, duration: 2_400, radiant_win: true, players: positioned },
    });
    const profile = analysis?.players.find((entry) => entry.isProfilePlayer);
    expect(profile?.heroName).toBe("Undying");
    expect(profile?.positionResolution).toMatchObject({
      assignedPosition: 4,
      detectedPosition: 3,
      confirmedPosition: null,
      source: "opendota",
      roleSwapDetected: true,
    });
  });
});
