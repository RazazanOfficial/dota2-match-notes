import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { getDb } from "../db";
import {
  dotaMatches,
  journalMatches,
  monthlyHeroPositionMeta,
  monthlyHeroPerformance,
  monthlyPositionPerformance,
  monthlyReferenceVersions,
  users,
} from "../db/schema";
import { ANALYSIS_SUMMARY_VERSION, referenceRevisionSql } from "./analysis-summary-version";
import { buildMatchAnalysis } from "./match-analysis";
import type { PerformanceReferenceData } from "./performance-cohort";
import { overlayReplayData } from "../replay/overlay";
import { REFERENCE_POLICY, referenceMonthsForMatch, weekStartsInMonth } from "../monthly-reference/model";
import { poolDivineImmortalMeta } from "../monthly-reference/selection";
import { qualifiesHeroPosition } from "../monthly-reference/service";
import { extractMatchDetails } from "./match-details";
import { EARLY_REFERENCE_TIME, EARLY_SECONDS } from "./early-game";

type UnknownRecord = Record<string, unknown>;

function record(value: unknown): UnknownRecord | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as UnknownRecord
    : null;
}

function numberValue(value: unknown) {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

async function loadPerformanceReference(heroIds: number[], matchStart: unknown, duration: unknown,
  earlyEvents: unknown): Promise<PerformanceReferenceData | undefined> {
  const started = numberValue(matchStart);
  if (!heroIds.length || !started || !Number.isSafeInteger(started)) return undefined;
  const matchDate = new Date(started * 1_000);
  if (Number.isNaN(matchDate.getTime())) return undefined;
  const [preferredMonth, fallbackMonth] = referenceMonthsForMatch(matchDate);
  const db = getDb();
  const [snapshot] = await db
    .select()
    .from(monthlyReferenceVersions)
    .where(and(eq(monthlyReferenceVersions.status, "active"),
      eq(monthlyReferenceVersions.sourcePolicy, REFERENCE_POLICY),
      inArray(monthlyReferenceVersions.referenceMonth, [preferredMonth, fallbackMonth])))
    .orderBy(desc(monthlyReferenceVersions.referenceMonth), desc(monthlyReferenceVersions.completedAt))
    .limit(1);
  if (!snapshot) return undefined;
  const referenceMonth = snapshot.referenceMonth;
  // STRATZ time 11 is minute 10. Do not extrapolate the minute-75 limit
  // to longer matches, or replace a missing hero/position with another cohort.
  const seconds = numberValue(duration);
  const summaryMinute = seconds !== null && seconds > 0 ? Math.floor(seconds / 60) : null;
  const summaryTime = summaryMinute !== null && summaryMinute + 1 <= 75 ? summaryMinute + 1 : null;
  const phase = record(earlyEvents);
  const includeEarly = seconds !== null && seconds >= EARLY_SECONDS && phase?.version === 1
    && phase.status === "complete" && phase.endSecond === EARLY_SECONDS;
  const positionTimes = includeEarly ? [11, EARLY_REFERENCE_TIME] : [11];
  const heroTimes = [...new Set(summaryTime === null ? positionTimes : [...positionTimes, summaryTime])];

  // These rows come exclusively from the external worker snapshot. The site's
  // journal matches are never used as a statistical population.
  const [selectedMeta, totals, heroLane, positionLane] = await Promise.all([
    db.select().from(monthlyHeroPositionMeta).where(and(
      eq(monthlyHeroPositionMeta.versionId, snapshot.id),
      inArray(monthlyHeroPositionMeta.heroId, heroIds),
      inArray(monthlyHeroPositionMeta.rankBracket, ["DIVINE", "IMMORTAL"]),
    )),
    db.select({
      position: monthlyHeroPositionMeta.position,
      gameMode: monthlyHeroPositionMeta.gameMode,
      count: sql<number>`sum(${monthlyHeroPositionMeta.matchCount})::integer`,
    }).from(monthlyHeroPositionMeta)
      .where(and(eq(monthlyHeroPositionMeta.versionId, snapshot.id),
        inArray(monthlyHeroPositionMeta.rankBracket, ["DIVINE", "IMMORTAL"])))
      .groupBy(monthlyHeroPositionMeta.position, monthlyHeroPositionMeta.gameMode),
    db.select().from(monthlyHeroPerformance).where(and(eq(monthlyHeroPerformance.versionId, snapshot.id),
      inArray(monthlyHeroPerformance.minute, heroTimes), eq(monthlyHeroPerformance.rankGroup, "DIVINE_IMMORTAL"),
      inArray(monthlyHeroPerformance.heroId, heroIds))),
    db.select().from(monthlyPositionPerformance).where(and(eq(monthlyPositionPerformance.versionId, snapshot.id),
      inArray(monthlyPositionPerformance.minute, positionTimes), eq(monthlyPositionPerformance.rankGroup, "DIVINE_IMMORTAL"))),
  ]);
  const meta = poolDivineImmortalMeta(selectedMeta, totals.map(row => ({
    position: row.position, gameMode: row.gameMode, count: Number(row.count),
  })));
  const laneMeta = new Map(meta.filter(row => row.gameMode === 22)
    .map(row => [`${row.heroId}:${row.position}`, row] as const));
  const qualified = (row: typeof heroLane[number]) => {
    const sample = laneMeta.get(`${row.heroId}:${row.position}`);
    return Boolean(sample && qualifiesHeroPosition(sample.matchCount,
      sample.positionShare > 0 ? sample.matchCount * 100 / sample.positionShare : 0, row.sampleCount));
  };
  return {
    snapshot: {
      id: snapshot.id,
      fetchedAt: snapshot.completedAt?.toISOString() ?? null,
      expiresAt: null,
      windowDays: weekStartsInMonth(new Date(`${referenceMonth}T00:00:00Z`)).length * 7,
      stale: referenceMonth !== preferredMonth,
      referenceMonth,
      requestedReferenceMonth: preferredMonth,
    },
    meta,
    benchmarks: [],
    ...(summaryTime !== null && summaryMinute !== null ? { summary: {
      minute: summaryMinute,
      hero: heroLane.filter(row => row.minute === summaryTime && qualified(row)).map(row => ({
        heroId: row.heroId, position: row.position, sampleCount: row.sampleCount,
        averages: { netWorth: row.networth, lastHits: row.cs, denies: row.dn,
          heroDamage: row.heroDamage, towerDamage: row.towerDamage, heroHealing: row.healingAllies,
          xpPerMinute: summaryMinute > 0 ? row.xp / summaryMinute : null,
          // Net worth is not total gold earned; mean XP is not mean level.
          goldPerMinute: null, level: null },
      })),
    } } : {}),
    ...(includeEarly ? { early: { month: referenceMonth, versionId: snapshot.id,
      hero: heroLane.filter(row => row.minute === EARLY_REFERENCE_TIME && qualified(row)),
      position: positionLane.filter(row => row.minute === EARLY_REFERENCE_TIME),
    } } : {}),
    lane: { month: referenceMonth, versionId: snapshot.id,
      hero: heroLane.filter(row => row.minute === 11 && qualified(row))
        .map(row => ({ heroId: row.heroId, position: row.position, sampleCount: row.sampleCount,
        cs: row.cs, dn: row.dn, kills: row.kills, deaths: row.deaths, assists: row.assists, networth: row.networth })),
      position: positionLane.filter(row => row.minute === 11).map(row => ({ position: row.position, sampleCount: row.sampleCount,
        cs: row.cs, dn: row.dn, kills: row.kills, deaths: row.deaths, assists: row.assists, networth: row.networth })) },
  };
}

export async function loadPublicMatchAnalysis(journalMatchId: string, requestedPositionOverrides?:Record<string,number>) {
  const [source] = await getDb()
    .select({
      dotaMatchId: journalMatches.dotaMatchId,
      profileHeroId: journalMatches.heroId,
      profileAssignedRole: sql<"safe_lane" | "mid_lane" | "off_lane" | "soft_support" | "hard_support" | null>`case when ${journalMatches.roleSource} = 'manual' then ${journalMatches.role} else null end`,
      positionOverrides: journalMatches.positionOverrides,
      profileAccountId: users.steamAccountId,
      rawData: dotaMatches.rawData,
      localReplayData: dotaMatches.localReplayData,
      sourceUpdatedAt: dotaMatches.updatedAt,
      referenceRevision: referenceRevisionSql,
    })
    .from(journalMatches)
    .innerJoin(users, eq(journalMatches.userId, users.id))
    .leftJoin(dotaMatches, eq(journalMatches.dotaMatchId, dotaMatches.matchId))
    .where(eq(journalMatches.id, journalMatchId))
    .limit(1);
  if (!source) return { found: false as const, analysis: null, replayParsed: false };
  if (!source.dotaMatchId || !source.rawData) return { found: true as const, analysis: null, replayParsed: false };
  const overlaid = overlayReplayData(source.rawData, source.localReplayData);
  const replayParsed = overlaid.source === "local";

  const rawPlayers = Array.isArray(overlaid.match.players) ? overlaid.match.players : [];
  const heroIds = [...new Set(rawPlayers.flatMap((value) => {
    const heroId = numberValue(record(value)?.hero_id);
    return heroId === null ? [] : [heroId];
  }))];
  let performanceReference: PerformanceReferenceData | undefined;
  try {
    if (replayParsed) performanceReference = await loadPerformanceReference(heroIds, record(source.rawData)?.start_time,
      record(source.rawData)?.duration, overlaid.match.early_events);
  } catch (error) {
    console.warn("External performance reference unavailable; comparison remains unavailable", error);
  }
  const analysis = replayParsed ? buildMatchAnalysis({
      rawData: overlaid.match,
      replaySource: overlaid.source,
      profileAccountId: source.profileAccountId,
      profileHeroId: source.profileHeroId,
      profileAssignedRole: source.profileAssignedRole,
      positionOverrides: requestedPositionOverrides
        ? { ...(source.positionOverrides || {}), ...requestedPositionOverrides }
        : source.positionOverrides,
      performanceReference,
    }) : null;
  // Persist the same values used by the analysis screen. History queries only read this small projection.
  if (!requestedPositionOverrides && source.sourceUpdatedAt) {
    const player = replayParsed ? analysis?.players.find(entry => entry.isProfilePlayer) : undefined;
    await getDb().update(journalMatches).set({ analysisSummary: {
      version: ANALYSIS_SUMMARY_VERSION, sourceUpdatedAt: source.sourceUpdatedAt.toISOString(), referenceRevision: source.referenceRevision,
      positionOverrides: source.positionOverrides || {}, assignedRole: source.profileAssignedRole,
      heroId: source.profileHeroId, position: player?.position || null,
      score: typeof player?.performanceScore === "number" ? player.performanceScore : null, ready: replayParsed && Boolean(analysis),
    } }).where(and(eq(journalMatches.id, journalMatchId),
      sql`${journalMatches.positionOverrides} = ${JSON.stringify(source.positionOverrides || {})}::jsonb`,
      sql`${journalMatches.heroId} is not distinct from ${source.profileHeroId}`,
      sql`(case when ${journalMatches.roleSource} = 'manual' then ${journalMatches.role}::text else null end) is not distinct from ${source.profileAssignedRole}`));
  }
  return {
    found: true as const,
    replayParsed,
    analysis,
    details: extractMatchDetails(overlaid.match, source.profileAccountId, source.profileHeroId,
      requestedPositionOverrides ? { ...(source.positionOverrides || {}), ...requestedPositionOverrides } : source.positionOverrides),
  };
}

export async function loadStandaloneMatchAnalysis(matchId: number, profileAccountId: number, requestedPositionOverrides?: Record<string, number>) {
  const [source] = await getDb().select({ rawData: dotaMatches.rawData, localReplayData: dotaMatches.localReplayData })
    .from(dotaMatches).where(eq(dotaMatches.matchId, matchId)).limit(1);
  if (!source?.rawData) return { found: false as const, replayParsed: false, analysis: null };
  const overlaid = overlayReplayData(source.rawData, source.localReplayData);
  const replayParsed = overlaid.source === "local";
  const rawPlayers = Array.isArray(overlaid.match.players) ? overlaid.match.players : [];
  const heroIds = [...new Set(rawPlayers.flatMap((value) => {
    const heroId = numberValue(record(value)?.hero_id);
    return heroId === null ? [] : [heroId];
  }))];
  let performanceReference: PerformanceReferenceData | undefined;
  try { if (replayParsed) performanceReference = await loadPerformanceReference(heroIds, record(source.rawData)?.start_time,
    record(source.rawData)?.duration, overlaid.match.early_events); }
  catch (error) { console.warn("External performance reference unavailable", error); }
  return {
    found: true as const,
    replayParsed,
    analysis: replayParsed ? buildMatchAnalysis({ rawData: overlaid.match, replaySource: overlaid.source,
      profileAccountId, positionOverrides: requestedPositionOverrides, performanceReference }) : null,
  };
}
