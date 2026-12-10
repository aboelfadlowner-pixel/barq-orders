#!/bin/bash
# تشغيل: PGARGS="-h <socket-dir> -p <port> -U postgres" bash supabase/tests/run_local_pg_tests.sh  (PostgreSQL 16 محلي — مش Supabase/Production)
# اختبار على PostgreSQL 16 محلي (مش Production) — محاكاة لهيكل Supabase (roles + RLS + grants)
R="$(cd "$(dirname "$0")/.." && pwd)"
S="${PGARGS:--h /tmp/pgtest_pr1 -p 55433 -U postgres}"
PASS=0; FAIL=0
sq(){ psql $S -d t -At -v ON_ERROR_STOP=1 -c "$1" 2>&1; }          # as postgres
as(){ local role=$1; shift; psql $S -d t -At -c "set role $role; $*" 2>&1 | grep -v '^SET$'; }   # as role
ok(){ if [ "$2" == "$3" ]; then PASS=$((PASS+1)); echo "  PASS  $1"; else FAIL=$((FAIL+1)); echo "  FAIL  $1  (got: $2 | expected: $3)"; fi; }
has(){ if echo "$2" | grep -q -- "$3"; then PASS=$((PASS+1)); echo "  PASS  $1"; else FAIL=$((FAIL+1)); echo "  FAIL  $1  (got: $2 | expected to contain: $3)"; fi; }
j(){ echo "$1" | python3 -c "import sys,json; d=json.loads(sys.stdin.read().strip().splitlines()[-1]); print(eval('d'+sys.argv[1]))" "$2"; }

psql $S -d postgres -c "drop database if exists t" -c "create database t" >/dev/null
psql $S -d t -v ON_ERROR_STOP=1 >/dev/null <<'SQL'
do $r$ begin if not exists (select 1 from pg_roles where rolname='anon') then create role anon nologin; end if; if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if; if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role nologin bypassrls; end if; end $r$;
create schema if not exists extensions; create extension pgcrypto with schema extensions;
grant usage on schema public, extensions to anon, authenticated, service_role;
create table public.app_users(username text primary key, password_hash text not null, role text not null, label text, branch text, active boolean not null default true, created_at timestamptz default now(), updated_at timestamptz default now());
alter table app_users enable row level security;
create policy app_users_select on app_users for select to public using (true);
create policy app_users_insert on app_users for insert to public with check (true);
create policy app_users_update on app_users for update to public using (true) with check (true);
create policy app_users_delete on app_users for delete to public using (true);
grant select,insert,update,delete,truncate,references,trigger on app_users to anon, authenticated, service_role;
create table public.audit_log_v3(id uuid primary key default gen_random_uuid(), action text, who text, detail text, created_at timestamptz default now());
alter table audit_log_v3 enable row level security;
create policy allow_all on audit_log_v3 for all to anon, authenticated using (true) with check (true);
grant select,insert,update,delete,truncate,references,trigger on audit_log_v3 to anon, authenticated, service_role;
insert into app_users(username,password_hash,role,label) values
 ('admin',encode(extensions.digest('AdminPass-12345','sha256'),'hex'),'admin','Admin'),
 ('ceo1',encode(extensions.digest('1234','sha256'),'hex'),'ceo',null),
 ('mgr1',encode(extensions.digest('1234','sha256'),'hex'),'manager','Mgr'),
 ('prep1',encode(extensions.digest('1234','sha256'),'hex'),'deptprep_vip',null);
SQL

echo "== A) baseline (مرتين = idempotent)"
sq "$(cat $R/migrations/20261210000001_app_auth_rpcs_baseline.sql)" >/dev/null && ok "baseline applies" 0 0
psql $S -d t -v ON_ERROR_STOP=1 -q -f $R/migrations/20261210000001_app_auth_rpcs_baseline.sql >/dev/null 2>&1; ok "baseline re-apply (idempotent) exit" $? 0

echo "== B) قبل القفل: التعرّض الحالي"
ok "anon CAN read hashes (before lock)" "$(as anon "select count(*) from app_users where password_hash is not null")" 4
ok "anon CAN insert admin (before lock)" "$(as anon "insert into app_users(username,password_hash,role) values ('evil','x','admin') returning 1" | head -1)" 1
sq "delete from app_users where username='evil'" >/dev/null

