const TICKS_PER_SECOND = 30;
const EARLY_SECONDS = 900;
const SLOTS = new Set([0, 1, 2, 3, 4, 128, 129, 130, 131, 132]);
const CUMULATIVE = ["netWorth", "xp"];
const COUNTERS = ["lastHits", "kills", "deaths", "assists", "campStacks", "stunSeconds", "runePickups", "denies"];
const POWERS = new Set([0, 1, 2, 3, 4, 6, 9]);
const PASSIVE_PURGES = new Set(["tidehunter_kraken_shell", "item_aeon_disk"]);
const LOTUS_ITEMS = new Set(["item_famango", "item_great_famango", "item_greater_famango"]);
const LANE = /^npc_dota_(?:creep_)?(goodguys|badguys)_(?:melee|ranged|flagbearer|siege)(?:_|$)/;
const TOWER = /^npc_dota_(goodguys|badguys)_tower[1-4](?:_|$)/;
const NEUTRAL = /^npc_dota_(?:neutral_(?!miniboss(?:_|$))|dark_troll_warlord_skeleton_warrior$)/;
const ANCIENT = /^npc_dota_neutral_(?:ancient_|big_thunder_lizard|small_thunder_lizard|black_dragon|black_drake|frostbitten_golem|ice_shaman|granite_golem|rock_golem|prowler_acolyte|prowler_shaman|ogre_seal(?:_pup)?$)/;
const WARD = /^npc_dota_(?:observer|sentry)_wards$/;
const TICK_EPSILON = 2;

const nonnegative = v => Number.isFinite(v) && v >= 0;
const playerTeam = slot => slot < 128 ? 2 : 3;
const side = slot => playerTeam(slot) === 2 ? "goodguys" : "badguys";
const heroKey = name => typeof name === "string"
  ? name.replace(/^(?:npc_dota_hero_|cdota_unit_hero_)/i, "").replace(/[^a-z0-9]/gi, "").toLowerCase() : "";
const nonPlayerDamage = event => {
  // A lane creep on its native team or a tower is not hero damage. A unit
  // with a different team (e.g. dominated) still needs owner attribution.
  const source = event.attacker || event.source || "";
  const structure = TOWER.exec(source);
  const creep = LANE.exec(source);
  return !!structure || (!!creep && event.attackerTeam === (creep[1] === "goodguys" ? 2 : 3));
};

function snapshotPlayers(snapshot) {
  const players = new Map();
  if (!Array.isArray(snapshot?.players) || snapshot.players.length > SLOTS.size) return players;
  for (const player of snapshot.players) {
    if (!player || !SLOTS.has(player.slot) || !Number.isInteger(player.heroId) || player.heroId <= 0) continue;
    if (players.has(player.slot)) return new Map();
    players.set(player.slot, player);
  }
  return players;
}

function rosterNames(ending, opening) {
  const names = new Map();
  for (const player of ending.values()) {
    const key = heroKey(player.heroClass ?? opening.get(player.slot)?.heroClass);
    if (key) names.set(key, names.has(key) ? null : player.slot);
  }
  return names;
}

function recordEvidence(row, key, value, lowerBound = false) {
  if (!nonnegative(value) || (lowerBound && value === 0)) return;
  row.metrics[key] = value;
  if (lowerBound) row.lowerBoundMetrics.add(key);
}

const add = (totals, slot, key, value = 1) => {
  const row = totals.get(slot);
  if (row) row[key] = (row[key] ?? 0) + value;
};

function metricsChangedBy(events) {
  const affected = new Set();
  for (const event of events) {
    if (event.type === "GOLD" || event.type === "ITEM" || event.type === "PURCHASE") affected.add("netWorth");
    if (event.type === "XP") affected.add("xp");
    if (event.type === "DEATH") {
      for (const key of ["lastHits", "kills", "deaths", "assists", "denies"]) affected.add(key);
    }
    if (event.type === "NEUTRAL_CAMP_STACK") affected.add("campStacks");
    if (event.type === "RUNE_PICKUP" || event.type === "PICKUP_RUNE") {
      for (const key of [...CUMULATIVE, "runePickups"]) affected.add(key);
    }
    if ((event.type === "MODIFIER_ADD" || event.type === "MODIFIER_REMOVE") && event.control) affected.add("stunSeconds");
  }
  return affected;
}

