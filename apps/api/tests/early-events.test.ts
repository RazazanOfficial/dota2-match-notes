import { describe, expect, it } from "vitest";
import { buildEarlyEvents } from "../scripts/replay-parser/early-events.mjs";

const horn = 7452;
const cutoff = horn + 27000;
const slots = [0, 1, 2, 3, 4, 128, 129, 130, 131, 132];
const heroes = ["Dazzle", "Invoker", "Axe", "Mirana", "Sven", "Tidehunter", "Sniper", "Lina", "Lion", "Earthshaker"];
const name = (hero: string) => `npc_dota_hero_${hero.toLowerCase()}`;
type TraceEvent = { type: string; tick: number } & Record<string, unknown>;
type Ward = { tick: number; endTick?: number; endUnknown?: boolean; ownerIndex: number; handle: number; sentry: boolean };
const combat = (type: string, tick: number, data: Record<string, unknown> = {}): TraceEvent =>
  ({ type, tick, ...data });

function snapshot(tick: number, changes: Record<number, Record<string, number>> = {}) {
  return {
    tick,
    players: slots.map((slot, index) => ({
      slot, heroId: index + 1, heroClass: `CDOTA_Unit_Hero_${heroes[index]}`,
      metrics: { netWorth: 600, xp: 0, lastHits: 0, kills: 0, deaths: 0, assists: 0,
        campStacks: 0, stunSeconds: 0, runePickups: 0, denies: 0, ...changes[slot] },
    })),
  };
}

function trace(events: TraceEvent[] = [], wards: Ward[] = []) {
  return {
    hornTick: horn, cutoffTick: cutoff, reachedCutoff: true, clockVerified: true,
    combatComplete: true, wardsComplete: true, combat: events, wards,
    playerIndexSlots: Object.fromEntries(slots.map((slot, index) => [index, slot])),
    opening: snapshot(horn + 2), ending: snapshot(cutoff - 2),
  };
}

const player = (result: ReturnType<typeof buildEarlyEvents>, slot: number) =>
  result.players.find((value: { slot: number }) => value.slot === slot)!;

