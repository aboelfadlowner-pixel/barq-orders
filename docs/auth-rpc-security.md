# أمان الدخول وإدارة المستخدمين (RPC) — قرارات ومراجعة

## 1) سياسة الأدوار وCEO (القرار المقترح)
| العملية | مين يقدر | بتتفرض فين |
|---|---|---|
| إنشاء أي حساب (بما فيه `ceo` و`admin`) | `admin` فقط | DB: `_app_admin(token)` جوه `app_add_user` |
| تعديل أي حساب / تغيير دوره / تعطيله / منح `ceo` أو `admin` | `admin` فقط | DB: `app_update_user` |
| حذف حساب | `admin` فقط (ومش حسابه هو، ومش آخر أدمن) | DB: `app_delete_user` |
| عرض قائمة المستخدمين | `admin` فقط | DB: `app_list_users` |
| تعديل الاسم الظاهر/الباسورد لحسابه هو | أي مستخدم مسجّل دخول | DB: `app_update_self` (بيعدّل صاحب الجلسة بس) |
| `ceo` | بيشوف كل أقسام التطبيق **ما عدا** "المستخدمين والصلاحيات" | الواجهة (UX) + DB بيرفض أي RPC إدارة لغير admin |

- **ceo مفيهوش أي صلاحية إدارة مستخدمين.** كان قسم `access-list` ظاهر له في الواجهة بس الـDB (من أول PR) بيقبل `admin` فقط، فكان هيشوف شاشة مش بتشتغل برسالة مضللة. اتشال من `ROLES.ceo.sections`.
- بديل لو عايزين ceo يشوف القائمة بس (قراءة): نضيف `app_list_users` لـ `ceo` — **مش مطبّق، قرار ليكي**.
- ترقية أي حساب لـ `admin`/`ceo` (في hardening v2) لازم تيجي مع كلمة سر جديدة ≥ 10 حروف في نفس الطلب.
- ما فيش RPC بيسمح بتغيير الدور من `app_update_self` — الدور مش في الباراميترات أصلًا.

## 2) مراجعة كل RPC (تحقق الهوية والصلاحية في الـDB)
| RPC | هوية | صلاحية | ملاحظات |
|---|---|---|---|
| `app_login` | username+password | عامة (anon) | rate-limit 5/10د لكل username، يرجّع token عشوائي 256-bit (يتخزن هاش بس) ومفيش hash في الرد، يسجّل في audit |
| `app_logout` | token | صاحب التوكن | بيمسح الجلسة بالهاش |
| `app_list_users` | token | admin (حي من `app_users`) | مفيش password_hash في الأعمدة المرجّعة |
| `app_add_user` | token | admin | الدور بيتفحص بـ`_app_valid_role` |
| `app_update_user` | token | admin | حماية آخر أدمن، إلغاء جلسات المعدَّل عند تغيير باسورد/دور/تعطيل |
| `app_update_self` | token | صاحب الجلسة | label+password بس |
| `app_delete_user` | token | admin | مش نفسه، مش آخر أدمن |

**مفيش اعتماد على الواجهة وحدها لإدارة المستخدمين:** كل دالة كتابة بتبدأ بـ `_app_admin(p_token)` اللي بيتحقق من الجلسة + `active` + `role='admin'` **من الجدول وقت الطلب** (مش من الـ role المخزّن في الجلسة). اتجرّبت: توكن manager/ceo/منتهي/مزيّف/null كله مرفوض.
**حد النطاق:** باقي التطبيق (طلبات/أسعار/مخزون…) لسه بيكتب بالـanon key مباشرة، و`ROLES.can/sections` فلتر واجهة بس. الـPR ده بيحمي **حسابات الدخول**، مش باقي الجداول (مشروع RLS منفصل).

## 3) قفل app_users وترتيب التنفيذ
راجع `supabase/ops/lock_app_users_anon.sql` والجدول في الرد/الـPR. باختصار: **نشر الواجهة → اختبار دخول → قفل → اختبار تاني → (بعدين) حسابات حقيقية → تعطيل التجريبي**.

## 4) اختبار بعد القفل
1. (قراءة فقط) بمفتاح anon: `GET /rest/v1/app_users?select=username&limit=1` → لازم 401/403 (`permission denied`) بدل 200.
2. من الموقع: دخول admin، manager، ceo، وحساب PIN (مثلًا `deptprep_vip`) → كلهم يدخلوا ويظهرلهم الأقسام المتوقعة.
3. admin: شاشة المستخدمين تفتح وتعرض القائمة؛ إضافة مستخدم تجريبي → تعديل → حذف.
4. أي دور غير admin: شاشة المستخدمين تظهر "مفيش صلاحية".
5. تغيير الاسم الظاهر من قايمة المستخدم (self-edit).
6. logout ثم محاولة استخدام التوكن القديم → مرفوض.
7. تحقق DB: `select grantee, privilege_type from information_schema.role_table_grants where table_name='app_users'` → مفيش anon/authenticated، و`select count(*) from pg_policy where polrelid='public.app_users'::regclass` → 0.

