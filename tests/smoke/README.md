# Smoke Test Harness (S0)

اختبار دخان للغلاف الموحّد: بيفتح `index.html` من `file://` ويتأكد إن كل شيء بيتحمّل ويتركّب من غير أخطاء، وبيسجّل «بصمة» للنسخة (مفاتيح الموديولات، الـexports، الـglobals، بصمات الملفات). الهدف: **نقارن بعد كل مرحلة Structure** ونتأكد إن مفيش حاجة اتكسرت.

## ⚠️ ليس اختبار مصادقة ولا صلاحيات
الدخول **مُحاكى بحقن جلسة admin وهمية** في `localStorage`؛ مفيش تحقق باسورد/توكن، ومصفوفة الأدوار بيانات ثابتة من الكود (واجهة فقط). النجاح هنا **لا يعني** إن الدخول الحقيقي أو صلاحيات السيرفر (RLS/GRANT/RPC) سليمة.

## الأمان (مهم)
- **مفيش اتصال بـSupabase ولا الإنترنت**: كل طلب `http(s)` بيتعترض داخل المتصفح. Supabase بيرجع `[]` للقراءة، وأي كتابة (POST/PATCH/DELETE/rpc) بتتسجّل في `blockedWrites` **ولا تتنفذ**.
- الدخول بجلسة `admin` وهمية محقونة في `localStorage` (توكن مش حقيقي). مفيش أسرار.
- الاختبار **لا يعدّل أي ملف** في التطبيق.
- **أربع طبقات حماية ضد أي كتابة فعلية** (بتتحقق في كل تشغيل):
  1. بيفتح `file://` فقط؛ مفيش خيار URL لموقع حي، والسكربت بيرفض أي root مش مجلد محلي.
  2. المتصفح بيشتغل بـ`--host-resolver-rules=MAP * ~NOTFOUND` + بدون proxy: **أي host غير localhost مبيتحلش أصلاً** (fail-closed). حتى لو الاعتراض فشل، مفيش طلب يوصل لأي سيرفر.
  3. اعتراض على مستوى الـcontext (يشمل popups/iframes) لـ`http/https/ws/wss/ftp`: Supabase (REST وRPC وأي method) بيتردّ محلياً، والـWebSocket (Realtime) بيتقفل، والـCDN بيتعمله stub.
  4. **preflight** في بداية كل تشغيل: بيجرّب fetch/POST/WebSocket على سياق من غير اعتراض ولو واحد منهم "وصل" بيوقف التشغيل (exit 3) قبل فتح التطبيق.
- `node tests/smoke/egress-selftest.js` بيجرّب 15 وسيلة اتصال/كتابة (fetch بكل الـmethods على REST وRPC، XHR، sendBeacon، WebSocket، EventSource، img/script، form POST، window.open) في وضعين (بدون اعتراض / مع اعتراض) ويثبت إن صفر طلبات وصلت لأي سيرفر.

## التشغيل
```bash
# محتاج Playwright (Chromium) متاح لـNode
NODE_PATH=<مسار node_modules اللي فيه playwright> node tests/smoke/smoke.js --out /tmp/current.json
node tests/smoke/compare.js tests/smoke/baseline/main-02d11fe.json /tmp/current.json   # exit 1 لو فيه تراجع
node tests/smoke/report.js /tmp/current.json > /tmp/CURRENT.md                          # تقرير مقروء
```
يستغرق حوالي دقيقتين (صفحة نظيفة لكل مفتاح من الـ27). الانتظارات بشرط (ظهور الغلاف، واستقرار المحتوى: حد أدنى 1200ms للموديول/700ms للتنقل زي الوقت الثابت القديم، ويطوّل لحد 4 ثواني لو المحتوى لسه بيتغيّر) مش بوقت ثابت، فبتتحمل الأجهزة البطيئة. المسارات بتتحول لـ`file://` بـ`url.pathToFileURL` (تشتغل على Windows).

### اختبارات الأدوات نفسها (من غير متصفح، ثواني)
```bash
node tests/smoke/compare-selftest.js   # منطق compare.js و--approved (13 حالة)
node tests/smoke/paths-selftest.js     # مسارات Windows/POSIX (file:// URL)
```

