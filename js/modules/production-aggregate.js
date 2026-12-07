// ============================================================
// برق — موديول "تجميع الإنتاج" (المرحلة 3 من خط إنتاج المصنع)
// شاشة مدير الإنتاج العام: بتجمّع أصناف كل الأقسام سوا (مش قسم واحد
// زي "الإنتاج والتصنيع") لإنتاج اليوم، وبتصدّر شيت بصيغة فوديكس —
// نفس أعمدة exportCSV() في masna3.html بالظبط (name,sku,storage_quantity,
// ingredients_quantity)، بس مصدرها الجدول المشترك branch_order_items
// بدل orderData المحلي، وبتستخدم الوزن النهائي المُراجَع (produced_quantity
// بعد ما weighed_at يتسجّل) مش الكمية المطلوبة أصلًا — تمامًا زي ما
// اتفقنا: الرفع لفوديكس بالكمية الفعلية النهائية، أبدًا مش المطلوبة.
// ============================================================

var BARQ_PRODAGG = (function () {
  var rows = [];
  var activeTab = 'ready'; // ready (اتراجع وزنه) | pending (لسه)

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function showToast(msg, ms) {
    var t = document.getElementById('barq-toast');
    if (!t) {
      t = document.createElement('div');
      t.id = 'barq-toast';
      t.style.cssText = 'position:fixed;bottom:24px;left:50%;transform:translateX(-50%);background:#1e2235;color:white;padding:11px 22px;border-radius:22px;font-size:14px;z-index:99999;opacity:0;transition:opacity .3s;pointer-events:none;font-family:Cairo,sans-serif;white-space:nowrap;max-width:90vw;text-align:center;';
      document.body.appendChild(t);
    }
    t.textContent = msg;
    t.style.opacity = '1';
    clearTimeout(t._timer);
    t._timer = setTimeout(function () { t.style.opacity = '0'; }, ms || 3000);
  }

  // كل أصناف كل الأقسام لطلبيات اليوم النشطة، اللي اتعلّمت "تم التجهيز" —
  // سواء راجعين وزنها لسه ولا لأ (بنفرّقهم بالتابات)
  function loadRows() {
    var root = document.getElementById('pa-root');
    if (root) root.innerHTML = '<div class="mp-loading">⏳ جاري التحميل...</div>';
    var url = 'branch_order_items?select=id,sku,product_name,quantity,unit,produced_quantity,weighed_at,prep_status,order_id,branch_orders!inner(branch_name,created_at,status)&branch_orders.status=in.(pending,received)&prep_status=eq.done&order=product_name';
    return sb(url).then(function (r) {
      rows = r || [];
      render();
    }).catch(function (e) {
      console.error(e);
      if (root) root.innerHTML = '<div class="mp-empty">⚠️ تعذر التحميل</div>';
    });
  }

  // الأصناف اللي وحدتها "كيلو" لازم تتراجع وزنها (weighed_at) قبل ما تتعد
  // جاهزة؛ أي وحدة تانية (قطعة/برطمان) بتتسلّم بعدد الوحدات مباشرة من مدير
  // القسم (produced_quantity) وجاهزة فورًا من غير محطة مراجعة الوزن
  function isReady(r) {
    return r.unit === 'كيلو' ? !!r.weighed_at : true;
  }

  function visibleRows() {
    return rows.filter(function (r) { return activeTab === 'ready' ? isReady(r) : !isReady(r); });
  }

  function renderShell() {
    var root = document.getElementById('pa-root');
    if (!root) return;
    var readyCount = rows.filter(isReady).length;
    var pendingCount = rows.length - readyCount;
    root.innerHTML =
      '<div class="mp-header"><h2>📦 تجميع الإنتاج</h2><p class="mp-sub">إجمالي كل الأقسام لطلبيات النهارده — التصدير بيستخدم الوزن النهائي المُراجَع بس (مش المطلوب).</p></div>' +
      '<div class="mp-filters">' +
      '<button class="mp-btn ' + (activeTab === 'ready' ? 'mp-btn-primary' : '') + '" id="pa-tab-ready">✅ جاهز للتصدير (' + readyCount + ')</button>' +
      '<button class="mp-btn ' + (activeTab === 'pending' ? 'mp-btn-primary' : '') + '" id="pa-tab-pending">⏳ لسه محتاج مراجعة وزن (' + pendingCount + ')</button>' +
      '<button class="mp-btn" id="pa-refresh">🔄 تحديث</button>' +
      (activeTab === 'ready' ? '<button class="mp-btn mp-btn-primary" id="pa-export">📤 تصدير شيت فوديكس</button>' : '') +
      '</div>' +
      '<div id="pa-table-wrap"></div>';
    document.getElementById('pa-tab-ready').addEventListener('click', function () { activeTab = 'ready'; render(); });
    document.getElementById('pa-tab-pending').addEventListener('click', function () { activeTab = 'pending'; render(); });
    document.getElementById('pa-refresh').addEventListener('click', loadRows);
    var exportBtn = document.getElementById('pa-export');
    if (exportBtn) exportBtn.addEventListener('click', exportFoodicsSheet);
    renderTable();
  }

  function renderTable() {
    var wrap = document.getElementById('pa-table-wrap');
    if (!wrap) return;
    var list = visibleRows();
    if (!list.length) {
      wrap.innerHTML = '<div class="mp-empty">' + (activeTab === 'ready' ? 'مفيش أصناف جاهزة للتصدير دلوقتي' : 'كل الأصناف اتراجع وزنها ✅') + '</div>';
      return;
    }
    var body = list.map(function (r) {
      var finalQty = r.produced_quantity != null ? r.produced_quantity : r.quantity;
      return '<tr>' +
        '<td><div class="mp-name">' + esc(r.product_name) + '</div><div class="mp-sku">' + esc(r.sku) + '</div></td>' +
        '<td>' + esc(r.branch_orders.branch_name) + '</td>' +
        '<td class="num-col num">' + r.quantity + ' ' + esc(r.unit || '') + '</td>' +
        '<td class="num-col num">' + (r.produced_quantity != null ? finalQty + ' ' + esc(r.unit || '') : '—') + '</td>' +
        '</tr>';
    }).join('');
    wrap.innerHTML = '<table class="mp-table"><thead><tr><th>الصنف</th><th>الفرع</th><th class="num-col">المطلوب</th><th class="num-col">الفعلي النهائي</th></tr></thead><tbody>' + body + '</tbody></table>';
  }

  function render() {
    renderShell();
  }

  // نفس أعمدة exportCSV() في masna3.html بالظبط — name,sku,storage_quantity,
  // ingredients_quantity — عشان فوديكس يفهمها زي ما هي من غير أي تغيير في
  // الصيغة، بس القيمة هنا هي الوزن النهائي المُراجَع مجمّع من كل الأقسام
  function exportFoodicsSheet() {
    var list = visibleRows();
    if (!list.length) { showToast('⚠️ مفيش أصناف جاهزة للتصدير'); return; }
    var csv = '﻿';
    csv += 'name,sku,storage_quantity,ingredients_quantity\n';
    list.forEach(function (r) {
      var name = (r.product_name || '').replace(/,/g, '،');
      var finalQty = r.produced_quantity != null ? r.produced_quantity : r.quantity;
      csv += name + ',' + r.sku + ',' + finalQty + ',\n';
    });
    var fname = 'تجميع_إنتاج_' + new Date().toISOString().slice(0, 10) + '.csv';
    var blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = fname;
    document.body.appendChild(a); a.click();
    document.body.removeChild(a); URL.revokeObjectURL(url);
    showToast('✅ تم تصدير ' + list.length + ' صنف');
  }

  function mount(container) {
    activeTab = 'ready'; rows = [];
    container.innerHTML = '<div class="mp-mod"><div id="pa-root"></div></div>';
    return loadRows();
  }

  return { mount: mount };
})();

window.BARQ_MODULES = window.BARQ_MODULES || {};
window.BARQ_MODULES['production-aggregate'] = { mount: BARQ_PRODAGG.mount };
