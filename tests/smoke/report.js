#!/usr/bin/env node
// يحوّل نتيجة smoke.js لتقرير Markdown مقروء:  node tests/smoke/report.js <result.json> > BASELINE.md
const r = JSON.parse(require('fs').readFileSync(process.argv[2], 'utf8'));
const L = [];
const p = (s = '') => L.push(s);
p(`# Smoke Baseline — main @ \`${r.git && r.git.sha && r.git.sha.slice(0, 7)}\``);
p(); p('> نتيجة تشغيل `tests/smoke/smoke.js` على النسخة الحالية، **بدون اتصال بأي سيرفر** (Supabase والـCDN متعترضين). بتتقارن بعد كل مرحلة بـ`compare.js`. الأرقام دي هي «الوضع الطبيعي»، مش تقييم جودة.');
p(); p('## الملخص');
p(`| البند | القيمة |\n|---|---|\n| ملفات JS محلية في index.html | ${r.index.scripts.length} (منها ${r.index.moduleScripts} موديول) |\n| ملفات CSS محلية | ${r.index.stylesheets.length} |\n| مكتبات خارجية | ${r.index.externalScripts.join(', ') || '-'} |\n| مفاتيح BARQ_MODULES | **${r.counts.moduleKeys}** (قابلة للتركيب: ${r.shell.moduleMountable}) |\n| كائنات BARQ_*/BarqApp المصدّرة | ${r.counts.bARQ_exports_objects} (إجمالي الأعضاء: ${r.counts.total_export_members}) |\n| globals التطبيق (BARQ_*, SB_*, _barq…) | ${r.counts.appGlobals} |\n| مفاتيح اتركّبت بنجاح (محتوى غير فاضي) | **${r.summary.modulesMountedOk}/${r.summary.moduleKeys}** |\n| موديولات فيها JS page errors | ${r.summary.modulesWithPageErrors} |\n| موديولات فيها console errors | ${r.summary.modulesWithConsoleErrors} |\n| ملفات محلية مفقودة | ${r.summary.missingLocalFiles.length} |\n| أخطاء JS في الغلاف / التنقل | ${r.summary.shellPageErrors} / ${r.summary.navPageErrors} |\n| أقسام القايمة اللي اتداس عليها / التبويبات الفرعية | ${r.navigation.sectionsClicked} / ${r.navigation.subsClicked} |\n| شاشة الدخول | ${r.loginScreen.rendered ? 'بتظهر' : 'مش بتظهر'} |`);
p(); p('## مفاتيح BARQ_MODULES (27)');
p('| المفتاح | اتركّب | محتوى | جداول بتقراها عند الفتح |\n|---|---|---|---|');
Object.keys(r.modules).forEach((k) => { const m = r.modules[k]; p(`| \`${k}\` | ${m.mounted ? '✅' : '❌'} | ${m.nonEmpty ? '✅' : '❌'} | ${m.tablesRead.filter((t) => t !== '(root)').join(', ') || '-'} |`); });
p(); p('## محاولات كتابة تمت أثناء الفتح (اتعترضت ولم تُنفَّذ)');
const w = Object.entries(r.modules).filter(([, m]) => m.errors.blockedWrites); if (!w.length) p('لا يوجد'); else w.forEach(([k, m]) => p(`- \`${k}\`: ${m.errors.blockedWriteSamples.join(', ')}`));
p('> دي سلوك التطبيق الحالي (مزامنة كتالوج أو ما شابه عند الفتح). الـharness بيعترضها دايمًا فمفيش أي كتابة على Production.');
p(); p('## التنقل الحقيقي في القايمة الجانبية (دور admin)');
p('| القسم | محتوى | التبويبات الفرعية |\n|---|---|---|'); r.navigation.items.forEach((e) => p(`| \`${e.section}\` | ${e.contentNonEmpty ? '✅' : '❌'} | ${(e.subs || []).map((s) => '`' + s.sub + '`' + (s.ok && s.contentNonEmpty ? '✅' : '❌')).join(' ') || '-'} |`));
p(); p('## صلاحيات الأدوار (عدد الأقسام لكل دور)');
p(Object.entries(r.roleSections).map(([k, v]) => `\`${k}\`: ${(v || []).length}`).join(' · '));
p(); p('## الـexports لكل كائن عام');
p('| الكائن | عدد الأعضاء |\n|---|---|'); Object.entries(r.shell.exportsOf).forEach(([k, v]) => p(`| \`${k}\` | ${v.length} |`));
p(); p('## بصمات الملفات المحمّلة (sha256 أول 16)');
p('| الملف | الحجم | sha256 |\n|---|---|---|'); [...r.index.scripts, ...r.index.stylesheets].forEach((f) => p(`| \`${f.file}\` | ${f.bytes} | \`${f.sha256}\` |`));
p(); p('## ⚠️ هذا الاختبار ليس اختبار مصادقة ولا صلاحيات');
p('- **الدخول مُحاكى:** بنحقن جلسة `admin` وهمية (توكن غير حقيقي) في `localStorage` قبل التحميل، و`restoreSession()` بيثق فيها. **مفيش استدعاء دخول، ولا تحقق من باسورد، ولا توكن سيرفر.** أي تغيير في طريقة الدخول (PR #1 مثلاً) **لا يمكن** أن يظهر أو يتأكد من هنا.\n- **«مصفوفة الأدوار» بيانات ثابتة** من `BARQ_AUTH.ROLES` في الكود (تحكم واجهة فقط). مش اختبار إن السيرفر بيرفض أو بيسمح، ومش اختبار RLS/GRANT.\n- ظهور كل الأقسام لـ`admin` معناه إن الواجهة بتفتحها لدور admin، **مش** إن مستخدم حقيقي يقدر أو لا يقدر يوصل لها.\n- شاشة الدخول: بنتأكد بس إنها بتتعرض (وجود حقل باسورد)، مش إنها بتسجّل دخول.\n- الاختبار الصحيح للمصادقة = اختبارات PR #1 المحلية (PostgreSQL) + اختبار يدوي على الموقع بعد النشر بموافقة منفصلة.');
p(); p('## ما لا يغطيه هذا الاختبار (يحتاج تشغيل حقيقي أو بيانات)');
p('- بيانات Supabase الحقيقية (بنرجّع `[]` لكل القراءات) — أي عرض يعتمد على صفوف مش بيتختبر هنا.\n- تسجيل الدخول الحقيقي (الجلسة بتتحقن) وسلوك الأدوار غير admin داخل الشاشات.\n- الكاميرا/الباركود، الطباعة، تصدير/استيراد Excel (XLSX من vendor شغال لكن مفيش ملفات)، Chart.js (CDN بيتعمله stub فاضي)، Realtime/Storage.\n- الأوفلاين الفعلي على أجهزة، والموبايل/المتصفحات الحقيقية.\n- الوظائف العميقة داخل الموديولات (إرسال طلبية، سحب فريزر...) — اتغطت في اختبارات منفصلة سابقة ومش جزء من S0.');
console.log(L.join('\n'));
