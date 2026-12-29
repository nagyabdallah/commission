import {
  buildModel, normalizeData, emptyData, simulate, nextTier, collapsePayoutsByClient,
  monthKey, monthAdd, monthLabel, monthShort, fmtDate, todayISO, addDaysISO,
  daysInMonth, round2, defaultSettings, DEFAULT_LADDER, AR_MONTHS, payoutDateFor,
} from './logic.js';

/* ---------- التخزين ---------- */
const KEY = 'commission.v1';
let data = load();
let ui = { tab: 'month', month: monthKey(todayISO()), open: new Set(), pendingDelete: null, pendingReset: false };
let deferredPrompt = null;

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    return normalizeData(raw ? JSON.parse(raw) : null);
  } catch (e) {
    return emptyData();
  }
}
function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch (e) {
    toast('مش قادر أحفظ على الجهاز');
  }
}

/* ---------- أدوات ---------- */
const nf = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
function money(n) { return nf.format(round2(n)); }
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function num(n) { return `<span class="num">${money(n)}</span>`; }
function egp(n) { return `<span class="num">${money(n)}</span> ج.م`; }
// تفصيلة سطر القبض: لو العميل ليه بيع وسيشنات، بنقسم المبلغ بينهم جوه نفس السطر
function splitText(r) {
  const bits = [];
  if (r.sale > 0 && r.sess > 0) {
    bits.push(`بيع ${egp(r.sale)}`);
    bits.push(`${r.count} سيشن ${egp(r.sess)}`);
  } else if (r.sale > 0) {
    bits.push('عمولة البيع (40%)');
  } else if (r.sess > 0) {
    bits.push(`${r.count} سيشن${r.month ? ` في ${monthShort(r.month)}` : ''}`);
  }
  const parts = bits.map((b) => `<span class="pbit">${b}</span>`);
  if (!r.received && r.due > 0 && r.due < r.amount) parts.push(`<span class="pbit">فاضل ${egp(r.due)}</span>`);
  return parts.join('<span class="psep">·</span>');
}
function pctText(p) { return `${Math.round(p * 100)}%`; }
function uid() { return 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

const app = document.getElementById('view');
const nav = document.getElementById('tabbar');
const sheetRoot = document.getElementById('sheet-root');
const toastEl = document.getElementById('toast');

let toastTimer = null;
function toast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2200);
}

/* ---------- تبويب الشهر ---------- */
function viewMonth(m) {
  const k = ui.month;
  const mo = m.months[k] || { month: k, sales: 0, rate: 0, saleCommission: 0, sessionCommission: 0, total: 0, sold: [], sessions: [] };
  const target = m.settings.target;
  const p = target > 0 ? mo.sales / target : 0;
  const nt = nextTier(mo.sales, target, m.settings.ladder);
  const isNow = k === monthKey(todayISO());
  const payOn = payoutDateFor(k, m.settings.payDay);

  let hint = '';
  if (mo.rate === 0) {
    hint = nt
      ? `ناقصك ${egp(nt.salesNeeded)} عشان توصل ${pctText(nt.at)} وتفتح نسبة ${nt.rate}%`
      : '';
  } else if (nt) {
    hint = `ناقصك ${egp(nt.salesNeeded)} عشان توصل ${pctText(nt.at)} وتاخد نسبة ${nt.rate}%`;
  } else {
    hint = 'واصل أعلى درجة في السلم · 50%';
  }

  const soldRows = mo.sold.length
    ? mo.sold.map((s) => `
      <div class="row between line">
        <div class="grow">
          <div class="strong">${esc(s.client)}</div>
          <div class="muted small">${s.sessions} سيشن · ${egp(s.value)}</div>
        </div>
        <div class="strong">${egp(s.amount)}</div>
      </div>`).join('')
    : `<div class="empty">مفيش عقود اتباعت الشهر ده.</div>`;

  const sessRows = mo.sessions.length
    ? mo.sessions.map((s) => `
      <div class="row between line">
        <div class="grow">
          <div class="strong">${esc(s.client)}</div>
          <div class="muted small">${s.count} سيشن · ${egp(s.amount)}</div>
        </div>
        <div class="small muted">يتقبض ${fmtDate(s.payoutDate).replace(/ \d{4}$/, '')}</div>
      </div>`).join('')
    : `<div class="empty">مفيش سيشنات اتسجلت الشهر ده.</div>`;

  return `
  <section class="monthnav">
    <button class="icon-btn" data-act="month-next" aria-label="الشهر اللي بعده">‹</button>
    <div class="monthnav-title">
      <div class="strong">${monthLabel(k)}</div>
      ${isNow ? '<div class="muted small">الشهر الحالي</div>' : `<button class="linkbtn small" data-act="month-now">ارجع للشهر الحالي</button>`}
    </div>
    <button class="icon-btn" data-act="month-prev" aria-label="الشهر اللي فات">›</button>
  </section>

  <section class="hero">
    <div class="hero-label">مبيعات الشهر</div>
    <div class="hero-value num">${money(mo.sales)}<span class="hero-cur">ج.م</span></div>
    <div class="bar"><i style="width:${Math.min(100, Math.max(0, p * 100))}%"></i></div>
    <div class="hero-foot">
      <span>${pctText(p)} من التارجت (${money(target)})</span>
      <span class="rate-badge ${mo.rate ? 'on' : ''}">النسبة ${mo.rate}%</span>
    </div>
    <div class="hero-hint">${hint}</div>
  </section>

  <section class="grid2">
    <div class="mini">
      <div class="mini-label">عمولة البيع 40%</div>
      <div class="mini-value">${egp(mo.saleCommission)}</div>
    </div>
    <div class="mini">
      <div class="mini-label">عمولة السيشنات 60%</div>
      <div class="mini-value">${egp(mo.sessionCommission)}</div>
    </div>
  </section>

  <section class="card total-card">
    <div class="row between">
      <span class="strong">إجمالي الشهر</span>
      <span class="big">${egp(mo.total)}</span>
    </div>
    <div class="muted small">عمولة الشهر ده كلها (بيع + سيشنات) بتتقبض في ${fmtDate(payOn)}، والتاريخ زي ما هو حتى لو وقع يوم إجازة.</div>
  </section>

  <h2 class="section-title">العقود اللي اتباعت</h2>
  <section class="card">${soldRows}</section>

  <h2 class="section-title">سيشنات اتعملت</h2>
  <section class="card">${sessRows}</section>

  <button class="primary wide" data-act="new-contract">+ عقد جديد</button>
  ${installBanner()}
  <div class="foot-note">كل الأرقام محفوظة على جهازك بس.</div>`;
}