function awardsByDeath(deaths, payouts, players, complete) {
  const results = new Map();
  if (!complete) return results;
  const expected = new Map([...players].map(([slot, row]) => [slot, row.metrics.deaths]));
  const blocked = new Set();
  const amounts = new Map();
  for (const [key, records] of deaths) {
    if (records.length !== 1) {
      records.forEach(slot => blocked.add(slot));
      continue;
    }
    const [slot] = records;
    const found = amounts.get(slot) ?? { count: 0, deathGold: 0, deathXp: 0 };
    found.count++;
    found.deathGold += payouts.get(key)?.deathGold ?? 0;
    found.deathXp += payouts.get(key)?.deathXp ?? 0;
    amounts.set(slot, found);
  }
  // An unmatched bounty could be evidence of a missing death rather than a zero.
  const unmatched = [...payouts.keys()].some(key => !deaths.has(key));
  for (const [slot, count] of expected) {
    const row = amounts.get(slot);
    if (count === 0) results.set(slot, { deathGold: 0, deathXp: 0 });
    else if (!unmatched && !blocked.has(slot) && row && count === row.count) {
      results.set(slot, { deathGold: row.deathGold, deathXp: row.deathXp });
    }
  }
  return results;
}

function unionLength(intervals) {
  let total = 0;
  let end = -Infinity;
  for (const [start, finish] of intervals.sort((a, b) => a[0] - b[0])) {
    total += Math.max(0, finish - Math.max(start, end));
    end = Math.max(finish, end);
  }
  return total;
}

