-- ============================================================================
-- قفل app_users: anon/authenticated ميقدروش يقروا/يضيفوا/يعدلوا/يحذفوا.
-- بعد القفل الوصول الوحيد للجدول: دوال app_* (SECURITY DEFINER) + service_role.
--
-- ⛔ للمراجعة فقط — ممنوع التشغيل إلا بموافقة منفصلة، وبعد ما PR #1 يتدمج
--    ويتنشر على الموقع ويتجرّب الدخول (راجع supabase/README.md → "ترتيب التنفيذ").
-- ⛔ لو اتقفل قبل نشر نسخة الواجهة الجديدة، الدخول بالنسخة القديمة هيقع.
--
-- الحالة قبل القفل (اتقرت 2026-12-10): RLS شغال، 4 policies بـ true لـ public
-- (select/insert/update/delete) + grants كاملة (SELECT,INSERT,UPDATE,DELETE,
-- TRUNCATE,REFERENCES,TRIGGER) لـ anon و authenticated.
-- ============================================================================
begin;
set local lock_timeout = '5s';

-- شبكة أمان: ما نقفلش لو الدوال البديلة مش موجودة بالشكل المتوقع
do $$
declare n int;
begin
  select count(*) into n from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.prosecdef
     and p.proname in ('app_login','app_logout','app_list_users','app_add_user','app_update_user','app_update_self','app_delete_user');
  if n <> 7 then raise exception 'ABORT: expected 7 SECURITY DEFINER app_* functions, found %', n; end if;
  if (select count(*) from app_users where role = 'admin' and active) < 2 then
    raise exception 'ABORT: لازم يبقى فيه أدمنين شغالين على الأقل (الأصلي + الاحتياطي) قبل القفل';
  end if;
end $$;

drop policy if exists app_users_select on public.app_users;
drop policy if exists app_users_insert on public.app_users;
drop policy if exists app_users_update on public.app_users;
drop policy if exists app_users_delete on public.app_users;

revoke all on table public.app_users from public, anon, authenticated;
alter table public.app_users enable row level security;   -- يفضل شغال، من غير policies = رفض افتراضي

-- تحقق نهائي جوه نفس الـ transaction: لو أي شرط فشل → rollback تلقائي
do $$
begin
  if has_table_privilege('anon','public.app_users','select,insert,update,delete,truncate')
     or has_table_privilege('authenticated','public.app_users','select,insert,update,delete,truncate') then
    raise exception 'ABORT: anon/authenticated لسه عندهم صلاحية على app_users';
  end if;
  if exists (select 1 from pg_policy where polrelid = 'public.app_users'::regclass) then
    raise exception 'ABORT: لسه فيه policies على app_users';
  end if;
end $$;
commit;

-- تحقق بعد القفل (قراءة فقط):
--   select grantee, privilege_type from information_schema.role_table_grants
--    where table_schema='public' and table_name='app_users';           -- المفروض service_role/postgres بس
--   select polname from pg_policy where polrelid='public.app_users'::regclass;  -- المفروض صفر صفوف
