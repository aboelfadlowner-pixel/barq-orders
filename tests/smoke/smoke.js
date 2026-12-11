#!/usr/bin/env node
// ============================================================================
// Smoke Test Harness — يختبر النسخة الحالية من الغلاف الموحّد (index.html)
//
// تشغيل:   NODE_PATH=<مسار playwright> node tests/smoke/smoke.js [--out file.json] [--root <repoRoot>]
// بيشتغل على file:// ومن غير أي اتصال بـ Supabase أو الإنترنت:
//   • كل طلب http(s) بيتعترض: Supabase بيرجع [] (GET) — وأي كتابة (POST/PATCH/DELETE) بتتسجّل ومبتتنفذش.
//   • مكتبات CDN (Chart.js وغيره) بترجع سكربت فاضي (بيتسجّل إنها stub).
//   • الدخول بجلسة admin محقونة في localStorage (مفيش استدعاء دخول حقيقي).
// مفيش أي قراءة/كتابة على Production، ومفيش أي سر. لا يعدّل أي ملف في التطبيق.
// ============================================================================
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), crypto = require('crypto'), cp = require('child_process');

const args = process.argv.slice(2);
const arg = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const ROOT = path.resolve(arg('--root', path.join(__dirname, '..', '..')));
const OUT = arg('--out', null);
const { toFileUrl, relFromUrl } = require('./lib/paths');
const ROOT_URL = toFileUrl(ROOT);
const INDEX = toFileUrl(path.join(ROOT, 'index.html'));
// حماية: الـharness بيفتح ملفات محلية فقط (file://) — مفيش خيار لفتح موقع حي.
if (!INDEX.startsWith('file://') || !fs.existsSync(path.join(ROOT, 'index.html'))) { console.error('REFUSING: root must be a local folder containing index.html'); process.exit(3); }
// Fail-closed على مستوى المتصفح: أي اسم host (غير localhost) مش بيتحل أصلاً، ومفيش proxy — يعني حتى لو الاعتراض (route) فشل
// مفيش أي طلب يقدر يوصل لأي سيرفر (Supabase أو غيره). الـpreflight تحت بيثبت ده في كل تشغيل.
const SAFE_ARGS = ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost', '--proxy-server=direct://', '--proxy-bypass-list=*', '--disable-background-networking'];
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');

const ADMIN_SESSION = { method: 'pin', role: 'admin', label: 'smoke-admin', icon: '👑', username: 'smoke-admin', branch: 'الإدارة', token: 'smoke-token-not-real' };

function gitInfo() {
  try { return { sha: cp.execSync('git rev-parse HEAD', { cwd: ROOT, encoding: 'utf8' }).trim(), branch: cp.execSync('git rev-parse --abbrev-ref HEAD', { cwd: ROOT, encoding: 'utf8' }).trim() }; } catch (e) { return null; }
}

