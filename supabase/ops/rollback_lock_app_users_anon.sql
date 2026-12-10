-- ============================================================================
-- ⚠️⚠️ ROLLBACK لقفل app_users — بيعيد فتح الصلاحيات القديمة بالكامل ⚠️⚠️
-- معناه: أي حد معاه الـ publishable key يرجع يقدر يقرا الهاشات، ويضيف أدمن،
-- ويعدّل/يحذف أي حساب (زي الوضع قبل القفل بالظبط).
--
-- ⛔ ممنوع التشغيل التلقائي أو داخل أي سكريبت/CI/Workflow. يتشغل يدويًا فقط
--    وبموافقة صريحة، لو القفل كسر الدخول ومفيش حل أسرع، وبعدها اقفل تاني بأسرع وقت.
-- الحالة اللي بيرجعلها = اللي اتقرت من Production يوم 2026-12-10.
-- ============================================================================
begin;
grant select, insert, update, delete, truncate, references, trigger on table public.app_users to anon, authenticated;
alter table public.app_users enable row level security;

create policy app_users_select on public.app_users for select to public using (true);
create policy app_users_insert on public.app_users for insert to public with check (true);
create policy app_users_update on public.app_users for update to public using (true) with check (true);
create policy app_users_delete on public.app_users for delete to public using (true);
commit;
