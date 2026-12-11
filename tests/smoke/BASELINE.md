# Smoke Baseline — main @ `02d11fe`

> نتيجة تشغيل `tests/smoke/smoke.js` على النسخة الحالية، **بدون اتصال بأي سيرفر** (Supabase والـCDN متعترضين). بتتقارن بعد كل مرحلة بـ`compare.js`. الأرقام دي هي «الوضع الطبيعي»، مش تقييم جودة.

## الملخص
| البند | القيمة |
|---|---|
| ملفات JS محلية في index.html | 19 (منها 13 موديول) |
| ملفات CSS محلية | 13 |
| مكتبات خارجية | https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.4/chart.umd.min.js |
| مفاتيح BARQ_MODULES | **27** (قابلة للتركيب: 27) |
| كائنات BARQ_*/BarqApp المصدّرة | 16 (إجمالي الأعضاء: 745) |
| globals التطبيق (BARQ_*, SB_*, _barq…) | 30 |
| مفاتيح اتركّبت بنجاح (محتوى غير فاضي) | **27/27** |
| موديولات فيها JS page errors | 0 |
| موديولات فيها console errors | 0 |
| ملفات محلية مفقودة | 0 |
| أخطاء JS في الغلاف / التنقل | 0 / 0 |
| أقسام القايمة اللي اتداس عليها / التبويبات الفرعية | 14 / 11 |
| شاشة الدخول | بتظهر |

## مفاتيح BARQ_MODULES (27)
| المفتاح | اتركّب | محتوى | جداول بتقراها عند الفتح |
|---|---|---|---|
| `access-list` | ✅ | ✅ | app_users |
| `barcode` | ✅ | ✅ | - |
| `decision-kitchen` | ✅ | ✅ | menu_analysis |
| `dept-lahom` | ✅ | ✅ | branch_order_items |
| `dept-masnaat` | ✅ | ✅ | branch_order_items |
| `dept-mo3mal` | ✅ | ✅ | branch_order_items |
| `dept-prep` | ✅ | ✅ | - |
| `dept-vip` | ✅ | ✅ | branch_order_items |
| `finance` | ✅ | ✅ | audit_log_v3, custom_material_recipes, dc_current_cost, dc_inventory_item_ingredients, dc_product_ingredients, menu_analysis, po_sync, pricing_requests_v3, products_master, supplier_accounts, supplier_payments, supplier_returns |
| `finance-mgr` | ✅ | ✅ | audit_log_v3, custom_material_recipes, dc_current_cost, dc_inventory_item_ingredients, dc_product_ingredients, menu_analysis, po_sync, pricing_requests_v3, products_master, supplier_accounts, supplier_payments, supplier_returns |
| `finance-treasury` | ✅ | ✅ | audit_log_v3, custom_material_recipes, dc_current_cost, dc_inventory_item_ingredients, dc_product_ingredients, menu_analysis, po_sync, pricing_requests_v3, products_master, supplier_accounts, supplier_payments, supplier_returns |
| `market-products` | ✅ | ✅ | dc_products, sku_departments |
| `orders` | ✅ | ✅ | - |
| `orders-dept` | ✅ | ✅ | - |
| `orders-factory` | ✅ | ✅ | branch_orders |
| `orders-freezer` | ✅ | ✅ | - |
| `orders-main` | ✅ | ✅ | - |
| `orders-production` | ✅ | ✅ | - |
| `orders-receive` | ✅ | ✅ | - |
| `pricing` | ✅ | ✅ | audit_log_v3, custom_material_recipes, dc_current_cost, dc_inventory_item_ingredients, dc_product_ingredients, menu_analysis, po_sync, pricing_requests_v3, products_master, supplier_accounts, supplier_payments, supplier_returns |
| `production-aggregate` | ✅ | ✅ | branch_order_items |
| `purchasing` | ✅ | ✅ | dc_current_cost, dc_stock_levels, dc_supplier_items, dc_suppliers |
| `receiving` | ✅ | ✅ | audit_log_v3, branch_stock, materials_master, po_sync, pricing_requests_v3, product_stock_map, products_master, sku_departments, supplier_accounts, supplier_payments, supplier_returns, suppliers_master |
| `reports` | ✅ | ✅ | branch_orders |
| `shelf-check` | ✅ | ✅ | audit_log_v3, branch_stock, materials_master, po_sync, pricing_requests_v3, product_stock_map, products_master, sku_departments, supplier_accounts, supplier_payments, supplier_returns, suppliers_master |
| `stocktake` | ✅ | ✅ | audit_log_v3, branch_stock, materials_master, po_sync, pricing_requests_v3, product_stock_map, products_master, sku_departments, supplier_accounts, supplier_payments, supplier_returns, suppliers_master |
| `support-admin` | ✅ | ✅ | support_reports |