## تغيير معتمد عمدًا (`--approved`)
بعض الـPRs بتشيل دوال عمدًا (مثلًا PR2 بيشيل دوال المستخدمين من `BARQ_ORD`). `compare.js` هيعتبرها FAIL. عشان تتحول لـINFO لازم **اعتماد صريح ومحدد**:
```bash
node tests/smoke/compare.js tests/smoke/baseline/main-02d11fe.json /tmp/current.json --approved approvals.json
```
```json
{
  "baselineSha": "02d11fe",
  "approvals": [
    { "pr": "#<رقم أو رابط الـPR>",
      "reason": "سبب الاعتماد (10 حروف على الأقل)",
      "match": ["export removed: BARQ_ORD.doLogin", "export removed: BARQ_ORD.findUser"] }
  ]
}
```
- **المطابقة حرفية تامة** لنص سطر الـFAIL كما بيظهر (مفيش wildcard ولا regex). اللي مش مكتوب بالاسم يفضل **FAIL**.
- `pr` و`reason` و`match` و`baselineSha` إجبارية. أي نقص → exit 2 ومفيش اعتماد بيتطبّق.
- الاعتماد مربوط بـbaseline واحد: لو الـbaseline اتغيّر (`baselineSha` مش مطابق) → exit 2 (الاعتمادات القديمة ما بتتطبقش تلقائيًا).
- كل بند معتمد بيظهر `INFO APPROVED (<pr>): <النص> — <السبب>`. بند معتمد ما اتطابقش مع أي FAIL بيظهر WARN (زائد/قديم).
- ملف الاعتمادات بيتراجع مع الـPR نفسه (يتحط جنب الـPR أو في وصفه) ومش جزء من الـBaseline.

## تحديث الـBaseline بعد كل دمج معتمد
1. الدمج لازم يكون اتوافق عليه صراحةً، والمقارنة قبله كانت PASS أو FAIL **كله معتمد** بـ`--approved`.
2. بعد الدمج، على نسخة نظيفة من `main` الجديد (`git status` نضيف):
   ```bash
   SHA=$(git rev-parse --short HEAD)
   node tests/smoke/smoke.js --out tests/smoke/baseline/main-$SHA.json
   node tests/smoke/report.js tests/smoke/baseline/main-$SHA.json > tests/smoke/BASELINE.md
   ```
3. **الـBaseline القديم يفضل في `baseline/` ولا يتمسح ولا يتعدّل** (هو السجل التاريخي). الملف الجديد بيتضاف بس.
4. شغّل `compare.js` للجديد مقابل القديم **بنفس ملف `--approved`** وراجع إن الفروق هي المعتمدة بالظبط، وبعدها الـBaseline الجديد هو المرجع للـPRs اللي بعده.
5. الـBaseline الجديد والـBASELINE.md بيتعملوا في commit/PR مستقل ويتراجعوا مثل أي تغيير.

## اللي بيتختبر
1. ملفات `index.html` (JS/CSS) موجودة، وبصمة sha256 لكل ملف.
2. تحميل الغلاف: `BARQ_MODULES` (27 مفتاح)، كل الـ`BARQ_*`/`BarqApp` المصدّرة وأعضاؤها، وكل globals التطبيق.
3. كل مفتاح من الـ27: `mount()` على صفحة نظيفة → محتوى غير فاضي، 0 page errors، 0 console errors، 0 ملفات مفقودة، والجداول اللي بتقراها.
4. تنقل حقيقي بالكليك على كل أقسام القايمة الجانبية وتبويباتها (admin).
5. مصفوفة `الدور ← الأقسام` (`BARQ_AUTH.ROLES`).
6. شاشة الدخول بتظهر من غير جلسة.

## معايير compare.js
- **FAIL**: مفتاح موديول أو global أو export اتشال، موديول ما بقاش يتركّب/بقى فاضي، أخطاء جديدة، ملف مفقود، قسم في القايمة اتكسر، أو مصفوفة الصلاحيات اتغيرت.
- **FAIL ومعتمد**: لو مطابق حرفيًا لبند في `--approved` → INFO (انظر القسم تحت). غير كده يفضل FAIL.
- **WARN**: إضافات (مفاتيح/exports جديدة)، تغيّر جداول القراءة أو محاولات الكتابة عند الفتح.
- **INFO**: ملفات اتغيرت/اتضافت (متوقع في المراحل).

## الحدود
شوف آخر قسم في `BASELINE.md`. ده smoke وليس اختبار وظيفي: البيانات فاضية، والدخول محقون، والكاميرا/الطباعة/Excel/Chart.js مش مغطاة.

## تحقق من الاختبار نفسه (اتعمل مرة عند الإنشاء)
- **ثبات:** تشغيلان متتاليان على نفس الكود → `compare.js` = PASS بصفر فروق.
- **حساسية:** نسخة تجريبية معطوبة عمداً (شيل `production-aggregate.js` من `index.html` + موديول بيرمي خطأ) → `compare.js` = FAIL مع 7 تراجعات محددة (مفتاح/global/export اختفى، موديول ما بيتركّبش، خطأ تنقل).
