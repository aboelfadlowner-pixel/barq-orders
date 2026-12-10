-- ============================================================================
-- BASELINE: دوال الدخول وإدارة المستخدمين (app_*) — نسخة طبق الأصل من اللي
-- موجود على Supabase دلوقتي (اتقرت بـ pg_get_functiondef بتاريخ 2026-12-10).
-- الهدف: يبقى في الريبو مصدر واحد للحقيقة + إمكانية إعادة البناء من الصفر.
--
-- ⚠️ الملف idempotent (create or replace / if not exists) ومفيهوش أي أمر بيمس
--    app_users نفسه (لا grants ولا policies) — ده شغل ops/lock_app_users_anon.sql.
-- ⚠️ على Production الدوال دي موجودة بالفعل بنفس النص، فتطبيقه = no-op عمليًا.
--    متطبّقش أي حاجة على Production من غير موافقة منفصلة (راجع supabase/README.md).
-- ============================================================================

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

-- ---------- الجداول المساعدة (RLS شغال بدون أي policy = مفيش وصول غير service_role/الدوال) ----------
create table if not exists public.app_sessions (
  token_hash text primary key,
  username   text not null,
  role       text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create table if not exists public.app_login_attempts (
  id        bigserial primary key,
  username  text not null,
  ok        boolean not null,
  at        timestamptz not null default now()
);
create index if not exists app_login_attempts_user_at on public.app_login_attempts (username, at desc);
alter table public.app_sessions       enable row level security;
alter table public.app_login_attempts enable row level security;
revoke all on public.app_sessions, public.app_login_attempts from public, anon, authenticated;

-- ---------- دوال داخلية (مش متاحة لـ anon/authenticated) ----------
create or replace function public._app_sha256(p text) returns text
 language sql immutable set search_path to 'public','extensions','pg_temp'
as $function$ select encode(digest(convert_to(p,'UTF8'),'sha256'),'hex') $function$;

create or replace function public._app_valid_role(p text) returns boolean
 language sql immutable
as $function$ select p = any(array['admin','manager','staff','receiving','pricing','finance','finmgr','purchmgr','ceo','stockcount','shelfcheck','marketing','deptprep','deptprep_vip','deptprep_masnaat','deptprep_lahom','deptprep_mo3mal']) $function$;

create or replace function public._app_admin(p_token text) returns text
 language plpgsql security definer set search_path to 'public','extensions','pg_temp'
as $function$
declare v_user text;
begin
  select s.username into v_user
  from app_sessions s join app_users u on u.username = s.username
  where s.token_hash = _app_sha256(coalesce(p_token,'')) and s.expires_at > now()
    and u.active and u.role = 'admin';
  if v_user is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  return v_user;
end $function$;

-- ---------- الدوال العامة (RPC) ----------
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
  delete from app_sessions where expires_at < now();
  v_tok := encode(gen_random_bytes(32),'hex');
  insert into app_sessions(token_hash, username, role, expires_at)
    values (_app_sha256(v_tok), u.username, u.role, now() + interval '7 days');
  insert into audit_log_v3(action, who, detail) values ('login', u.username, u.role || coalesce(' — '||u.branch,''));
  return jsonb_build_object('ok',true,'token',v_tok,
    'user', jsonb_build_object('username',u.username,'role',u.role,'label',u.label,'branch',u.branch));
end $function$;

create or replace function public.app_logout(p_token text) returns void
 language sql security definer set search_path to 'public','extensions','pg_temp'
as $function$ delete from app_sessions where token_hash = _app_sha256(coalesce(p_token,'')) $function$;

create or replace function public.app_list_users(p_token text)
 returns table(username text, role text, label text, branch text, active boolean, created_at timestamptz)
 language plpgsql security definer set search_path to 'public','extensions','pg_temp'
as $function$
begin
  perform _app_admin(p_token);
  return query select u.username,u.role,u.label,u.branch,u.active,u.created_at from app_users u order by u.created_at;
end $function$;

create or replace function public.app_add_user(p_token text, p_username text, p_password text, p_role text, p_label text, p_branch text) returns jsonb
 language plpgsql security definer set search_path to 'public','extensions','pg_temp'
as $function$
declare v_admin text := _app_admin(p_token); v_user text := btrim(coalesce(p_username,''));
begin
  if v_user = '' then return jsonb_build_object('ok',false,'error','اسم المستخدم مطلوب'); end if;
  if coalesce(p_password,'') = '' then return jsonb_build_object('ok',false,'error','كلمة السر مطلوبة'); end if;
  if not _app_valid_role(p_role) then return jsonb_build_object('ok',false,'error','دور غير معروف'); end if;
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
declare v_user text;
begin
  select s.username into v_user from app_sessions s join app_users u on u.username = s.username
   where s.token_hash = _app_sha256(coalesce(p_token,'')) and s.expires_at > now() and u.active;
  if v_user is null then return jsonb_build_object('ok',false,'error','انتهت الجلسة — سجّل خروج وادخل تاني'); end if;
  update app_users set
    label = nullif(btrim(coalesce(p_label,'')),''),
    password_hash = case when coalesce(p_password,'') <> '' then _app_sha256(p_password) else password_hash end,
    updated_at = now()
  where username = v_user;
  insert into audit_log_v3(action,who,detail) values ('self_updated',v_user,case when coalesce(p_password,'')<>'' then 'label,password' else 'label' end);
  return jsonb_build_object('ok',true);
end $function$;

create or replace function public.app_update_user(p_token text, p_username text, p_changes jsonb) returns jsonb
 language plpgsql security definer set search_path to 'public','extensions','pg_temp'
as $function$
declare v_admin text := _app_admin(p_token); t app_users; v_admins int;
begin
  select * into t from app_users where username = p_username;
  if t.username is null then return jsonb_build_object('ok',false,'error','المستخدم غير موجود'); end if;
  if p_changes ? 'role' and not _app_valid_role(p_changes->>'role') then
    return jsonb_build_object('ok',false,'error','دور غير معروف'); end if;
  if t.role = 'admin' and t.active and (
       (p_changes ? 'role' and p_changes->>'role' <> 'admin')
    or (p_changes ? 'active' and (p_changes->>'active')::boolean = false)) then
    select count(*) into v_admins from app_users where role='admin' and active and username <> t.username;
    if v_admins = 0 then return jsonb_build_object('ok',false,'error','لازم يفضل أدمن واحد شغال على الأقل'); end if;
  end if;
  update app_users set
    role = coalesce(p_changes->>'role', role),
    active = coalesce((p_changes->>'active')::boolean, active),
    label = case when p_changes ? 'label' then nullif(p_changes->>'label','') else label end,
    branch = case when p_changes ? 'branch' then nullif(p_changes->>'branch','') else branch end,
    password_hash = case when coalesce(p_changes->>'password','') <> '' then _app_sha256(p_changes->>'password') else password_hash end,
    updated_at = now()
  where username = p_username;
  if coalesce(p_changes->>'password','') <> '' or (p_changes ? 'role') or (p_changes ? 'active') then
    delete from app_sessions where username = p_username and username <> v_admin;
  end if;
  insert into audit_log_v3(action,who,detail) values ('user_updated',v_admin,p_username||' / '||(select string_agg(k,',') from jsonb_object_keys(p_changes) k where k <> 'password')||case when p_changes ? 'password' then ',password' else '' end);
  return jsonb_build_object('ok',true);
end $function$;

create or replace function public.app_delete_user(p_token text, p_username text) returns jsonb
 language plpgsql security definer set search_path to 'public','extensions','pg_temp'
as $function$
declare v_admin text := _app_admin(p_token); t app_users; v_admins int;
begin
  if p_username = v_admin then return jsonb_build_object('ok',false,'error','مينفعش تمسح الحساب اللي داخل بيه دلوقتي'); end if;
  select * into t from app_users where username = p_username;
  if t.username is null then return jsonb_build_object('ok',false,'error','المستخدم غير موجود'); end if;
  if t.role='admin' and t.active then
    select count(*) into v_admins from app_users where role='admin' and active and username <> t.username;
    if v_admins = 0 then return jsonb_build_object('ok',false,'error','لازم يفضل أدمن واحد شغال على الأقل'); end if;
  end if;
  delete from app_sessions where username = p_username;
  delete from app_users where username = p_username;
  insert into audit_log_v3(action,who,detail) values ('user_deleted',v_admin,p_username);
  return jsonb_build_object('ok',true);
end $function$;

-- ---------- صلاحيات التنفيذ (زي الحالة الحالية على Production) ----------
revoke all on function public._app_sha256(text), public._app_valid_role(text), public._app_admin(text) from public, anon, authenticated;
grant execute on function public._app_sha256(text), public._app_valid_role(text), public._app_admin(text) to service_role;

revoke all on function public.app_login(text,text), public.app_logout(text), public.app_list_users(text),
  public.app_add_user(text,text,text,text,text,text), public.app_update_self(text,text,text),
  public.app_update_user(text,text,jsonb), public.app_delete_user(text,text) from public;
grant execute on function public.app_login(text,text), public.app_logout(text), public.app_list_users(text),
  public.app_add_user(text,text,text,text,text,text), public.app_update_self(text,text,text),
  public.app_update_user(text,text,jsonb), public.app_delete_user(text,text) to anon, authenticated, service_role;
