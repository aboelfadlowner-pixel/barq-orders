#!/usr/bin/env node
// اختبار مسارات Windows/POSIX: node tests/smoke/paths-selftest.js  (exit 1 لو فشل)
const { toFileUrl, relFromUrl } = require('./lib/paths');
const path = require('path');
let bad = 0; const eq = (n, a, b) => { const ok = a === b; if (!ok) bad++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : `  got=${a} want=${b}`)); };
const wroot = path.win32.resolve('C:\\Users\\Ali Hassan\\barq-orders');
const widx = path.win32.join(wroot, 'index.html');
eq('win: index url', toFileUrl(widx, { windows: true }), 'file:///C:/Users/Ali%20Hassan/barq-orders/index.html');
eq('win: root url', toFileUrl(wroot, { windows: true }), 'file:///C:/Users/Ali%20Hassan/barq-orders');
eq('win: UNC', toFileUrl('\\\\server\\share\\barq\\index.html', { windows: true }), 'file://server/share/barq/index.html');
eq('win: arabic dir', toFileUrl('D:\\مشروع\\index.html', { windows: true }), 'file:///D:/%D9%85%D8%B4%D8%B1%D9%88%D8%B9/index.html');
eq('win: rel path', relFromUrl('file:///C:/Users/Ali%20Hassan/barq-orders/js/a.js', toFileUrl(wroot, { windows: true })), 'js/a.js');
eq('posix: index url', toFileUrl('/home/u/my proj/index.html'), 'file:///home/u/my%20proj/index.html');
eq('posix: rel path', relFromUrl('file:///home/u/my%20proj/css/x.css', 'file:///home/u/my%20proj'), 'css/x.css');
eq('rel: outside root unchanged', relFromUrl('file:///etc/x.js', 'file:///home/u'), 'file:///etc/x.js');
console.log(bad ? `RESULT: FAIL (${bad})` : 'RESULT: PASS'); process.exit(bad ? 1 : 0);
