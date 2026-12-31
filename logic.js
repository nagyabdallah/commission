// منطق الحسابات — دوال خالصة بدون أي اعتماد على الصفحة، عشان تتختبر لوحدها.

export const AR_MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
  'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

// سلم النسب: عند 80% من التارجت → 25%، 100% → 35%، +20% → 40%، +50% → 45%، الضعف → 50%
export const DEFAULT_LADDER = [
  { at: 0.8, rate: 25 },
  { at: 1.0, rate: 35 },
  { at: 1.2, rate: 40 },
  { at: 1.5, rate: 45 },
  { at: 2.0, rate: 50 },
];

export const DEFAULT_TARGET = 22500;
export const DEFAULT_PRICES = { '16': 4386, '24': 5877, '36': 7456 };
export const SALE_SHARE = 0.4;   // 40% مع البيع
export const SESSIONS_SHARE = 0.6; // 60% على السيشنات
export const DEFAULT_PAY_DAY = 25; // كل عمولة الشهر بتتقبض يوم 25 من الشهر اللي بعده (قابل للتغيير من الإعدادات)

export function defaultSettings() {
  return {
    target: DEFAULT_TARGET,
    prices: { ...DEFAULT_PRICES },
    ladder: DEFAULT_LADDER.map((t) => ({ ...t })),
    payDay: DEFAULT_PAY_DAY,
  };
}

export function round2(n) {
  const x = Number(n);
  if (!isFinite(x)) return 0;
  return Math.round((x + Number.EPSILON) * 100) / 100;
}

// النسبة المستحقة على شهر مبيعاته كذا
export function rateFor(sales, target, ladder = DEFAULT_LADDER) {
  const t = Number(target);
  if (!isFinite(t) || t <= 0) return 0;
  const p = Number(sales || 0) / t;
  let rate = 0;
  for (const tier of ladder) {
    if (p >= Number(tier.at) - 1e-9) rate = Number(tier.rate);
  }
  return rate;
}

// أقرب درجة أعلى لسه ماوصلنهاش، وكم فلوس ناقصة
export function nextTier(sales, target, ladder = DEFAULT_LADDER) {
  const t = Number(target);
  if (!isFinite(t) || t <= 0) return null;
  const p = Number(sales || 0) / t;
  const sorted = [...ladder].sort((a, b) => a.at - b.at);
  for (const tier of sorted) {
    if (p < Number(tier.at) - 1e-9) {
      return {
        at: Number(tier.at),
        rate: Number(tier.rate),
        salesNeeded: round2(Number(tier.at) * t - Number(sales || 0)),
      };
    }
  }
  return null;
}

export function monthKey(d) { return String(d || '').slice(0, 7); }

export function monthAdd(key, n) {
  const [y, m] = String(key).split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m - 1) + n, 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function monthLabel(key) {
  const [y, m] = String(key).split('-').map(Number);
  if (!y || !m) return String(key);
  return `${AR_MONTHS[m - 1]} ${y}`;
}

export function monthShort(key) {
  const [, m] = String(key).split('-').map(Number);
  return AR_MONTHS[m - 1] || String(key);
}

// يوم القبض ثابت زي ما هو: لو وقع في ويك إند أو إجازة بنعرضه زي ما هو، من غير ترحيل.
export function normalizePayDay(v) {
  const n = Math.round(Number(v));
  if (!isFinite(n)) return DEFAULT_PAY_DAY;
  return Math.min(31, Math.max(1, n));
}

// تاريخ قبض عمولة شهر معيّن: يوم القبض من الشهر اللي بعده
export function payoutDateFor(monthK, payDay = DEFAULT_PAY_DAY) {
  const next = monthAdd(monthK, 1);
  const day = Math.min(normalizePayDay(payDay), daysInMonth(next));
  return `${next}-${String(day).padStart(2, '0')}`;
}