## 5) audit_log_v3 — الوضع والمخاطر والتوصية
**الحالي:** policy `allow_all` لـ anon/authenticated + grants كاملة (حتى TRUNCATE).
**المخاطر:** (أ) مسح/تعديل السجل → لا يُعتمد عليه في أي تحقيق. (ب) تزوير أحداث (مثلًا "login" لحد تاني). (ج) أي حد يقرا السجل كله (أسماء مستخدمين، محاولات فاشلة، تفاصيل عمليات).
**الاستخدام الفعلي (متفحص في barq-orders وbarq):** POST (insert) + GET آخر 50 فقط — مفيش UPDATE/DELETE.
**التوصية:**
- مرحلة 1 (آمنة ومش بتكسر حاجة): إضافة-فقط → `supabase/ops/audit_log_v3_stage1_append_only_REVIEW_ONLY.sql` (اتجرّب محليًا: insert/select شغّالين، update/delete/truncate مرفوضين).
- مرحلة 2 (بعدين): الكتابة والقراءة من خلال RPC بتوكن (قراءة للأدمن/ceo بس)، وبعدها سحب INSERT/SELECT من anon. محتاجة تعديل الصفحات اللي بتكتب (istilam، receiving، pricing، reports، tas3eer) — مش جزء من الـPR ده.
- أحداث الدخول/إدارة المستخدمين بتتسجل من داخل الـRPC (SECURITY DEFINER) فمش هتتأثر بأي سحب صلاحيات.

## 6) كود `orders.js` القديم (حساب admin ثابت)
**النتيجة: بيتحمّل فعلًا** (`index.html:39 <script src="js/modules/orders.js">`) — مش ميت.
- فيه `ADMIN_CREDENTIALS` (username `admin`، هاش = SHA-256 لـ"123") و`DEFAULT_USERS` (ainshams/smalhy بنفس الهاش) و`doLogin()` بشاشة دخول خاصة بالموديول (`orders.js:443`, `:834`).
- بيظهر لما `syncFromShellAuth()` ما يلاقيش مطابقة للمستخدم (أي مدير فرع غير ainshams/smalhy مثلًا) → المستخدم يشوف شاشة دخول الموديول ويقدر يدخل `admin/123` ويبقى أدمن جوه الموديول (صلاحيات واجهة: `admin_settings`, `manage_users` الداخلية…).
- ده **مش جزء من PR #1** (فيه بس `auth.js`) ومحتاج PR مستقل: حذف `ADMIN_CREDENTIALS/DEFAULT_USERS/doLogin/findUser` وجعل المستخدم الحالي للموديول مأخوذ من `BARQ_AUTH.getCurrentUser()` فقط. لحد ما يتعمل: **مخاطرة متبقية**.
- `forou3-test.html` (صفحة مستقلة) فيها نفس الحساب الثابت وغير مربوطة من `index.html`، لكنها لو الريبو منشور على Pages بتبقى متاحة بالرابط المباشر → توصية: حذفها أو منع نشرها.

## 7) ملاحظات توافق اتلاقت
- الدور `deptprep` (من غير لاحقة) مقبول في `_app_valid_role` وفيه حساب واحد بيه في الـDB، لكنه **مش موجود في `ROLES` بالواجهة** (ولا في main) → الحساب ده دخوله بيرفض برسالة "الدور المرتبط بالحساب غير معروف". حساب تجريبي غالبًا؛ يتحذف/يتحول لأحد أدوار `deptprep_*` أو نضيف الدور للواجهة. (متساب كما هو في الـSQL.)
- الدخول لكل الأدوار بـ username+password عبر `app_login` (حتى أدوار `method:'pin'`)، فالـPIN القصير مقبول (≥4) للأدوار الميدانية، و≥10 لـ admin/ceo في hardening v2.
- كل هاشات الباسورد الحالية كانت قابلة للقراءة من anon (SHA-256 بدون salt) → **اعتبري كل الباسوردات الحالية مكشوفة**؛ الحسابات الحقيقية لازم تبدأ بباسوردات جديدة غير مستخدمة قبل كده.
