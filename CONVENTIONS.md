# CONVENTIONS — قواعد المشروع كما هي الآن

> **توثيق للوضع الحالي (descriptive)، مش قواعد جديدة.** الهدف: أي حد يشتغل على الكود يعرف الأعراف اللي الكود ماشي عليها فعلاً، وإيه اللي **ممنوع يتكسر** أثناء أي إعادة تنظيم. مفيش في الملف ده فرض لتغيير على الكود الموجود.
> المرجع: `barq-orders@main`. أي قاعدة «مستهدفة» مذكورة صراحةً في قسم **"اتجاه مقترح (غير ملزم)"** في الآخر.

## 1) هيكل الريبو
```
index.html          غلاف واحد بيحمّل كل شيء (script/link عادية، من غير bundler ومن غير ES modules)
css/shared.css      ستايل الغلاف (القائمة الجانبية، شاشة الدخول، التوست...)
css/modules/*.css   ستايل لكل موديول (ملف لكل موديول)
js/core/            supabase-client.js → auth.js → sidebar.js   (بالترتيب ده)
js/modules/*.js     موديول لكل قسم
js/vendor/          مكتبات جاهزة (xlsx, jsbarcode, papaparse) — لا تُعدَّل
*.html (الجذر)       صفحات مستقلة (istilam-w-gerd, touch-print-market, weight-review, forou3-test)
tests/smoke/        اختبار الدخان + baseline (S0)
```
النشر: ملفات ثابتة على GitHub Pages (`.nojekyll`)، مفيش خطوة build.

## 2) ترتيب التحميل في `index.html` (ثابت — لا يتغير بدون اختبار)
1. `supabase-client.js` ثم `auth.js` ثم `sidebar.js` (بالترتيب).
2. ملفات CSS للموديولات.
3. المكتبات (`jsbarcode`, `papaparse`, `xlsx`, Chart.js من CDN).
4. الموديولات (الترتيب الحالي في `index.html`).
5. سكربت التشغيل: `BARQ_AUTH.restoreSession(); BarqApp.render();`

كل الأكواد **سكربتات كلاسيكية** بتشارك `window`؛ لا `import/export`.

## 3) نمط الموديول
- كل موديول في ملف `js/modules/<name>.js`، أول الملف بلوك تعليق عربي: اسم الموديول، منقول من أي صفحة، وأي ملاحظات.
- الشكل: `var BARQ_XXX = (function () { … return { mount: mount, … }; })();` — **IIFE** بحالة خاصة وأعضاء مُصدَّرة صريحة.
- التسجيل في آخر الملف: `window.BARQ_MODULES = window.BARQ_MODULES || {}; window.BARQ_MODULES['<key>'] = { mount: BARQ_XXX.mount };`
- `mount(container, key)`: الغلاف بيناديها بالحاوية `#content-area` وبالمفتاح. لازم تقدر تتنادى أكتر من مرة (كل تنقل)، وتبني الـDOM بنفسها. ممكن ترجّع Promise. موديول ممكن يخدم أكتر من مفتاح (مثلاً `orders*`، `dept-*`) ويفرّق بالمفتاح.
- موديول بيضيف `openScan(barcode)` لو بيدعم الدخول بباركود من رابط خارجي (حالياً `market-products`).
- الواجهة بتتبني بـ`innerHTML` نصي (template strings) و`onclick="BARQ_XXX.fn(...)"` داخل الـHTML.

### مفاتيح `BARQ_MODULES` الحالية (27) — **عقد مع القايمة الجانبية**
`access-list`, `barcode`, `decision-kitchen`, `dept-lahom`, `dept-masnaat`, `dept-mo3mal`, `dept-prep`, `dept-vip`, `finance`, `finance-mgr`, `finance-treasury`, `market-products`, `orders`, `orders-dept`, `orders-factory`, `orders-freezer`, `orders-main`, `orders-production`, `orders-receive`, `pricing`, `production-aggregate`, `purchasing`, `receiving`, `reports`, `shelf-check`, `stocktake`, `support-admin`.
المفاتيح دي بتتطابق مع `BARQ_SECTIONS` في `sidebar.js` ومع أقسام الأدوار في `auth.js`. **إضافة مفتاح = تعديل التلاتة.**

## 4) الأسماء العامة (globals) — عقد لا يُكسر
| الاسم | يملكه | ملاحظة |
|---|---|---|
| `SB_URL`, `SB_KEY`, `SB_HEADERS`, `sb(path, opts)` | `supabase-client.js` | عميل REST مشترك |
| `BARQ_AUTH` | `auth.js` | الدخول والجلسة والأدوار |
| `BarqApp`, `BARQ_SECTIONS`, `BARQ_MODULES` | `sidebar.js` | الغلاف وسجل الموديولات |
| `BARQ_ORD` / `BARQ_MSN` / `BARQ_DEPT` / `BARQ_TAS` / `BARQ_IST` / `BARQ_MK` / `BARQ_BC` / `BARQ_ACCESS` / `BARQ_SUPPORT` / `BARQ_REPORTS` / `BARQ_KITCHEN` / `BARQ_MARKET_PRODUCTS` / `BARQ_PRODAGG` | الموديولات | الاسم = اللي بيستخدمه `onclick` |
| `window._barqErrors`, `_barqLog`, `_barqLogEvent` | `orders.js` (و`orders-factory.js` بنسخة خاصة) | سجل أخطاء/أحداث بيستخدمه معظم الموديولات |