## محاولات كتابة تمت أثناء الفتح (اتعترضت ولم تُنفَّذ)
- `purchasing`: POST (root)
- `receiving`: POST rpc/sync_catalog_from_dc
- `shelf-check`: POST rpc/sync_catalog_from_dc
- `stocktake`: POST rpc/sync_catalog_from_dc
> دي سلوك التطبيق الحالي (مزامنة كتالوج أو ما شابه عند الفتح). الـharness بيعترضها دايمًا فمفيش أي كتابة على Production.

## التنقل الحقيقي في القايمة الجانبية (دور admin)
| القسم | محتوى | التبويبات الفرعية |
|---|---|---|
| `orders` | ✅ | - |
| `inventory` | ✅ | `orders-production`✅ `dept-vip`✅ `dept-masnaat`✅ `dept-lahom`✅ `dept-mo3mal`✅ `orders-factory`✅ `production-aggregate`✅ |
| `purchasing` | ✅ | - |
| `pricing` | ✅ | - |
| `receiving` | ✅ | - |
| `finance` | ✅ | `finance-treasury`✅ `finance-mgr`✅ |
| `stocktake` | ✅ | - |
| `marketing` | ✅ | `barcode`✅ `shelf-check`✅ |
| `reports` | ✅ | - |
| `decision-kitchen` | ✅ | - |
| `market-products` | ✅ | - |
| `addons` | ✅ | - |
| `access-list` | ✅ | - |
| `support-admin` | ✅ | - |

## صلاحيات الأدوار (عدد الأقسام لكل دور)
`admin`: 14 · `ceo`: 14 · `deptprep_lahom`: 1 · `deptprep_masnaat`: 1 · `deptprep_mo3mal`: 1 · `deptprep_vip`: 1 · `finance`: 1 · `finmgr`: 1 · `manager`: 2 · `marketing`: 1 · `pricing`: 1 · `purchmgr`: 1 · `receiving`: 3 · `shelfcheck`: 1 · `staff`: 2 · `stockcount`: 1

## الـexports لكل كائن عام
| الكائن | عدد الأعضاء |
|---|---|
| `BARQ_AUTH` | 14 |
| `BARQ_SECTIONS` | 14 |
| `BarqApp` | 1 |
| `BARQ_BC` | 15 |
| `BARQ_ORD` | 150 |
| `BARQ_MSN` | 62 |
| `BARQ_DEPT` | 16 |
| `BARQ_MK` | 113 |
| `BARQ_TAS` | 153 |
| `BARQ_IST` | 189 |
| `BARQ_ACCESS` | 7 |
| `BARQ_SUPPORT` | 5 |
| `BARQ_REPORTS` | 2 |
| `BARQ_KITCHEN` | 1 |
| `BARQ_MARKET_PRODUCTS` | 2 |
| `BARQ_PRODAGG` | 1 |