function combatEvidence(combat, players, names, indexToSlot, complete) {
  const { horn, end, rows } = combat;
  const totals = new Map([...players.keys()].map(slot => [slot, {}]));
  const deaths = new Map(), payouts = new Map(), controlIntervals = new Map();
  const castTicks = new Map(), dispelCasts = new Set(), passives = new Set(), saves = new Set(), runes = new Set(), lotusUses = new Set();
  const heroDamageUncertain = new Set(), towerDamageUncertain = new Set();
  const healUncertain = new Set(), purgeUncertain = new Set(), runeUncertain = new Set();
  const incomingDamage = new Map(), allyHeals = [];
  const targetSlot = name => names.get(heroKey(name)) ?? undefined;
  const sourceSlot = name => /^npc_dota_lone_druid_bear\d*$/i.test(name ?? "") ? names.get("lonedruid") ?? undefined : targetSlot(name);
  const wardHits = [];
  const purgeAbilityNames = new Map();
  let rewardUnknown = false;
  for (const event of rows) {
    if ((event.type === "ABILITY" || event.type === "ITEM") && event.detail && !event.attackerIllusion) {
      const actor = sourceSlot(event.attacker) ?? sourceSlot(event.source);
      if (actor !== undefined) {
        const key = `${actor}:${event.detail}`;
        const casts = castTicks.get(key) ?? [];
        if (casts.at(-1) !== event.tick) casts.push(event.tick);
        castTicks.set(key, casts);
      }
    }
    const dispeller = sourceSlot(event.purgeNpc);
    if (event.purged && dispeller !== undefined && Number.isInteger(event.purgeAbilityIndex) && event.purgeAbility) {
      const key = `${dispeller}:${event.purgeAbilityIndex}`;
      const previous = purgeAbilityNames.get(key);
      purgeAbilityNames.set(key, previous === undefined || previous === event.purgeAbility ? event.purgeAbility : null);
    }
  }

  for (const event of rows) {
    const { type, tick, value, detail, illusionTarget, attackerIllusion } = event;
    const actor = sourceSlot(event.attacker) ?? sourceSlot(event.source);
    const victim = illusionTarget ? undefined : targetSlot(event.target);
    const target = event.target ?? "";
    const tower = TOWER.exec(target);
    const realEnemy = actor !== undefined && victim !== undefined && playerTeam(actor) !== playerTeam(victim);
    if (type === "DAMAGE" && nonnegative(value) && !illusionTarget) {
      if (realEnemy && event.heroTarget === true) {
        add(totals, actor, "heroDamage", value);
        if (value > 0) {
          const victimTicks = incomingDamage.get(victim) ?? [];
          victimTicks.push(tick);
          incomingDamage.set(victim, victimTicks);
        }
      }
      else if (event.heroTarget === true && victim !== undefined && actor === undefined && [2, 3].includes(event.attackerTeam)
        && event.attackerTeam !== playerTeam(victim) && !nonPlayerDamage(event)) heroDamageUncertain.add(event.attackerTeam);
      if (tower && actor !== undefined && tower[1] !== side(actor)) add(totals, actor, "towerDamage", value);
      if (tower && actor === undefined && [2, 3].includes(event.attackerTeam) && !nonPlayerDamage(event)) towerDamageUncertain.add(event.attackerTeam);
    }
    if (type === "HEAL" && nonnegative(value) && victim !== undefined && !attackerIllusion) {
      if (actor !== undefined && actor !== victim && playerTeam(actor) === playerTeam(victim)) {
        add(totals, actor, "allyHeal", value);
        if (value > 0) allyHeals.push({ actor, victim, tick, value });
      }
      else if (actor === undefined && event.attackerTeam === playerTeam(victim)) healUncertain.add(event.attackerTeam);
    }
    if (type === "ITEM" && actor !== undefined && !attackerIllusion && LOTUS_ITEMS.has(detail)) {
      const key = `${actor}:${tick}:${detail}`;
      if (!lotusUses.has(key)) add(totals, actor, "lotusUses");
      lotusUses.add(key);
    }
    if (type === "DEATH" && !illusionTarget && !event.reincarnate) {
      if (victim !== undefined && event.heroTarget === true) {
        const key = `${tick}:${5 - playerTeam(victim)}`;
        deaths.set(key, [...(deaths.get(key) ?? []), victim]);
      } else if (actor !== undefined) {
        const lane = LANE.exec(target);
        if (lane && lane[1] !== side(actor)) add(totals, actor, "laneLastHits");
        if (NEUTRAL.test(target) && event.targetTeam === 4) {
          add(totals, actor, "neutralLastHits");
          if (ANCIENT.test(target)) add(totals, actor, "ancientLastHits");
        }
        if (target === "npc_dota_courier" && event.targetTeam === 5 - playerTeam(actor)) add(totals, actor, "courierKills");
        if (WARD.test(target)) wardHits.push({ tick, packetTick: event.packetTick, actor, target, owner: targetSlot(event.targetSource) });
      }
    }
    if ((type === "GOLD" && event.goldReason === 12) || (type === "XP" && event.xpReason === 1)) {
      if (victim === undefined || !nonnegative(value)) rewardUnknown = true;
      else {
        const key = `${tick}:${playerTeam(victim)}`;
        const earned = payouts.get(key) ?? { deathGold: 0, deathXp: 0 };
        earned[type === "GOLD" ? "deathGold" : "deathXp"] += value;
        payouts.set(key, earned);
      }
    }
    if (type === "MODIFIER_REMOVE" && realEnemy && event.control && nonnegative(event.elapsed) && event.elapsed > 0) {
      const begin = Math.max(horn, tick - Math.round(event.elapsed * TICKS_PER_SECOND));
      if (begin < tick) {
        const key = `${actor}:${victim}`;
        const intervals = controlIntervals.get(key) ?? { actor, spans: [] };
        intervals.spans.push([begin, Math.min(end, tick)]);
        controlIntervals.set(key, intervals);
      }
    }
    if (type === "MODIFIER_REMOVE" && event.purged && !illusionTarget) {
      const dispeller = sourceSlot(event.purgeNpc);
      const ability = event.purgeAbility || purgeAbilityNames.get(`${dispeller}:${event.purgeAbilityIndex}`);
      if (dispeller === undefined || victim === undefined || !ability) {
        purgeUncertain.add(dispeller);
      } else if (PASSIVE_PURGES.has(ability)) {
        const key = `${dispeller}:${tick}:${ability}`;
        if (!passives.has(key)) add(totals, dispeller, "passiveDispels");
        passives.add(key);
      } else {
        // The positive purge proves the effect; the unique preceding cast
        // distinguishes active actions from automatic sources and deduplicates
        // multiple removals/hits from a single cast.
        const casts = castTicks.get(`${dispeller}:${ability}`) ?? [];
        const previousCast = casts.findLastIndex(cast => cast <= tick);
        if (previousCast >= 0 && tick - casts[previousCast] <= 150 &&
          (previousCast === 0 || tick - casts[previousCast - 1] > 150)) {
          const key = `${dispeller}:${casts[previousCast]}:${ability}`;
          if (!dispelCasts.has(key)) add(totals, dispeller, "activeDispels");
          dispelCasts.add(key);
        } else purgeUncertain.add(dispeller); // e.g. Borrowed Time can be cast or proc automatically.
      }
    }
    if ((type === "HERO_SAVED" || event.healSave) && actor !== undefined && victim !== undefined &&
      actor !== victim && playerTeam(actor) === playerTeam(victim) && !attackerIllusion) {
      const key = `${actor}:${victim}:${tick}`;
      if (!saves.has(key)) add(totals, actor, "confirmedSaves");
      saves.add(key);
    }
    if (type === "RUNE_PICKUP" || type === "RUNE_DENY") {
      const runner = indexToSlot.get(event.attackerIndex);
      if (runner === undefined || !Number.isInteger(event.runeType) || event.runeType < 0) {
        runeUncertain.add(runner);
      } else {
        const key = `${runner}:${tick}:${event.runeType}`;
        if (runes.has(key)) continue;
        runes.add(key);
        if (type === "RUNE_PICKUP") add(totals, runner, "observedRunePickups");
        if (POWERS.has(event.runeType)) add(totals, runner, "powerRuneControl");
        else if (type === "RUNE_PICKUP" && [5, 7].includes(event.runeType)) add(totals, runner, "otherRunes");
        else if (type === "RUNE_PICKUP" && event.runeType === 8) add(totals, runner, "wisdomPickups");
      }
    }
  }
  for (const { actor, spans } of controlIntervals.values()) add(totals, actor, "disableSeconds", unionLength(spans) / TICKS_PER_SECOND);
  for (const { actor, victim, tick, value } of allyHeals) {
    if (incomingDamage.get(victim)?.some(damageTick => Math.abs(damageTick - tick) <= 150)) {
      add(totals, actor, "healUnderPressure", value);
    }
  }

  const deathAwards = awardsByDeath(deaths, payouts, players, complete && !rewardUnknown);
  for (const [slot, data] of totals) {
    const row = players.get(slot);
    const team = playerTeam(slot);
    recordEvidence(row, "heroDamage", data.heroDamage ?? 0, !complete || heroDamageUncertain.has(team));
    recordEvidence(row, "towerDamage", data.towerDamage ?? 0, !complete || towerDamageUncertain.has(team));
    recordEvidence(row, "allyHeal", data.allyHeal ?? 0, !complete || healUncertain.has(team));
    recordEvidence(row, "healUnderPressure", data.healUnderPressure ?? 0, !complete || healUncertain.has(team) || heroDamageUncertain.has(5 - team));
    for (const key of ["laneLastHits", "neutralLastHits", "ancientLastHits", "disableSeconds"]) recordEvidence(row, key, data[key] ?? 0, true);
    for (const key of ["courierKills", "lotusUses"]) recordEvidence(row, key, data[key] ?? 0, !complete);
    for (const key of ["activeDispels", "passiveDispels"]) {
      recordEvidence(row, key, data[key] ?? 0, !complete || purgeUncertain.has(undefined) || purgeUncertain.has(slot));
    }
    recordEvidence(row, "confirmedSaves", data.confirmedSaves ?? 0, !complete);
    const runesComplete = complete && !runeUncertain.has(undefined) && !runeUncertain.has(slot) &&
      row.metrics.runePickups === (data.observedRunePickups ?? 0);
    for (const key of ["powerRuneControl", "otherRunes", "wisdomPickups"]) {
      recordEvidence(row, key, data[key] ?? 0, !runesComplete);
    }
    Object.assign(row.metrics, deathAwards.get(slot));
  }
  return wardHits;
}