describe("Early replay evidence aggregation", () => {
  it("uses the last pre-cutoff counters and excludes events on both sides of the phase", () => {
    const damage = (tick: number, value: number) => combat("DAMAGE", tick, {
      attacker: name("Dazzle"), target: name("Sniper"), heroTarget: true, value,
    });
    const result = buildEarlyEvents({ ...trace([
      damage(horn - 1, 500), damage(horn, 12), damage(cutoff - 1, 37), damage(cutoff, 200),
    ]), ending: snapshot(cutoff - 2, { 0: { netWorth: 2600, xp: 3600, kills: 2, campStacks: 1 } }) });
    expect(result).toMatchObject({ version: 1, status: "complete", endSecond: 900 });
    expect(result.players.map((value: { slot: number }) => value.slot)).toEqual(slots);
    expect(player(result, 0)).toMatchObject({
      metrics: { netWorth: 2600, xp: 3600, heroDamage: 49, kills: 2, campStacks: 1 },
      baseline: { netWorth: 600, xp: 0 },
    });
  });

  it("preserves end economy but withholds a baseline contaminated by opening actions", () => {
    const input = trace([
      combat("GOLD", horn, { target: name("Dazzle"), value: 41 }),
      combat("DEATH", horn + 2, { attacker: name("Dazzle"), target: name("Sniper"), heroTarget: true }),
    ]);
    const result = buildEarlyEvents({
      ...input, opening: snapshot(horn + 2, { 0: { netWorth: 641, kills: 1 } }),
      ending: snapshot(cutoff - 1, { 0: { netWorth: 2700, kills: 2 } }),
    });
    expect(player(result, 0)).toMatchObject({ baseline: { xp: 0 }, metrics: { netWorth: 2700 } });
    expect(player(result, 0).baseline.netWorth).toBeUndefined();
    expect(player(result, 0).metrics.kills).toBeUndefined();
  });

  it("keeps late combat evidence but withholds scoreboard counters it may have changed", () => {
    const input = trace([
      combat("DAMAGE", cutoff - 1, { attacker: name("Dazzle"), target: name("Sniper"), heroTarget: true, value: 80 }),
      combat("DEATH", cutoff - 1, { attacker: name("Dazzle"), target: name("Sniper"), heroTarget: true }),
      combat("GOLD", cutoff - 1, { target: name("Dazzle"), goldReason: 12, value: 310 }),
      combat("XP", cutoff, { target: name("Dazzle"), xpReason: 1, value: 44 }),
    ]);
    const result = buildEarlyEvents({ ...input, ending: snapshot(cutoff - 2, {
      0: { netWorth: 2650, xp: 5200, lastHits: 13, kills: 1, campStacks: 1 },
    }) });
    expect(result.status).toBe("complete");
    expect(player(result, 0).metrics).toMatchObject({ heroDamage: 80, xp: 5200, campStacks: 1 });
    for (const metric of ["netWorth", "kills", "deaths", "assists", "lastHits"]) {
      expect(player(result, 0).metrics).not.toHaveProperty(metric);
    }
    expect(player(result, 129).metrics.deaths).toBeUndefined();
  });

  it("preserves supported partial evidence and keeps unsafe clocks evidence-only", () => {
    const normal = trace();
    const short = buildEarlyEvents({ ...normal, reachedCutoff: false, ending: snapshot(horn + 300) });
    expect(short).toMatchObject({ status: "partial", endSecond: 10 });
    const clock = buildEarlyEvents({ ...normal, clockVerified: false });
    expect(clock).toMatchObject({ status: "unverified-clock", endSecond: 0 });
    expect(player(clock, 0).metrics).toEqual({});
    expect(buildEarlyEvents({ ...normal, ending: snapshot(cutoff - 3) }).status).toBe("unverified-clock");
    expect(buildEarlyEvents({ ...normal, ending: snapshot(cutoff) }).status).toBe("unverified-clock");
    const missing = buildEarlyEvents({ ...normal, combatComplete: false, wardsComplete: false });
    expect(player(missing, 0).metrics).not.toHaveProperty("heroDamage");
    expect(player(missing, 0).metrics).not.toHaveProperty("observersPlaced");
  });

  it("counts one cast with multiple purges and separates automatic triggers", () => {
    const purge = (tick: number, caster: string, ability: string | null, index: number, target: string) =>
      combat("MODIFIER_REMOVE", tick, { target: name(target), purgeNpc: name(caster), purgeAbility: ability,
        purgeAbilityIndex: index, purged: true });
    const tick = horn + 600;
    const result = buildEarlyEvents(trace([
      purge(tick - 300, "Tidehunter", null, 196, "Tidehunter"),
      combat("ABILITY", tick - 60, { attacker: name("Invoker"), detail: "invoker_tornado" }),
      purge(tick, "Invoker", "invoker_tornado", 133, "Sniper"),
      purge(tick + 1, "Invoker", "invoker_tornado", 133, "Tidehunter"),
      purge(tick + 1, "Tidehunter", "tidehunter_kraken_shell", 196, "Tidehunter"),
      purge(tick + 1, "Tidehunter", "tidehunter_kraken_shell", 196, "Tidehunter"),
      purge(tick + 10, "Sven", "item_manta", 88, "Sven"),
      combat("ITEM", tick + 10, { attacker: name("Sven"), detail: "item_manta" }),
      purge(tick + 10, "Mirana", "unknown_ability", 81, "Mirana"),
    ]));
    expect(player(result, 1).metrics).toMatchObject({ activeDispels: 1, passiveDispels: 0 });
    expect(player(result, 128).metrics).toMatchObject({ passiveDispels: 2, activeDispels: 0 });
    expect(player(result, 4).metrics.activeDispels).toBe(1);
    expect(player(result, 3).metrics.activeDispels).toBeUndefined();
  });

  it("matches same-tick enemy payouts and omits ambiguous attributions", () => {
    const tick = horn + 210;
    const death = (hero: string) => combat("DEATH", tick, { target: name(hero), heroTarget: true });
    const input = trace([
      death("Sniper"),
      combat("GOLD", tick, { target: name("Invoker"), goldReason: 12, value: 315 }),
      combat("XP", tick, { target: name("Dazzle"), xpReason: 1, value: 80 }),
    ]);
    const first = buildEarlyEvents({ ...input, ending: snapshot(cutoff - 2, { 129: { deaths: 1 } }) });
    expect(player(first, 129).metrics).toMatchObject({ deathGold: 315, deathXp: 80 });
    const second = buildEarlyEvents({ ...input, combat: [...input.combat, death("Lina")],
      ending: snapshot(cutoff - 2, { 129: { deaths: 1 }, 130: { deaths: 1 } }) });
    expect(player(second, 129).metrics.deathGold).toBeUndefined();
    expect(player(second, 130).metrics.deathXp).toBeUndefined();
  });

  it("clips observer life and keeps only the proven killer share of a deward", () => {
    const tick = cutoff - 300;
    const wards = [
      { handle: 1, tick: horn - 30, ownerIndex: 0, sentry: false },
      { handle: 2, tick, ownerIndex: 0, sentry: false, endTick: cutoff + 9000 },
      { handle: 3, tick: horn + 10, ownerIndex: 5, sentry: true, endTick: tick },
    ];
    const killed = combat("DEATH", tick, { attacker: name("Dazzle"), target: "npc_dota_sentry_wards",
      targetSource: name("Tidehunter") });
    const result = buildEarlyEvents(trace([killed], wards));
    expect(player(result, 0)).toMatchObject({
      metrics: { observersPlaced: 1, sentriesPlaced: 0, observerPoints: 3, dewardUnits: .1 },
      possible: { observerPoints: 6 },
      lowerBoundMetrics: ["dewardUnits"],
    });
    expect(player(result, 128).metrics.dewardUnits).toBeUndefined();
  });

  it("matches a pre-horn ward killed on the second game tick of its demo frame", () => {
    const packetTick = horn + 140;
    const ward = { tick: horn - 120, endTick: packetTick, ownerIndex: 5, handle: 99, sentry: true };
    const hit = combat("DEATH", packetTick + 1, { packetTick, attacker: name("Dazzle"),
      target: "npc_dota_sentry_wards", targetSource: name("Tidehunter") });
    const result = buildEarlyEvents(trace([hit], [ward]));
    expect(player(result, 0).metrics.dewardUnits).toBe(.1);
    expect(player(result, 128).metrics.sentriesPlaced).toBe(0);
  });

  it("keeps observed power rune control separate from generic rune pickups", () => {
    const tick = horn + 10800;
    const input = trace([
      combat("RUNE_DENY", tick, { attackerIndex: 0, runeType: 9 }),
      combat("RUNE_PICKUP", tick + 1, { attackerIndex: 0, runeType: 5 }),
      combat("PICKUP_RUNE", tick + 1, { attacker: name("Dazzle"), runeType: 5 }),
      combat("RUNE_PICKUP", tick + 800, { attackerIndex: 0, runeType: 8 }),
    ]);
    const result = buildEarlyEvents({ ...input, ending: snapshot(cutoff - 2, { 0: { runePickups: 2 } }) });
    expect(player(result, 0).metrics).toMatchObject({ powerRuneControl: 1, otherRunes: 1, wisdomPickups: 1 });
    expect(player(result, 0).metrics.wisdomHome).toBeUndefined();
  });

  it("measures effective healing under hero pressure and counts Lotus use separately", () => {
    const tick = horn + 810;
    const result = buildEarlyEvents(trace([
      combat("HEAL", tick, { attacker: name("Dazzle"), target: name("Axe"), value: 100 }),
      combat("DAMAGE", tick + 155, { attacker: "npc_dota_creep_badguys_melee", attackerTeam: 3,
        target: name("Axe"), heroTarget: true, value: 20 }),
      combat("DAMAGE", tick + 200, { attacker: name("Sniper"), attackerTeam: 3,
        target: name("Axe"), heroTarget: true, value: 50 }),
      combat("HEAL", tick + 205, { attacker: name("Dazzle"), target: name("Axe"), value: 90 }),
      combat("ITEM", tick + 500, { attacker: name("Dazzle"), detail: "item_famango" }),
      combat("ITEM", tick + 500, { attacker: name("Dazzle"), detail: "item_famango" }),
      combat("ITEM", tick + 700, { attacker: name("Dazzle"), detail: "item_famango", attackerIllusion: true }),
    ]));
    expect(player(result, 0).metrics).toMatchObject({ allyHeal: 190, healUnderPressure: 90, lotusUses: 1 });
    expect(player(result, 0).metrics.lotus).toBeUndefined();
    expect(player(result, 129).metrics.heroDamage).toBe(50);
    expect(player(result, 129).lowerBoundMetrics ?? []).not.toContain("heroDamage");
  });
});