## بصمات الملفات المحمّلة (sha256 أول 16)
| الملف | الحجم | sha256 |
|---|---|---|
| `js/core/supabase-client.js` | 2462 | `4b5d73ebe1e67f2b` |
| `js/core/auth.js` | 15629 | `202788be212aea3c` |
| `js/core/sidebar.js` | 27330 | `1ffca9735d200f8d` |
| `js/vendor/jsbarcode.min.js` | 66420 | `e11355f2e9f644d1` |
| `js/vendor/papaparse.min.js` | 19476 | `ac889c7a0c70f5bd` |
| `js/vendor/xlsx.full.min.js` | 881727 | `c9506197caf809a0` |
| `js/modules/barcode-print.js` | 101491 | `2ae2b3f75d9aa36f` |
| `js/modules/orders.js` | 519880 | `f8f295f1f9520d84` |
| `js/modules/orders-factory.js` | 411678 | `c5d3861981f4a93d` |
| `js/modules/orders-dept-prep.js` | 249773 | `390025d8daf5106b` |
| `js/modules/purchasing-inventory.js` | 151215 | `ab9d7e1b2a93f2d7` |
| `js/modules/pricing-finance.js` | 308360 | `9bc10940bdc22ff2` |
| `js/modules/receiving-stocktake.js` | 272074 | `268bfdd566fda484` |
| `js/modules/access-list.js` | 9106 | `11301c4c0b0531a3` |
| `js/modules/support-admin.js` | 6629 | `b76f375bb443b253` |
| `js/modules/reports.js` | 29012 | `cd97d22573a04c89` |
| `js/modules/decision-kitchen.js` | 19756 | `7bcf3871ae830d5d` |
| `js/modules/market-products.js` | 14151 | `b35b0147b1b80e52` |
| `js/modules/production-aggregate.js` | 7993 | `ed33306596825c64` |
| `css/shared.css` | 45809 | `7116cb07489bc8bb` |
| `css/modules/barcode-print.css` | 5715 | `942244af5cb28090` |
| `css/modules/orders.css` | 30826 | `4323acd1f8754d2f` |
| `css/modules/orders-factory.css` | 18255 | `356061bd059dfc0b` |
| `css/modules/orders-dept-prep.css` | 9281 | `f5bde9438dc032cc` |
| `css/modules/purchasing-inventory.css` | 19405 | `1ffcffe4110ad0a1` |
| `css/modules/pricing-finance.css` | 11130 | `f2680182d54d7983` |
| `css/modules/receiving-stocktake.css` | 13452 | `2b2f1c80879124d7` |
| `css/modules/access-list.css` | 3516 | `a6ca1cb25aabe3a0` |
| `css/modules/support-admin.css` | 2747 | `a6922ba6254996cc` |
| `css/modules/reports.css` | 3082 | `dfc5c61be6c525d9` |
| `css/modules/decision-kitchen.css` | 4054 | `9dcd4e70de88ea28` |
| `css/modules/market-products.css` | 3923 | `3e8313a66a9313ab` |

## ⚠️ هذا الاختبار ليس اختبار مصادقة ولا صلاحيات
- **الدخول مُحاكى:** بنحقن جلسة `admin` وهمية (توكن غير حقيقي) في `localStorage` قبل التحميل، و`restoreSession()` بيثق فيها. **مفيش استدعاء دخول، ولا تحقق من باسورد، ولا توكن سيرفر.** أي تغيير في طريقة الدخول (PR #1 مثلاً) **لا يمكن** أن يظهر أو يتأكد من هنا.
- **«مصفوفة الأدوار» بيانات ثابتة** من `BARQ_AUTH.ROLES` في الكود (تحكم واجهة فقط). مش اختبار إن السيرفر بيرفض أو بيسمح، ومش اختبار RLS/GRANT.
- ظهور كل الأقسام لـ`admin` معناه إن الواجهة بتفتحها لدور admin، **مش** إن مستخدم حقيقي يقدر أو لا يقدر يوصل لها.
- شاشة الدخول: بنتأكد بس إنها بتتعرض (وجود حقل باسورد)، مش إنها بتسجّل دخول.
- الاختبار الصحيح للمصادقة = اختبارات PR #1 المحلية (PostgreSQL) + اختبار يدوي على الموقع بعد النشر بموافقة منفصلة.

## ما لا يغطيه هذا الاختبار (يحتاج تشغيل حقيقي أو بيانات)
- بيانات Supabase الحقيقية (بنرجّع `[]` لكل القراءات) — أي عرض يعتمد على صفوف مش بيتختبر هنا.
- تسجيل الدخول الحقيقي (الجلسة بتتحقن) وسلوك الأدوار غير admin داخل الشاشات.
- الكاميرا/الباركود، الطباعة، تصدير/استيراد Excel (XLSX من vendor شغال لكن مفيش ملفات)، Chart.js (CDN بيتعمله stub فاضي)، Realtime/Storage.
- الأوفلاين الفعلي على أجهزة، والموبايل/المتصفحات الحقيقية.
- الوظائف العميقة داخل الموديولات (إرسال طلبية، سحب فريزر...) — اتغطت في اختبارات منفصلة سابقة ومش جزء من S0.