echo "== C) login / sessions (كـ anon عبر RPC)"
ok "helper _app_admin NOT callable by anon" "$(as anon "select _app_admin('x')" | grep -c 'permission denied')" 1
ok "helper _app_sha256 NOT callable by anon" "$(as anon "select _app_sha256('x')" | grep -c 'permission denied')" 1
OUT=$(as anon "select app_login('admin','wrong')"); has "wrong password rejected" "$OUT" '"ok": false'
OUT=$(as anon "select app_login('ADMIN ','AdminPass-12345')"); ADMTOK=$(j "$OUT" "['token']"); ok "login (case-insens + trim) returns token" "${#ADMTOK}" 64
has "login response has no hash" "$(echo "$OUT" | grep -c password_hash)" 0
ok "token stored only as hash" "$(sq "select count(*) from app_sessions where token_hash='$ADMTOK'")" 0
OUT=$(as anon "select app_login('mgr1','1234')"); MGRTOK=$(j "$OUT" "['token']")
OUT=$(as anon "select app_login('ceo1','1234')"); CEOTOK=$(j "$OUT" "['token']")
has "list_users admin ok" "$(as anon "select count(*) from app_list_users('$ADMTOK')")" 4
has "list_users manager token denied" "$(as anon "select * from app_list_users('$MGRTOK')")" 'unauthorized'
has "list_users ceo token denied" "$(as anon "select * from app_list_users('$CEOTOK')")" 'unauthorized'
has "list_users no token denied" "$(as anon "select * from app_list_users(null)")" 'unauthorized'
has "list_users fake token denied" "$(as anon "select * from app_list_users('deadbeef')")" 'unauthorized'
has "add_user as manager denied" "$(as anon "select app_add_user('$MGRTOK','x','pw1234','manager',null,null)")" 'unauthorized'
has "add_user as admin ok" "$(as anon "select app_add_user('$ADMTOK','newu','pw1234','staff','N','b')")" '"ok": true'
has "add duplicate (case-insens) rejected" "$(as anon "select app_add_user('$ADMTOK','NEWU','pw1234','staff',null,null)")" 'موجود'
has "add invalid role rejected" "$(as anon "select app_add_user('$ADMTOK','u9','pw1234','god',null,null)")" 'دور غير معروف'
has "update_user admin ok" "$(as anon "select app_update_user('$ADMTOK','newu','{\"label\":\"L\",\"branch\":\"B\"}')")" '"ok": true'
has "update_user as manager denied" "$(as anon "select app_update_user('$MGRTOK','newu','{\"role\":\"admin\"}')")" 'unauthorized'
has "update_self works for manager" "$(as anon "select app_update_self('$MGRTOK','My Name','')")" '"ok": true'
has "update_self bad token" "$(as anon "select app_update_self('zzz','x','')")" 'انتهت الجلسة'
has "delete self blocked" "$(as anon "select app_delete_user('$ADMTOK','admin')")" 'مينفعش'
has "last admin: demote blocked" "$(as anon "select app_update_user('$ADMTOK','admin','{\"role\":\"manager\"}')")" 'أدمن واحد'
has "last admin: disable blocked" "$(as anon "select app_update_user('$ADMTOK','admin','{\"active\":false}')")" 'أدمن واحد'
has "delete user ok" "$(as anon "select app_delete_user('$ADMTOK','newu')")" '"ok": true'
as anon "select app_logout('$MGRTOK')" >/dev/null
has "logout kills session" "$(as anon "select app_update_self('$MGRTOK','x','')")" 'انتهت الجلسة'
for i in 1 2 3 4 5; do as anon "select app_login('prep1','bad')" >/dev/null; done
has "lockout after 5 fails (even right password)" "$(as anon "select app_login('prep1','1234')")" 'محاولات كتير'
sq "delete from app_login_attempts" >/dev/null
sq "update app_sessions set expires_at = now() - interval '1 minute' where token_hash=encode(extensions.digest('$CEOTOK','sha256'),'hex')" >/dev/null
has "expired session denied" "$(as anon "select app_update_self('$CEOTOK','x','')")" 'انتهت الجلسة'
sq "update app_users set active=false where username='mgr1'" >/dev/null
has "disabled account cannot login" "$(as anon "select app_login('mgr1','1234')")" 'موقوف'
sq "update app_users set active=true where username='mgr1'" >/dev/null

echo "== D) lock script"
psql $S -d t -v ON_ERROR_STOP=1 -q -f $R/ops/lock_app_users_anon.sql >/dev/null 2>&1; ok "D0 lock ABORTS with a single active admin" "$([ $? -ne 0 ] && echo aborted || echo ran)" aborted
ok "D0b ...and nothing changed (policies intact)" "$(sq "select count(*) from pg_policy where polrelid='app_users'::regclass")" 4
sq "insert into app_users(username,password_hash,role) values ('admin2',encode(extensions.digest('Backup-Admin-Pass-1','sha256'),'hex'),'admin')" >/dev/null
psql $S -d t -v ON_ERROR_STOP=1 -q -f $R/ops/lock_app_users_anon.sql >/dev/null 2>&1; ok "lock script exit" $? 0
for r in anon authenticated; do
 has "$r SELECT denied"   "$(as $r "select * from app_users")" 'permission denied'
 has "$r INSERT denied"   "$(as $r "insert into app_users(username,password_hash,role) values ('e','x','admin')")" 'permission denied'
 has "$r UPDATE denied"   "$(as $r "update app_users set role='admin'")" 'permission denied'
 has "$r DELETE denied"   "$(as $r "delete from app_users")" 'permission denied'
 has "$r TRUNCATE denied" "$(as $r "truncate app_users")" 'permission denied'
