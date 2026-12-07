import com.google.gson.Gson;
import java.io.FileInputStream;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;
import skadistats.clarity.model.Entity;
import skadistats.clarity.model.FieldPath;
import skadistats.clarity.model.StringTable;
import skadistats.clarity.processor.entities.Entities;
import skadistats.clarity.processor.entities.OnEntityCreated;
import skadistats.clarity.processor.entities.OnEntityDeleted;
import skadistats.clarity.processor.entities.OnEntityUpdated;
import skadistats.clarity.processor.entities.UsesEntities;
import skadistats.clarity.processor.reader.OnMessage;
import skadistats.clarity.processor.reader.OnTickEnd;
import skadistats.clarity.processor.runner.Context;
import skadistats.clarity.processor.runner.SimpleRunner;
import skadistats.clarity.processor.stringtables.StringTables;
import skadistats.clarity.processor.stringtables.UsesStringTable;
import skadistats.clarity.source.InputStreamSource;
import skadistats.clarity.wire.dota.common.proto.DOTACombatLog.CMsgDOTACombatLogEntry;
import skadistats.clarity.wire.dota.common.proto.DOTAUserMessages.CDOTAUserMsg_ChatEvent;

/** Bounded evidence pass. The importer persists aggregates, never this trace. */
@UsesEntities
public final class EarlyEvents {
    private static final int PHASE_TICKS = 900 * 30;
    private static final int MAX_COMBAT = 45000;
    private static final int MAX_WARDS = 500;
    private static final String RULES = "m_pGameRules.";
    private static final String[] INDICES = new String[30];
    static {
        for (int i = 0; i < INDICES.length; i++) INDICES[i] = String.format(Locale.ROOT, "%04d", i);
    }
    private static final Map<String, String> TEAM_FIELDS = Map.of(
        "netWorth", "m_iNetWorth", "xp", "m_iTotalEarnedXP", "lastHits", "m_iLastHitCount",
        "denies", "m_iDenyCount", "stunSeconds", "m_fStuns", "campStacks", "m_iCampsStacked",
        "runePickups", "m_iRunePickups"
    );
    private static final Map<String, String> PLAYER_FIELDS = Map.of(
        "kills", "m_iKills", "deaths", "m_iDeaths", "assists", "m_iAssists"
    );
    private static final Set<String> COMBAT_TYPES = Set.of("DAMAGE", "HEAL", "DEATH", "GOLD", "XP",
        "ABILITY", "ITEM", "MODIFIER_ADD", "MODIFIER_REMOVE", "HERO_SAVED", "PICKUP_RUNE");
    private static final Set<String> WARD_CLASSES = Set.of("CDOTA_NPC_Observer_Ward", "CDOTA_NPC_Observer_Ward_TrueSight");
    private static final Pattern LOG_NAME = Pattern.compile("[A-Za-z0-9_]+");

    private final List<Map<String, Object>> combat = new ArrayList<>();
    private final Map<Integer, Map<String, Object>> wards = new LinkedHashMap<>();
    private final Map<Integer, Integer> playerIndexSlots = new LinkedHashMap<>();
    private Map<String, Object> opening;
    private Map<String, Object> ending;
    private int hornTick = -1;
    private double hornTimestamp = Double.NaN;
    private int cutoffTick = -1;
    private int matchEnd = Integer.MAX_VALUE;
    private int latestSample = -1;
    private Integer initialPauseTicks;
    private boolean pauseStatusSeen;
    private boolean clockMismatch;
    private boolean reachedCutoff;
    private boolean combatComplete = true;
    private boolean wardsComplete = true;

    private static Object field(Entity entity, String key) {
        return entity != null && entity.hasProperty(key) ? entity.getProperty(key) : null;
    }

    private static Integer intField(Entity entity, String key) {
        return field(entity, key) instanceof Number value ? value.intValue() : null;
    }

    private static void put(Map<String, Object> row, String key, Object value) {
        if (value != null) row.put(key, value);
    }

    private boolean inside(int tick) {
        return hornTick >= 0 && tick >= hornTick && tick < cutoffTick && tick < matchEnd;
    }

