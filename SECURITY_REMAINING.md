# SECURITY_REMAINING — المخاطر المتبقية بعد مرحلة تأمين الدخول

> توثيق فقط. مفيش مشروع إصلاح شامل مفتوح دلوقتي. الهدف إن المخاطر تفضل واضحة ومتتبَّعة.
> آخر فحص للقاعدة (قراءة فقط، SELECT): 2026-12-10، مشروع `ojvbydnvywbsgyhqftap`.
> **لو أي سطر هنا اتغير (بعد القفل مثلاً) يتحدّث الملف في نفس الـPR.**

## 0) الصورة العامة (اقرأها الأول)
1. مفتاح الـanon (publishable) ظاهر في كل صفحة HTML — ده طبيعي في Supabase. يعني **أي حد يفتح الموقع يقدر يكلم الـREST مباشرة**. الحماية الحقيقية لازم تكون في RLS + GRANT، مش في الواجهة.
2. المرحلة دي بتقفل **بوابة الدخول** (حسابات ثابتة + `app_users` المفتوحة). لكن **جداول التشغيل لسه مفتوحة للكتابة بمفتاح anon**، فأي PIN أو شاشة دخول في الواجهة تجميلية فقط.
3. `TRUNCATE` ممنوح لـanon على كل جداول `public` تقريباً، وده بيتخطى RLS تماماً. (قرار R3 = سحب الـGRANT متوقف بقرارك — الخطر قائم.)

## 1) أنظمة PIN الثابتة (داخل الكود)
| النظام | الصفحات / الملفات المتأثرة | الـPIN | بيكتب في الجداول | الخطر |
|---|---|---|---|---|
| الاستلام والجرد | `istilam-w-gerd.html`، `js/modules/receiving-stocktake.js` | محمود 1234، عين شمس 1001، السمليهي 1002، المصنع 1003، مشرف 3333/4444 | `audit_log_v3`, `branch_stock`, `materials_master`, `new_products_log`, `po_sync`, `price_change_log`, `price_check_items`, `price_check_sessions`, `pricing_requests_v3`, `products_master`, `sku_departments`, `stock_count_items`, `stock_count_sessions` | PIN ظاهر في الكود؛ أي حد يعدّل أسعار/مخزون من غير الشاشة |
| التسعير والمالية | `js/modules/pricing-finance.js`، `tas3eer_v3_proto.html` (barq) | 1111، 2222، 3333، 4444، 5555، 9999 (CEO) | `audit_log_v3`, `menu_analysis`, `po_sync`, `pricing_requests_v3`, `products_master`, `supplier_accounts`, `supplier_payments`, `supplier_returns` | **عالي**: مدفوعات وحسابات موردين وأسعار |
| المصنع | `js/modules/orders-factory.js`، `masna3.html` (barq) | عثمان / Osman = 1234 | `branch_orders` (تعديل/حذف)، `branch_order_items`، `ice_cream_shipments`، `purchase_shortage_requests` (masna3) | تعديل/حذف طلبيات الفروع |
| تجهيز الأقسام | `js/modules/orders-dept-prep.js`، `masna3-dept.html` (barq) | مدير القسم 5099 | `branch_order_items` (PATCH) | تعديل حالة التجهيز |
| **`forou3.html` الأصلي (barq)** | — | كان admin/1234 | — | **اتعالج في PR3** (دخول عبر السيرفر) |
| `najm/` (barq) | ملفات الاختبار فقط | — | — | PINs اختبار، مش إنتاج |

## 2) الجداول المفتوحة للكتابة بمفتاح anon (سياسة RLS مفتوحة `true`)
ALL = قراءة/إضافة/تعديل/حذف. I/U = إضافة وتعديل (الحذف مقيّد بالسياسة، لكن TRUNCATE ممنوح).

| المجموعة | الجداول | الصلاحية المفتوحة | الأثر لو اتساء استخدامها |
|---|---|---|---|
| **الأمان** | `app_users` (حتى تنفيذ سكريبت القفل)، `audit_log_v3`، `approval_log`، `support_reports` | app_users: DUIS · audit_log_v3: ALL · approval_log: I,S | **حرج**: إنشاء أدمن/تغيير كلمات السر؛ مسح أو تزوير سجل المراجعة |
| الطلبات | `branch_orders`, `branch_order_items` (I/U)، `branch_order_receipts` (ALL)، `inventory_snapshots` (I/U)، `order_weekday_avg` (ALL) | | تزوير/إتلاف طلبيات وجرد الفروع |
| الأيس كريم | `ice_cream_adjustments`, `ice_cream_draws`, `ice_cream_flavor_suppliers`, `ice_cream_flavors`, `ice_cream_shipments` | ALL | تزوير سحب وتسويات المخزون |
| المشتريات | `po_sync`, `purchase_orders`, `purchase_order_items`, `purchase_shortage_requests` | I/U | تعديل أوامر الشراء |
| التسعير والمنتجات | `products_master`, `materials_master`, `suppliers_master`, `menu_analysis`, `pricing_requests`, `pricing_requests_v3`, `price_change_log`, `price_check_items`, `price_check_sessions`, `product_stock_map`, `sku_departments`, `new_products_log`, `custom_material_recipes` | ALL (pricing_requests: I/U) | تغيير أسعار وتكلفة |
| المالية | `supplier_accounts`, `supplier_payments`, `supplier_returns` | ALL | **عالي**: حسابات الموردين |
| المخزون والجرد | `branch_stock`, `stock_count_items`, `stock_count_sessions` | ALL | تزوير الجرد |
| مركز البيانات (dc) | `dc_movement_batches`, `dc_movement_items`, `dc_suppliers`, `dc_sync_log` | ALL | تزوير حركات |