قاعدة: **أي اسم عام موجود يفضل موجود بنفس الاسم وبنفس الأعضاء.** (اختبار الدخان بيتحقق من ده: 30 global، 16 كائن، 745 عضو.)

## 5) الدخول والصلاحيات
- الموديول **ما بيعرّفش دخول خاص بيه** (هدف قائم): بياخد المستخدم من `BARQ_AUTH.getCurrentUser()` ويخرج بـ`BARQ_AUTH.logout()`. الواجهات المستخدمة من الموديولات: `getCurrentUser`, `logout`, `allowedSections`, `rolesList`, `updateUser`, `updateOwnLabel`, `ROLES`, وإدارة المستخدمين في `access-list` فقط.
- الأدوار والأقسام المسموحة معرّفة في `ROLES` داخل `auth.js` (`sections` = مفاتيح `BARQ_SECTIONS`).
- الجلسة في `localStorage['barq_unified_session']`.
- *(ملاحظة: بعض الموديولات لسه فيها أنظمة دخول/PIN قديمة جوّاها — موثّق في `SECURITY_REMAINING.md` على فرع الأمان، ومش جزء من أعراف البنية.)*

## 6) الاتصال بـSupabase
- REST فقط عبر `fetch` على `SB_URL + '/rest/v1/…'` بترويسات `SB_HEADERS` (مفتاح publishable). مفيش SDK ولا Realtime SDK في الغلاف (فيه تحميل ديناميكي لمكتبة Realtime في بعض الموديولات).
- الموديولات حالياً بتعيد تعريف `SB_URL/SB_KEY` محلياً (داخل الـIIFE) رغم وجود `supabase-client.js` — وضع قائم، وتوحيده مرحلة مستقلة.
- لا يوجد كود يدير مفاتيح سرية؛ أي سر لازم يفضل برا الكود.

## 7) التخزين المحلي (`localStorage`/IndexedDB)
- المفاتيح بتبدأ غالباً بـ`barq_` (30 مفتاح حالياً، مفصّلة في الجرد). **مفاتيح مشتركة بين موديولين لازم تتغير معاً أو ما تتغيرش:** `barq_offline_queue_v2`, `barq_local_key`, `barq_last_sync_time`, `barq_recv_draft`, `barq_session_role` (مشتركة بين `pricing-finance` و`receiving-stocktake`).
- الأوفلاين: طابور عمليات بيتزامن لما النت يرجع (موجود في `pricing-finance` و`receiving-stocktake`، نفس المنطق تقريباً).
- تغيير اسم/شكل أي مفتاح = فقد بيانات على أجهزة المستخدمين → مرفوض بدون خطة ترحيل.

## 8) CSS
- `shared.css` للغلاف فقط؛ كل موديول له ملف في `css/modules/` بنفس الاسم تقريباً.
- مفيش selectors عامة (`body`, `button`, `*`) في ملفات الموديولات — الحفاظ على ده شرط. الفئات بتبدأ ببادئة الموديول غالباً (`al-`, `mk-`, `mp-`, `rp-`, `sup-`…)، لكن بعض الأسماء العامة (`active`, `show`, `open`) بتتعرّف في أكتر من ملف.
- الاتجاه RTL (`<html lang="ar" dir="rtl">`)، الخط Cairo.

## 9) اللغة والتعليقات
- التعليقات والنصوص الظاهرة للمستخدم **بالعربي (عامية مصرية)**؛ أسماء المتغيرات والدوال بالإنجليزي.
- أول كل ملف: بلوك تعليق بيشرح الغرض والمصدر («منقول من …»). يتحافظ عليه.

## 10) البيانات الثابتة الكبيرة
- كتالوج الأصناف (`SKU_MAP`, `TABS`, `VIRTUAL_SKU_MAP`, `PRODUCTION_DEPTS`) معرّف **كنسخة حرفية** في `orders.js` و`orders-factory.js` و`orders-dept-prep.js`. أي تعديل في الكتالوج لازم يتطبق على التلاتة حالياً.

## 11) الاختبار قبل أي تغيير بنيوي
- شغّل `tests/smoke` قبل وبعد (انظر `tests/smoke/README.md`). `compare.js` لازم يرجّع PASS.
- الاختبار ده smoke **وليس اختبار مصادقة ولا صلاحيات** (الدخول مُحاكى بجلسة وهمية، ومفيش اتصال بأي سيرفر). مبيغطّيش البيانات الحقيقية، الكاميرا، الطباعة، Excel، الأوفلاين الفعلي — دي بتتختبر يدوياً/بأدوات منفصلة قبل أي مرحلة تمسها.

## 12) قواعد العمل (متفق عليها لمشروع Structure)
- مرحلة = PR صغير مستقل، رجوع بـrevert.
- لا إعادة كتابة؛ نقل واستخراج فقط، وبنفس الأسماء العامة.
- لا خلط بين Structure وأي تغيير أمني في نفس الـPR.
- لا تغيير في التصميم أو الوظائف أو أسماء الـglobals بدون موافقة صريحة.
- لا Merge ولا Deploy بدون موافقة صريحة، ولا أي تغيير على Supabase/Production.

## اتجاه مقترح (غير ملزم — يحتاج موافقة كل مرحلة)
مشروح في تقرير Structure Audit: `core/catalog.js`، `core/ui.js`، `core/logger.js`، `core/offline-sync.js`، توحيد ثوابت Supabase، ثم ترتيب المجلدات. **مفيش منه حاجة اتنفذت.**