function installBanner() {
  if (!deferredPrompt || window.matchMedia('(display-mode: standalone)').matches) return '';
  return `<div class="card install-card">
    <div class="strong">ثبّت التطبيق على شاشتك</div>
    <div class="muted small">يفتح من الأيقونة زي أي تطبيق، وشغال من غير نت.</div>
    <button class="ghost" data-act="install">ثبّت التطبيق</button>
  </div>`;
}

/* ---------- تبويب العقود ---------- */
function viewContracts(m) {
  const list = [...m.contracts].sort((a, b) => {
    if (a.complete !== b.complete) return a.complete ? 1 : -1;
    return a.saleDate < b.saleDate ? 1 : -1;
  });
  const totalDue = m.due;

  const cards = list.length ? list.map((c) => contractCard(c)).join('') : `
    <div class="card empty-card">
      <div class="strong">لسه مفيش عقود</div>
      <div class="muted small">اضغط «+ عقد جديد» وسجّل أول عقد: العميل، الباكدج، وقيمة العقد.</div>
    </div>`;

  return `
  <section class="row between head-row">
    <div>
      <div class="strong">العقود (${m.contracts.length})</div>
      <div class="muted small">مستحق ليك دلوقتي: ${egp(totalDue)}</div>
    </div>
    <button class="primary small" data-act="new-contract">+ عقد</button>
  </section>
  ${cards}
  <div class="foot-note">نسبة كل عقد بتتحدد من مبيعات الشهر اللي اتباع فيه، وبتفضل ثابتة عليه.</div>`;
}