**مغلقة فعلياً بالسياسات** (الـGRANT مفتوح لكن مفيش سياسة مفتوحة، فالكتابة بتفشل إلا TRUNCATE): جداول `najm_*`، `cc_*` (anon ممنوع أصلاً)، `shop_*`، `dc_*` الباقية (قراءة فقط).

## 3) مخاطر تانية معروفة
| # | الخطر | الأثر | الحالة / التخفيف الحالي |
|---|---|---|---|
| 1 | **TRUNCATE ممنوح لـanon** على معظم جداول `public` | مسح جدول كامل بطلب واحد، بيتخطى RLS | R3 (سحب الـGRANT) **متوقف بقرارك**. أول خطوة آمنة مقترحة مستقبلاً: سحب TRUNCATE/REFERENCES/TRIGGER فقط |
| 2 | كلمات السر `SHA-256` من غير salt | لو اتسربت الـhashes تتكسر بسهولة | الـhashes مش مقروءة بعد القفل. التحسين (bcrypt/argon عبر `crypt()`) مؤجل |
| 3 | **حساب `admin` الحقيقي باسورده `1234`** (نفس القديم المكتوب في الكود)، وكمان `ainshams` و`smalhy` | أي حد عارف الباسورد القديم يدخل أدمن عبر RPC بعد نشر PR1 | **لازم يتغير فوراً** بعد إنشاء الأدمن الاحتياطي (Runbook خطوة 4). مديرو الفروع: PIN مختلف لكل فرع |
| 4 | حساب `deptprep` (دور مش في الواجهة، ما دخلش أبداً) | حساب خامل | القرار: تعطيل لاحقاً + إزالة من `_app_valid_role` (في v2 المقترح) |
| 5 | الواجهة بتثق في `localStorage` للجلسة في `auth.js` | تزوير جلسة بيفتح الواجهة فقط؛ الـRPC بترفض بلا توكن | مقبول مؤقتاً لأن الكتابة على الجداول مفتوحة أصلاً (بند 2 فوق) |
| 6 | سر `x-cc-cleanup` (cc-daily) | لازم تدوير | مهمة تدوير منفصلة (مش في المرحلة دي) |
| 7 | PR #277 | غير معتمد | **ممنوع الدمج** |
| 8 | Realtime / Storage | خارج النطاق | لم تُفحص |
| 9 | `masna3.autoSyncCheck` | يجب عدم لمسه | لم يُلمس |
| 10 | التوكنات 7 أيام ومفيش تسجيل خروج إجباري مركزي | جلسة مسروقة تعيش 7 أيام | v2 بيلغي الجلسات عند تغيير الباسورد/الدور/التعطيل |
| 11 | الحذف من `app_login_attempts` (rate-limit) بيتم بالاسم فقط | قفل حساب لو حد جرّب 5 مرات عليه (DoS خفيف) | مقبول؛ مراقبة `audit_log_v3` |

## 4) ترتيب الإصلاح اللاحق المقترح (لما تقرري، مش دلوقتي)
1. قفل `app_users` + `audit_log_v3` append-only (جاهز، في `supabase/ops`).
2. سحب `TRUNCATE/REFERENCES/TRIGGER` من anon (R3 المخفّف).
3. نقل الكتابة الحساسة (مدفوعات الموردين، الأسعار، حذف الطلبيات) إلى RPCs `SECURITY DEFINER` بتتحقق من التوكن + الدور، ثم إغلاق سياسات الكتابة المفتوحة جدولاً جدولاً (الأخطر أولاً: `supplier_*` ثم `products_master` ثم الطلبات).
4. استبدال PINs الثابتة (`istilam`, `pricing-finance`, `orders-factory`, `dept-prep`, `masna3*`) بنفس نظام `app_login`.

12. سباق تعطيل أدمنين لبعض في نفس اللحظة (كان ممكن يسيب صفر أدمن، حتى في الدوال الحالية على Production): اتعالج في Hardening v2 بـadvisory lock، ومغطى باختبار تزامن. **لحد تطبيق v2 الخطر قائم لكنه ضيق** (أدمنين فقط بيتحكموا بحسابات بعض).
