# supabase/ — دوال الدخول وإدارة المستخدمين

| الملف | الغرض | الحالة على Production |
|---|---|---|
| `migrations/20261210000001_app_auth_rpcs_baseline.sql` | نسخة طبق الأصل من الدوال/الجداول الموجودة فعلًا (`app_login`, `app_logout`, `app_list_users`, `app_add_user`, `app_update_user`, `app_update_self`, `app_delete_user` + `_app_*` + `app_sessions`/`app_login_attempts`) | **موجودة بالفعل** (تطبيقه = no-op) |
| `migrations/20261210000002_app_auth_hardening_PROPOSED.sql` | تشديد مقترح (رسائل forbidden/unauthorized، سياسة كلمات السر، إلغاء الجلسات عند تغيير الباسورد، تنظيف المحاولات) | **غير مطبّق** — بموافقة منفصلة |
| `ops/lock_app_users_anon.sql` | قفل `app_users` (يشيل policies وgrants بتاعة anon/authenticated) | **غير مطبّق** — بموافقة منفصلة |
| `ops/rollback_lock_app_users_anon.sql` | ⚠️ يعيد فتح الجدول بالكامل | **ممنوع تشغيل تلقائي** |
| `ops/audit_log_v3_stage1_append_only_REVIEW_ONLY.sql` | `audit_log_v3` إضافة-فقط | **غير مطبّق** — بموافقة منفصلة |
| `tests/run_local_pg_tests.sh` | اختبار كل ما فوق على PostgreSQL 16 محلي بمحاكاة roles/RLS بتاعة Supabase | يشتغل محليًا بس |

## طريقة التطبيق (لما تتوافق عليها)
1. Supabase Dashboard → SQL Editor (أو `supabase db push`) → الصق الملف بالترتيب. **كل ملف بموافقة منفصلة.**
2. بعد كل ملف شغّل استعلامات التحقق اللي في آخره / في `docs/auth-rpc-security.md` §4.
3. الـ baseline مفروض ما يغيّرش حاجة (create or replace بنفس النص) — قارن `pg_get_functiondef` قبل/بعد لو عايز تتأكد.

## تشغيل الاختبارات محليًا
```bash
initdb -D /tmp/pg/data -A trust && pg_ctl -D /tmp/pg/data -o "-p 55433 -k /tmp/pg" -w start
PGARGS="-h /tmp/pg -p 55433 -U postgres" bash supabase/tests/run_local_pg_tests.sh
```
(الاختبار بيعمل قاعدة `t` جديدة ويمسحها قبل كل تشغيل — مش بيلمس أي Supabase.)