function contractCard(c) {
  const open = ui.open.has(c.id);
  const donePct = c.sessions > 0 ? Math.min(100, (c.done / c.sessions) * 100) : 0;
  const monthsRows = c.months.length ? c.months.map((mm) => `
    <div class="mrow">
      <span class="mname">${monthShort(mm.month)} ${mm.month.slice(0, 4)}</span>
      <span class="mcount">${mm.count} سيشن</span>
      <span class="mamount">${egp(mm.amount)}</span>
      <span class="mbtns">
        <button class="tiny" data-act="sess-del" data-id="${c.id}" data-month="${mm.month}" aria-label="اشيل سيشن">−</button>
        <button class="tiny" data-act="sess-add" data-id="${c.id}" data-month="${mm.month}" aria-label="أضيف سيشن">+</button>
      </span>
    </div>`).join('') : `<div class="empty">مفيش سيشنات لسه.</div>`;

  const delLabel = ui.pendingDelete === c.id ? 'متأكد؟' : 'حذف';

  return `
  <section class="card contract ${c.complete ? 'done' : ''}">
    <div class="row between top">
      <div class="grow">
        <div class="strong name">${esc(c.client)}</div>
        <div class="muted small">${c.sessions} سيشن · ${egp(c.value)} · ${fmtDate(c.saleDate)}</div>
      </div>
      <div class="rate-badge ${c.rate ? 'on' : ''}">${c.rate}%</div>
    </div>

    <div class="bar slim"><i style="width:${donePct}%"></i></div>
    <div class="row between small muted">
      <span>${c.done} من ${c.sessions} سيشن</span>
      <span>${c.complete ? 'خلص العقد ✓' : `فاضل ${c.remaining}`}</span>
    </div>

    <div class="row between small line">
      <span>العمولة الكلية</span><span class="strong">${egp(c.total)}</span>
    </div>
    <div class="row between small">
      <span>على البيع (40%)</span><span>${egp(c.sale)}</span>
    </div>
    <div class="row between small">
      <span>على السيشنات (60%)</span><span>${egp(c.pool)} · ${egp(round2(c.perSession))} للسيشن</span>
    </div>

    ${c.expiry ? `<div class="muted small">ينتهي ${fmtDate(c.expiry)}</div>` : ''}
    ${c.note ? `<div class="note small">${esc(c.note)}</div>` : ''}

    <div class="row gap">
      ${c.remaining > 0 ? `<button class="primary small" data-act="sess-today" data-id="${c.id}">✓ سيشن النهاردة</button>` : ''}
      <button class="ghost small" data-act="toggle-details" data-id="${c.id}">${open ? 'اقفل التفاصيل' : 'التفاصيل'}</button>
    </div>

    ${open ? `
      <div class="details">
        <div class="strong small">الشهر بشهر</div>
        ${monthsRows}
        <div class="row gap">
          <button class="ghost small" data-act="back-entry" data-id="${c.id}">+ سيشنات قديمة</button>
          <button class="ghost small" data-act="edit-contract" data-id="${c.id}">تعديل</button>
          <button class="ghost small danger" data-act="del-contract" data-id="${c.id}">${delLabel}</button>
        </div>
      </div>` : ''}
  </section>`;
}

/* ---------- تبويب القبض ---------- */
function viewPayouts(m) {
  const groups = Object.keys(m.payoutGroups);
  const withDue = groups.filter((g) => m.payoutGroups[g].some((p) => !p.received)).sort();
  const done = groups.filter((g) => m.payoutGroups[g].every((p) => p.received)).sort().reverse();
  const ordered = [...withDue, ...done];

  const body = ordered.length ? ordered.map((g) => {
    const lines = m.payoutGroups[g];
    const rows = collapsePayoutsByClient(lines);
    const sum = round2(rows.reduce((s, r) => s + r.amount, 0));
    const left = round2(rows.reduce((s, r) => s + r.due, 0));
    return `
    <section class="card payout-group">
      <div class="row between">
        <div class="strong">القبض في ${fmtDate(lines[0].paidOn)}</div>
        <div class="small muted phead">${left > 0 ? `فاضل ${egp(left)}` : 'اتقبض ✓'}</div>
      </div>
      ${rows.map((r) => `
        <div class="payout-line ${r.received ? 'received' : ''}">
          <div class="row between">
            <button class="check ${r.received ? 'on' : ''}" data-act="toggle-received" data-keys="${esc(r.keys.join('|'))}" aria-label="استلمت">${r.received ? '✓' : ''}</button>
            <div class="grow strong">${esc(r.client)}</div>
            <div class="strong pamount">${egp(r.amount)}</div>
          </div>
          <div class="muted small pdetail">${splitText(r)}</div>
        </div>`).join('')}
      <div class="row between small muted"><span>إجمالي المجموعة</span><span>${egp(sum)}</span></div>
    </section>`;
  }).join('') : `<div class="card empty-card">
      <div class="strong">مفيش قبض لسه</div>
      <div class="muted small">أول ما تسجّل عقد وتعلّم سيشنات، هنا هيظهرلك كل مبلغ وامتى بيتقبض.</div>
    </div>`;

  return `
  <section class="grid2">
    <div class="mini accent">
      <div class="mini-label">مستحق ليك</div>
      <div class="mini-value">${egp(m.due)}</div>
    </div>
    <div class="mini">
      <div class="mini-label">اتقبض خلاص</div>
      <div class="mini-value">${egp(m.got)}</div>
    </div>
  </section>
  <div class="muted small pad">علّم على «✓» أول ما تستلم المبلغ.</div>
  ${body}
  <div class="foot-note">كل عمولة شهر (البيع والسيشنات) بتتقبض يوم ${data.settings.payDay} من الشهر اللي بعده، والتاريخ زي ما هو لو وقع في ويك إند أو إجازة.</div>`;
}

