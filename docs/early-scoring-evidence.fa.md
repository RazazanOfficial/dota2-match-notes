# دریافت شواهد Lane، Early و Mid

روش استفاده‌شده در پایلوت Early با دو Replay و مرجع STRATZ در دسامبر ۲۰۲۶. ساخت مرجع ماهانهٔ محصول در [قرارداد مرجع آماری](monthly-reference-services.md) و رفتار Lane در [قرارداد Lane Efficiency](lane-efficiency-next-step.md) ثبت شده است.

## مرجع STRATZ

در [GraphiQL STRATZ](https://api.stratz.com/graphiql) از `heroStats.stats` استفاده شد. ورودی `week` زمان Unix به ثانیه در پنجشنبه ساعت ۰۰:۰۰ UTC است. `DIVINE_IMMORTAL` مقدار ترکیبی `RankBracketBasicEnum` است. `DIVINE` و `IMMORTAL` در `bracketBasicIds` این Query پذیرفته نشدند. Query مربوط به `winWeek` و محدودیت‌هایش در [provider محصول](../apps/api/src/lib/monthly-reference/providers.ts) آمده است.

نمونهٔ قابل تکرار برای Dazzle Pos 5 در هفتهٔ پایلوت. برای هر Hero و Position، `heroIds` و `positionIds` را با نقش حل‌شدهٔ همان Replay تنظیم کنید.

```graphql
query EarlyDazzleReference {
  heroStats {
    stats(
      week: 1796256000, heroIds: [50], positionIds: [POSITION_5]
      bracketBasicIds: [DIVINE_IMMORTAL], groupByTime: true
      groupByPosition: true, groupByBracket: true, minTime: 0, maxTime: 17
    ) {
      heroId week time position bracketBasicIds remainingMatchCount
      networth xp cs dn kills deaths assists goldFed xpFed heroDamage
      towerDamage healingAllies campsStacked neutrals ancients
      disableDuration stunDuration slowDuration weakenDuration
      purgeModifiers disableCount stunCount
    }
  }
}
```

| بررسی | قاعده |
| --- | --- |
| اندیس زمان `stats` | شروع `time:1`، دقیقهٔ ۱۰ `time:11`، دقیقهٔ ۱۵ `time:16`. برای Mid طبق همان قرارداد `time:31` را برای دقیقهٔ ۳۰ درخواست و روی Replay مستقل بررسی کنید. |
| شمار نمونه | `remainingMatchCount` را در هر نقطه نگه دارید. NW Gain، XP Gain و شمارنده‌های تجمعی Mid به تفاضل نقاط متناظر نیاز دارند. تفاضل دو **میانگین** با جمعیت متفاوت تقریبی است. |
| فیلترها | Query پایلوت گروه Divine/Immortal و Hero/Position را مشخص کرد. فیلتر Game Mode یا Patch در Query اعمال نشد. `match.averageRank` برای Replay دوم `null` بود. |
| فیلدهای قابل استفاده | مرجع میانگین NW، XP، CS، K/D/A، Gold و XP داده‌شده با مرگ، Hero Damage، Tower Damage، Ally Heal و Stack ذخیره شد. از `neutrals` و `ancients` فقط بعد از تطبیق تعریف با شمارندهٔ Replay برای مقایسهٔ جدا استفاده شود. |
| کنترل و پاک‌سازی | `disableDuration` و `purgeModifiers` خروجی خام دارند. معنای جامع Disable، واحد، تفکیک Active/Passive و هم‌ارزی با روش Replay اثبات نشد. امتیاز پایلوت برای این موارد از شواهد Replay ساخته شد. |
| صدک | Query به‌کاررفته میانگین و تعداد نمونه می‌دهد. برای صدک به توزیع یا نمونه‌های سطح بازیکن–مچ از جامعهٔ مرجع مستقل نیاز است. |

پاسخ پایلوت هر ده بازیکن در `.agent-work/early-9121749735/stratz-reference.json` است. اعضای `startFields` و `endFields` ترتیب ستون‌های `positions` را مشخص می‌کنند. برای تکرار، هفته، Hero، Position، براکت، اندیس زمان، حجم نمونه و تعریف Metric را همراه پاسخ ذخیره کنید.

## خواندن Replay محلی

ابزارهای پایهٔ محصول در [Replay Parser](../apps/api/scripts/replay-parser/) هستند. پایلوت از `LaneEvents` برای رویدادهای روال عادی، `ReplayInspector inspect` برای تطبیق مچ و ده Slot، و `ReplayInspector parse` برای شمارنده‌ها و timeline استفاده کرد. باینری محلی `.agent-work/replay-evidence/build/target/stats-0.1.0.jar` با Clarity `4.0.3` و `clarity-protobuf` نسخهٔ `6.3`، روی JDK 17 اجرا شد. SHA-256 باینری استفاده‌شده `48045D1DDDFE9510587ECD025F7F178AA1E15E54A19F3C441FA266DBD5D34C69` است. اسکریپت‌های محلی با Node `24.13.0` اجرا شدند.

برای مچ `9121749735` فایل `.dem` از Steam محلی خوانده شد. از ریشهٔ Repo، `node .agent-work/early-9121749735/capture.mjs packed` و `node .agent-work/early-9121749735/capture.mjs raw` به‌ترتیب `packed.json` و `raw.ndjson` را می‌سازند. مسیر ورودی و شناسهٔ مچ در این اسکریپت ثابت‌اند.

Probeهای موجود در `.agent-work/early-9121749735/` سه گذر دقیق‌تر فراهم می‌کنند. در جدول، نام کلاس‌ها ورودی `java -cp <jar;classes>` هستند. `EarlyBoundary.java` کنار اسکریپت است. کلاس‌های دیگر از `combat-src` و `vision-instrument` با `javac` و همان JAR کامپایل می‌شوند.

| فرمان کلاس و آرگومان‌ها | مصرف خروجی |
| --- | --- |
| `EarlyBoundary <replay>`، stdout به `boundary.json` | مرز Tick و شمارنده‌های ده Slot. |
| `CombatProbe <replay> combat-raw.ndjson vision-instrument.ndjson vision-inventory-final.ndjson` | Combat Log با Tick، HP و Modifierها، ایجاد و پایان Entity مربوط به Ward، Rune و مشاهدهٔ جریان آیتم‌ها. کلاس‌های `CombatVision` و `VisionInventory` روی Classpath باشند. |
| `CombatPurgeProbe <replay> combat-purge-proof.ndjson` | Protobuf خام برای اثبات اثر پاک‌شده، Ability و NPC عامل. |

سپس از همان پوشه، `node core.mjs`، `node combat-metrics.mjs` و `node vision-metrics.mjs` فایل‌های `*-metrics.json` را می‌سازند. `node score.mjs` با این فایل‌ها، `boundary.json`، مرجع STRATZ و نمونهٔ Combat مچ اول، JSON و HTML پایلوت را بازتولید می‌کند. برای Replay تازه، مسیر ورودی، Match ID و assertionهای اختصاصی (Roster، زمان، Entity و شمار رویدادها) را پس از بررسی شواهد همان مچ تنظیم کنید.

## تفسیر و کنترل داده

- **ساعت و مرز فاز.** Tick شروع بازی را با `GAME_STATE=5` و ساعت بازی تطبیق دهید. رویدادهای Early در `[0,900)` قرار دارند و آخرین شمارنده از پیش از `900` گرفته می‌شود. برای Mid از `[900,1800)` استفاده کنید و شمارندهٔ تجمعی آغاز Mid را از پایان آن کم کنید. `EarlyBoundary` پایلوت فرمول Tick بدون Pause دارد و `core.mjs` نبود Pause را assert می‌کند. مچ دارای Pause به ساعت بازیِ اصلاح‌شده نیاز دارد. فاز ناقص شواهد دارد و در پایلوت نمرهٔ فاز کامل نمی‌گیرد.
- **Economy و Death.** K/D/A، NW، XP و LH را با شمارندهٔ بازی تطبیق دهید. Lane، Neutral، Ancient و سایر منبع‌های LH را از نوع هدف ثبت کنید. Gold/XP حریف را با رویداد پاداش در Tick مرگ تطبیق دهید و Ally Deny، Streak و Gold ازدست‌رفتهٔ بازیکن را فیلدهای جدا نگه دارید.
- **Disable.** بازهٔ اثر از اعمال و حذف Modifier با زمان مشاهده‌شده به دست می‌آید. برای هر عامل و هدف هم‌پوشانی را یک بار جمع کنید، در مرز فاز برش دهید و سپس ثانیهٔ هدف‌ها را جمع کنید. شمارندهٔ Stun بازی و پوشش طبقه‌بندی Modifier برای بازبینی جدا نگه داشته شوند.
- **Dispel.** رویداد `MODIFIER_REMOVE` با `modifierPurged=true` و گیرنده، Ability و عامل پاک‌سازی را ذخیره کنید. در JAR پایلوت `getModifierPurgeNpc()` عملاً مقدار `getModifierPurgeAbility()` را می‌خواند. Probe خام با خواندن `purgeNpc` این خطا را دور می‌زند. حذف چند اثر در یک Tick با یک عامل و Ability یک رخداد موفق است. شواهد حاصل برای تشخیص Cast، Item و Passive نگه داشته می‌شود.
- **Heal و Save.** Heal مؤثر روی هیروی هم‌تیمی را ثبت کنید. Heal نزدیک آسیب حریف، Heal داخل بازهٔ گروهی و Heal به خود/واحد تحت کنترل جدا باشند. برای Save شواهد HP، آسیب اخیر، اثر نجات و زنده‌ماندن را ذخیره کنید. بدون برچسب موتور یا شاهد مکانیکی کافی، نتیجه کاندیدای Save است.
- **Tower، Rune و Rotation.** Damage و Last Hit برج را جدا نگه دارید. Rune را با Entity و Pickup/Deny به Control و حضور مکانی هم‌زمان با حریف را به Contest وصل کنید. Rotation در پایلوت از حرکت بین Lane و Kill/Assist مقصد استنباط شد.
- **Ward و Utility.** عمر Entity، علت حذف، کاشت‌کننده، خریدار همان شارژ و زننده را جدا ثبت کنید. Sentry نزدیک قرینهٔ احتمالی آشکارسازی است. برداشت Lotus و Wisdom را از مصرف، انتقال و XP دریافتیِ هم‌تیمی جدا کنید. Ward زنده هنگام مرز فاز برای محاسبهٔ همان‌لحظه، عمر مشاهده‌شده و وضعیت باز دارد.

نمونهٔ دوم ۱۰ Slot و ۲۸ مرگ منطبق با شمارنده‌های بازی داشت. دادهٔ خام هشت اثر پاک‌شده در شش رخداد را تأیید کرد. در نمونهٔ اول `9106794499` بستهٔ تحلیل در `.agent-work/early-9106794499/` است. فایل Replay، دادهٔ خام، probe محلی و JSONهای مچ داخل `.agent-work/` در Git نگهداری نمی‌شوند. برای استفاده در محیط دیگر، این شواهد محلی را همراه JAR و نسخهٔ ابزار از راه مجاز منتقل کنید.

## نسخهٔ آزمایشی در تحلیل محصول

- Importer آلمان می‌تواند شواهد نسخه‌دار `early_events` را در همان `local_replay_data` ذخیره کند. دادهٔ قبلی، Score اصلی و Lane به این بخش وابسته نیستند. Replayهای قدیمی برای دریافت این بخش به استخراج مجدد نیاز دارند. انتشار به‌تنهایی بازپردازش انجام نمی‌دهد.
- API ایران برای Replay محلی و Ranked All Pick کامل، مرجع فعال ماهانه در `time:16` را از همان Snapshot فعلی می‌خواند. Hero+Position معتبر اولویت دارد و Position fallback برچسب جدا دارد. این مرجع ترکیبی Divine/Immortal و بدون فیلتر تأییدشدهٔ Patch/Mode است. مدل فعلی با مقدار تجمعی NW و XP مقایسه می‌کند و رشد مشاهده‌شده را جدا نشان می‌دهد. صدک در این قرارداد وجود ندارد.
- خروجی اختیاری `players[].earlyGame` هر شش حوزه، امتیاز بازه‌ای، وزن حل‌شده و وضعیت Replay/مرجع را دارد. امتیاز از سقف صد تعریف می‌شود. معیار ناموجود وزنش را حفظ می‌کند. «وزن حل‌شده» سهمی است که دو کران امتیازش برابرند. اگر ساعت، طول فاز، Position یا مرجع تأیید نشود، شواهد نمایش داده می‌شود. در تغییر Position سمت کلاینت، امتیاز قبلی تا دریافت محاسبهٔ تازه نمایش داده نمی‌شود.
- Pos 4 و 5 از مقدار خام Tower Damage امتیاز نمی‌گیرند. ظرفیت Objective برای مشارکت قابل اثبات باقی می‌ماند. Dispel موفق با Cast تأییدشده بونس دارد و اثر Passive در شواهد می‌ماند. مرجع Gold/XP اضافهٔ هر مرگ، Disable جامع، سهم کامل Deward، Save قطعی و فرصت برخی کارهای تیمی به اعتبارسنجی بیشتر نیاز دارند. پنل ردیف‌های مشاهده‌شده و ناموجود را با وضعیت جدا نشان می‌دهد.
- نسخهٔ اولیهٔ Import از Combat Log برای تعداد Wisdom Pickup و مصرف Lotus استفاده می‌کند. محل Shrine و برداشت Lotus از Pool در نسخهٔ محصول به شاهد بیشتر نیاز دارد. رویداد Combat در فاصلهٔ آخرین نمونهٔ شمارنده تا ۱۵:۰۰ می‌تواند آن شمارنده را نامطمئن کند. زمان نامطمئن یا Pause در پایلوت بازهٔ امتیاز تولید نمی‌کند.
- نمایش شواهد در Performance وب و دسکتاپ قرار دارد. انتشار سرورها شامل API و وب ایران و runtime محاسبهٔ آلمان است. نمایش در دسکتاپ نصب‌شده به نسخهٔ کلاینت شامل این پنل نیاز دارد. این تغییر migration یا JAR تازه نمی‌خواهد.
