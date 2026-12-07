# فهرست مستندات

ساختار مستندات در 2026-11-24 روی مبنای `main@f75d6e7` مرتب شد؛ این تغییر ادعای بازبینی تازه همه سورس یا سلامت VPSها نیست.
برای کار عملیاتی فقط راهنماهای جاری جدول اول استفاده شوند.

## راهنماهای جاری

| موضوع | مرجع |
| --- | --- |
| شروع کار، قرارداد همکاری و مسیرهای کد | [HANDOFF](HANDOFF.md) |
| نقش ایران، آلمان، دیتابیس و tunnel | [معماری دو VPS](two-vps-architecture.fa.md) |
| نصب اولیه یا بازسازی زیرساخت، فقط در صورت نیاز | [آماده سازی](two-vps-bootstrap.fa.md) |
| Windows: pull، branch، Copy/Replace و سپس استقرار عادی | [استقرار](deployment-ubuntu.md) |
| env نقش ها، DB واقعی و unitهای فعال/بازنشسته | [تنظیمات و سرویس ها](environment-and-services.fa.md) |
| دریافت خودکار، GSI، Companion و Fetch دستی | [کشف مچ](automatic-match-discovery.fa.md) |
| assets، manifest، ساخت نصاب و پاکسازی کامل تست | [رسانه و نصب](desktop-assets-and-install.fa.md) |
| ریپلی، parse/archive مستقل، اولویت و ticket | [دانلود مستقیم](direct-replay-download.fa.md) |
| نصب اول، مچ خودکار، دو گروه پنج مچی و هماهنگی UI | [پذیرش](acceptance-tests.fa.md) |
| قطع SSH، build، schema، GSI و دانلود | [عیب یابی](troubleshooting.fa.md) |
| snapshot مانیتور و تفسیر وضعیت compute | [مانیتور](service-monitoring.md) |
| tag، نسخه ها و یادداشت انتشار | [انتشار](releasing.md) |
| ساختار workspaceها | [چندسکویی](multiplatform-architecture.md) |

## راهنماهای ایجنت؛ فقط هنگام نیاز

این جدول ورودی خواندن دسته جمعی نیست؛ فقط ردیف مربوط به کار فعلی خوانده شود. قواعد کوتاه در [AGENTS.md](../AGENTS.md) هستند.

| شرط | مرجع |
| --- | --- |
| ابهام مهم در تصمیم یا تشخیص | [اجرای متناسب](codex/execution.md) |
| واگذاری صریح یا تغییر cross-layer/schema/auth/concurrency | [قرارداد تیم](codex/team-workflow.fa.md) |
| جزئیات خاص نقش واگذارشده | [راهنمای نقش ها](codex/role-guidance.md)؛ فقط همان بخش |
| UI/Figma/native یا تحویل غیرمعمول | [تحویل و شواهد](codex/delivery.md) |
| آماده سازی Git یا انتشار | [Git و عملیات](codex/git-release.md) |
| درخواست استقرار، حتی تک کلمه ای | [قرارداد پاسخ استقرار](codex/deployment-response.md) |
| درخواست بررسی تغییر دستورها یا حجم context | [اندازه گیری](codex/context-budget.md) و [جدول تک تک قواعد](codex/rule-migration.md) |

## قراردادهای تخصصی و برنامه توسعه

| موضوع | مرجع |
| --- | --- |
| محاسبات مرجع آماری | [ماهانه](monthly-reference-services.md) و [weekly Meta](weekly-meta-reference.fa.md) |
| تشخیص STRATZ در compute | [ابزار تشخیص](stratz-connectivity-diagnostics.fa.md) |
| امتیازدهی و Lane | [Performance V3](match-performance-analysis-v3-spec.md)، [Phase 2](performance-scoring-phase2.md)، [Lane](lane-efficiency-next-step.md)، [استخراج شواهد Early](early-scoring-evidence.fa.md) |
| UI و نشانگر | [طراحی](ui-ux-redesign.md) و [cursor](cursor-themes.md) |
| برنامه آینده | [Learn & Practice](learn-and-practice-feature-todo.fa.md) |
| نمونه های اندازه گیری شبکه، با تاریخ و محدودیت | [اندازه گیری ۵ نوامبر](history/network-baseline-2026-11.fa.md) |
| مجوز third party | [React Bits](third-party/react-bits-LICENSE.md) |

## سابقه و سندهای مرحله ای

یادداشت های مرحله ای و گزارش های تاریخ دار در [docs/history](history/README.md) نگهداری می شوند؛ قرارداد و نتیجه تست همان تغییر را ثبت می کنند.
دستورهای اجرایی منسوخ آنها حذف و به استقرار جاری ارجاع داده شده اند. ترتیب و تعداد تست، timer یا محل سرویس متن تاریخی مرجع نصب امروز نیست.
فهرست جاری آرشیو در [نمایه تاریخچه](history/README.md) و فهرست بازبینی قبلی با مسیرهای اصلاح شده در [بازبینی تاریخی](history/documentation-review-2026-11.fa.md) است. `docs/history/`، فایل های `*-review*` و `.agent-work/` بدون درخواست خوانده نشوند؛ استثنا، scratch همین کار و قانون ignore آن است.

- [استقرار تک VPS](history/deployment-single-vps.md) و [handoff تک VPS](history/handoff-single-vps.md) فقط تاریخچه اند.
- [validation دو VPS](history/validation-two-vps.fa.md) و [validation کتابخانه خودکار](history/validation-automatic-library.fa.md) نتایج بسته زمان خودشان اند.
- [راهنمای کتابخانه خودکار](deploy-automatic-library.fa.md) اکنون ورودی کوتاه به راهنماهای جاری است، نه دستور نصب دوباره patch قدیمی.
- `apps/web/docs` فقط لینک سازگاری به همین مجموعه دارد؛ نسخه دوم عملیاتی نگهداری نمی شود.

## قواعد نگهداری

راهنمای عملیاتی در یک محل نوشته شود؛ سند قابلیت برای دستور انتشار به آن لینک بدهد.
تغییر route، env، migration، unit، manifest یا قابلیت نصب باید همراه سند مرتبط بازبینی شود.
نتیجه تست با SHA، محیط، pass/skipped و محدودیت ثبت شود؛ نتیجه قدیمی به زمان حال تبدیل نشود.
فایل ها UTF-8 و LF مطابق `.gitattributes` باشند؛ Markdown و مجوزها نباید secret یا اطلاعات خصوصی محیط داشته باشند.