/* ---------- تبويب المحاكي ---------- */
function viewSim() {
  const s = data.sim;
  const res = simulate({ expectedSales: s.expectedSales, target: s.target, ladder: data.settings.ladder, rows: s.rows });
  const nt = nextTier(s.expectedSales, s.target, data.settings.ladder);

  const rows = s.rows.map((r, i) => `
    <div class="sim-row">
      <div class="row gap">
        <label class="field grow">
          <span>قيمة العقد</span>
          <input type="number" inputmode="decimal" step="any" min="0" value="${r.value || ''}" data-sim="value" data-i="${i}" placeholder="7456">
        </label>
        <label class="field">
          <span>سيشنات العقد</span>
          <input type="number" inputmode="numeric" min="0" value="${r.sessions || ''}" data-sim="sessions" data-i="${i}" placeholder="36">
        </label>
        <label class="field">
          <span>اتعمل منها</span>
          <input type="number" inputmode="numeric" min="0" value="${r.done || ''}" data-sim="done" data-i="${i}" placeholder="0">
        </label>
      </div>
      <div class="row between small">
        <span class="muted">سعر السيشن ${egp(round2(res.lines[i] ? res.lines[i].perSession : 0))}</span>
        <button class="linkbtn danger" data-act="sim-del" data-i="${i}">احذف</button>
      </div>
    </div>`).join('');

  return `
  <section class="card">
    <div class="strong">لو بعت كذا الشهر ده</div>
    <div class="muted small">اكتب المبيعات المتوقعة والتارجت، وشوف هتقبض كام.</div>
    <div class="row gap">
      <label class="field grow">
        <span>المبيعات المتوقعة</span>
        <input type="number" inputmode="decimal" step="any" min="0" value="${s.expectedSales || ''}" data-sim="expectedSales" placeholder="22500">
      </label>
      <label class="field grow">
        <span>التارجت</span>
        <input type="number" inputmode="decimal" step="any" min="0" value="${s.target || ''}" data-sim="target" placeholder="22500">
      </label>
    </div>
    <div class="sim-rate">النسبة: <strong>${res.rate}%</strong>${nt ? ` · ناقصك ${egp(nt.salesNeeded)} لـ ${pctText(nt.at)} (${nt.rate}%)` : ''}</div>
  </section>

  <section class="card">
    <div class="row between">
      <div class="strong">عقود</div>
      <button class="ghost small" data-act="sim-add">+ ضيف عقد</button>
    </div>
    ${rows || '<div class="empty">ضيف عقد وشوف عمولته.</div>'}
  </section>

  <section class="card total-card" id="sim-results">
    ${simResults(res)}
  </section>
  <div class="foot-note">المحاكي للتجريب بس، مش بيسجّل حاجة في عقودك.</div>`;
}

function simResults(res) {
  if (!res.lines.length) {
    return `<div class="row between"><span class="strong">الإجمالي المتوقع</span><span class="big">${egp(0)}</span></div>`;
  }
  return `
    ${res.lines.map((l, i) => `
      <div class="row between small line">
        <span>عقد ${i + 1} · ${egp(l.value)}</span>
        <span>بيع ${egp(l.sale)} + سيشنات ${egp(l.sessionCommission)} = <strong>${egp(l.sum)}</strong></span>
      </div>`).join('')}
    <div class="row between">
      <span class="strong">الإجمالي المتوقع</span>
      <span class="big">${egp(res.totals.sum)}</span>
    </div>
    <div class="muted small">عمولة بيع ${egp(res.totals.sale)} + عمولة سيشنات ${egp(res.totals.session)}</div>`;
}

/* ---------- الشرائح (sheets) ---------- */
function renderSheet(html) {
  if (html == null) { sheetRoot.innerHTML = ''; document.body.classList.remove('locked'); return; }
  sheetRoot.innerHTML = `<div class="sheet-bg"><div class="sheet" role="dialog" aria-modal="true">${html}</div></div>`;
  document.body.classList.add('locked');
}
function closeSheet() { renderSheet(null); }

