-- ============================================================================
-- audit_log_v3 — المرحلة 1: "إضافة فقط" (append-only) لـ anon/authenticated
-- ⛔ للمراجعة فقط — مش هتتنفذ من غير موافقة منفصلة (راجع docs/auth-rpc-security.md §5).
--
-- الوضع الحالي: policy واحدة allow_all (for all, using true, with check true) +
-- grants كاملة لـ anon/authenticated (حتى TRUNCATE) → أي حد معاه الـ publishable
-- key يقدر يمسح أو يعدّل أو يزوّر سجل التدقيق.
--
-- الكود الحالي (barq-orders) بيعمل بس: POST (insert) و GET (select آخر 50) على
-- الجدول ده — مفيش PATCH/DELETE في أي صفحة (متفحص بالـ grep).
-- فالمرحلة دي مش بتكسر أي شاشة حالية:
--   ✔ INSERT مفتوح (الصفحات بتكتب منه مباشرة)   ✔ SELECT مفتوح (شاشات "آخر 50 حدث")
--   ✘ UPDATE / DELETE / TRUNCATE اتشالوا من anon/authenticated
-- لسه مفتوح (مخاطرة متبقية، مرحلة 2): أي حد يقدر يضيف أحداث مزوّرة، ويقرا السجل
-- كله (فيه أسماء مستخدمين وأحداث دخول فاشلة).
-- ============================================================================
begin;
drop policy if exists allow_all on public.audit_log_v3;
create policy audit_insert on public.audit_log_v3 for insert to anon, authenticated with check (true);
create policy audit_select on public.audit_log_v3 for select to anon, authenticated using (true);
revoke update, delete, truncate, references, trigger on public.audit_log_v3 from public, anon, authenticated;
commit;

-- ROLLBACK (يرجّع الوضع القديم المفتوح — يدوي بس):
--   begin;
--   drop policy if exists audit_insert on public.audit_log_v3;
--   drop policy if exists audit_select on public.audit_log_v3;
--   create policy allow_all on public.audit_log_v3 for all to anon, authenticated using (true) with check (true);
--   grant update, delete, truncate, references, trigger on public.audit_log_v3 to anon, authenticated;
--   commit;
