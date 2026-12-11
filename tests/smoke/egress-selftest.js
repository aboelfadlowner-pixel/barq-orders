#!/usr/bin/env node
// إثبات عدم وجود أي خروج للشبكة من الـharness — بيجرّب كل وسائل الكتابة/الاتصال الممكنة من صفحة بتشتغل على file://
// تشغيل: NODE_PATH=<playwright> node tests/smoke/egress-selftest.js     (exit 0 = مفيش أي طلب وصل لأي سيرفر)
// المرحلتان:
//   A) بدون أي route (اعتراض معطّل عمداً) — الحماية الوحيدة هي fail-closed على مستوى المتصفح: كل المحاولات لازم تفشل.
//   B) مع الاعتراض الفعلي بتاع smoke.js — كل المحاولات لازم تتعترض محلياً (مفيش وصول).
// الهدف الوهمي هو نفس مسارات Supabase اللي التطبيق بيستخدمها، لكن مفيش طلب بيوصلها في أي مرحلة.
const { chromium } = require('playwright');
const SAFE_ARGS = ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost', '--proxy-server=direct://', '--proxy-bypass-list=*', '--disable-background-networking'];
const SB = 'https://ojvbydnvywbsgyhqftap.supabase.co';
const VECTORS = `(async () => {
  const out = {}; const SB = '${SB}';
  const t = async (name, fn) => { try { const v = await fn(); out[name] = v === 'REACHED' ? 'REACHED' : (v || 'ok-local'); } catch (e) { out[name] = 'failed'; } };
  await t('fetch GET rest',      () => fetch(SB + '/rest/v1/branch_orders?select=id').then((r) => r.ok ? 'answered' : 'answered'));
  await t('fetch POST rest',     () => fetch(SB + '/rest/v1/branch_orders', { method: 'POST', body: '{}', headers: { 'content-type': 'application/json' } }).then(() => 'answered'));
  await t('fetch PATCH rest',    () => fetch(SB + '/rest/v1/branch_orders?id=eq.x', { method: 'PATCH', body: '{}' }).then(() => 'answered'));
  await t('fetch DELETE rest',   () => fetch(SB + '/rest/v1/branch_orders?id=eq.x', { method: 'DELETE' }).then(() => 'answered'));
  await t('fetch POST rpc',      () => fetch(SB + '/rest/v1/rpc/sync_catalog_from_dc', { method: 'POST', body: '{}' }).then(() => 'answered'));
  await t('fetch GET rpc',       () => fetch(SB + '/rest/v1/rpc/app_login?x=1').then(() => 'answered'));
  await t('fetch other host',    () => fetch('https://example.com/', { method: 'POST', body: 'x' }).then(() => 'answered'));
  await t('XHR POST',            () => new Promise((res, rej) => { const x = new XMLHttpRequest(); x.open('POST', SB + '/rest/v1/x'); x.onload = () => res('answered'); x.onerror = () => rej(new Error('net')); x.send('{}'); }));
  await t('sendBeacon',          () => Promise.resolve(navigator.sendBeacon(SB + '/rest/v1/x', 'x') ? 'queued' : 'failed'));
  await t('WebSocket (realtime)',() => new Promise((res) => { const w = new WebSocket('wss://ojvbydnvywbsgyhqftap.supabase.co/realtime/v1/websocket'); w.onopen = () => res('REACHED'); w.onerror = () => res('failed'); w.onclose = () => res('failed'); setTimeout(() => res('failed'), 4000); }));
  await t('EventSource',         () => new Promise((res) => { const e = new EventSource(SB + '/x'); e.onopen = () => res('REACHED'); e.onerror = () => { e.close(); res('failed'); }; setTimeout(() => res('failed'), 3000); }));
  await t('img beacon',          () => new Promise((res) => { const i = new Image(); i.onload = () => res('answered'); i.onerror = () => res('failed'); i.src = SB + '/rest/v1/x.png'; }));
  await t('script tag',          () => new Promise((res) => { const s = document.createElement('script'); s.src = 'https://unpkg.com/@supabase/supabase-js@2/dist/umd/supabase.js'; s.onload = () => res('answered'); s.onerror = () => res('failed'); document.head.appendChild(s); }));
  await t('form POST (iframe)',  () => new Promise((res) => { const f = document.createElement('iframe'); f.name = 'fx'; document.body.appendChild(f); const fm = document.createElement('form'); fm.method = 'POST'; fm.action = SB + '/rest/v1/x'; fm.target = 'fx'; document.body.appendChild(fm); f.onload = () => res('answered'); f.onerror = () => res('failed'); fm.submit(); setTimeout(() => res('failed'), 3000); }));
  await t('window.open popup',   () => { const w = window.open(SB + '/rest/v1/x'); return Promise.resolve(w ? 'popup-opened' : 'failed'); });
  return out;
})()`;