function contractSheet(id) {
  const c = id ? data.contracts.find((x) => x.id === id) : null;
  const today = todayISO();
  const saleDate = c ? c.saleDate : today;
  const sessions = c ? c.sessions : 36;
  const value = c ? c.value : data.settings.prices['36'];
  const expiry = c ? c.expiry : addDaysISO(saleDate, sessions * 7);
  const chips = [16, 24, 36].map((n) => `<button type="button" class="chip ${!c && n === 36 ? 'on' : ''}" data-act="pick-pkg" data-pkg="${n}">${n} سيشن · ${money(data.settings.prices[String(n)])}</button>`).join('');

  renderSheet(`
    <div class="sheet-head">
      <h2>${c ? 'تعديل عقد' : 'عقد جديد'}</h2>
      <button class="icon-btn" data-act="close-sheet" aria-label="اقفل">✕</button>
    </div>
    <form id="contract-form" class="sheet-body" data-id="${c ? c.id : ''}">
      <label class="field">
        <span>اسم العميل</span>
        <input name="client" required value="${c ? esc(c.client) : ''}" placeholder="مثال: أحمد" autocomplete="off">
      </label>

      <div class="field">
        <span>الباكدج</span>
        <div class="chips">${chips}<button type="button" class="chip" data-act="pick-pkg" data-pkg="0">مخصص</button></div>
      </div>

      <div class="row gap">
        <label class="field grow">
          <span>قيمة العقد (قبل الضريبة)</span>
          <input name="value" type="number" inputmode="decimal" step="any" min="0" required value="${value}" id="f-value">
        </label>
        <label class="field">
          <span>عدد السيشنات</span>
          <input name="sessions" type="number" inputmode="numeric" min="1" required value="${sessions}" id="f-sessions">
        </label>
      </div>

      <div class="row gap">
        <label class="field grow">
          <span>تاريخ البيع</span>
          <input name="saleDate" type="date" required value="${saleDate}" id="f-date">
        </label>
        <label class="field grow">
          <span>تاريخ الانتهاء</span>
          <input name="expiry" type="date" value="${expiry}" id="f-expiry">
        </label>
      </div>

      <div class="field">
        <span>سيشنات خلصت قبل كده (اختياري)</span>
        <div class="row gap">
          <input name="back" type="number" inputmode="numeric" min="0" placeholder="0" class="grow">
          <input name="backMonth" type="month" value="${monthKey(today)}" class="grow">
        </div>
        <div class="muted small">مثال: 8 سيشنات اتعملت في نوفمبر.</div>
      </div>

      <label class="field">
        <span>ملاحظة (اختياري)</span>
        <input name="note" value="${c ? esc(c.note) : ''}" placeholder="أي حاجة تحب تفتكرها">
      </label>

      <button class="primary wide" type="submit">${c ? 'احفظ التعديل' : 'سجّل العقد'}</button>
    </form>`);

  const form = document.getElementById('contract-form');
  const fValue = document.getElementById('f-value');
  const fSess = document.getElementById('f-sessions');
  const fDate = document.getElementById('f-date');
  const fExp = document.getElementById('f-expiry');
  let expTouched = !!c && !!c.expiry;

  const syncExpiry = () => {
    if (expTouched) return;
    const d = fDate.value || today;
    const n = Math.max(1, parseInt(fSess.value, 10) || 1);
    fExp.value = addDaysISO(d, n * 7);
  };
  fDate.addEventListener('change', syncExpiry);
  fSess.addEventListener('input', syncExpiry);
  fExp.addEventListener('change', () => { expTouched = true; });

  form.querySelectorAll('[data-act="pick-pkg"]').forEach((b) => {
    b.addEventListener('click', () => {
      const p = b.dataset.pkg;
      form.querySelectorAll('.chip').forEach((x) => x.classList.toggle('on', x === b));
      if (p !== '0') {
        fSess.value = p;
        fValue.value = data.settings.prices[p] || '';
        expTouched = false;
        syncExpiry();
      } else {
        fSess.focus();
      }
    });
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    const client = String(fd.get('client') || '').trim();
    const valueN = round2(Number(fd.get('value')));
    const sessN = Math.round(Number(fd.get('sessions')));
    if (!client) return toast('اكتب اسم العميل');
    if (!(valueN > 0)) return toast('اكتب قيمة العقد');
    if (!(sessN > 0)) return toast('عدد السيشنات لازم يكون أكبر من صفر');

    const back = Math.max(0, Math.round(Number(fd.get('back')) || 0));
    const backMonth = String(fd.get('backMonth') || monthKey(today));

    if (c) {
      c.client = client; c.value = valueN; c.sessions = sessN;
      c.saleDate = String(fd.get('saleDate')); c.expiry = String(fd.get('expiry'));
      c.note = String(fd.get('note') || '');
      if (back > 0) c.sessionDates.push(...backDates(backMonth, back));
      c.sessionDates.sort();
    } else {
      const dates = back > 0 ? backDates(backMonth, back) : [];
      data.contracts.push({
        id: uid(), client, value: valueN, sessions: sessN,
        saleDate: String(fd.get('saleDate')), expiry: String(fd.get('expiry')),
        note: String(fd.get('note') || ''), sessionDates: dates,
        createdAt: new Date().toISOString(),
      });
    }
    save(); closeSheet(); render();
    toast(c ? 'اتحفظ التعديل' : 'اتسجل العقد');
  });
}

function backDates(month, n) {
  const dim = daysInMonth(month);
  const out = [];
  for (let i = 0; i < n; i++) {
    const day = Math.min(dim, 1 + Math.floor((i * dim) / Math.max(1, n)));
    out.push(`${month}-${String(day).padStart(2, '0')}`);
  }
  return out;
}

