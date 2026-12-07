import type { EarlyGameResult, EarlyGroupKey, EarlyRange, EarlyStatus } from "../../api/src/lib/dota/early-game";
import styles from "./lane-efficiency.module.css";

const groupLabels: Record<EarlyGroupKey, [string, string]> = {
  economy: ["اقتصاد و تجربه", "NW & XP"], death: ["مرگ‌ها", "Death"], fight: ["درگیری", "Fight"],
  objective: ["اهداف", "Objective"], vision: ["دید", "Vision"], utility: ["کار تیمی", "Utility"],
};
const statusText: Record<EarlyStatus, [string, string]> = {
  pilot: ["بازهٔ آزمایشی بر اساس شواهد موجود در Replay", "Experimental range based on replay evidence"],
  "no-replay-evidence": ["شواهد Early برای این بازیکن در دسترس نیست.", "Early replay evidence is unavailable for this player."],
  "partial-phase": ["بازی پیش از پایان فاز تمام شده است. شواهد همین بازه نمایش داده می‌شود.", "The match ended before the phase was complete. Available evidence is shown."],
  "unverified-clock": ["ساعت بازی برای محاسبهٔ قطعی فاز نیاز به تأیید دارد.", "The game clock could not be verified for phase scoring."],
  "unsupported-mode": ["محاسبهٔ آزمایشی برای Ranked All Pick فعال است.", "The pilot score is available for Ranked All Pick."],
  "unknown-position": ["برای محاسبه، Position بازیکن باید مشخص شود.", "A resolved position is needed for scoring."],
  "no-reference": ["مرجع دقیقهٔ ۱۵ برای این Position در دسترس نیست.", "The minute-15 benchmark is unavailable for this position."],
  "position-changed": ["برای Position جدید باید تحلیل را از سرور دریافت کرد.", "Refresh the analysis to score the new position."],
};
const metricLabels: Record<string, string> = {
  netWorth: "Net Worth", xp: "XP", netWorthGain: "Net Worth Gain", xpGain: "XP Gain",
  laneLastHits: "Lane LH", neutralLastHits: "Neutral LH", ancientLastHits: "Ancient LH (of Neutral)", lastHits: "Total LH",
  deaths: "Deaths", deathGold: "Death Gold Fed", deathXp: "Death XP Fed", lostStreak: "Streak Lost",
  kills: "Kills", assists: "Assists", heroDamage: "Hero Damage", disableSeconds: "Disable Duration (s)",
  stunSeconds: "Stun Duration (s)", allyHeal: "Ally Heal", healUnderPressure: "Heal Under Pressure",
  activeDispels: "Active Dispels", passiveDispels: "Passive Dispels", confirmedSaves: "Confirmed Saves",
  saveCandidates: "Possible Saves", towerDamage: "Tower Damage", objectiveImpact: "Objective Participation",
  powerRuneControl: "Power Rune Control", powerRuneContest: "Power Rune Contest", powerRuneImpact: "Power Rune Credit",
  rotations: "Rotations", rotationImpact: "Rotation Credit", observersPlaced: "Observers", sentriesPlaced: "Sentries",
  observerPoints: "Observer Placement & Lifetime", dewardUnits: "Verified Deward Share", campStacks: "Camp Stacks",
  lotus: "Lotus Pickups", lotusUses: "Lotus Uses", wisdomPickups: "Wisdom Pickups",
  wisdomHome: "Home Wisdom", wisdomEnemy: "Enemy Wisdom", wisdomImpact: "Wisdom Credit",
  otherRunes: "Other Rune Pickups", courierKills: "Courier Kills",
};
const digits = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
const number = (value: number | null) => value === null ? "—" : digits.format(value);
const range = (value: EarlyRange | null) =>
  value === null ? "—" : value.low === value.high ? number(value.low) : `${number(value.low)}–${number(value.high)}`;

export default function EarlyGameEvidence({ result, fa = true }: { result: EarlyGameResult; fa?: boolean }) {
  const language = fa ? 0 : 1;
  const reference = result.reference;
  return <section className={styles.panel} aria-label="Early Game">
    <header><div><small dir="ltr">0:00–15:00</small><h3>Early Game</h3><p>{statusText[result.status][language]}</p></div>
      {result.points && <bdi className={styles.score} dir="ltr">{range(result.points)} <small>/ 100</small></bdi>}
    </header>
    {(reference || result.points || result.observedUntil !== null) && <div className={styles.meta}>
      {reference && <span><bdi>{reference.month} · Divine/Immortal</bdi> · {reference.cohort === "hero-position" ? "Hero + Pos" : "Pos"} · {number(reference.sampleCount)} {fa ? "مچ" : "matches"}</span>}
      {result.points && <span>{fa ? "وزن با امتیاز مشخص" : "Weight with resolved points"} <bdi>{number(result.coveredWeight)}/100</bdi></span>}
      {result.observedUntil !== null && !result.points && <span>{fa ? "زمان شواهد" : "Evidence duration"} <bdi>{number(result.observedUntil)} s</bdi></span>}
    </div>}
    {result.groups.map(group => <details className={styles.evidenceGroup} key={group.key}>
      <summary>{groupLabels[group.key][language]} {group.points && <bdi dir="ltr">{range(group.points)} / {number(group.weight)}</bdi>}</summary>
      <div className={styles.evidenceTable}><table>
        <thead><tr>
          <th scope="col">{fa ? "معیار" : "Metric"}</th><th scope="col">Replay</th>
          <th scope="col">{fa ? "مرجع" : "Reference"}</th><th scope="col">{fa ? "امتیاز / سقف" : "Points / cap"}</th>
          <th scope="col">{fa ? "وضعیت" : "Status"}</th>
        </tr></thead>
        <tbody>{group.metrics.map(metric => <tr key={metric.key}>
          <th scope="row">{metricLabels[metric.key] ?? metric.key}</th>
          <td><bdi>{number(metric.value)}</bdi></td><td><bdi>{number(metric.reference)}</bdi></td>
          <td><bdi dir="ltr">{metric.points ? `${range(metric.points)} / ${number(metric.bonusCap ?? metric.weight)}` : "—"}</bdi></td>
          <td>{metric.evidence === "unknown" ? fa ? "شاهد کافی نیست" : "Evidence unavailable"
            : metric.evidence === "partial" ? fa ? "شاهد ناقص" : "Partial evidence"
            : metric.assessment === "no-reference" ? fa ? "قاعدهٔ نمره‌دهی تأیید نشده" : "Scoring rule unresolved"
            : metric.assessment === "pending" ? fa ? "فرصت یا سهم نامشخص" : "Opportunity or credit unresolved"
            : metric.assessment === "diagnostic" ? fa ? "شاهد" : "Evidence"
            : fa ? "سنجیده‌شده" : "Scored"}</td>
        </tr>)}</tbody>
      </table></div>
    </details>)}
  </section>;
}
