#!/usr/bin/env node
// اختبار compare.js نفسه (من غير متصفح): node tests/smoke/compare-selftest.js  → exit 1 لو أي حالة فشلت.
const fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
const BASE = path.join(__dirname, 'baseline', 'main-02d11fe.json');
const base = JSON.parse(fs.readFileSync(BASE, 'utf8'));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cmp-')); const clone = () => JSON.parse(JSON.stringify(base));
const w = (n, o) => { const f = path.join(dir, n); fs.writeFileSync(f, JSON.stringify(o)); return f; };
const run = (cur, appr) => { const r = cp.spawnSync('node', [path.join(__dirname, 'compare.js'), BASE, cur].concat(appr ? ['--approved', appr] : []), { encoding: 'utf8' }); return { code: r.status, out: r.stdout + r.stderr }; };
const g = Object.keys(base.shell.exportsOf)[0], e1 = base.shell.exportsOf[g][0], e2 = base.shell.exportsOf[g][1];
const cur = clone(); cur.shell.exportsOf[g] = cur.shell.exportsOf[g].filter((x) => x !== e1 && x !== e2);
const curF = w('cur.json', cur); const T1 = `export removed: ${g}.${e1}`, T2 = `export removed: ${g}.${e2}`;
const ap = (o) => w('ap' + Math.random() + '.json', Object.assign({ baselineSha: base.git.sha.slice(0, 7), approvals: [{ pr: '#99', reason: 'removing exports on purpose (test)', match: [T1, T2] }] }, o || {}));
let bad = 0; const t = (n, ok, r) => { if (!ok) bad++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : '\n' + r.out)); };
let r;
r = run(w('same.json', clone())); t('identical -> PASS exit0', r.code === 0 && /RESULT: PASS/.test(r.out), r);
r = run(curF); t('removed exports, no approvals -> FAIL exit1', r.code === 1 && r.out.includes('FAIL  ' + T1), r);
r = run(curF, ap()); t('all approved -> exit0, INFO with PR+reason, no FAIL', r.code === 0 && r.out.includes(`INFO  APPROVED (#99): ${T1}`) && r.out.includes('removing exports on purpose') && !/\bFAIL /.test(r.out), r);
r = run(curF, ap({ approvals: [{ pr: '#99', reason: 'only one approved here', match: [T1] }] })); t('partial approval -> still FAIL for the other', r.code === 1 && r.out.includes('FAIL  ' + T2) && r.out.includes('APPROVED (#99): ' + T1), r);
const bad2 = clone(); bad2.shell.moduleKeys = bad2.shell.moduleKeys.slice(1); r = run(w('b2.json', bad2), ap()); t('unrelated regression + approvals -> FAIL', r.code === 1 && /BARQ_MODULES key removed/.test(r.out), r);
r = run(curF, ap({ approvals: [{ pr: '#99', reason: 'wildcard attempt here', match: ['export removed: ' + g + '.*'] }] })); t('wildcard not honored -> FAIL', r.code === 1 && r.out.includes('FAIL  ' + T1), r);
r = run(curF, ap({ approvals: [{ reason: 'no pr number given', match: [T1, T2] }] })); t('missing pr -> exit2', r.code === 2, r);
r = run(curF, ap({ approvals: [{ pr: '#99', match: [T1, T2] }] })); t('missing reason -> exit2', r.code === 2, r);
r = run(curF, ap({ approvals: [{ pr: '#99', reason: 'x', match: [T1, T2] }] })); t('too-short reason -> exit2', r.code === 2, r);
r = run(curF, ap({ baselineSha: 'deadbee' })); t('approvals for another baseline -> exit2', r.code === 2 && /stale/.test(r.out), r);
r = run(curF, ap({ baselineSha: undefined })); t('missing baselineSha -> exit2', r.code === 2, r);
r = run(w('same2.json', clone()), ap()); t('unused approvals -> WARN, exit0', r.code === 0 && /approval not used/.test(r.out), r);
const f2 = path.join(dir, 'garbage.json'); fs.writeFileSync(f2, '{nope'); r = run(curF, f2); t('invalid approvals file -> exit2', r.code === 2, r);
console.log(bad ? `RESULT: FAIL (${bad})` : 'RESULT: PASS'); process.exit(bad ? 1 : 0);