function backEntrySheet(id) {
  const c = data.contracts.find((x) => x.id === id);
  if (!c) return;
  const prev = monthAdd(monthKey(todayISO()), -1);
  renderSheet(`
    <div class="sheet-head">
      <h2>سيشنات قديمة</h2>
      <button class="icon-btn" data-act="close-sheet" aria-label="اقفل">✕</button>
    </div>
    <form id="back-form" class="sheet-body">
      <div class="muted small">${esc(c.client)} · ${c.done} من ${c.sessions} سيشن مسجلة.</div>
      <div class="row gap">
        <label class="field grow">
          <span>الشهر</span>
          <input name="month" type="month" value="${prev}" required>
        </label>
        <label class="field">
          <span>عدد السيشنات</span>
          <input name="count" type="number" inputmode="numeric" min="1" value="1" required>
        </label>
      </div>
      <button class="primary wide" type="submit">ضيف</button>
    </form>`);
  document.getElementById('back-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const month = String(fd.get('month'));
    const count = Math.max(1, Math.round(Number(fd.get('count')) || 1));
    if (c.sessionDates.length + count > c.sessions) return toast('ده أكبر من عدد سيشنات العقد');
    c.sessionDates.push(...backDates(month, count));
    c.sessionDates.sort();
    save(); closeSheet(); render();
    toast(`اتضاف ${count} سيشن`);
  });
}

function settingsSheet() {
  const st = data.settings;
  const ladder = st.ladder.map((t, i) => `
    <div class="row gap small">
      <label class="field grow">
        <span>عند ${pctText(t.at)} من التارجت</span>
        <input type="number" inputmode="decimal" step="any" min="0" value="${t.at}" data-ladder="at" data-i="${i}">
      </label>
      <label class="field">
        <span>النسبة %</span>
        <input type="number" inputmode="decimal" step="any" min="0" value="${t.rate}" data-ladder="rate" data-i="${i}">
      </label>
    </div>`).join('');

  renderSheet(`
    <div class="sheet-head">
      <h2>الإعدادات</h2>
      <button class="icon-btn" data-act="close-sheet" aria-label="اقفل">✕</button>
    </div>
    <div class="sheet-body">
      <label class="field">
        <span>التارجت الشهري</span>
        <input type="number" inputmode="decimal" step="any" min="0" value="${st.target}" data-set="target">
      </label>

      <label class="field">
        <span>يوم القبض في الشهر اللي بعده</span>
        <input type="number" inputmode="numeric" min="1" max="31" step="1" value="${st.payDay}" data-set="payDay">
      </label>
      <div class="muted small">عمولة الشهر كله بتتقبض يوم ${st.payDay} من الشهر اللي بعده. لو اليوم وقع في ويك إند أو إجازة، التاريخ بيفضل زي ما هو.</div>

      <div class="field">
        <span>أسعار الباكدجات (قبل الضريبة)</span>
        <div class="row gap">
          ${[16, 24, 36].map((n) => `
            <label class="field grow">
              <span>${n} سيشن</span>
              <input type="number" inputmode="decimal" step="any" min="0" value="${st.prices[String(n)]}" data-price="${n}">
            </label>`).join('')}
        </div>
      </div>

      <div class="field">
        <span>سلم النسب</span>
        ${ladder}
        <button class="linkbtn small" data-act="reset-ladder">رجّع السلم الافتراضي</button>
      </div>

      <div class="field">
        <span>نسخة احتياطية</span>
        <div class="row gap wrap">
          <button class="ghost small" data-act="export-file">نزّل نسخة (ملف)</button>
          <button class="ghost small" data-act="export-code">اعرض الكود</button>
          <button class="ghost small" data-act="import">استيراد</button>
        </div>
        <div class="muted small">احتفظ بالنسخة عشان ترجّع أرقامك لو غيّرت الموبايل.</div>
      </div>

      <div class="field">
        <span>خطر</span>
        <button class="ghost small danger" data-act="reset-all">${ui.pendingReset ? 'متأكد؟ امسح كل حاجة' : 'امسح كل البيانات'}</button>
      </div>

      <div class="muted small">كل حاجة محفوظة على جهازك انت، مفيش سيرفر ولا حساب.</div>
    </div>`);

  const bind = (sel, fn) => sheetRoot.querySelectorAll(sel).forEach((el) => el.addEventListener('input', fn));
  bind('[data-set="target"]', (e) => {
    const v = Number(e.target.value);
    if (v > 0) { data.settings.target = round2(v); save(); }
  });
  bind('[data-set="payDay"]', (e) => {
    const v = Number(e.target.value);
    if (!isFinite(v) || v < 1 || v > 31) return;
    data.settings.payDay = Math.round(v);
    save(); render();
  });
  bind('[data-price]', (e) => {
    const v = Number(e.target.value);
    if (v > 0) { data.settings.prices[e.target.dataset.price] = round2(v); save(); }
  });
  bind('[data-ladder]', (e) => {
    const i = Number(e.target.dataset.i);
    const v = Number(e.target.value);
    if (!isFinite(v) || v < 0) return;
    if (e.target.dataset.ladder === 'at') data.settings.ladder[i].at = v;
    else data.settings.ladder[i].rate = v;
    data.settings.ladder.sort((a, b) => a.at - b.at);
    save();
  });
}