export function todayISO(now = new Date()) {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export function addDaysISO(iso, days) {
  const [y, m, d] = String(iso).split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + Number(days || 0));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

export function fmtDate(iso) {
  if (!iso) return '';
  const [y, m, d] = String(iso).split('-').map(Number);
  if (!y || !m || !d) return String(iso);
  return `${d} ${AR_MONTHS[m - 1]} ${y}`;
}

export function daysInMonth(key) {
  const [y, m] = String(key).split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

// بيانات نظيفة: أي حقل ناقص ياخد الافتراضي
export function normalizeData(raw) {
  const d = raw && typeof raw === 'object' ? raw : {};
  const s = d.settings && typeof d.settings === 'object' ? d.settings : {};
  const prices = {};
  for (const k of ['16', '24', '36']) {
    const v = Number(s.prices && s.prices[k]);
    prices[k] = isFinite(v) && v > 0 ? v : DEFAULT_PRICES[k];
  }
  let ladder = Array.isArray(s.ladder) && s.ladder.length ? s.ladder : DEFAULT_LADDER;
  ladder = ladder
    .map((t) => ({ at: Number(t.at), rate: Number(t.rate) }))
    .filter((t) => isFinite(t.at) && t.at > 0 && isFinite(t.rate) && t.rate >= 0)
    .sort((a, b) => a.at - b.at);
  if (!ladder.length) ladder = DEFAULT_LADDER.map((t) => ({ ...t }));

  const contracts = (Array.isArray(d.contracts) ? d.contracts : [])
    .filter((c) => c && typeof c === 'object')
    .map((c, i) => ({
      id: String(c.id || `c${Date.now()}${i}`),
      client: String(c.client || '').trim() || 'بدون اسم',
      sessions: Math.max(0, Math.round(Number(c.sessions) || 0)),
      value: Math.max(0, round2(Number(c.value) || 0)),
      saleDate: /^\d{4}-\d{2}-\d{2}$/.test(String(c.saleDate)) ? String(c.saleDate) : todayISO(),
      expiry: /^\d{4}-\d{2}-\d{2}$/.test(String(c.expiry)) ? String(c.expiry) : '',
      note: String(c.note || ''),
      sessionDates: (Array.isArray(c.sessionDates) ? c.sessionDates : [])
        .filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(String(x)))
        .sort(),
      // علم عمولة البيع: true/false لو المستخدم حدده بنفسه، وundefined معناها «حسب القاعدة» (شهر فات = مقبوضة)
      saleReceived: c.saleReceived === true ? true : (c.saleReceived === false ? false : undefined),
      createdAt: c.createdAt || new Date().toISOString(),
    }));

  const received = {};
  if (d.received && typeof d.received === 'object') {
    for (const [k, v] of Object.entries(d.received)) if (v) received[String(k)] = true;
  }

  const sim = d.sim && typeof d.sim === 'object' ? d.sim : {};
  const simRows = (Array.isArray(sim.rows) ? sim.rows : []).map((r) => ({
    sessions: Math.max(0, Math.round(Number(r.sessions) || 0)),
    value: Math.max(0, round2(Number(r.value) || 0)),
    done: Math.max(0, Math.round(Number(r.done) || 0)),
  }));

  return {
    v: 1,
    monthFigures: normalizeFigures(d.monthFigures),
    settings: {
      target: Number(s.target) > 0 ? round2(Number(s.target)) : DEFAULT_TARGET,
      prices,
      ladder,
      payDay: normalizePayDay(s.payDay),
    },
    contracts,
    received,
    sim: {
      expectedSales: Number(sim.expectedSales) || 0,
      target: Number(sim.target) > 0 ? round2(Number(sim.target)) : (Number(s.target) > 0 ? round2(Number(s.target)) : DEFAULT_TARGET),
      rows: simRows,
    },
  };
}

export function emptyData() { return normalizeData({}); }

// أرقام الشهور اللي المستخدم بيحددها بنفسه: يا إما إجمالي مبيعات الشهر، يا إما النسبة على طول.
// key: 'YYYY-MM' → { mode: 'sales' | 'rate', value: number }
export function normalizeFigures(raw) {
  const out = {};
  if (raw && typeof raw === 'object') {
    for (const [k, v] of Object.entries(raw)) {
      const key = String(k);
      if (!/^\d{4}-\d{2}$/.test(key)) continue;
      if (!v || typeof v !== 'object') continue;
      const value = Number(v.value);
      if (!isFinite(value) || value < 0) continue;
      out[key] = { mode: v.mode === 'rate' ? 'rate' : 'sales', value: round2(value) };
    }
  }
  return out;
}

// نسبة شهر معيّن من فين جت: من عقود التطبيق، أو من رقم إجمالي كتبه المستخدم، أو نسبة حددها هو.
export function monthRateFor(data, month) {
  const d = data && typeof data === 'object' ? data : {};
  const st = d.settings && typeof d.settings === 'object' ? d.settings : {};
  const target = Number(st.target) > 0 ? Number(st.target) : DEFAULT_TARGET;
  const ladder = Array.isArray(st.ladder) && st.ladder.length ? st.ladder : DEFAULT_LADDER;
  const contracts = Array.isArray(d.contracts) ? d.contracts : [];
  const appSales = round2(contracts
    .filter((c) => c && monthKey(c.saleDate) === month)
    .reduce((s, c) => s + Number(c.value || 0), 0));
  const fig = d.monthFigures && typeof d.monthFigures === 'object' ? d.monthFigures[month] : null;
  if (fig && fig.mode === 'rate') {
    return { rate: round2(Number(fig.value) || 0), source: 'rate', value: round2(Number(fig.value) || 0), appSales, basis: appSales };
  }
  if (fig && fig.mode === 'sales') {
    const total = round2(Number(fig.value) || 0);
    return { rate: rateFor(total, target, ladder), source: 'sales', value: total, appSales, basis: total };
  }
  return { rate: rateFor(appSales, target, ladder), source: 'app', value: appSales, appSales, basis: appSales };
}

// مجموع مبيعات كل شهر (قيمة العقود اللي اتباعت فيه)
export function salesByMonth(contracts) {
  const out = {};
  for (const c of contracts) {
    const k = monthKey(c.saleDate);
    if (!k) continue;
    out[k] = round2((out[k] || 0) + Number(c.value || 0));
  }
  return out;
}

// عمولة البيع لعقد اتباع في شهر فات: المستخدم قبضها خلاص مع قبض الشهر اللي بعده،
// فمش بنحسبها مستحقة تاني. لو هو قال إنها لسه ماوصلتش (saleReceived === false) بنرجعها مستحقة.
export function saleReceivedFor(c, currentMonth = monthKey(todayISO())) {
  if (!c) return false;
  if (c.saleReceived === true || c.saleReceived === false) return c.saleReceived;
  const sm = monthKey(c.saleDate);
  return !!sm && sm < String(currentMonth || '');
}

export function computeContract(c, rate, payDay = DEFAULT_PAY_DAY) {
  const sessions = Number(c.sessions || 0);
  const value = Number(c.value || 0);
  const total = round2(value * Number(rate || 0) / 100);
  const sale = round2(total * SALE_SHARE);
  const pool = round2(total * SESSIONS_SHARE);
  const perSession = sessions > 0 ? pool / sessions : 0;

  const counts = {};
  for (const d of c.sessionDates || []) {
    const k = monthKey(d);
    counts[k] = (counts[k] || 0) + 1;
  }
  const months = Object.keys(counts).sort().map((k) => ({
    month: k,
    count: counts[k],
    amount: round2(perSession * counts[k]),
    payoutDate: payoutDateFor(k, payDay),
  }));

  const done = (c.sessionDates || []).length;
  const sessionTotal = round2(months.reduce((s, m) => s + m.amount, 0));

  return {
    ...c,
    rate: Number(rate || 0),
    total, sale, pool, perSession, done,
    remaining: Math.max(0, sessions - done),
    months, sessionTotal,
    complete: sessions > 0 && done >= sessions,
  };
}

// الموديل الكامل: عقود محسوبة، ملخص كل شهر، وبنود القبض
export function buildModel(data, now = new Date()) {
  const d = normalizeData(data);
  const currentMonth = monthKey(todayISO(now));
  const sales = salesByMonth(d.contracts);

  // الشهور اللي ليها نسبة: اللي فيها عقود + اللي المستخدم حددلها رقم بنفسه
  const monthInfo = {};
  const monthKeys = new Set([...Object.keys(sales), ...Object.keys(d.monthFigures)]);
  for (const k of monthKeys) monthInfo[k] = monthRateFor(d, k);

  const rateByMonth = {};
  const basisByMonth = {};
  for (const k of monthKeys) {
    rateByMonth[k] = monthInfo[k].rate;
    basisByMonth[k] = monthInfo[k].basis;
  }

  // نسبة كل عقد من شهر البيع: عقد اتباع في نوفمبر بيفضل على نسبة نوفمبر حتى لو السيشنات اتعملت في ديسمبر
  const contracts = d.contracts.map((c) => {
    const saleMonth = monthKey(c.saleDate);
    const mi = monthInfo[saleMonth] || monthRateFor(d, saleMonth);
    const saleReceivedAuto = typeof c.saleReceived !== 'boolean' && !!saleMonth && saleMonth < currentMonth;
    return {
      ...computeContract(c, mi.rate, d.settings.payDay),
      saleMonth,
      saleReceived: saleReceivedFor(c, currentMonth),
      saleReceivedAuto,
      salePaidOn: payoutDateFor(saleMonth, d.settings.payDay),
      rateFrom: { source: mi.source, value: mi.value, appSales: mi.appSales, basis: mi.basis },
    };
  });

  const monthSet = new Set(monthKeys);
  for (const c of contracts) for (const m of c.months) monthSet.add(m.month);

  const months = {};
  for (const k of monthSet) {
    const mi = monthInfo[k] || monthRateFor(d, k);
    months[k] = {
      month: k,
      sales: mi.basis,
      basis: mi.basis,
      appSales: mi.appSales,
      rateSource: mi.source,
      figureValue: mi.value,
      rate: mi.rate,
      saleCommission: 0,
      sessionCommission: 0,
      total: 0,
      saleAllReceived: false,
      sold: [],
      sessions: [],
    };
  }

  for (const c of contracts) {
    const ms = months[c.saleMonth];
    if (ms) {
      ms.saleCommission = round2(ms.saleCommission + c.sale);
      ms.sold.push({
        id: c.id, client: c.client, value: c.value, sessions: c.sessions,
        amount: c.sale, received: c.saleReceived, autoReceived: c.saleReceivedAuto,
      });
    }
    for (const m of c.months) {
      const mm = months[m.month];
      if (!mm) continue;
      mm.sessionCommission = round2(mm.sessionCommission + m.amount);
      mm.sessions.push({
        id: c.id, client: c.client, count: m.count, amount: m.amount,
        payoutDate: m.payoutDate, sessions: c.sessions,
      });
    }
  }
  for (const k of Object.keys(months)) {
    months[k].total = round2(months[k].saleCommission + months[k].sessionCommission);
    months[k].saleAllReceived = months[k].sold.length > 0 && months[k].sold.every((s) => s.received);
  }

  const payouts = [];
  for (const c of contracts) {
    if (c.sale > 0) {
      payouts.push({
        key: `sale:${c.id}`, kind: 'sale', contractId: c.id, client: c.client,
        month: c.saleMonth, amount: c.sale, paidOn: payoutDateFor(c.saleMonth, d.settings.payDay),
        label: 'عمولة البيع (40%)',
        received: c.saleReceived || !!d.received[`sale:${c.id}`],
        saleAutoReceived: c.saleReceivedAuto,
      });
    }
    for (const m of c.months) {
      if (m.amount <= 0) continue;
      const key = `sess:${c.id}:${m.month}`;
      payouts.push({
        key, kind: 'sess', contractId: c.id, client: c.client, month: m.month,
        amount: m.amount, paidOn: m.payoutDate, count: m.count,
        rate: c.rate, saleMonth: c.saleMonth,
        label: `${m.count} سيشن في ${monthShort(m.month)}`, received: !!d.received[key],
      });
    }
  }
  payouts.sort((a, b) => (a.paidOn < b.paidOn ? -1 : a.paidOn > b.paidOn ? 1 : 0));

  // القبض بيتجمع بالشهر اللي الفلوس بتوصل فيه فعلاً (مش شهر البيع/السيشنات)
  const payoutGroups = {};
  for (const p of payouts) {
    const g = monthKey(p.paidOn);
    p.payoutMonth = g;
    (payoutGroups[g] = payoutGroups[g] || []).push(p);
  }

  const due = round2(payouts.filter((p) => !p.received).reduce((s, p) => s + p.amount, 0));
  const got = round2(payouts.filter((p) => p.received).reduce((s, p) => s + p.amount, 0));
  const dueSale = round2(payouts.filter((p) => p.kind === 'sale' && !p.received).reduce((s, p) => s + p.amount, 0));
  const dueSess = round2(payouts.filter((p) => p.kind === 'sess' && !p.received).reduce((s, p) => s + p.amount, 0));

  return {
    data: d,
    settings: d.settings,
    salesByMonth: sales,
    basisByMonth,
    rateByMonth,
    contracts,
    months,
    payouts,
    payoutGroups,
    due,
    got,
    dueSale,
    dueSess,
  };
}

// بنود القبض اللي بتوصل في نفس الشهر بتتجمع لكل عميل في سطر واحد:
// عمولة البيع + عمولة السيشنات مع بعض، والمفاتيح الأصلية بتفضل زي ما هي في التخزين.
export function collapsePayoutsByClient(lines) {
  const order = [];
  const byClient = new Map();
  for (const p of lines || []) {
    const name = String(p.client || '').trim() || 'بدون اسم';
    let row = byClient.get(name);
    if (!row) {
      row = { client: name, keys: [], sale: 0, sess: 0, count: 0, amount: 0, due: 0, month: '', received: true, rates: [], saleReceived: undefined, sessReceived: undefined };
      byClient.set(name, row);
      order.push(name);
    }
    row.keys.push(p.key);
    row.amount = round2(row.amount + Number(p.amount || 0));
    if (p.kind === 'sale') {
      row.sale = round2(row.sale + Number(p.amount || 0));
      row.saleReceived = row.saleReceived === undefined ? !!p.received : (row.saleReceived && !!p.received);
    } else {
      row.sess = round2(row.sess + Number(p.amount || 0));
      row.sessReceived = row.sessReceived === undefined ? !!p.received : (row.sessReceived && !!p.received);
      row.count += Number(p.count || 0);
      if (!row.month) row.month = p.month || '';
      if (p.rate != null && p.saleMonth) row.rates.push({ rate: Number(p.rate), month: p.saleMonth });
    }
    if (!p.received) {
      row.received = false;
      row.due = round2(row.due + Number(p.amount || 0));
    }
  }
  return order.map((k) => {
    const row = byClient.get(k);
    // لو كل سيشنات السطر بنفس نسبة شهر البيع، بنوضح النسبة في السطر
    const uniq = new Set(row.rates.map((r) => `${r.month}|${r.rate}`));
    row.rateText = uniq.size === 1 ? `نسبة ${monthShort(row.rates[0].month)} ${row.rates[0].rate}%` : '';
    delete row.rates;
    return row;
  });
}

// المحاكي: مبيعات متوقعة + عقود، والتارجت مدخل تاني مستقل
export function simulate({ expectedSales, target, ladder = DEFAULT_LADDER, rows = [] }) {
  const rate = rateFor(expectedSales, target, ladder);
  const lines = rows.map((r, i) => {
    const sessions = Math.max(0, Math.round(Number(r.sessions) || 0));
    const value = Math.max(0, Number(r.value) || 0);
    const total = round2(value * rate / 100);
    const sale = round2(total * SALE_SHARE);
    const pool = round2(total * SESSIONS_SHARE);
    const perSession = sessions > 0 ? pool / sessions : 0;
    const done = Math.min(Math.max(0, Math.round(Number(r.done) || 0)), sessions);
    const sessionCommission = round2(perSession * done);
    return { i, sessions, value, done, total, sale, pool, perSession, sessionCommission, sum: round2(sale + sessionCommission) };
  });
  const totals = {
    sale: round2(lines.reduce((s, l) => s + l.sale, 0)),
    session: round2(lines.reduce((s, l) => s + l.sessionCommission, 0)),
    sum: round2(lines.reduce((s, l) => s + l.sum, 0)),
    value: round2(lines.reduce((s, l) => s + l.value, 0)),
  };
  return { rate, lines, totals, next: nextTier(expectedSales, target, ladder) };
}
