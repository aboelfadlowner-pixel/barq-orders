-- ============================================================================
-- HARDENING v2 (مقترح — للمراجعة فقط، لسه ما اتطبقش على Production)
-- بيتطبق بعد الـ baseline، وقبل أو بعد قفل app_users (مستقل عنه).
-- كله create or replace على نفس الدوال (نفس التوقيعات) — مفيش تغيير في الجداول.
--
-- التغييرات:
--  1) _app_admin: رسالتين مختلفتين: 'unauthorized' (جلسة ناقصة/منتهية) و
--     'forbidden' (جلسة سليمة بس مش أدمن). الواجهة بتعرض رسالة مناسبة لكل واحدة.
--  2) سياسة كلمة السر: admin/ceo >= 10 حرف، باقي الأدوار >= 4 (PIN للأدوار الميدانية).
--     وترقية أي حساب لـ admin/ceo لازم تيجي معاها كلمة سر جديدة قوية في نفس الطلب.
--  3) app_update_self: تغيير كلمة السر بيلغي كل الجلسات التانية (ويسيب الحالية).
--  4) update/delete: مطابقة اسم المستخدم بدون حساسية لحالة الأحرف (زي login).
--  5) app_login: تنظيف محاولات الدخول الأقدم من يوم (الجدول مكانش بيتنضف لأسماء مش موجودة).
--  7) حماية السباق: تعطيل/حذف/تخفيض أدمن بيتسلسل عبر advisory lock، فمستحيل أدمنين يعطّلوا بعض مع بعض ويفضل صفر أدمن.
--  6) _app_valid_role: شلنا 'deptprep' (دور قديم اتقسم لأربعة deptprep_*؛ مفيش له قسم في الواجهة).
--     مفيش أي تأثير على الصف الموجود — بس يمنع إنشاء حسابات جديدة بالدور ده.
-- صلاحية إنشاء/تعديل/منح الأدوار (بما فيها ceo و admin): admin فقط — بتتفرض في
-- _app_admin جوه كل دالة كتابة. ceo ملوش أي RPC إدارة مستخدمين.
-- ============================================================================

create or replace function public._app_valid_role(p text) returns boolean
 language sql immutable
as $function$ select p = any(array['admin','manager','staff','receiving','pricing','finance','finmgr','purchmgr','ceo','stockcount','shelfcheck','marketing','deptprep_vip','deptprep_masnaat','deptprep_lahom','deptprep_mo3mal']) $function$;

create or replace function public._app_admin(p_token text) returns text
 language plpgsql security definer set search_path to 'public','extensions','pg_temp'
as $function$
declare v_user text; v_role text; v_active boolean;
begin
  select s.username, u.role, u.active into v_user, v_role, v_active
  from app_sessions s join app_users u on u.username = s.username
  where s.token_hash = _app_sha256(coalesce(p_token,'')) and s.expires_at > now();
  if v_user is null or not v_active then
    raise exception 'unauthorized' using errcode = '42501';
  end if;
  if v_role <> 'admin' then
    raise exception 'forbidden: admin only' using errcode = '42501';
  end if;
  return v_user;
end $function$;

-- يرجّع نص الخطأ لو كلمة السر ضعيفة للدور ده، أو null لو تمام
create or replace function public._app_password_error(p_role text, p_password text) returns text
 language sql immutable
as $function$
  select case
    when coalesce(p_password,'') = '' then 'كلمة السر مطلوبة'
    when p_role in ('admin','ceo') and length(p_password) < 10 then 'كلمة سر ' || p_role || ' لازم تكون 10 حروف على الأقل'
    when length(p_password) < 4 then 'كلمة السر لازم تكون 4 حروف على الأقل'
    else null end
$function$;
revoke all on function public._app_password_error(text,text) from public, anon, authenticated;
grant execute on function public._app_password_error(text,text) to service_role;

create or replace function public.app_login(p_username text, p_password text) returns jsonb
 language plpgsql security definer set search_path to 'public','extensions','pg_temp'
