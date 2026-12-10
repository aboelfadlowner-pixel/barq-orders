#!/usr/bin/env node
// مقارنة نتيجتين من smoke.js:  node tests/smoke/compare.js <baseline.json> <current.json>
// FAIL (exit 1): أي تراجع — مفتاح موديول اختفى، موديول ما اتركّبش/فضي، خطأ JS جديد، ملف مفقود، export أو global اتشال،
//                قسم/تبويب في القايمة مبقاش يتفتح، صلاحيات دور اتغيرت.
// WARN (exit 0): إضافات (مفتاح/export/global جديد)، تغيّر جداول القراءة، تغيّر ملفات (متوقع في المراحل).
const fs = require('fs');
const [a, b] = process.argv.slice(2).map((f) => JSON.parse(fs.readFileSync(f, 'utf8')));
const fails = [], warns = [], info = [];
const set = (x) => new Set(x || []);
const diff = (x, y) => [[...set(x)].filter((i) => !set(y).has(i)), [...set(y)].filter((i) => !set(x).has(i))]; // [removed, added]

// 1) مفاتيح السجل
let [rm, ad] = diff(a.shell.moduleKeys, b.shell.moduleKeys);
rm.forEach((k) => fails.push(`BARQ_MODULES key removed: ${k}`)); ad.forEach((k) => warns.push(`BARQ_MODULES key added: ${k}`));
// 2) globals + exports
[rm, ad] = diff(a.shell.appGlobals, b.shell.appGlobals);
rm.forEach((k) => fails.push(`global removed: ${k}`)); ad.forEach((k) => warns.push(`global added: ${k}`));
for (const g of Object.keys(a.shell.exportsOf)) {
  if (!b.shell.exportsOf[g]) { fails.push(`export object missing: ${g}`); continue; }
  [rm, ad] = diff(a.shell.exportsOf[g], b.shell.exportsOf[g]);
  rm.forEach((k) => fails.push(`export removed: ${g}.${k}`)); ad.forEach((k) => warns.push(`export added: ${g}.${k}`));
}
Object.keys(b.shell.exportsOf).filter((g) => !a.shell.exportsOf[g]).forEach((g) => warns.push(`export object added: ${g}`));
// 3) كل موديول
for (const k of Object.keys(a.modules)) {
  const x = a.modules[k], y = b.modules[k]; if (!y) continue;
  if (x.mounted && !y.mounted) fails.push(`module ${k}: no longer mounts (${y.reason})`);
  if (x.nonEmpty && !y.nonEmpty) fails.push(`module ${k}: renders empty content`);
  if (y.errors.pageErrors > x.errors.pageErrors) fails.push(`module ${k}: new page errors (${y.errors.pageErrorSamples.join(' | ')})`);
  if (y.errors.consoleErrors > x.errors.consoleErrors) fails.push(`module ${k}: new console errors (${y.errors.consoleErrorSamples.join(' | ')})`);
  if (y.errors.missingFiles.some((f) => !x.errors.missingFiles.includes(f))) fails.push(`module ${k}: missing files ${y.errors.missingFiles}`);
  const [r2, a2] = diff(x.tablesRead, y.tablesRead); if (r2.length || a2.length) warns.push(`module ${k}: tables read changed (-${r2} +${a2})`);
  if (y.errors.blockedWrites !== x.errors.blockedWrites) warns.push(`module ${k}: write attempts on open ${x.errors.blockedWrites} -> ${y.errors.blockedWrites}`);
}
// 4) الغلاف والتنقل
if (b.shell.errors.pageErrors > a.shell.errors.pageErrors) fails.push('shell: new page errors: ' + b.shell.errors.pageErrorSamples.join(' | '));
if (b.shell.errors.consoleErrors > a.shell.errors.consoleErrors) fails.push('shell: new console errors: ' + b.shell.errors.consoleErrorSamples.join(' | '));
if (b.index.missing.length) fails.push('index.html references missing files: ' + b.index.missing);
if (b.navigation.errors.pageErrors > a.navigation.errors.pageErrors) fails.push('navigation: new page errors');
if (b.navigation.sectionsClicked < a.navigation.sectionsClicked) fails.push(`navigation: sections ${a.navigation.sectionsClicked} -> ${b.navigation.sectionsClicked}`);
if (b.navigation.subsClicked < a.navigation.subsClicked) fails.push(`navigation: subsections ${a.navigation.subsClicked} -> ${b.navigation.subsClicked}`);
for (const e of a.navigation.items) { const n = b.navigation.items.find((z) => z.section === e.section); if (!n || !n.ok || (e.contentNonEmpty && !n.contentNonEmpty)) fails.push(`navigation: section ${e.section} regressed`); }
if (!b.loginScreen.rendered) fails.push('login screen not rendered');
// 5) الصلاحيات (الأدوار) — أي اختلاف = فشل (مراحل Structure ما بتغيّرش الصلاحيات)
const ra = JSON.stringify(a.roleSections), rb = JSON.stringify(b.roleSections);
if (ra !== rb) fails.push('role -> sections matrix changed');
// 6) ملفات متغيرة (معلومة)
const fa = Object.fromEntries([...a.index.scripts, ...a.index.stylesheets].map((f) => [f.file, f.sha256]));
const fb = Object.fromEntries([...b.index.scripts, ...b.index.stylesheets].map((f) => [f.file, f.sha256]));
Object.keys(fb).forEach((f) => { if (!(f in fa)) info.push(`file added to index.html: ${f}`); else if (fa[f] !== fb[f]) info.push(`file changed: ${f}`); });
Object.keys(fa).forEach((f) => { if (!(f in fb)) info.push(`file no longer loaded: ${f}`); });

console.log(`baseline: ${a.git && a.git.sha && a.git.sha.slice(0, 7)}  vs  current: ${b.git && b.git.sha && b.git.sha.slice(0, 7)}`);
console.log(`counts: keys ${a.counts.moduleKeys}->${b.counts.moduleKeys}, export objects ${a.counts.bARQ_exports_objects}->${b.counts.bARQ_exports_objects}, export members ${a.counts.total_export_members}->${b.counts.total_export_members}, globals ${a.counts.appGlobals}->${b.counts.appGlobals}`);
info.forEach((x) => console.log('  INFO ', x)); warns.forEach((x) => console.log('  WARN ', x)); fails.forEach((x) => console.log('  FAIL ', x));
console.log(fails.length ? `RESULT: FAIL (${fails.length} regressions, ${warns.length} warnings)` : `RESULT: PASS (${warns.length} warnings, ${info.length} info)`);
process.exit(fails.length ? 1 : 0);