const routed = new WeakSet();
function attach(page, bag) {
  const ctx = page.context();
  if (!routed.has(ctx)) { routed.add(ctx); ctx.routeWebSocket(/.*/, (ws) => { bag.blockedWs = (bag.blockedWs || []); bag.blockedWs.push(ws.url()); ws.close(); }); }
  page.on('pageerror', (e) => bag.pageErrors.push(String(e && e.message || e).slice(0, 300)));
  page.on('console', (m) => { if (m.type() === 'error') bag.consoleErrors.push(m.text().slice(0, 300)); });
  page.context().route(/^(https?|wss?|ftp):\/\//, (r) => {
    const q = r.request(), u = q.url(), m = q.method();
    if (/supabase\.co/.test(u)) {
      if (m !== 'GET' && m !== 'HEAD' && m !== 'OPTIONS') { bag.blockedWrites.push(m + ' ' + ((u.split('/rest/v1/')[1] || '').split('?')[0] || '(root)')); return r.fulfill({ status: 201, contentType: 'application/json', body: '[]' }); }
      bag.reads.push((u.split('/rest/v1/')[1] || '').split('?')[0] || '(root)');
      return r.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
    }
    bag.stubbedExternal.push(new URL(u).host);
    if (/\.js(\?|$)/.test(u) || /cdnjs|unpkg|jsdelivr/.test(u)) return r.fulfill({ status: 200, contentType: 'application/javascript', body: '' });
    if (/\.css(\?|$)|fonts\.googleapis/.test(u)) return r.fulfill({ status: 200, contentType: 'text/css', body: '' });
    return r.fulfill({ status: 200, body: '' });
  });
  page.on('requestfailed', (q) => { if (q.url().startsWith('file://')) bag.missingFiles.push(relFromUrl(q.url(), ROOT_URL)); });
  page.on('response', (r) => { if (r.url().startsWith('file://') && r.status() >= 400) bag.missingFiles.push(relFromUrl(r.url(), ROOT_URL)); });
}
// انتظار بشرط بدل وقت ثابت: الغلاف جاهز لما العناصر تظهر، والمحتوى «مستقر» لما حجمه ما يتغيرش 3 فحوصات (300ms) بعد حد أدنى (1200ms للموديول، 700ms للتنقل — زي القيم الثابتة القديمة) وبحد أقصى 4 ثواني (الحد الأدنى بيحافظ على نفس سلوك الـBaseline، والشرط بيطوّل بس على الأجهزة البطيئة).
const readyShell = (p) => p.waitForFunction(() => window.BARQ_MODULES && Object.keys(window.BARQ_MODULES).length > 0 && document.querySelector('.sidebar-section') && document.getElementById('content-area'), null, { timeout: 15000 }).catch(() => {});
const settle = (p, maxMs = 4000) => p.evaluate(async (max) => { const minMs = 700; const c = document.getElementById('content-area'); if (!c) return; let last = -1, same = 0; const t0 = Date.now(); while (Date.now() - t0 < max && (same < 3 || Date.now() - t0 < minMs)) { await new Promise((r) => setTimeout(r, 100)); const n = c.innerHTML.length; same = n === last ? same + 1 : 0; last = n; } }, maxMs);
const newBag = () => ({ blockedWs: [], pageErrors: [], consoleErrors: [], missingFiles: [], blockedWrites: [], reads: [], stubbedExternal: [] });
const uniq = (a) => [...new Set(a)].sort();
const summ = (b) => ({ pageErrors: b.pageErrors.length, consoleErrors: b.consoleErrors.length, missingFiles: uniq(b.missingFiles), blockedWebSockets: (b.blockedWs || []).length, blockedWrites: b.blockedWrites.length, blockedWriteSamples: uniq(b.blockedWrites).slice(0, 8), pageErrorSamples: uniq(b.pageErrors).slice(0, 5), consoleErrorSamples: uniq(b.consoleErrors).slice(0, 5) });