    private static String name(StringTable table, int index) {
        if (table == null || !table.hasIndex(index)) return null;
        String value = table.getNameByIndex(index);
        return value != null && value.length() <= 120 && LOG_NAME.matcher(value).matches() ? value : null;
    }

    private void addCombat(Map<String, Object> row) {
        if (combat.size() < MAX_COMBAT) combat.add(row);
        else combatComplete = false;
    }

    @UsesStringTable("CombatLogNames")
    @OnMessage(CMsgDOTACombatLogEntry.class)
    public void combat(Context ctx, CMsgDOTACombatLogEntry event) {
        if (!event.hasType()) return;
        String type = event.getType().name().replace("DOTA_COMBATLOG_", "");
        int packetTick = ctx.getTick();
        if (type.equals("GAME_STATE")) {
            if (event.getValue() == 5 && hornTick < 0) {
                hornTick = packetTick;
                if (event.hasTimestamp()) hornTimestamp = event.getTimestamp();
                cutoffTick = packetTick + PHASE_TICKS;
                clockMismatch = Math.abs(ctx.getMillisPerTick() - 1000.0 / 30) > .1;
            } else if (hornTick >= 0 && event.getValue() >= 6) {
                matchEnd = Math.min(matchEnd, packetTick);
            }
            return;
        }
        if (hornTick < 0 || !COMBAT_TYPES.contains(type) || packetTick > cutoffTick + 2) return;
        if ((type.equals("DAMAGE") || type.equals("HEAL") || type.startsWith("MODIFIER_")) &&
            !event.getIsTargetHero() && !event.getIsTargetBuilding() && !event.getModifierPurged()) return;
        // Source 2 can pack two game ticks in one demo frame. Use the combat
        // timestamp to place events (including odd ticks) within that frame.
        boolean timed = event.hasTimestamp() && Float.isFinite(event.getTimestamp()) && Double.isFinite(hornTimestamp);
        int tick = timed ? hornTick + (int) Math.round((event.getTimestamp() - hornTimestamp) * 30) : packetTick;
        if (!timed || Math.abs(tick - packetTick) > 2) {
            if (inside(packetTick) || inside(tick)) combatComplete = false;
            return;
        }
        if (!inside(tick)) return;
        if ((type.equals("GOLD") || type.equals("XP")) && tick > hornTick + 2 &&
            event.getGoldReason() != 12 && event.getXpReason() != 1 &&
            !(event.getGoldReason() == 14 || event.getGoldReason() == 17)) return;

        StringTable names = ctx.getProcessor(StringTables.class).forName("CombatLogNames");
        var row = new LinkedHashMap<String, Object>();
        row.put("tick", tick);
        row.put("type", type);
        if (type.equals("DEATH")) row.put("packetTick", packetTick);
        if (event.hasAttackerName()) put(row, "attacker", name(names, event.getAttackerName()));
        if (event.hasTargetName()) put(row, "target", name(names, event.getTargetName()));
        if (event.hasTargetSourceName()) put(row, "targetSource", name(names, event.getTargetSourceName()));
        if (event.hasDamageSourceName()) put(row, "source", name(names, event.getDamageSourceName()));
        if (event.hasInflictorName()) put(row, "detail", name(names, event.getInflictorName()));
        if (event.hasValue()) row.put("value", event.getValue());
        if (event.getIsTargetHero()) row.put("heroTarget", true);
        if (event.getIsTargetIllusion()) row.put("illusionTarget", true);
        if (event.getIsAttackerIllusion()) row.put("attackerIllusion", true);
        if (event.hasAttackerTeam()) row.put("attackerTeam", event.getAttackerTeam());
        if (event.hasTargetTeam()) row.put("targetTeam", event.getTargetTeam());
        if (event.hasHealth()) row.put("health", event.getHealth());
        if (event.getWillReincarnate()) row.put("reincarnate", true);
        if (event.hasGoldReason()) row.put("goldReason", event.getGoldReason());
        if (event.hasXpReason()) row.put("xpReason", event.getXpReason());
        if (event.hasRuneType()) row.put("runeType", event.getRuneType());
        if (event.getIsHealSave()) row.put("healSave", true);
        if (event.hasModifierElapsedDuration() && Float.isFinite(event.getModifierElapsedDuration()))
            row.put("elapsed", event.getModifierElapsedDuration());
        if (event.getStunDuration() > 0 || event.getSlowDuration() > 0 || event.getRootModifier() ||
            event.getSilenceModifier() || event.getMotionControllerModifier()) row.put("control", true);
        if (event.getModifierPurged()) {
            row.put("purged", true);
            // Clarity's CombatLogEntry#getModifierPurgeNpc reads the ability.
            if (event.hasModifierPurgeNpc()) put(row, "purgeNpc", name(names, event.getModifierPurgeNpc()));
            if (event.hasModifierPurgeAbility()) {
                row.put("purgeAbilityIndex", event.getModifierPurgeAbility());
                put(row, "purgeAbility", name(names, event.getModifierPurgeAbility()));
            }
        }
        addCombat(row);
    }