function visionEvidence(trace, players, indexToSlot, wardHits, combat) {
  const { horn, end } = combat;
  const wards = [], handles = new Set();
  let complete = trace.wardsComplete === true && Array.isArray(trace.wards);
  for (const ward of Array.isArray(trace.wards) ? trace.wards : []) {
    if (!ward || !Number.isInteger(ward.tick) || !Number.isInteger(ward.handle) ||
      typeof ward.sentry !== "boolean" || handles.has(ward.handle)) { complete = false; continue; }
    if (ward.tick >= end || (ward.tick < horn && Number.isInteger(ward.endTick) && ward.endTick < horn)) continue;
    handles.add(ward.handle);
    const owner = indexToSlot.get(ward.ownerIndex);
    if (!players.has(owner)) { complete = false; continue; }
    wards.push({ ...ward, owner });
  }
  const dewards = new Map();
  for (const hit of wardHits) {
    // Count only uniquely observed enemy ward kills. No causal Sentry or
    // buyer inference without lineage; the remaining 90% is possible only.
    const sameFrame = w => w.endTick === hit.tick ||
      (Number.isInteger(hit.packetTick) && w.endTick === hit.packetTick);
    const match = wards.filter(w => sameFrame(w) && !w.endUnknown &&
      playerTeam(w.owner) !== playerTeam(hit.actor) &&
      (hit.owner === undefined || hit.owner === w.owner) &&
      w.sentry === (hit.target === "npc_dota_sentry_wards"));
    const competing = wardHits.some(other => other !== hit && other.target === hit.target &&
      (other.tick === hit.tick || (Number.isInteger(hit.packetTick) && other.packetTick === hit.packetTick)) &&
      playerTeam(other.actor) === playerTeam(hit.actor));
    if (match.length === 1 && !competing) dewards.set(hit.actor, (dewards.get(hit.actor) ?? 0) + 1);
  }
  for (const [slot, row] of players) {
    const planted = wards.filter(w => w.owner === slot && w.tick >= horn).sort((a, b) => a.tick - b.tick);
    const observers = planted.filter(w => !w.sentry);
    recordEvidence(row, "observersPlaced", observers.length, !complete);
    recordEvidence(row, "sentriesPlaced", planted.length - observers.length, !complete);
    if (complete) {
      let durable = 0, short = 0, pending = 0;
      for (const ward of observers.slice(0, 2)) {
        const threshold = (ward.tick - horn < 300 * TICKS_PER_SECOND ? 210 : 270) * TICKS_PER_SECOND;
        const ended = Number.isInteger(ward.endTick) && ward.endTick >= ward.tick && ward.endTick < end;
        const seen = ended ? ward.endTick : end;
        if (!ward.endUnknown && seen - ward.tick >= threshold) durable++;
        else if (!ward.endUnknown && ended) short++;
        else pending++;
      }
      const placement = observers.length === 0 ? 0 : 4 + 2 * Math.min(2, observers.length - 1);
      row.metrics.observerPoints = Math.min(12, placement + 2 * durable - Math.min(2, short + pending));
      const ceiling = Math.min(12, placement + 2 * (durable + pending) - Math.min(2, short));
      if (ceiling > row.metrics.observerPoints) row.possible.observerPoints = ceiling;
    }
    const verified = dewards.get(slot) ?? 0;
    if (verified) recordEvidence(row, "dewardUnits", verified / 10, true);
  }
  // Without visibility lineage and same-charge ownership, even a correctly
  // identified killer does not establish exact deward points for either side.
}