function exportData() {
  return JSON.stringify({ app: 'commission', v: 1, exportedAt: new Date().toISOString(), data }, null, 2);
}

function importSheet() {
  renderSheet(`
    <div class="sheet-head">
      <h2>استيراد نسخة</h2>
      <button class="icon-btn" data-act="close-sheet" aria-label="اقفل">✕</button>
    </div>
    <div class="sheet-body">
      <div class="row gap wrap">
        <button class="ghost small" data-act="pick-file">اختار ملف</button>
      </div>
      <input type="file" id="file-input" accept="application/json,.json" class="hidden">
      <label class="field">
        <span>أو الصق الكود هنا</span>
        <textarea id="import-text" rows="6" placeholder='{"app":"commission",...}'></textarea>
      </label>
      <div class="row gap">
        <button class="primary grow" data-act="do-import" data-mode="replace">استبدال</button>
        <button class="ghost grow" data-act="do-import" data-mode="merge">دمج</button>
      </div>
      <div class="muted small">«استبدال» بيمسح اللي عندك ويحط اللي في النسخة. «دمج» بيضيف العقود الناقصة ويسيب اللي عندك.</div>
    </div>`);
}

function doImport(text, mode) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (e) {
    return toast('الكود مش مقروء');
  }
  const incoming = normalizeData(parsed && parsed.data ? parsed.data : parsed);
  if (!incoming.contracts.length && !parsed) return toast('النسخة فاضية');

  if (mode === 'replace') {
    data = incoming;
  } else {
    const ids = new Set(data.contracts.map((c) => c.id));
    for (const c of incoming.contracts) if (!ids.has(c.id)) data.contracts.push(c);
    Object.assign(data.received, incoming.received);
    data.contracts.sort((a, b) => (a.saleDate < b.saleDate ? -1 : 1));
  }
  save(); closeSheet(); render();
  toast(mode === 'replace' ? 'اتستبدلت البيانات' : 'اتضافت العقود');
}

/* ---------- الأحداث ---------- */
function render() {
  const model = buildModel(data);
  nav.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.tab === ui.tab));
  if (ui.tab === 'month') app.innerHTML = viewMonth(model);
  else if (ui.tab === 'contracts') app.innerHTML = viewContracts(model);
  else if (ui.tab === 'payouts') app.innerHTML = viewPayouts(model);
  else app.innerHTML = viewSim();
}

/* القفل بالضغط على الخلفية (بره الشريحة) بس — مش أي لمسة جوه الفورم */
document.addEventListener('click', (e) => {
  const el = e.target;
  if (el && el.classList && el.classList.contains('sheet-bg')) closeSheet();
});