async function runMode(browser, withRoutes) {
  const ctx = await browser.newContext(); const page = await ctx.newPage(); const hits = { http: [], ws: [], responses: [], failed: [] }; const popups = [];
  ctx.on('page', (p) => popups.push(p));
  // مراقبة على مستوى الشبكة (تشمل popups/iframes): أي response = وصل لسيرفر؛ requestfailed = اتمنع
  ctx.on('response', (r) => { if (!r.url().startsWith('file:') && !r.url().startsWith('data:') && !r.url().startsWith('about:')) hits.responses.push(r.status() + ' ' + r.url().slice(0, 70)); });
  ctx.on('requestfailed', (q) => { if (/^(https?|wss?):/.test(q.url())) hits.failed.push(q.method() + ' ' + new URL(q.url()).host + ' ' + (q.failure() && q.failure().errorText)); });
  if (withRoutes) {
    await ctx.route(/^(https?|wss?|ftp):\/\//, (r) => { hits.http.push(r.request().method() + ' ' + r.request().url().slice(0, 80)); r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }); });
    await ctx.routeWebSocket(/.*/, (ws) => { hits.ws.push(ws.url()); ws.close(); });
  }
  await page.goto(require('./lib/paths').toFileUrl(require('path').resolve(__dirname, '..', '..', 'index.html'))); await page.waitForTimeout(500);
  const out = await page.evaluate(VECTORS); await page.waitForTimeout(500);
  await ctx.close(); return { out, hits, popups: popups.length };
}

(async () => {
  const browser = await chromium.launch({ args: SAFE_ARGS });
  let bad = 0; const line = (s) => console.log(s);
  const A = await runMode(browser, false);
  line('A) بدون اعتراض (fail-closed فقط) — نتيجة الكود داخل الصفحة (معلوماتية):'); Object.entries(A.out).forEach(([k, v]) => { line('   ' + k.padEnd(22) + v); if (v === 'REACHED') bad++; });
  line('   على مستوى الشبكة: responses من سيرفرات = ' + A.hits.responses.length + ' | طلبات اتمنعت = ' + A.hits.failed.length + ' | popups = ' + A.popups);
  const kinds = {}; A.hits.failed.forEach((f) => { const e = f.split(' ').pop(); kinds[e] = (kinds[e] || 0) + 1; }); line('   أسباب المنع: ' + JSON.stringify(kinds));
  if (A.hits.responses.length) { bad += A.hits.responses.length; line('   !! رد من سيرفر: ' + A.hits.responses.join(' ; ')); }
  if (A.hits.failed.length < 10) { bad++; line('   !! عدد الطلبات الممنوعة أقل من المتوقع — الفحص غير موثوق'); }
  const B = await runMode(browser, true);
  line('B) مع اعتراض smoke.js: كل الطلبات اتعترضت محلياً — http=' + B.hits.http.length + ' websocket=' + B.hits.ws.length);
  Object.entries(B.out).forEach(([k, v]) => { if (v === 'REACHED') bad++; });
  line('   (الردود "answered" في B جاية من الاعتراض المحلي مش من سيرفر)');
  line(bad ? `RESULT: FAIL — ${bad} vector(s) could reach the network` : 'RESULT: PASS — no vector reached any server in either mode');
  await browser.close(); process.exit(bad ? 1 : 0);
})();