done
ok "policies removed" "$(sq "select count(*) from pg_policy where polrelid='app_users'::regclass")" 0
ok "RLS still enabled" "$(sq "select relrowsecurity from pg_class where oid='app_users'::regclass")" t
ok "service_role still has access" "$(sq "select has_table_privilege('service_role','app_users','select,insert,update,delete')")" t
OUT=$(as anon "select app_login('admin','AdminPass-12345')"); ADMTOK=$(j "$OUT" "['token']"); ok "login still works AFTER lock" "${#ADMTOK}" 64
has "list_users still works AFTER lock" "$(as anon "select count(*) from app_list_users('$ADMTOK')")" 5
has "add_user still works AFTER lock" "$(as anon "select app_add_user('$ADMTOK','after','pw1234','staff',null,null)")" '"ok": true'
has "audit rows written by RPCs" "$(sq "select count(*)>0 from audit_log_v3 where action in ('login','user_added')")" t
echo "  -- abort path: no active admin (and <2)"
sq "update app_users set active=false where role='admin'" >/dev/null
psql $S -d t -q -f $R/ops/lock_app_users_anon.sql 2>&1 | grep -q "ABORT: "; ok "lock aborts with no admin" $? 0
sq "update app_users set active=true where role='admin'" >/dev/null
sq "delete from app_users where username='admin2'" >/dev/null   # رجوع لأدمن واحد لباقي الاختبارات

echo "== E) rollback (⚠️ يعيد الفتح)"
psql $S -d t -v ON_ERROR_STOP=1 -q -f $R/ops/rollback_lock_app_users_anon.sql >/dev/null 2>&1; ok "rollback exit" $? 0
ok "after rollback anon can read again" "$(as anon "select count(*)>0 from app_users")" t
ok "rollback restored 4 policies" "$(sq "select count(*) from pg_policy where polrelid='app_users'::regclass")" 4
ok "rollback grants = original 7 privs" "$(sq "select count(*) from information_schema.role_table_grants where table_name='app_users' and grantee='anon'")" 7
sq "insert into app_users(username,password_hash,role) values ('admin2',encode(extensions.digest('Backup-Admin-Pass-1','sha256'),'hex'),'admin')" >/dev/null
psql $S -d t -v ON_ERROR_STOP=1 -q -f $R/ops/lock_app_users_anon.sql >/dev/null 2>&1; ok "re-lock after rollback" "$(as anon "select * from app_users" | grep -c 'permission denied')" 1

sq "delete from app_users where username='admin2'" >/dev/null
echo "== F) hardening v2"
psql $S -d t -v ON_ERROR_STOP=1 -q -f $R/migrations/20261210000002_app_auth_hardening_PROPOSED.sql >/dev/null 2>&1; ok "v2 applies" $? 0
OUT=$(as anon "select app_login('admin','AdminPass-12345')"); ADMTOK=$(j "$OUT" "['token']")
OUT=$(as anon "select app_login('mgr1','1234')"); MGRTOK=$(j "$OUT" "['token']")
has "non-admin gets 'forbidden'" "$(as anon "select * from app_list_users('$MGRTOK')")" 'forbidden'
has "bad token gets 'unauthorized'" "$(as anon "select * from app_list_users('zz')")" 'unauthorized'
has "add ceo weak password rejected" "$(as anon "select app_add_user('$ADMTOK','ceo2','1234','ceo',null,null)")" '10 حروف'
has "add admin weak password rejected" "$(as anon "select app_add_user('$ADMTOK','adm2','short','admin',null,null)")" '10 حروف'
has "add ceo strong password ok" "$(as anon "select app_add_user('$ADMTOK','ceo2','Str0ng-CEO-pass','ceo',null,null)")" '"ok": true'
has "legacy role deptprep rejected after v2" "$(as anon "select app_add_user('$ADMTOK','dp','1234','deptprep',null,null)")" 'دور غير معروف'
has "PIN role with 4 digits ok" "$(as anon "select app_add_user('$ADMTOK','pin2','1234','stockcount',null,null)")" '"ok": true'
has "promote to ceo without password rejected" "$(as anon "select app_update_user('$ADMTOK','mgr1','{\"role\":\"ceo\"}')")" 'كلمة سر جديدة قوية'
has "promote with weak password rejected" "$(as anon "select app_update_user('$ADMTOK','mgr1','{\"role\":\"admin\",\"password\":\"1234\"}')")" '10 حروف'
has "case-insensitive update works" "$(as anon "select app_update_user('$ADMTOK','MGR1','{\"label\":\"X\"}')")" '"ok": true'
OUT=$(as anon "select app_login('prep1','1234')"); T1=$(j "$OUT" "['token']"); OUT=$(as anon "select app_login('prep1','1234')"); T2=$(j "$OUT" "['token']")
has "self password change ok" "$(as anon "select app_update_self('$T1','','5678')")" '"ok": true'
has "...other session revoked" "$(as anon "select app_update_self('$T2','','')")" 'انتهت الجلسة'
has "...current session kept" "$(as anon "select app_update_self('$T1','','')")" '"ok": true'
has "last-admin protection still on" "$(as anon "select app_update_user('$ADMTOK','admin','{\"active\":false}')")" 'أدمن واحد'
sq "insert into app_login_attempts(username,ok,at) values ('ghost',false, now()-interval '3 days')" >/dev/null
as anon "select app_login('admin','AdminPass-12345')" >/dev/null
ok "old attempts purged on login" "$(sq "select count(*) from app_login_attempts where username='ghost'")" 0