export function buildEarlyEvents(trace) {
  const { hornTick: horn, cutoffTick: cutoff } = trace;
  const opening = snapshotPlayers(trace.opening), ending = snapshotPlayers(trace.ending);
  const reached = trace.reachedCutoff === true;
  const clockVerified = trace.clockVerified === true && Number.isInteger(horn) && Number.isInteger(cutoff) &&
    cutoff - horn === EARLY_SECONDS * TICKS_PER_SECOND;
  const validEnding = clockVerified && ending.size > 0 && Number.isInteger(trace.ending.tick) &&
    trace.ending.tick >= horn && trace.ending.tick < cutoff;
  const full = validEnding && reached && ending.size === SLOTS.size && cutoff - trace.ending.tick <= TICK_EPSILON;
  const status = full ? "complete" : validEnding && !reached ? "partial" : "unverified-clock";
  const players = new Map([...ending].map(([slot, player]) => [slot,
    { slot, heroId: player.heroId, metrics: {}, baseline: {}, possible: {}, lowerBoundMetrics: new Set() }]));
  const indexToSlot = new Map(Object.entries(trace.playerIndexSlots ?? {})
    .map(([index, slot]) => [Number(index), slot]).filter(([index, slot]) => Number.isInteger(index) && SLOTS.has(slot)));

  if (status !== "unverified-clock") {
    const end = full ? cutoff : trace.ending.tick + 1;
    const availableCombat = Array.isArray(trace.combat) ? trace.combat : [];
    const incompleteRows = availableCombat.some(event => !event || !Number.isInteger(event.tick) || typeof event.type !== "string");
    const rows = availableCombat.filter(event => event && Number.isInteger(event.tick) && event.tick >= horn && event.tick < end && typeof event.type === "string")
      .sort((a, b) => a.tick - b.tick);
    const complete = trace.combatComplete === true && Array.isArray(trace.combat) && !incompleteRows;
    const validOpening = opening.size > 0 && Number.isInteger(trace.opening.tick) &&
      trace.opening.tick >= horn && trace.opening.tick - horn <= TICK_EPSILON && trace.opening.tick <= trace.ending.tick;
    const combat = { horn, end, rows };
    const openingUncertain = validOpening && complete
      ? metricsChangedBy(rows.filter(event => event.tick <= trace.opening.tick)) : null;
    // Combat after the last scoreboard snapshot still belongs to [0, 15).
    // Keep that evidence, but don't use the stale scoreboard for any counter
    // that the later activity may have changed.
    const endingUncertain = !complete && end - trace.ending.tick > 1
      ? new Set([...CUMULATIVE, ...COUNTERS])
      : metricsChangedBy(rows.filter(event => event.tick > trace.ending.tick));
    for (const [slot, row] of players) {
      const source = ending.get(slot);
      const original = opening.get(slot);
      for (const key of CUMULATIVE) {
        if (!endingUncertain.has(key)) recordEvidence(row, key, source.metrics?.[key]);
      }
      if (!original || original.heroId !== row.heroId || !openingUncertain) continue;
      for (const key of CUMULATIVE) {
        if (!openingUncertain.has(key) && nonnegative(original.metrics?.[key])) row.baseline[key] = original.metrics[key];
      }
      for (const key of COUNTERS) {
        const before = original.metrics?.[key], after = source.metrics?.[key];
        if (!openingUncertain.has(key) && !endingUncertain.has(key) && nonnegative(before) && nonnegative(after) && after >= before) {
          row.metrics[key] = after - before;
        }
      }
    }
    const names = rosterNames(ending, opening);
    const namedSlots = new Set(names.values());
    const wardHits = combatEvidence(combat, players, names, indexToSlot, complete && [...players.keys()].every(slot => namedSlots.has(slot)));
    visionEvidence(trace, players, indexToSlot, wardHits, combat);
  }
  return {
    version: 1, status, endSecond: full ? EARLY_SECONDS : status === "partial" ? (trace.ending.tick - horn) / TICKS_PER_SECOND : 0,
    players: [...players.values()].sort((a, b) => a.slot - b.slot).map(({ lowerBoundMetrics, ...player }) => ({
      ...player, ...(lowerBoundMetrics.size ? { lowerBoundMetrics: [...lowerBoundMetrics] } : {}),
    })),
  };
}