as $function$
declare u app_users; v_user text := lower(btrim(coalesce(p_username,''))); v_fail int; v_tok text;
begin
  select count(*) into v_fail from app_login_attempts
   where username = v_user and not ok and at > now() - interval '10 minutes';
  if v_fail >= 5 then
    return jsonb_build_object('ok',false,'error','محاولات كتير غلط — استنى 10 دقايق وحاول تاني');
  end if;
  select * into u from app_users where lower(username) = v_user limit 1;
  if u.username is null or u.password_hash is distinct from _app_sha256(coalesce(p_password,'')) then
    insert into app_login_attempts(username, ok) values (v_user, false);
    insert into audit_log_v3(action, who, detail) values ('login_failed', v_user, 'محاولة دخول فاشلة (سيرفر)');
    return jsonb_build_object('ok',false,'error','اسم المستخدم أو كلمة المرور غير صحيحة');
  end if;
  if not u.active then
    insert into audit_log_v3(action, who, detail) values ('login_blocked', u.username, 'حساب موقوف');
    return jsonb_build_object('ok',false,'error','الحساب موقوف — تواصل مع مدير النظام');
  end if;
  delete from app_login_attempts where username = v_user;
  delete from app_login_attempts where at < now() - interval '1 day';          -- (5) تنظيف
  delete from app_sessions where expires_at < now();
  v_tok := encode(gen_random_bytes(32),'hex');
  insert into app_sessions(token_hash, username, role, expires_at)
    values (_app_sha256(v_tok), u.username, u.role, now() + interval '7 days');
  insert into audit_log_v3(action, who, detail) values ('login', u.username, u.role || coalesce(' — '||u.branch,''));
  return jsonb_build_object('ok',true,'token',v_tok,
    'user', jsonb_build_object('username',u.username,'role',u.role,'label',u.label,'branch',u.branch));
end $function$;

create or replace function public.app_add_user(p_token text, p_username text, p_password text, p_role text, p_label text, p_branch text) returns jsonb
 language plpgsql security definer set search_path to 'public','extensions','pg_temp'
as $function$
declare v_admin text := _app_admin(p_token); v_user text := btrim(coalesce(p_username,'')); v_err text;
begin
  if v_user = '' then return jsonb_build_object('ok',false,'error','اسم المستخدم مطلوب'); end if;
  if not _app_valid_role(p_role) then return jsonb_build_object('ok',false,'error','دور غير معروف'); end if;
  v_err := _app_password_error(p_role, p_password);
  if v_err is not null then return jsonb_build_object('ok',false,'error',v_err); end if;
  if exists (select 1 from app_users where lower(username) = lower(v_user)) then
    return jsonb_build_object('ok',false,'error','اسم المستخدم ده موجود بالفعل'); end if;
  insert into app_users(username,password_hash,role,label,branch,active)
    values (v_user,_app_sha256(p_password),p_role,nullif(p_label,''),nullif(p_branch,''),true);
  insert into audit_log_v3(action,who,detail) values ('user_added',v_admin,v_user||' / '||p_role);
  return jsonb_build_object('ok',true);
end $function$;

create or replace function public.app_update_self(p_token text, p_label text, p_password text) returns jsonb
 language plpgsql security definer set search_path to 'public','extensions','pg_temp'
as $function$
declare v_user text; v_role text; v_hash text := _app_sha256(coalesce(p_token,'')); v_err text;
begin
  select s.username, u.role into v_user, v_role from app_sessions s join app_users u on u.username = s.username
   where s.token_hash = v_hash and s.expires_at > now() and u.active;
  if v_user is null then return jsonb_build_object('ok',false,'error','انتهت الجلسة — سجّل خروج وادخل تاني'); end if;
  if coalesce(p_password,'') <> '' then
    v_err := _app_password_error(v_role, p_password);
    if v_err is not null then return jsonb_build_object('ok',false,'error',v_err); end if;
  end if;
  update app_users set
    label = nullif(btrim(coalesce(p_label,'')),''),
    password_hash = case when coalesce(p_password,'') <> '' then _app_sha256(p_password) else password_hash end,
    updated_at = now()
  where username = v_user;
  if coalesce(p_password,'') <> '' then                                         -- (3)
    delete from app_sessions where username = v_user and token_hash <> v_hash;
  end if;
  insert into audit_log_v3(action,who,detail) values ('self_updated',v_user,case when coalesce(p_password,'')<>'' then 'label,password' else 'label' end);
  return jsonb_build_object('ok',true);
end $function$;