document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-act]');
  if (!t) return;
  const act = t.dataset.act;

  if (act === 'tab') { ui.tab = t.dataset.tab; ui.pendingDelete = null; window.scrollTo(0, 0); render(); return; }
  if (act === 'month-prev') { ui.month = monthAdd(ui.month, -1); render(); return; }
  if (act === 'month-next') { ui.month = monthAdd(ui.month, 1); render(); return; }
  if (act === 'month-now') { ui.month = monthKey(todayISO()); render(); return; }

  if (act === 'new-contract') { contractSheet(null); return; }
  if (act === 'edit-contract') { contractSheet(t.dataset.id); return; }
  if (act === 'back-entry') { backEntrySheet(t.dataset.id); return; }
  if (act === 'close-sheet') { closeSheet(); return; }

  if (act === 'toggle-details') {
    const id = t.dataset.id;
    if (ui.open.has(id)) ui.open.delete(id); else ui.open.add(id);
    render(); return;
  }

  if (act === 'sess-today') {
    const c = data.contracts.find((x) => x.id === t.dataset.id);
    if (!c) return;
    if (c.sessionDates.length >= c.sessions) return toast('العقد كامل خلاص');
    c.sessionDates.push(todayISO());
    c.sessionDates.sort();
    save(); render(); toast('اتسجل سيشن النهاردة');
    return;
  }

  if (act === 'sess-add' || act === 'sess-del') {
    const c = data.contracts.find((x) => x.id === t.dataset.id);
    if (!c) return;
    const month = t.dataset.month;
    if (act === 'sess-add') {
      if (c.sessionDates.length >= c.sessions) return toast('العقد كامل خلاص');
      const dim = daysInMonth(month);
      const cur = monthKey(todayISO());
      const day = month === cur ? Number(todayISO().slice(8, 10)) : dim;
      c.sessionDates.push(`${month}-${String(day).padStart(2, '0')}`);
    } else {
      const idx = c.sessionDates.map((d) => monthKey(d)).lastIndexOf(month);
      if (idx >= 0) c.sessionDates.splice(idx, 1);
    }
    c.sessionDates.sort();
    save(); render(); return;
  }

  if (act === 'del-contract') {
    const id = t.dataset.id;
    if (ui.pendingDelete !== id) { ui.pendingDelete = id; render(); return; }
    data.contracts = data.contracts.filter((c) => c.id !== id);
    for (const k of Object.keys(data.received)) if (k.includes(id)) delete data.received[k];
    ui.pendingDelete = null;
    save(); render(); toast('اتحذف العقد');
    return;
  }

  if (act === 'toggle-received') {
    const keys = t.dataset.keys ? t.dataset.keys.split('|').filter(Boolean) : [t.dataset.key].filter(Boolean);
    if (!keys.length) return;
    const allOn = keys.every((k) => data.received[k]);
    for (const k of keys) {
      if (allOn) delete data.received[k]; else data.received[k] = true;
    }
    save(); render(); return;
  }

  if (act === 'sim-add') {
    data.sim.rows.push({ value: data.settings.prices['36'], sessions: 36, done: 0 });
    save(); render(); return;
  }
  if (act === 'sim-del') {
    data.sim.rows.splice(Number(t.dataset.i), 1);
    save(); render(); return;
  }

  if (act === 'open-settings') { settingsSheet(); return; }
  if (act === 'reset-ladder') {
    data.settings.ladder = DEFAULT_LADDER.map((x) => ({ ...x }));
    save(); settingsSheet(); toast('رجع السلم الافتراضي');
    return;
  }
  if (act === 'export-file') {
    const blob = new Blob([exportData()], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `commission-backup-${todayISO()}.json`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    toast('اتنزل الملف');
    return;
  }
  if (act === 'export-code') {
    const code = exportData();
    renderSheet(`
      <div class="sheet-head"><h2>كود النسخة</h2><button class="icon-btn" data-act="close-sheet">✕</button></div>
      <div class="sheet-body">
        <div class="muted small">انسخ الكود واحتفظ بيه. تقدر ترجّعه من «استيراد».</div>
        <textarea id="export-text" rows="10" readonly>${esc(code)}</textarea>
        <button class="primary wide" data-act="copy-code">انسخ</button>
      </div>`);
    return;
  }
  if (act === 'copy-code') {
    const ta = document.getElementById('export-text');
    ta.select();
    try { document.execCommand('copy'); toast('اتنسخ'); } catch (err) { toast('اختار الكود وانسخه بإيدك'); }
    return;
  }
  if (act === 'import') { importSheet(); return; }
  if (act === 'pick-file') { document.getElementById('file-input').click(); return; }
  if (act === 'do-import') {
    const ta = document.getElementById('import-text');
    doImport(ta ? ta.value : '', t.dataset.mode);
    return;
  }
  if (act === 'reset-all') {
    if (!ui.pendingReset) { ui.pendingReset = true; settingsSheet(); return; }
    data = emptyData();
    ui.pendingReset = false;
    save(); closeSheet(); render(); toast('اتمسحت البيانات');
    return;
  }
  if (act === 'install') {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      deferredPrompt.userChoice.finally(() => { deferredPrompt = null; render(); });
    }
    return;
  }
});

document.addEventListener('change', (e) => {
  if (e.target && e.target.id === 'file-input') {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => doImport(String(reader.result || ''), 'replace');
    reader.readAsText(f);
  }
});

document.addEventListener('input', (e) => {
  const el = e.target;
  if (!el || !el.dataset || !el.dataset.sim) return;
  const field = el.dataset.sim;
  const v = Number(el.value) || 0;
  if (field === 'expectedSales') data.sim.expectedSales = v;
  else if (field === 'target') data.sim.target = v > 0 ? v : 0;
  else {
    const i = Number(el.dataset.i);
    if (!data.sim.rows[i]) return;
    data.sim.rows[i][field] = Math.max(0, Math.round(v) || (field === 'value' ? v : 0));
    if (field === 'value') data.sim.rows[i].value = Math.max(0, v);
  }
  save();
  const res = simulate({ expectedSales: data.sim.expectedSales, target: data.sim.target, ladder: data.settings.ladder, rows: data.sim.rows });
  const box = document.getElementById('sim-results');
  if (box) box.innerHTML = simResults(res);
  const rateEl = document.querySelector('.sim-rate');
  if (rateEl) {
    const nt = nextTier(data.sim.expectedSales, data.sim.target, data.settings.ladder);
    rateEl.innerHTML = `النسبة: <strong>${res.rate}%</strong>${nt ? ` · ناقصك ${egp(nt.salesNeeded)} لـ ${pctText(nt.at)} (${nt.rate}%)` : ''}`;
  }
});

/* ---------- التثبيت ---------- */
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPrompt = e;
  window.__installable = true;
  if (ui.tab === 'month') render();
});
window.addEventListener('appinstalled', () => { deferredPrompt = null; window.__installable = true; });

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

render();
window.__app = { get data() { return data; }, save, render };