echo "== G) بروفة إنشاء CEO + أدمن احتياطي ثم تعطيل حسابات التجربة (على قاعدة محلية فقط)"
OUT=$(as anon "select app_login('admin','AdminPass-12345')"); ADMTOK=$(j "$OUT" "['token']")
has "G1 create real CEO" "$(as anon "select app_add_user('$ADMTOK','ceo-real','Real-CEO-Pass-2026','ceo','المدير التنفيذي',null)")" '"ok": true'
has "G2 create backup admin" "$(as anon "select app_add_user('$ADMTOK','admin-backup','Backup-Admin-Pass-2026','admin','أدمن احتياطي',null)")" '"ok": true'
OUT=$(as anon "select app_login('ceo-real','Real-CEO-Pass-2026')"); CEOTOK=$(j "$OUT" "['token']"); has "G3 CEO logs in" "$OUT" '"ok": true'
OUT=$(as anon "select app_login('admin-backup','Backup-Admin-Pass-2026')"); BKTOK=$(j "$OUT" "['token']"); has "G4 backup admin logs in" "$OUT" '"ok": true'
has "G5 CEO cannot manage users" "$(as anon "select * from app_list_users('$CEOTOK')")" 'forbidden'
has "G6 backup admin can manage users" "$(as anon "select count(*) from app_list_users('$BKTOK')")" '[0-9]'
has "G7 disable test CEO account" "$(as anon "select app_update_user('$BKTOK','ceo1','{\"active\":false}')")" '"ok": true'
has "G8 disabled account cannot login" "$(as anon "select app_login('ceo1','1234')")" 'موقوف'
has "G9 disable original admin (backup exists)" "$(as anon "select app_update_user('$BKTOK','admin','{\"active\":false}')")" '"ok": true'
has "G10 last active admin protected" "$(as anon "select app_update_user('$BKTOK','admin-backup','{\"active\":false}')")" 'أدمن واحد'
has "G11 real CEO + backup still login" "$(as anon "select app_login('ceo-real','Real-CEO-Pass-2026')" | grep -c '"ok": true')" 1
has "G12 recovery: backup re-enables original admin" "$(as anon "select app_update_user('$BKTOK','admin','{\"active\":true}')")" '"ok": true'
has "G13 audit trail has user_added x2" "$(sq "select count(*) from audit_log_v3 where action='user_added' and detail like '%ceo-real%' or action='user_added' and detail like '%admin-backup%'")" 2

echo "== H) سباق أدمنين بيعطّلوا بعض (concurrency)"
sq "delete from app_sessions; delete from app_login_attempts; insert into app_users(username,password_hash,role) values ('ra1',_app_sha256('Strong-Pass-AAAA'),'admin'),('ra2',_app_sha256('Strong-Pass-BBBB'),'admin')" >/dev/null
sq "update app_users set active=false where role='admin' and username not in ('ra1','ra2')" >/dev/null
RA=$(j "$(as anon "select app_login('ra1','Strong-Pass-AAAA')")" "['token']"); RB=$(j "$(as anon "select app_login('ra2','Strong-Pass-BBBB')")" "['token']")
(psql $S -d t -At -c "begin; select app_update_user('$RA','ra2','{\"active\":false}'); select pg_sleep(2); commit;" >/dev/null 2>&1 &)
sleep 0.7; psql $S -d t -At -c "select app_update_user('$RB','ra1','{\"active\":false}')" >/dev/null 2>&1; sleep 2.5
ok "H1 never zero active admins after concurrent disable" "$(sq "select count(*)>=1 from app_users where role='admin' and active")" t
echo; echo "RESULT: PASS=$PASS FAIL=$FAIL"