create or replace function public.app_update_user(p_token text, p_username text, p_changes jsonb) returns jsonb
 language plpgsql security definer set search_path to 'public','extensions','pg_temp'
as $function$
declare v_admin text := _app_admin(p_token); t app_users; v_admins int; v_new_role text; v_err text;
begin
  perform pg_advisory_xact_lock(hashtext('app_users_admin_guard'));   -- (7) يمنع سباق أدمنين بيعطّلوا بعض في نفس اللحظة
  select * into t from app_users where lower(username) = lower(btrim(coalesce(p_username,''))) limit 1;   -- (4)
  if t.username is null then return jsonb_build_object('ok',false,'error','المستخدم غير موجود'); end if;
  if p_changes ? 'role' and not _app_valid_role(p_changes->>'role') then
    return jsonb_build_object('ok',false,'error','دور غير معروف'); end if;
  v_new_role := coalesce(p_changes->>'role', t.role);
  -- (2) ترقية لـ admin/ceo أو تغيير كلمة سر: لازم كلمة سر تعدّي السياسة
  if coalesce(p_changes->>'password','') <> '' then
    v_err := _app_password_error(v_new_role, p_changes->>'password');
    if v_err is not null then return jsonb_build_object('ok',false,'error',v_err); end if;
  elsif v_new_role in ('admin','ceo') and v_new_role <> t.role then
    return jsonb_build_object('ok',false,'error','ترقية الحساب لـ '||v_new_role||' لازم تيجي مع كلمة سر جديدة قوية');
  end if;
  if t.role = 'admin' and t.active and (
       (p_changes ? 'role' and p_changes->>'role' <> 'admin')
    or (p_changes ? 'active' and (p_changes->>'active')::boolean = false)) then
    select count(*) into v_admins from app_users where role='admin' and active and username <> t.username;
    if v_admins = 0 then return jsonb_build_object('ok',false,'error','لازم يفضل أدمن واحد شغال على الأقل'); end if;
  end if;
  update app_users set
    role = v_new_role,
    active = coalesce((p_changes->>'active')::boolean, active),
    label = case when p_changes ? 'label' then nullif(p_changes->>'label','') else label end,
    branch = case when p_changes ? 'branch' then nullif(p_changes->>'branch','') else branch end,
    password_hash = case when coalesce(p_changes->>'password','') <> '' then _app_sha256(p_changes->>'password') else password_hash end,
    updated_at = now()
  where username = t.username;
  if coalesce(p_changes->>'password','') <> '' or (p_changes ? 'role') or (p_changes ? 'active') then
    delete from app_sessions where username = t.username and username <> v_admin;
  end if;
  insert into audit_log_v3(action,who,detail) values ('user_updated',v_admin,t.username||' / '||(select string_agg(k,',') from jsonb_object_keys(p_changes) k where k <> 'password')||case when p_changes ? 'password' then ',password' else '' end);
  return jsonb_build_object('ok',true);
end $function$;

create or replace function public.app_delete_user(p_token text, p_username text) returns jsonb
 language plpgsql security definer set search_path to 'public','extensions','pg_temp'
as $function$
declare v_admin text := _app_admin(p_token); t app_users; v_admins int;
begin
  perform pg_advisory_xact_lock(hashtext('app_users_admin_guard'));   -- (7) يمنع سباق أدمنين بيعطّلوا بعض في نفس اللحظة
  select * into t from app_users where lower(username) = lower(btrim(coalesce(p_username,''))) limit 1;   -- (4)
  if t.username is null then return jsonb_build_object('ok',false,'error','المستخدم غير موجود'); end if;
  if t.username = v_admin then return jsonb_build_object('ok',false,'error','مينفعش تمسح الحساب اللي داخل بيه دلوقتي'); end if;
  if t.role='admin' and t.active then
    select count(*) into v_admins from app_users where role='admin' and active and username <> t.username;
    if v_admins = 0 then return jsonb_build_object('ok',false,'error','لازم يفضل أدمن واحد شغال على الأقل'); end if;
  end if;
  delete from app_sessions where username = t.username;
  delete from app_users where username = t.username;
  insert into audit_log_v3(action,who,detail) values ('user_deleted',v_admin,t.username);
  return jsonb_build_object('ok',true);
end $function$;
