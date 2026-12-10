# خطة التنفيذ بالترتيب (كل خطوة بموافقتك المنفصلة)

| # | الخطوة | النوع | التحقق بعدها | الرجوع |
|---|---|---|---|---|
| 1 | Push تجهيز PR1 على فرع PR1 ومراجعته | GitHub | الـdiff = الباتش اللي اتراجع | حذف الفرع |
| 2 | دمج PR1 | GitHub | Pages بتنشر؛ دخول admin/ainshams/smalhy على الموقع الحي | revert للـmerge |
| 3 | دمج PR2 (orders.js) — بعد نجاح 2 | GitHub | دخول الفرعين + إرسال طلبية تجريبية بحساب فرع | revert |
| 4 | دمج PR3 (forou3.html في barq) | GitHub | دخول عبر السيرفر + إرسال طلبية | revert |
| 5 | **Supabase**: تطبيق `20261210000002_app_auth_hardening_PROPOSED.sql` (migration) | Production | تشغيل فحوص القسم F على Production بقراءة فقط + دخول حقيقي | سكريبت الرجوع للنسخة السابقة (يتحضّر قبلها) |
| 6 | إنشاء CEO + أدمن احتياطي واختبارهما (`docs/ACCOUNTS_RUNBOOK.md` خطوات 1–6) | Production (بيانات) | الخطوات | تعطيل الحسابات الجديدة |
| 7 | تعطيل حسابات التجربة + `deptprep` (خطوة 7–9 في الـRunbook) ومراقبة 24h | Production (بيانات) | لا شكاوى | إعادة تفعيل |
| 8 | **قفل `app_users`**: `supabase/ops/lock_app_users_anon.sql` | Production | دخول admin/CEO/فرع؛ `select` من anon على `app_users` = permission denied | `rollback_lock_app_users_anon.sql` (يدوي فقط) |
| 9 | `audit_log_v3` المرحلة 1 (append-only) | Production | تسجيل دخول يكتب سطر؛ DELETE بيفشل | سكربت عكس يتحضّر |
| 10 | حذف حسابات التجربة المعطّلة (بعد موافقة) | Production (بيانات) | — | غير قابل للرجوع إلا من نسخة |

**شروط ثابتة:** لا تنفيذ #5 قبل #2 (النسخة القديمة من `auth.js` بتقرأ `app_users` مباشرة وهتتكسر بعد القفل). لا تنفيذ #8 قبل #6 و#7. سكريبتات القفل والرجوع **اتجرّبت محلياً فقط**.