    @OnMessage(CDOTAUserMsg_ChatEvent.class)
    public void chatEvent(Context ctx, CDOTAUserMsg_ChatEvent event) {
        if (!inside(ctx.getTick())) return;
        String type = event.getType().name();
        if (!type.equals("CHAT_MESSAGE_RUNE_PICKUP") && !type.equals("CHAT_MESSAGE_RUNE_DENY")) return;
        if (event.hasPlayerid1() && event.hasValue()) addCombat(Map.of("tick", ctx.getTick(),
            "type", type.substring("CHAT_MESSAGE_".length()),
            "attackerIndex", event.getPlayerid1(), "runeType", event.getValue()));
    }

    @OnEntityCreated
    public void created(Context ctx, Entity entity) {
        String kind = entity.getDtClass().getDtName();
        if (!WARD_CLASSES.contains(kind) || (hornTick >= 0 && !inside(ctx.getTick()))) return;
        if (wards.size() >= MAX_WARDS) { wardsComplete = false; return; }
        var ward = new LinkedHashMap<String, Object>();
        ward.put("tick", ctx.getTick());
        ward.put("handle", entity.getHandle());
        ward.put("sentry", kind.endsWith("TrueSight"));
        wards.put(entity.getHandle(), ward);
        updateWard(ctx, ward, entity);
    }

    @OnEntityUpdated
    public void updated(Context ctx, Entity entity, FieldPath[] paths, int count) {
        if (hornTick >= 0 && !inside(ctx.getTick())) return;
        var ward = wards.get(entity.getHandle());
        if (ward != null) updateWard(ctx, ward, entity);
    }

    @OnEntityDeleted
    public void deleted(Context ctx, Entity entity) {
        if (hornTick >= 0 && !inside(ctx.getTick())) return;
        var ward = wards.get(entity.getHandle());
        if (ward != null && !ward.containsKey("endTick")) {
            updateWard(ctx, ward, entity);
            if (!ward.containsKey("endTick")) ward.put("endUnknown", true);
        }
    }

    private static void updateWard(Context ctx, Map<String, Object> ward, Entity entity) {
        if (!ward.containsKey("ownerIndex")) {
            Integer handle = intField(entity, "m_hOwnerEntity");
            Entity owner = handle == null ? null : ctx.getProcessor(Entities.class).getByHandle(handle);
            Integer player = intField(owner, "m_nPlayerID");
            if (player == null) player = intField(owner, "m_iPlayerID");
            if (player == null) player = intField(owner, "m_iPlayerOwnerID");
            if (player != null && player >= 0) ward.put("ownerIndex", player / 2);
        }
        Integer life = intField(entity, "m_lifeState");
        if (life != null && life > 0) ward.putIfAbsent("endTick", ctx.getTick());
    }