(async () => {
  const res = { schema: 1, git: gitInfo(), generatedBy: 'tests/smoke/smoke.js', env: { node: process.version, playwright: require('playwright/package.json').version },
    scope: { realAuthenticationTested: false, serverSidePermissionsTested: false, sessionInjectedIntoLocalStorage: true, realDataTested: false, networkEgress: 'none (fail-closed + intercepted)' } };
  const browser = await chromium.launch({ args: SAFE_ARGS });
  // ---------- preflight: إثبات عدم وجود خروج للشبكة (يفشل التشغيل بالكامل لو الإثبات فشل) ----------
  {
    const pc = await browser.newContext(); const pp = await pc.newPage(); await pp.goto('about:blank');   // سياق من غير أي route
    const probe = await pp.evaluate(async () => {
      const r = {};
      try { await fetch('https://example.com/', { mode: 'no-cors' }); r.fetch = 'REACHED'; } catch (e) { r.fetch = 'blocked'; }
      try { await fetch('https://example.com/', { method: 'POST', body: 'x', mode: 'no-cors' }); r.post = 'REACHED'; } catch (e) { r.post = 'blocked'; }
      r.ws = await new Promise((res) => { try { const w = new WebSocket('wss://example.com/'); w.onopen = () => res('REACHED'); w.onerror = () => res('blocked'); setTimeout(() => res('blocked'), 4000); } catch (e) { res('blocked'); } });
      return r;
    });
    await pc.close();
    if (probe.fetch !== 'blocked' || probe.post !== 'blocked' || probe.ws !== 'blocked') { console.error('ABORT: network egress is NOT blocked at browser level:', JSON.stringify(probe)); await browser.close(); process.exit(3); }
    res.egressPreflight = { unroutedFetch: probe.fetch, unroutedPost: probe.post, unroutedWebSocket: probe.ws, hostResolverRule: 'MAP * ~NOTFOUND, EXCLUDE localhost' };
  }

  // ---------- 1) ملفات index.html ومحتواها ----------
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const scripts = [...html.matchAll(/<script[^>]+src="([^"]+)"/g)].map((m) => m[1]);
  const links = [...html.matchAll(/<link[^>]+href="([^"]+)"/g)].map((m) => m[1]);
  const local = (u) => !/^https?:/.test(u);
  const fileInfo = (u) => { const p = path.join(ROOT, u); if (!fs.existsSync(p)) return { file: u, missing: true }; const b = fs.readFileSync(p); return { file: u, bytes: b.length, sha256: sha(b).slice(0, 16) }; };
  res.index = { scripts: scripts.filter(local).map(fileInfo), externalScripts: scripts.filter((u) => !local(u)), stylesheets: links.filter(local).map(fileInfo), externalLinks: links.filter((u) => !local(u)) };
  res.index.moduleScripts = res.index.scripts.filter((s) => s.file.startsWith('js/modules/')).length;
  res.index.missing = [...res.index.scripts, ...res.index.stylesheets].filter((x) => x.missing).map((x) => x.file);

  // ---------- 2) تحميل الغلاف + globals + exports ----------
  const blank = await browser.newContext(); const bp = await blank.newPage(); await bp.goto('about:blank');
  const baseGlobals = await bp.evaluate(() => Object.getOwnPropertyNames(window)); await blank.close();

  const mkCtx = async () => { const c = await browser.newContext({ viewport: { width: 1280, height: 900 } }); await c.addInitScript((s) => { try { localStorage.setItem('barq_unified_session', JSON.stringify(s)); } catch (e) {} }, ADMIN_SESSION); return c; };

  let ctx = await mkCtx(); let page = await ctx.newPage(); let bag = newBag(); attach(page, bag);
  await page.goto(INDEX); await readyShell(page);
  const shell = await page.evaluate((base) => {
    const names = Object.getOwnPropertyNames(window).filter((n) => !base.includes(n));
    const appGlobals = names.filter((n) => /^(BARQ_|Barq|SB_|_barq|_syncInterval|_lastSyncTime|_knownOrderIds)/.test(n)).sort();
    const exportsOf = {};
    names.filter((n) => /^(BARQ_|BarqApp$)/.test(n) && n !== 'BARQ_MODULES').forEach((n) => { const v = window[n]; if (v && (typeof v === 'object' || typeof v === 'function')) exportsOf[n] = Object.keys(v).sort(); });
    const reg = window.BARQ_MODULES || {};
    return { appGlobals, exportsOf, moduleKeys: Object.keys(reg).sort(), moduleMountable: Object.keys(reg).filter((k) => typeof reg[k].mount === 'function').length,
      sections: (window.BARQ_SECTIONS || []).map((s) => ({ key: s.key, subs: (s.subsections || []).map((x) => x.key + (x.url ? '(link)' : '')) })),
      shellRendered: !!document.querySelector('.sidebar-section'), authFns: Object.keys(window.BARQ_AUTH || {}).sort() };
  }, baseGlobals);
  res.shell = { ...shell, errors: summ(bag) };
  res.counts = { moduleKeys: shell.moduleKeys.length, bARQ_exports_objects: Object.keys(shell.exportsOf).length, total_export_members: Object.values(shell.exportsOf).reduce((s, a) => s + a.length, 0), appGlobals: shell.appGlobals.length };
  await ctx.close();

  // ---------- 3) مصفوفة الصلاحيات (بيانات بحتة من BARQ_AUTH) ----------
  ctx = await mkCtx(); page = await ctx.newPage(); bag = newBag(); attach(page, bag); await page.goto(INDEX); await readyShell(page);
  res.roleSections = await page.evaluate(() => {
    const out = {}; const R = BARQ_AUTH.ROLES;
    if (R) Object.keys(R).sort().forEach((k) => { out[k] = (R[k].sections || []).slice().sort(); });
    return out;
  });
  await ctx.close();

  // ---------- 4) فتح كل مفتاح من BARQ_MODULES (صفحة نظيفة لكل مفتاح) ----------
  res.modules = {};
  for (const key of shell.moduleKeys) {
    const c = await mkCtx(); const p = await c.newPage(); const b = newBag(); attach(p, b);
    const t0 = Date.now();
    await p.goto(INDEX); await p.waitForSelector('#content-area', { timeout: 8000 }).catch(() => {});
    const r = await p.evaluate(async (k) => {
      const box = document.getElementById('content-area'); if (!box) return { mounted: false, reason: 'no #content-area' };
      try { const x = window.BARQ_MODULES[k].mount(box, k); if (x && typeof x.then === 'function') await x; } catch (e) { return { mounted: false, reason: 'throw: ' + String(e && e.message).slice(0, 150) }; }
      { const t0 = Date.now(); let last = -1, same = 0; while (Date.now() - t0 < 4000 && (same < 3 || Date.now() - t0 < 1200)) { await new Promise((r) => setTimeout(r, 100)); const n = box.innerHTML.length; same = n === last ? same + 1 : 0; last = n; } }
      const txt = (box.innerText || '').trim();
      return { mounted: true, htmlLen: box.innerHTML.length, textLen: txt.length, nonEmpty: txt.length > 0 || box.querySelector('canvas,table,input,button,img') !== null, heading: txt.split('\n').filter(Boolean)[0] ? txt.split('\n').filter(Boolean)[0].slice(0, 60) : '' };
    }, key);
    res.modules[key] = { ...r, ms: Date.now() - t0, errors: summ(b), tablesRead: uniq(b.reads) };
    await c.close();
  }

  // ---------- 5) تنقل الواجهة الحقيقي (كليك على القايمة الجانبية) ----------
  ctx = await mkCtx(); page = await ctx.newPage(); bag = newBag(); attach(page, bag);
  await page.goto(INDEX); await page.waitForSelector('.sidebar-section', { timeout: 8000 }).catch(() => {});
  const navTargets = await page.evaluate(() => [...document.querySelectorAll('.sidebar-section')].map((el) => ({ section: el.getAttribute('data-section'), hasSub: el.classList.contains('has-sub') })));
  const nav = [];
  for (const t of navTargets) {
    const before = bag.pageErrors.length;
    try { await page.click(`.sidebar-section[data-section="${t.section}"]`, { timeout: 3000 }); await settle(page); } catch (e) { nav.push({ section: t.section, ok: false, reason: 'click failed' }); continue; }
    const subs = await page.evaluate((s) => [...document.querySelectorAll(`.sidebar-subitem[data-section="${s}"]:not(.sidebar-subitem-link)`)].map((e) => e.getAttribute('data-sub')), t.section);
    const linkSubs = await page.evaluate((s) => document.querySelectorAll(`.sidebar-subitem-link[data-section="${s}"]`).length, t.section);
    const entry = { section: t.section, ok: true, subs: [], linkSubs };
    entry.contentNonEmpty = await page.evaluate(() => { const c = document.getElementById('content-area'); return !!c && c.innerText.trim().length > 0; });
    for (const s of subs) {
      try { await page.click(`.sidebar-subitem[data-sub="${s}"]`, { timeout: 3000 }); await settle(page); } catch (e) { entry.subs.push({ sub: s, ok: false }); continue; }
      entry.subs.push({ sub: s, ok: true, contentNonEmpty: await page.evaluate(() => { const c = document.getElementById('content-area'); return !!c && c.innerText.trim().length > 0; }) });
    }
    entry.newPageErrors = bag.pageErrors.length - before; nav.push(entry);
  }
  res.navigation = { sectionsClicked: nav.length, subsClicked: nav.reduce((s, e) => s + (e.subs || []).filter((x) => x.ok).length, 0), items: nav, errors: summ(bag) };
  await ctx.close();

  // ---------- 6) شاشة الدخول (من غير جلسة) ----------
  const c0 = await browser.newContext(); const p0 = await c0.newPage(); const b0 = newBag(); attach(p0, b0);
  await p0.goto(INDEX); await p0.waitForSelector('input[type=password]', { timeout: 8000 }).catch(() => {});
  res.loginScreen = { rendered: await p0.evaluate(() => !!document.querySelector('input[type=password]')), errors: summ(b0) }; await c0.close();

  // ---------- ملخص ----------
  const mk = Object.keys(res.modules);
  res.summary = {
    moduleKeys: res.counts.moduleKeys, modulesMountedOk: mk.filter((k) => res.modules[k].mounted && res.modules[k].nonEmpty).length,
    modulesWithPageErrors: mk.filter((k) => res.modules[k].errors.pageErrors > 0).length,
    modulesWithConsoleErrors: mk.filter((k) => res.modules[k].errors.consoleErrors > 0).length,
    missingLocalFiles: uniq([...res.index.missing, ...mk.flatMap((k) => res.modules[k].errors.missingFiles), ...res.shell.errors.missingFiles]),
    shellPageErrors: res.shell.errors.pageErrors, navPageErrors: res.navigation.errors.pageErrors,
    blockedWritesAnywhere: res.shell.errors.blockedWrites + res.navigation.errors.blockedWrites + mk.reduce((s, k) => s + res.modules[k].errors.blockedWrites, 0)
  };
  await browser.close();
  const json = JSON.stringify(res, null, 1);
  if (OUT) fs.writeFileSync(OUT, json + '\n'); else process.stdout.write(json + '\n');
  console.error(`SMOKE: keys=${res.summary.moduleKeys} mounted=${res.summary.modulesMountedOk} modulePageErrors=${res.summary.modulesWithPageErrors} consoleErr=${res.summary.modulesWithConsoleErrors} missing=${res.summary.missingLocalFiles.length} navPageErr=${res.summary.navPageErrors}`);
})().catch((e) => { console.error('HARNESS FAILURE', e); process.exit(2); });