    @OnTickEnd
    public void onTickEnd(Context ctx, boolean synthetic) {
        int tick = ctx.getTick();
        if (synthetic || hornTick < 0 || reachedCutoff || tick > matchEnd) return;
        if (tick >= cutoffTick) { reachedCutoff = true; return; }
        var entities = ctx.getProcessor(Entities.class);
        var rules = entities.getByDtName("CDOTAGamerulesProxy");
        var pause = field(rules, RULES + "m_bGamePaused");
        Integer pauseTicks = intField(rules, RULES + "m_nTotalPausedTicks");
        if (pause instanceof Boolean && pauseTicks != null) {
            pauseStatusSeen = true;
            if (initialPauseTicks == null) initialPauseTicks = pauseTicks;
            if (Boolean.TRUE.equals(pause) || !initialPauseTicks.equals(pauseTicks)) clockMismatch = true;
        } else {
            clockMismatch = true;
        }
        if (tick >= matchEnd || (ending != null && tick - latestSample < 30 && cutoffTick - tick > 6)) return;
        var players = snapshot(entities);
        if (players.size() != 10) return;
        var sample = Map.<String, Object>of("tick", tick, "players", players);
        if (opening == null && tick - hornTick <= 2) opening = sample;
        ending = sample;
        latestSample = tick;
    }

    private List<Map<String, Object>> snapshot(Entities entities) {
        var resource = entities.getByDtName("CDOTA_PlayerResource");
        var radiant = entities.getByDtName("CDOTA_DataRadiant");
        var dire = entities.getByDtName("CDOTA_DataDire");
        var players = new LinkedHashMap<Integer, Map<String, Object>>();
        var indices = new LinkedHashMap<Integer, Integer>();
        if (resource == null || radiant == null || dire == null) return List.of();
        for (int i = 0; i < INDICES.length; i++) {
            Integer team = intField(resource, "m_vecPlayerData." + INDICES[i] + ".m_iPlayerTeam");
            if (team == null || (team != 2 && team != 3)) continue;
            String prefix = "m_vecPlayerTeamData." + INDICES[i] + ".";
            Integer index = intField(resource, prefix + "m_iTeamSlot");
            Integer heroId = intField(resource, prefix + "m_nSelectedHeroID");
            if (index == null || index < 0 || index > 4 || heroId == null || heroId <= 0) continue;
            int slot = index + (team == 2 ? 0 : 128);
            var metrics = new LinkedHashMap<String, Object>();
            for (var entry : TEAM_FIELDS.entrySet()) put(metrics, entry.getKey(),
                field(team == 2 ? radiant : dire, "m_vecDataTeam." + INDICES[index] + "." + entry.getValue()));
            for (var entry : PLAYER_FIELDS.entrySet()) put(metrics, entry.getKey(), field(resource, prefix + entry.getValue()));
            var row = new LinkedHashMap<String, Object>();
            row.put("slot", slot);
            row.put("heroId", heroId);
            row.put("metrics", metrics);
            Integer handle = intField(resource, prefix + "m_hSelectedHero");
            Entity hero = handle == null ? null : entities.getByHandle(handle);
            if (hero != null) row.put("heroClass", hero.getDtClass().getDtName());
            if (players.put(slot, row) != null) return List.of();
            indices.put(i, slot);
        }
        if (players.size() == 10) {
            if (!playerIndexSlots.isEmpty() && !playerIndexSlots.equals(indices)) clockMismatch = true;
            playerIndexSlots.putAll(indices);
        }
        return new ArrayList<>(players.values());
    }

    public static void main(String[] args) throws Exception {
        if (args.length != 1) throw new IllegalArgumentException("Expected .dem path");
        var reader = new EarlyEvents();
        try (var input = new FileInputStream(args[0])) {
            new SimpleRunner(new InputStreamSource(input)).runWith(reader);
        }
        if (reader.hornTick < 0 || reader.ending == null) throw new IllegalStateException("Early snapshots unavailable");
        var output = new LinkedHashMap<String, Object>();
        output.put("hornTick", reader.hornTick);
        output.put("cutoffTick", reader.cutoffTick);
        put(output, "opening", reader.opening);
        output.put("ending", reader.ending);
        output.put("reachedCutoff", reader.reachedCutoff);
        output.put("clockVerified", reader.pauseStatusSeen && !reader.clockMismatch);
        output.put("combatComplete", reader.combatComplete);
        output.put("wardsComplete", reader.wardsComplete);
        output.put("combat", reader.combat);
        output.put("wards", reader.wards.values());
        output.put("playerIndexSlots", reader.playerIndexSlots);
        System.out.println(new Gson().toJson(output));
    }
}
