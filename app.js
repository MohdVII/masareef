'use strict';
/* Masareef — personal finance PWA. All data lives in this device's IndexedDB. No network calls. */

/* ================= utilities ================= */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sum = (arr, f = x => x.amount) => arr.reduce((s, x) => s + f(x), 0);

const pad = n => String(n).padStart(2, '0');
const toStr = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseD = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const today = () => toStr(new Date());
const addDays = (s, n) => { const d = parseD(s); d.setDate(d.getDate() + n); return toStr(d); };
const daysBetween = (a, b) => Math.round((parseD(b) - parseD(a)) / 86400000);
function addMonths(s, n, anchor) {
  const d = parseD(s);
  const day = anchor || d.getDate();
  const t = new Date(d.getFullYear(), d.getMonth() + n, 1);
  const last = new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate();
  t.setDate(Math.min(day, last));
  return toStr(t);
}
const FREQS = {
  once: { label: 'Does not repeat', perMonth: 0 },
  weekly: { label: 'Every week', perMonth: 52 / 12 },
  biweekly: { label: 'Every 2 weeks', perMonth: 26 / 12 },
  monthly: { label: 'Every month', perMonth: 1 },
  quarterly: { label: 'Every 3 months', perMonth: 1 / 3 },
  yearly: { label: 'Every year', perMonth: 1 / 12 },
};
function nextDate(s, freq, anchor) {
  switch (freq) {
    case 'weekly': return addDays(s, 7);
    case 'biweekly': return addDays(s, 14);
    case 'monthly': return addMonths(s, 1, anchor);
    case 'quarterly': return addMonths(s, 3, anchor);
    case 'yearly': return addMonths(s, 12, anchor);
    default: return null;
  }
}
const monthKey = s => s.slice(0, 7);
const shiftMonth = (m, n) => monthKey(addMonths(m + '-01', n));
const monthLabel = (m, style = 'long') => parseD(m + '-01').toLocaleDateString(undefined, { month: style, year: 'numeric' });
const monthShort = m => parseD(m + '-01').toLocaleDateString(undefined, { month: 'short' });
function fmtDate(s, withRel = true) {
  const t = today();
  if (withRel) {
    const diff = daysBetween(t, s);
    if (diff === 0) return 'Today';
    if (diff === 1) return 'Tomorrow';
    if (diff === -1) return 'Yesterday';
  }
  const d = parseD(s);
  const opts = { weekday: 'short', month: 'short', day: 'numeric' };
  if (d.getFullYear() !== new Date().getFullYear()) opts.year = 'numeric';
  return d.toLocaleDateString(undefined, opts);
}

/* money is stored as integer thousandths of the currency unit (e.g. fils for JOD) */
const UNIT = 1000;
let _nf, _nfCur, _digits = 2;
function fmt(c, { sign = false } = {}) {
  const cur = state.settings.currency || 'JOD';
  if (!_nf || _nfCur !== cur) {
    let base;
    try { base = new Intl.NumberFormat(undefined, { style: 'currency', currency: cur }); }
    catch { base = new Intl.NumberFormat(undefined, { style: 'currency', currency: 'JOD' }); }
    const o = base.resolvedOptions();
    _digits = o.maximumFractionDigits;
    // show at least 2 decimals, up to the currency's own precision (3 for JOD: 12.50 / 1.375)
    _nf = new Intl.NumberFormat(undefined, { style: 'currency', currency: o.currency, minimumFractionDigits: Math.min(2, _digits), maximumFractionDigits: _digits });
    _nfCur = cur;
  }
  const s = _nf.format(Math.abs(c) / UNIT);
  return (c < 0 ? '−' : sign && c > 0 ? '+' : '') + s;
}
function curSymbol() {
  fmt(0);
  const p = _nf.formatToParts(0).find(x => x.type === 'currency');
  return p ? p.value : '$';
}
function parseAmount(str) {
  const n = parseFloat(String(str).replace(/,/g, '.').replace(/[^0-9.\-]/g, ''));
  return isFinite(n) ? Math.round(n * UNIT) : NaN;
}
/* plain number for input fields / CSV, e.g. 1450 or 1.375 */
function amountStr(c) { fmt(0); return String(+(c / UNIT).toFixed(_digits)); }

/* ================= storage ================= */
const DB_NAME = 'masareef', STORE = 'kv', KEY = 'state';
let dbp = null;
function openDB() {
  if (!('indexedDB' in window)) return Promise.reject(new Error('no idb'));
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function loadState() {
  try {
    dbp = openDB();
    const db = await dbp;
    const v = await new Promise((res, rej) => {
      const q = db.transaction(STORE).objectStore(STORE).get(KEY);
      q.onsuccess = () => res(q.result);
      q.onerror = () => rej(q.error);
    });
    if (v) return v;
  } catch (e) { dbp = null; }
  try { const ls = localStorage.getItem('masareef-state'); if (ls) return JSON.parse(ls); } catch {}
  return null;
}
async function save() {
  try {
    if (!dbp) throw new Error('no idb');
    const db = await dbp;
    await new Promise((res, rej) => {
      const t = db.transaction(STORE, 'readwrite');
      t.objectStore(STORE).put(state, KEY);
      t.oncomplete = res; t.onerror = () => rej(t.error);
    });
  } catch {
    try { localStorage.setItem('masareef-state', JSON.stringify(state)); }
    catch (e) { toast('Could not save: ' + e.message); }
  }
}

/* ================= state ================= */
const PALETTE = ['#2f7df6', '#f2994a', '#27ae60', '#eb5757', '#9b51e0', '#00a3a3', '#d4a200', '#d0479b', '#6b7a8f', '#8d6e63', '#7c3aed', '#ff6b4a'];
const ACCOUNT_TYPES = { checking: 'Checking', savings: 'Savings', cash: 'Cash', credit: 'Credit card', wallet: 'Digital wallet', investment: 'Investment', other: 'Other' };
let state;

function defaultState() {
  const ec = ['Housing', 'Groceries', 'Dining out', 'Transport', 'Utilities', 'Subscriptions', 'Shopping', 'Health', 'Entertainment', 'Travel', 'Debt payment', 'Other'];
  const ic = ['Salary', 'Side income', 'Gift', 'Refund', 'Other income'];
  return {
    version: 2,
    settings: { currency: 'JOD', lastBackup: null },
    accounts: [],
    categories: [
      ...ec.map((n, i) => ({ id: uid(), name: n, kind: 'expense', color: PALETTE[i % PALETTE.length] })),
      ...ic.map((n, i) => ({ id: uid(), name: n, kind: 'income', color: PALETTE[(i + 2) % PALETTE.length] })),
    ],
    txns: [],
    schedules: [],
    vocab: {},
  };
}
function normalize(s) {
  const d = defaultState();
  s.settings = { ...d.settings, ...(s.settings || {}) };
  for (const k of ['accounts', 'categories', 'txns', 'schedules']) if (!Array.isArray(s[k])) s[k] = [];
  if (!s.vocab || typeof s.vocab !== 'object' || Array.isArray(s.vocab)) s.vocab = {};
  if (!s.version || s.version < 2) {
    // v1 stored hundredths; v2 stores thousandths (fils). Also switch to Jordanian dinar.
    for (const t of s.txns) t.amount = Math.round(t.amount * 10);
    for (const x of s.schedules) x.amount = Math.round(x.amount * 10);
    for (const a of s.accounts) a.opening = Math.round((a.opening || 0) * 10);
    s.settings.currency = 'JOD';
    s.version = 2;
  }
  return s;
}

const acc = id => state.accounts.find(a => a.id === id);
const cat = id => state.categories.find(c => c.id === id);
const activeAccounts = () => state.accounts.filter(a => !a.archived);
const accName = id => acc(id)?.name || 'Deleted account';

function balances() {
  const b = {};
  for (const a of state.accounts) b[a.id] = a.opening || 0;
  for (const t of state.txns) {
    if (t.type === 'income') b[t.accountId] = (b[t.accountId] || 0) + t.amount;
    else if (t.type === 'expense') b[t.accountId] = (b[t.accountId] || 0) - t.amount;
    else if (t.type === 'transfer') {
      b[t.accountId] = (b[t.accountId] || 0) - t.amount;
      b[t.toAccountId] = (b[t.toAccountId] || 0) + t.amount;
    }
  }
  return b;
}
const inTotal = a => !a.archived && a.inTotal !== false;
const totalBalance = b => state.accounts.filter(inTotal).reduce((s, a) => s + (b[a.id] || 0), 0);

/* signed effect of a txn/schedule on the "total" figure */
function netEffect(x) {
  if (x.type === 'income') return acc(x.accountId) && inTotal(acc(x.accountId)) ? x.amount : 0;
  if (x.type === 'expense') return acc(x.accountId) && inTotal(acc(x.accountId)) ? -x.amount : 0;
  const from = acc(x.accountId), to = acc(x.toAccountId);
  return (to && inTotal(to) ? x.amount : 0) - (from && inTotal(from) ? x.amount : 0);
}

/* all future (and overdue) occurrences of scheduled items up to a date */
function occurrences(until) {
  const out = [];
  for (const s of state.schedules) {
    let d = s.nextDate, i = 0;
    while (d && d <= until && i < 500) {
      out.push({ s, date: d, first: i === 0 });
      d = s.freq === 'once' ? null : nextDate(d, s.freq, s.anchorDay);
      i++;
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || (a.s.type === 'income' ? -1 : 1));
}

function postSchedule(s, date) {
  state.txns.push({
    id: uid(), type: s.type, amount: s.amount, date,
    accountId: s.accountId, toAccountId: s.toAccountId || null,
    categoryId: s.categoryId || null, name: s.name, scheduleId: s.id,
  });
  advanceSchedule(s);
}
function advanceSchedule(s) {
  const n = s.freq === 'once' ? null : nextDate(s.nextDate, s.freq, s.anchorDay);
  if (!n) state.schedules = state.schedules.filter(x => x !== s);
  else s.nextDate = n;
}
function runAutoPost() {
  const t = today();
  let n = 0;
  for (const s of [...state.schedules]) {
    if (!s.autoPost) continue;
    let guard = 0;
    while (state.schedules.includes(s) && s.nextDate <= t && guard++ < 500) {
      postSchedule(s, s.nextDate);
      n++;
    }
  }
  if (n) { save(); toast(`Recorded ${n} scheduled ${n === 1 ? 'item' : 'items'}`); }
  return n;
}

/* ================= rendering ================= */
let view = 'home';
const filters = { type: 'all', account: 'all', q: '' };
let statsMonth = null;
let activityLimit = 150;

function render() {
  $$('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.v === view));
  const fn = { home: viewHome, activity: viewActivity, plan: viewPlan, stats: viewStats, settings: viewSettings }[view];
  $('#view').innerHTML = fn();
  if (view === 'activity') bindActivity();
}

function icoFor(x) {
  if (x.type === 'transfer') return `<div class="ico" style="background:#6b7a8f">⇄</div>`;
  const c = cat(x.categoryId);
  const color = c?.color || '#8e8e93';
  const letter = esc((c?.name || x.name || '?').trim().charAt(0).toUpperCase());
  return `<div class="ico" style="background:${esc(color)}">${letter}</div>`;
}
function txnSubtitle(t) {
  if (t.type === 'transfer') return `${esc(accName(t.accountId))} → ${esc(accName(t.toAccountId))}`;
  return [cat(t.categoryId)?.name, accName(t.accountId)].filter(Boolean).map(esc).join(' · ');
}
function txnTitle(t) {
  return esc(t.name || (t.type === 'transfer' ? 'Transfer' : cat(t.categoryId)?.name || (t.type === 'income' ? 'Income' : 'Expense')));
}
function amtClass(t) { return t.type === 'income' ? 'pos' : t.type === 'expense' ? '' : 'sub'; }
function amtText(t) { return t.type === 'income' ? fmt(t.amount, { sign: true }) : t.type === 'expense' ? fmt(-t.amount) : fmt(t.amount); }

function txnRow(t, showDate = false) {
  return `<button class="row" data-act="editTxn" data-id="${t.id}">
    ${icoFor(t)}
    <div class="main"><div class="t">${txnTitle(t)}</div><div class="s">${showDate ? fmtDate(t.date) + ' · ' : ''}${txnSubtitle(t)}</div></div>
    <div class="amt ${amtClass(t)}">${amtText(t)}</div>
  </button>`;
}

function occRow(o, withActions = true) {
  const s = o.s, t = today();
  const overdue = o.date < t;
  const days = daysBetween(t, o.date);
  const when = overdue ? `<span class="neg">Overdue</span> · ` : '';
  const rel = days > 1 && days < 14 ? ` · in ${days} days` : '';
  let actions = '';
  if (withActions && o.first && !(s.autoPost && !overdue)) {
    const label = s.type === 'income' ? 'Received' : s.type === 'transfer' ? 'Done' : 'Paid';
    actions = `<div class="actions"><button class="mini-btn" data-act="pay" data-id="${s.id}">${label}</button></div>`;
  }
  return `<div class="row">
    <button style="display:contents" data-act="editSch" data-id="${s.id}">
      ${icoFor(s)}
      <div class="main"><div class="t">${esc(s.name)}${s.autoPost ? '<span class="chip">Auto</span>' : ''}</div>
      <div class="s">${when}${fmtDate(o.date)}${rel} · ${s.type === 'transfer' ? esc(accName(s.accountId)) + ' → ' + esc(accName(s.toAccountId)) : esc(accName(s.accountId))}</div></div>
      <div class="amt ${s.type === 'income' ? 'pos' : ''}">${s.type === 'income' ? fmt(s.amount, { sign: true }) : s.type === 'expense' ? fmt(-s.amount) : fmt(s.amount)}</div>
    </button>
    ${actions}
  </div>`;
}

function monthFlow(m) {
  const tx = state.txns.filter(t => t.date.startsWith(m));
  return {
    inc: sum(tx.filter(t => t.type === 'income')),
    exp: sum(tx.filter(t => t.type === 'expense')),
    tx,
  };
}

/* ---------- Overview ---------- */
function viewHome() {
  const b = balances();
  const total = totalBalance(b);
  const t = today();
  const occ = occurrences(addDays(t, 60));
  const nextPay = occ.find(o => o.s.type === 'income' && o.date >= t);
  const until = nextPay ? nextPay.date : addDays(t, 30);
  const dueBefore = occ.filter(o => o.s.type !== 'income' && o.date <= until);
  const committed = -sum(dueBefore, o => netEffect(o.s));
  const safe = total - committed;
  const { inc, exp } = monthFlow(monthKey(t));

  const accounts = activeAccounts();
  if (!accounts.length) {
    return `<div class="title-row"><h1>Masareef</h1></div>
      <div class="card"><div class="empty">
        <b>Welcome 👋</b>
        Start by adding the places your money lives: bank accounts, savings, cash, cards, wallets.
        <div><button class="btn" data-act="addAcct">Add your first account</button></div>
      </div></div>`;
  }

  const upcoming = occ.filter(o => o.date <= addDays(t, 30)).slice(0, 8);
  const backupDue = state.txns.length > 5 && (!state.settings.lastBackup || daysBetween(state.settings.lastBackup, t) > 30);

  return `<div class="title-row"><h1>Overview</h1><span class="sub">${parseD(t).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })}</span></div>
  <div class="hero">
    <div class="label">Total balance</div>
    <div class="big">${fmt(total)}</div>
    <div class="split">
      <div class="pill"><b>${fmt(safe)}</b><span>Left after bills ${nextPay ? 'until payday' : '(30 days)'}</span></div>
      <div class="pill"><b>${fmt(committed)}</b><span>${dueBefore.length} due by ${nextPay ? fmtDate(until) : fmtDate(until, false)}</span></div>
    </div>
  </div>
  ${backupDue ? `<div class="notice">💾 It's been a while since your last backup.<button data-act="export">Back up</button></div>` : ''}

  <h2>This month</h2>
  <div class="stat-grid">
    <div class="stat"><span>Money in</span><b class="pos">${fmt(inc)}</b></div>
    <div class="stat"><span>Money out</span><b>${fmt(exp)}</b></div>
  </div>

  <h2>Accounts <button data-act="addAcct">Add</button></h2>
  <div class="card">
    ${accounts.map(a => `<button class="row" data-act="acct" data-id="${a.id}">
      <div class="ico" style="background:${esc(a.color || '#7c3aed')}">${esc(a.name.charAt(0).toUpperCase())}</div>
      <div class="main"><div class="t">${esc(a.name)}</div><div class="s">${ACCOUNT_TYPES[a.type] || 'Account'}${a.inTotal === false ? ' · not in total' : ''}</div></div>
      <div class="amt ${b[a.id] < 0 ? 'neg' : ''}">${fmt(b[a.id] || 0)}</div>
    </button>`).join('')}
  </div>

  <h2>Coming up <button data-act="tab" data-v="plan">See all</button></h2>
  <div class="card">
    ${upcoming.length ? upcoming.map(o => occRow(o)).join('') : `<div class="empty"><b>Nothing scheduled</b>Add your salary and bills with + → Scheduled.</div>`}
  </div>

  <h2>Recent <button data-act="tab" data-v="activity">See all</button></h2>
  <div class="card">
    ${recent().map(x => txnRow(x, true)).join('') || `<div class="empty">No transactions yet.</div>`}
  </div>`;
}
function sortedTxns() {
  return [...state.txns].sort((a, b) => b.date.localeCompare(a.date) || (b.created || 0) - (a.created || 0));
}
const recent = () => sortedTxns().slice(0, 5);

/* ---------- Activity ---------- */
function viewActivity() {
  let list = sortedTxns();
  if (filters.type !== 'all') list = list.filter(t => t.type === filters.type);
  if (filters.account !== 'all') list = list.filter(t => t.accountId === filters.account || t.toAccountId === filters.account);
  const q = filters.q.trim().toLowerCase();
  if (q) list = list.filter(t => [t.name, cat(t.categoryId)?.name, accName(t.accountId), amountStr(t.amount)].join(' ').toLowerCase().includes(q));
  const total = list.length;
  list = list.slice(0, activityLimit);

  const groups = [];
  for (const t of list) {
    const m = monthKey(t.date);
    let g = groups[groups.length - 1];
    if (!g || g.m !== m) groups.push(g = { m, items: [] });
    g.items.push(t);
  }
  const chips = [['all', 'All'], ['expense', 'Expenses'], ['income', 'Income'], ['transfer', 'Transfers']]
    .map(([v, l]) => `<button class="fchip ${filters.type === v ? 'on' : ''}" data-act="ftype" data-v="${v}">${l}</button>`).join('');
  let acctBal = '';
  if (filters.account !== 'all') acctBal = `<div class="card pad" style="margin-bottom:10px"><span class="sub">${esc(accName(filters.account))} balance</span><div style="font-size:26px;font-weight:700">${fmt(balances()[filters.account] || 0)}</div></div>`;

  return `<div class="title-row"><h1>Activity</h1></div>
    <input class="search" id="q" type="search" placeholder="Search" value="${esc(filters.q)}" autocomplete="off">
    <div class="filters">${chips}</div>
    <div class="selrow"><select id="facct"><option value="all">All accounts</option>${state.accounts.map(a => `<option value="${a.id}" ${filters.account === a.id ? 'selected' : ''}>${esc(a.name)}${a.archived ? ' (archived)' : ''}</option>`).join('')}</select></div>
    ${acctBal}
    <div id="act-list">${groups.length ? groups.map(g => {
      const ex = sum(g.items.filter(t => t.type === 'expense'));
      return `<h2>${monthLabel(g.m)} <span style="text-transform:none;letter-spacing:0">${ex ? fmt(-ex) : ''}</span></h2><div class="card">${g.items.map(t => txnRow(t, true)).join('')}</div>`;
    }).join('') : `<div class="card"><div class="empty"><b>No transactions</b>Tap + to record one.</div></div>`}
    ${total > list.length ? `<div style="text-align:center;margin-top:14px"><button class="btn secondary" data-act="more">Show more (${total - list.length})</button></div>` : ''}</div>`;
}
function bindActivity() {
  const q = $('#q');
  q.addEventListener('input', () => {
    filters.q = q.value;
    const pos = q.selectionStart;
    render();
    const n = $('#q'); n.focus(); n.setSelectionRange(pos, pos);
  });
  $('#facct').addEventListener('change', e => { filters.account = e.target.value; render(); });
}

/* ---------- Scheduled ---------- */
function viewPlan() {
  const t = today();
  const rec = state.schedules.filter(s => s.freq !== 'once');
  const mIn = sum(rec.filter(s => s.type === 'income'), s => s.amount * FREQS[s.freq].perMonth);
  const mOut = sum(rec.filter(s => s.type === 'expense'), s => s.amount * FREQS[s.freq].perMonth);
  const sorted = [...state.schedules].sort((a, b) => a.nextDate.localeCompare(b.nextDate));
  const overdue = sorted.filter(s => s.nextDate < t);
  const next = sorted.filter(s => s.nextDate >= t);
  const row = s => occRow({ s, date: s.nextDate, first: true });

  // projected end of month
  const b = balances();
  const eom = addDays(addMonths(t.slice(0, 7) + '-01', 1), -1);
  const projected = totalBalance(b) + sum(occurrences(eom), o => netEffect(o.s));

  return `<div class="title-row"><h1>Scheduled</h1></div>
    <div class="stat-grid">
      <div class="stat"><span>Recurring income / mo</span><b class="pos">${fmt(Math.round(mIn))}</b></div>
      <div class="stat"><span>Recurring bills / mo</span><b>${fmt(Math.round(mOut))}</b></div>
      <div class="stat"><span>Left each month</span><b class="${mIn - mOut < 0 ? 'neg' : ''}">${fmt(Math.round(mIn - mOut))}</b></div>
      <div class="stat"><span>Projected on ${fmtDate(eom, false).replace(/^\w+, /, '')}</span><b class="${projected < 0 ? 'neg' : ''}">${fmt(projected)}</b></div>
    </div>
    ${overdue.length ? `<h2>Overdue</h2><div class="card">${overdue.map(row).join('')}</div>` : ''}
    <h2>Upcoming <button data-act="addSch">Add</button></h2>
    <div class="card">${next.length ? next.map(row).join('') : `<div class="empty"><b>Nothing scheduled</b>Add your salary, rent, subscriptions and other bills so Masareef can tell you what's actually left.<div><button class="btn" data-act="addSch">Add scheduled item</button></div></div>`}</div>
    ${state.schedules.length ? `<p class="hint" style="margin-top:10px">“Auto” items are recorded automatically on their date (e.g. salary, direct debits). Others wait for you to tap Paid.</p>` : ''}`;
}

/* ---------- Stats ---------- */
function viewStats() {
  const cur = monthKey(today());
  const m = statsMonth || cur;
  const { inc, exp, tx } = monthFlow(m);
  const prev = monthFlow(shiftMonth(m, -1));
  const expenses = tx.filter(t => t.type === 'expense');

  // by category
  const byCat = new Map();
  for (const t of expenses) byCat.set(t.categoryId || '_', (byCat.get(t.categoryId || '_') || 0) + t.amount);
  const cats = [...byCat.entries()].map(([id, v]) => ({ id, v, name: cat(id)?.name || 'Uncategorized', color: cat(id)?.color || '#8e8e93' })).sort((a, b) => b.v - a.v);

  // days
  const dim = new Date(+m.slice(0, 4), +m.slice(5, 7), 0).getDate();
  const elapsed = m === cur ? parseD(today()).getDate() : dim;
  const daily = Array(dim).fill(0);
  for (const t of expenses) daily[parseD(t.date).getDate() - 1] += t.amount;
  const avg = elapsed ? Math.round(exp / elapsed) : 0;
  const change = prev.exp ? (exp - prev.exp) / prev.exp : null;
  const rate = inc ? (inc - exp) / inc : null;

  // 6 months
  const months = Array.from({ length: 6 }, (_, i) => shiftMonth(m, i - 5)).map(k => ({ k, ...monthFlow(k) }));

  // by account
  const byAcc = new Map();
  for (const t of expenses) byAcc.set(t.accountId, (byAcc.get(t.accountId) || 0) + t.amount);
  const accs = [...byAcc.entries()].sort((a, b) => b[1] - a[1]);

  const top = [...expenses].sort((a, b) => b.amount - a.amount).slice(0, 5);

  return `<div class="title-row"><h1>Stats</h1></div>
    <div class="month-nav">
      <button data-act="month" data-v="-1" aria-label="Previous month">‹</button>
      <b>${monthLabel(m)}</b>
      <button data-act="month" data-v="1" aria-label="Next month" ${m >= cur ? 'disabled' : ''}>›</button>
    </div>
    <div class="stat-grid">
      <div class="stat"><span>Spent</span><b>${fmt(exp)}</b>${change !== null ? `<i class="${change > 0 ? 'neg' : 'pos'}"> ${change > 0 ? '▲' : '▼'} ${Math.abs(change * 100).toFixed(0)}% vs last mo</i>` : ''}</div>
      <div class="stat"><span>Earned</span><b class="pos">${fmt(inc)}</b></div>
      <div class="stat"><span>Net</span><b class="${inc - exp < 0 ? 'neg' : 'pos'}">${fmt(inc - exp, { sign: true })}</b>${rate !== null ? `<i class="sub"> ${(rate * 100).toFixed(0)}% saved</i>` : ''}</div>
      <div class="stat"><span>Average / day</span><b>${fmt(avg)}</b></div>
    </div>

    <h2>Spending by category</h2>
    <div class="card">${cats.length ? `<div class="donut-wrap">${donut(cats, exp)}<div class="legend">${cats.slice(0, 6).map(c => `<div><i style="background:${esc(c.color)}"></i><span>${esc(c.name)}</span><em>${Math.round(c.v / exp * 100)}%</em></div>`).join('')}${cats.length > 6 ? `<div class="sub">+${cats.length - 6} more</div>` : ''}</div></div>
      ${cats.map(c => `<div class="row plain"><div class="main"><div class="t">${esc(c.name)}</div><div class="bar-line"><i style="width:${(c.v / cats[0].v * 100).toFixed(1)}%;background:${esc(c.color)}"></i></div></div><div class="amt">${fmt(c.v)}<small>${(n => `${n} ${n === 1 ? 'item' : 'items'}`)(expenses.filter(t => (t.categoryId || '_') === c.id).length)}</small></div></div>`).join('')}`
      : `<div class="empty">No spending recorded this month.</div>`}</div>

    <h2>Last 6 months</h2>
    <div class="card">${barsChart(months)}<div class="chart-legend"><span><i style="background:var(--pos)"></i>Income</span><span><i style="background:var(--neg)"></i>Spending</span></div></div>

    <h2>Daily spending</h2>
    <div class="card">${dailyChart(daily, m === cur ? elapsed : 0)}</div>

    ${accs.length ? `<h2>Spending by account</h2><div class="card">${accs.map(([id, v]) => `<div class="row plain"><div class="main"><div class="t">${esc(accName(id))}</div><div class="bar-line"><i style="width:${(v / accs[0][1] * 100).toFixed(1)}%;background:var(--accent)"></i></div></div><div class="amt">${fmt(v)}</div></div>`).join('')}</div>` : ''}

    ${top.length ? `<h2>Biggest expenses</h2><div class="card">${top.map(t => txnRow(t, true)).join('')}</div>` : ''}`;
}
function donut(parts, total) {
  const r = 52, C = 2 * Math.PI * r;
  let off = 0;
  const segs = parts.map(p => {
    const len = p.v / total * C;
    const el = `<circle r="${r}" cx="70" cy="70" fill="none" stroke="${esc(p.color)}" stroke-width="20" stroke-dasharray="${len.toFixed(2)} ${(C - len).toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}" transform="rotate(-90 70 70)"/>`;
    off += len;
    return el;
  }).join('');
  return `<svg class="donut" viewBox="0 0 140 140" role="img" aria-label="Spending by category"><circle r="${r}" cx="70" cy="70" fill="none" stroke="var(--track)" stroke-width="20"/>${segs}
    <text x="70" y="66" text-anchor="middle" style="fill:var(--muted);font-size:11px">Spent</text>
    <text x="70" y="84" text-anchor="middle" style="fill:var(--text);font-size:${fmt(total).length > 9 ? 12 : 15}px;font-weight:700">${esc(fmt(total))}</text></svg>`;
}
function barsChart(months) {
  const W = 340, H = 150, top = 12, bottom = 22, h = H - top - bottom;
  const max = Math.max(1, ...months.map(x => Math.max(x.inc, x.exp)));
  const gw = W / months.length, bw = Math.min(16, gw / 3.2);
  const bars = months.map((x, i) => {
    const cx = gw * i + gw / 2;
    const hi = x.inc / max * h, he = x.exp / max * h;
    return `<rect x="${cx - bw - 1.5}" y="${top + h - hi}" width="${bw}" height="${Math.max(hi, x.inc ? 2 : 0)}" rx="3" fill="var(--pos)"/>
      <rect x="${cx + 1.5}" y="${top + h - he}" width="${bw}" height="${Math.max(he, x.exp ? 2 : 0)}" rx="3" fill="var(--neg)"/>
      <text x="${cx}" y="${H - 6}" text-anchor="middle">${monthShort(x.k)}</text>`;
  }).join('');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" style="padding:10px 6px 0"><line x1="0" x2="${W}" y1="${top + h}" y2="${top + h}" stroke="var(--line)"/>${bars}</svg>`;
}
function dailyChart(daily, todayIdx) {
  const W = 340, H = 110, top = 8, bottom = 18, h = H - top - bottom;
  const n = daily.length, gw = W / n, bw = Math.max(3, gw - 3);
  const max = Math.max(1, ...daily);
  const bars = daily.map((v, i) => {
    const bh = v / max * h;
    const x = gw * i + (gw - bw) / 2;
    const future = todayIdx && i + 1 > todayIdx;
    return `<rect x="${x.toFixed(1)}" y="${(top + h - bh).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(bh, v ? 2 : 0).toFixed(1)}" rx="2" fill="var(--accent)" opacity="${future ? .25 : 1}"/>` +
      ((i + 1) % 5 === 0 || i === 0 ? `<text x="${(gw * i + gw / 2).toFixed(1)}" y="${H - 4}" text-anchor="middle">${i + 1}</text>` : '');
  }).join('');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" style="padding:10px 6px 4px"><line x1="0" x2="${W}" y1="${top + h}" y2="${top + h}" stroke="var(--line)"/>${bars}</svg>`;
}

/* ---------- Settings ---------- */
const CURRENCIES = ['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'AED', 'SAR', 'QAR', 'KWD', 'BHD', 'OMR', 'JOD', 'EGP', 'LBP', 'TRY', 'CHF', 'SEK', 'NOK', 'DKK', 'PLN', 'INR', 'PKR', 'JPY', 'CNY', 'KRW', 'SGD', 'HKD', 'NZD', 'MXN', 'BRL', 'ZAR'];
function viewSettings() {
  const b = balances();
  const exp = state.categories.filter(c => c.kind === 'expense');
  const inc = state.categories.filter(c => c.kind === 'income');
  const catRows = list => list.map(c => `<button class="row" data-act="editCat" data-id="${c.id}"><div class="ico" style="background:${esc(c.color)}">${esc(c.name.charAt(0).toUpperCase())}</div><div class="main"><div class="t">${esc(c.name)}</div></div><div class="sub">›</div></button>`).join('');
  const cur = state.settings.currency;
  const curList = CURRENCIES.includes(cur) ? CURRENCIES : [cur, ...CURRENCIES];
  return `<div class="title-row"><h1>Settings</h1></div>
    <h2>Accounts <button data-act="addAcct">Add</button></h2>
    <div class="card">${state.accounts.length ? state.accounts.map(a => `<button class="row" data-act="editAcct" data-id="${a.id}">
      <div class="ico" style="background:${esc(a.color || '#7c3aed')};${a.archived ? 'opacity:.4' : ''}">${esc(a.name.charAt(0).toUpperCase())}</div>
      <div class="main"><div class="t">${esc(a.name)}</div><div class="s">${ACCOUNT_TYPES[a.type] || ''}${a.archived ? ' · archived' : ''}</div></div>
      <div class="amt">${fmt(b[a.id] || 0)}</div></button>`).join('') : `<div class="empty">No accounts yet.</div>`}</div>

    <h2>General</h2>
    <div class="group">
      <label class="field"><span>Currency</span><select id="set-cur">${curList.map(c => `<option ${c === cur ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
    </div>

    <h2>Expense categories <button data-act="addCat" data-v="expense">Add</button></h2>
    <div class="card">${catRows(exp)}</div>
    <h2>Income categories <button data-act="addCat" data-v="income">Add</button></h2>
    <div class="card">${catRows(inc)}</div>

    <h2>Backup</h2>
    <div class="card">
      <button class="row plain" data-act="export"><div class="main"><div class="t">Back up data (JSON)</div><div class="s">Last backup: ${state.settings.lastBackup ? fmtDate(state.settings.lastBackup) : 'never'}. Save to Files / iCloud Drive.</div></div><div class="sub">›</div></button>
      <button class="row plain" data-act="import"><div class="main"><div class="t">Restore from backup</div><div class="s">Replaces everything on this phone</div></div><div class="sub">›</div></button>
      <button class="row plain" data-act="csv"><div class="main"><div class="t">Export transactions (CSV)</div><div class="s">Open in Numbers or Excel</div></div><div class="sub">›</div></button>
    </div>
    <p class="hint" style="margin-top:8px">Your data is stored only on this iPhone, inside this app. Nothing is sent anywhere. Deleting the app from your Home Screen deletes the data, so keep a backup.</p>

    <h2>Danger zone</h2>
    <div class="card"><button class="row plain" data-act="wipe"><div class="main"><div class="t neg">Erase all data</div></div></button></div>
    <p class="hint" style="margin-top:14px;text-align:center">Masareef · ${state.txns.length} transactions · ${state.schedules.length} scheduled</p>`;
}

/* ================= sheets ================= */
/* Keep sheets glued to the top of the iOS keyboard instead of letting Safari scroll the page. */
function syncViewport() {
  const vv = window.visualViewport;
  if (!vv) return;
  const kb = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
  const rs = document.documentElement.style;
  rs.setProperty('--kb', kb + 'px');
  rs.setProperty('--vvh', Math.round(vv.height) + 'px');
  $('#sheet-root').classList.toggle('kb', kb > 80);
}
if (window.visualViewport) {
  visualViewport.addEventListener('resize', syncViewport);
  visualViewport.addEventListener('scroll', syncViewport);
}
let sheetTimer = null, lockedY = 0, scrollLocked = false;
function lockScroll() {
  if (scrollLocked) return;
  lockedY = window.scrollY;
  Object.assign(document.body.style, { position: 'fixed', top: `-${lockedY}px`, left: '0', right: '0' });
  scrollLocked = true;
}
function unlockScroll() {
  if (!scrollLocked) return;
  Object.assign(document.body.style, { position: '', top: '', left: '', right: '' });
  window.scrollTo(0, lockedY);
  scrollLocked = false;
}
function openSheet(html, mount) {
  const root = $('#sheet-root');
  clearTimeout(sheetTimer);
  root.classList.remove('open', 'closing');
  syncViewport();
  lockScroll();
  root.innerHTML = `<div class="backdrop"></div><div class="sheet" role="dialog" aria-modal="true"><div class="sheet-grab" aria-label="Drag to resize or close"></div><div class="sheet-body">${html}</div></div>`;
  document.body.classList.add('sheet-open');
  $('.backdrop', root).addEventListener('click', closeSheet);
  const sheet = $('.sheet', root), body = $('.sheet-body', root);
  sheet.getBoundingClientRect(); // commit the off-screen start position before animating
  root.classList.add('open');
  bindSheetDrag(sheet, body);
  mount && mount(body);
  body.scrollTop = 0;
}
/* Drag the handle (or the title bar): pull down to close, pull up to expand to full height. */
function bindSheetDrag(sheet, body) {
  let startY = null, dy = 0, t0 = 0, startH = 0, maxH = 0, pid = null;
  const down = e => {
    if (!e.target.closest('.sheet-grab, .sheet-head') || e.target.closest('button, input, select, textarea')) return;
    startY = e.clientY; dy = 0; t0 = performance.now(); pid = e.pointerId;
    startH = sheet.getBoundingClientRect().height;
    maxH = (window.visualViewport ? visualViewport.height : window.innerHeight) - 14;
    sheet.classList.add('dragging');
    try { sheet.setPointerCapture(pid); } catch {}
  };
  const move = e => {
    if (startY === null || e.pointerId !== pid) return;
    dy = e.clientY - startY;
    if (dy >= 0) { sheet.style.transform = `translate3d(0, ${dy}px, 0)`; sheet.style.height = ''; }
    else { sheet.style.transform = 'translate3d(0, 0, 0)'; sheet.style.height = Math.min(maxH, startH - dy) + 'px'; }
    e.preventDefault();
  };
  const up = e => {
    if (startY === null || e.pointerId !== pid) return;
    const speed = dy / Math.max(1, performance.now() - t0); // px per ms
    startY = null;
    sheet.classList.remove('dragging');
    sheet.style.transform = ''; sheet.style.height = '';
    if (dy > 140 || (dy > 60 && speed > 0.7)) { closeSheet(); return; }
    if (dy < -30) sheet.classList.add('expanded');
    else if (dy > 30) sheet.classList.remove('expanded');
    else if (Math.abs(dy) < 4 && e.target.closest('.sheet-grab')) sheet.classList.toggle('expanded'); // tap the handle
  };
  sheet.addEventListener('pointerdown', down);
  sheet.addEventListener('pointermove', move);
  sheet.addEventListener('pointerup', up);
  sheet.addEventListener('pointercancel', up);
}
function closeSheet() {
  const root = $('#sheet-root');
  if (!root.classList.contains('open')) return;
  if (document.activeElement && root.contains(document.activeElement)) document.activeElement.blur();
  root.classList.remove('open');
  root.classList.add('closing');
  document.body.classList.remove('sheet-open');
  unlockScroll();
  clearTimeout(sheetTimer);
  sheetTimer = setTimeout(() => {
    root.innerHTML = ''; root.classList.remove('closing');
    if (pendingUpdateReload) setTimeout(reloadForUpdate, 300); // an update arrived while the sheet was open
  }, 320);
}
/* focus without letting iOS scroll anything; must be called synchronously from the tap so the keyboard opens */
function focusNoScroll(el) { if (!el) return; try { el.focus({ preventScroll: true }); } catch { el.focus(); } }
const sheetHead = (title, saveLabel = 'Save') => `<div class="sheet-head"><button data-x="cancel">Cancel</button><h3>${title}</h3><button data-x="save">${saveLabel}</button></div>`;
const opt = (v, l, sel) => `<option value="${esc(v)}" ${v === sel ? 'selected' : ''}>${esc(l)}</option>`;
const swatches = sel => `<div class="swatches">${PALETTE.map(c => `<button type="button" data-color="${c}" class="${c === sel ? 'on' : ''}" style="background:${c}" aria-label="color ${c}"></button>`).join('')}</div>`;
function bindSwatches(el, f) {
  el.addEventListener('click', e => {
    const b = e.target.closest('[data-color]');
    if (!b) return;
    f.color = b.dataset.color;
    $$('[data-color]', el).forEach(x => x.classList.toggle('on', x === b));
  });
}

let lastAccountId = null;

/* ---- transaction / scheduled entry ---- */
function entrySheet(opts = {}) {
  if (!activeAccounts().length) { toast('Add an account first'); return accountSheet(); }
  const T = opts.txn, S = opts.schedule;
  const src = T || S || {};
  const locked = !!(T || S);
  const f = {
    type: src.type || opts.type || 'expense',
    mode: S ? 'scheduled' : T ? 'paid' : (opts.mode || 'paid'),
    amount: src.amount ? amountStr(src.amount) : '',
    name: src.name || '',
    categoryId: src.categoryId || '',
    accountId: src.accountId || (acc(lastAccountId) && !acc(lastAccountId).archived ? lastAccountId : activeAccounts()[0].id),
    toAccountId: src.toAccountId || '',
    date: src.date || src.nextDate || today(),
    freq: src.freq || 'monthly',
    autoPost: src.autoPost ?? null,
  };
  const title = S ? 'Edit scheduled' : T ? 'Edit transaction' : 'New entry';

  function read(sheet) {
    const v = id => $('#' + id, sheet);
    if (v('f-amount')) f.amount = v('f-amount').value;
    if (v('f-name')) f.name = v('f-name').value;
    if (v('f-cat')) f.categoryId = v('f-cat').value;
    if (v('f-acc')) f.accountId = v('f-acc').value;
    if (v('f-to')) f.toAccountId = v('f-to').value;
    if (v('f-date')) f.date = v('f-date').value;
    if (v('f-freq')) f.freq = v('f-freq').value;
    if (v('f-auto')) f.autoPost = v('f-auto').checked;
  }
  function body() {
    const sched = f.mode === 'scheduled';
    const cats = state.categories.filter(c => c.kind === (f.type === 'income' ? 'income' : 'expense'));
    if (f.type !== 'transfer' && !cats.some(c => c.id === f.categoryId)) f.categoryId = cats[0]?.id || '';
    const accs = state.accounts.filter(a => !a.archived || a.id === f.accountId || a.id === f.toAccountId);
    if (f.type === 'transfer' && (!f.toAccountId || f.toAccountId === f.accountId)) f.toAccountId = (accs.find(a => a.id !== f.accountId) || {}).id || '';
    const auto = f.autoPost ?? (f.type !== 'expense');
    const accLabel = f.type === 'income' ? 'Deposit to' : f.type === 'transfer' ? 'From' : 'Paid from';
    const dateLabel = sched ? (f.type === 'income' ? 'Next date' : 'Due date') : 'Date';
    const namePh = f.type === 'income' ? (sched ? 'e.g. Salary' : 'e.g. Paycheck') : f.type === 'transfer' ? 'e.g. To savings' : (sched ? 'e.g. Rent, Netflix' : 'e.g. Groceries');
    return `${sheetHead(title)}
      <div class="seg">${[['expense', 'Expense'], ['income', 'Income'], ['transfer', 'Transfer']].map(([v, l]) => `<button type="button" data-seg="type" data-v="${v}" class="${f.type === v ? 'on' : ''}">${l}</button>`).join('')}</div>
      ${locked ? '' : `<div class="seg">${[['paid', f.type === 'income' ? 'Received' : 'Already paid'], ['scheduled', 'Scheduled']].map(([v, l]) => `<button type="button" data-seg="mode" data-v="${v}" class="${f.mode === v ? 'on' : ''}">${l}</button>`).join('')}</div>`}
      <div class="amount-wrap"><span class="cur">${esc(curSymbol())}</span><input id="f-amount" inputmode="decimal" placeholder="0.00" value="${esc(f.amount)}" autocomplete="off"></div>
      <div class="group">
        <label class="field"><span>Description</span><input id="f-name" placeholder="${namePh}" value="${esc(f.name)}" autocomplete="off"></label>
        ${f.type !== 'transfer' ? `<label class="field"><span>Category</span><select id="f-cat">${cats.map(c => opt(c.id, c.name, f.categoryId)).join('')}</select></label>` : ''}
        <label class="field"><span>${accLabel}</span><select id="f-acc">${accs.map(a => opt(a.id, a.name, f.accountId)).join('')}</select></label>
        ${f.type === 'transfer' ? `<label class="field"><span>To</span><select id="f-to">${accs.filter(a => a.id !== f.accountId).map(a => opt(a.id, a.name, f.toAccountId)).join('')}</select></label>` : ''}
        <label class="field"><span>${dateLabel}</span><input id="f-date" type="date" value="${esc(f.date)}"></label>
        ${sched ? `<label class="field"><span>Repeat</span><select id="f-freq">${Object.entries(FREQS).map(([k, v]) => opt(k, v.label, f.freq)).join('')}</select></label>
        <label class="field"><span style="width:auto">Record automatically</span><span class="switch"><input type="checkbox" id="f-auto" ${auto ? 'checked' : ''}><i></i></span></label>` : ''}
      </div>
      ${sched ? `<p class="hint">${auto ? 'On the date it will be recorded and your balance updated automatically (good for salary and direct debits).' : 'It will show as upcoming; tap “Paid” when you pay it.'}</p>` : ''}
      ${T ? `<button class="btn danger block" data-x="del">Delete transaction</button>` : ''}
      ${S ? `<button class="btn secondary block" data-x="skip" style="margin-bottom:8px">Skip this occurrence (${fmtDate(S.nextDate)})</button><button class="btn danger block" data-x="del">Delete scheduled item</button>` : ''}`;
  }
  openSheet('', sheet => {
    const sizeAmt = () => { const el = $('#f-amount', sheet); if (el) el.style.width = Math.max(4, el.value.length + 1) + 'ch'; };
    const draw = () => { sheet.innerHTML = body(); sizeAmt(); };
    draw();
    sheet.addEventListener('input', e => { if (e.target.id === 'f-amount') sizeAmt(); });
    if (!locked) focusNoScroll($('#f-amount', sheet)); // must be synchronous so iOS opens the keyboard
    sheet.addEventListener('change', e => {
      read(sheet);
      if (e.target.id === 'f-acc' || e.target.id === 'f-auto') draw();
    });
    sheet.addEventListener('click', e => {
      const seg = e.target.closest('[data-seg]');
      if (seg) { read(sheet); f[seg.dataset.seg] = seg.dataset.v; if (seg.dataset.seg === 'type') f.autoPost = S ? f.autoPost : null; draw(); return; }
      const x = e.target.closest('[data-x]');
      if (!x) return;
      const a = x.dataset.x;
      if (a === 'cancel') return closeSheet();
      if (a === 'del') {
        if (!confirm('Delete this ' + (S ? 'scheduled item' : 'transaction') + '?')) return;
        if (T) state.txns = state.txns.filter(t => t !== T);
        if (S) state.schedules = state.schedules.filter(s => s !== S);
        save(); closeSheet(); render(); toast('Deleted');
        return;
      }
      if (a === 'skip') { advanceSchedule(S); save(); closeSheet(); render(); toast('Skipped'); return; }
      if (a === 'save') {
        read(sheet);
        const amount = parseAmount(f.amount);
        if (!(amount > 0)) { toast('Enter an amount'); $('#f-amount', sheet).focus(); return; }
        if (!f.date) { toast('Pick a date'); return; }
        if (f.type === 'transfer' && (!f.toAccountId || f.toAccountId === f.accountId)) { toast('Pick two different accounts'); return; }
        const name = f.name.trim() || (f.type === 'transfer' ? `To ${accName(f.toAccountId)}` : cat(f.categoryId)?.name || '');
        const common = {
          type: f.type, amount, name, accountId: f.accountId,
          toAccountId: f.type === 'transfer' ? f.toAccountId : null,
          categoryId: f.type === 'transfer' ? null : f.categoryId,
        };
        lastAccountId = f.accountId;
        if (f.mode === 'paid') {
          if (T) Object.assign(T, common, { date: f.date });
          else state.txns.push({ id: uid(), created: Date.now(), ...common, date: f.date });
          // teach Quick add: manual entries and category corrections improve future guesses
          if (f.type !== 'transfer' && f.name.trim()) MasareefParser.learn(state.vocab, f.name.trim(), f.categoryId);
        } else {
          const auto = f.autoPost ?? (f.type !== 'expense');
          const data = { ...common, nextDate: f.date, freq: f.freq, anchorDay: parseD(f.date).getDate(), autoPost: auto };
          if (S) Object.assign(S, data);
          else state.schedules.push({ id: uid(), ...data });
        }
        save(); closeSheet();
        runAutoPost();
        render();
        toast(T || S ? 'Saved' : f.mode === 'paid' ? 'Recorded' : 'Scheduled');
      }
    });
  });
}

/* ---- quick add (voice / free text) ---- */
const QA_EXAMPLES = [
  '5 JD falafel at Hashem with cash',
  'صرفت ليرتين ونص عالقهوة امبارح',
  'dafa3t 15 lera kahraba mn el visa',
  'shawarma b 3.5 w ahweh b nos lera',
  'got paid 850 salary',
  'سحبت 50 من الصراف',
];
function quickAddSheet() {
  if (!activeAccounts().length) { toast('Add an account first'); return accountSheet(); }
  let entries = [];
  const ctx = () => ({
    today: today(), accounts: state.accounts, categories: state.categories, txns: state.txns, vocab: state.vocab,
    defaultAccountId: acc(lastAccountId) && !acc(lastAccountId).archived ? lastAccountId : activeAccounts()[0].id,
  });
  const accOpts = (sel, exclude) => state.accounts.filter(a => (!a.archived || a.id === sel) && a.id !== exclude).map(a => opt(a.id, a.name, sel)).join('');
  const card = (e, i) => {
    const kind = e.type === 'income' ? 'income' : 'expense';
    const amt = isFinite(e.amount) && e.amount > 0 ? amountStr(e.amount) : '';
    return `<div class="qa-card" data-i="${i}">
      <div class="qa-top">
        <div class="seg mini">${[['expense', 'Expense'], ['income', 'Income'], ['transfer', 'Transfer']].map(([v, l]) => `<button type="button" data-qtype="${v}" class="${e.type === v ? 'on' : ''}">${l}</button>`).join('')}</div>
        <button type="button" class="qa-del" data-qdel aria-label="Remove">×</button>
      </div>
      <div class="amount-wrap small"><span class="cur">${esc(curSymbol())}</span><input data-f="amount" inputmode="decimal" value="${esc(amt)}" style="width:${Math.max(4, amt.length + 1)}ch" autocomplete="off"></div>
      <div class="group">
        <label class="field"><span>Description</span><input data-f="name" dir="auto" value="${esc(e.name)}" placeholder="${e.type === 'transfer' ? 'Transfer' : 'Description'}" autocomplete="off"></label>
        ${e.type !== 'transfer' ? `<label class="field"><span>Category</span><select data-f="categoryId">${state.categories.filter(c => c.kind === kind).map(c => opt(c.id, c.name, e.categoryId)).join('')}</select></label>` : ''}
        <label class="field"><span>${e.type === 'income' ? 'Deposit to' : e.type === 'transfer' ? 'From' : 'Paid from'}</span><select data-f="accountId">${accOpts(e.accountId)}</select></label>
        ${e.type === 'transfer' ? `<label class="field"><span>To</span><select data-f="toAccountId">${accOpts(e.toAccountId, e.accountId)}</select></label>` : ''}
        <label class="field"><span>Date</span><input type="date" data-f="date" value="${esc(e.date)}"></label>
      </div>
      ${e.why && e.type !== 'transfer' ? `<p class="qa-why">Category: ${esc(e.why)}</p>` : ''}
    </div>`;
  };
  openSheet(`${sheetHead('Quick add', 'Add')}
    <textarea id="qa-text" class="qa-text" dir="auto" rows="3" placeholder="What did you spend? e.g. 5 JD falafel with cash, and 20 gas"></textarea>
    <p class="hint" style="margin:8px 4px 14px">Tap 🎤 on the keyboard and just talk. For Arabic, switch the keyboard to العربية first. Several things at once work: “… and …”, “… w …”, “… و …”.</p>
    <div id="qa-out"></div>`, sheet => {
    const ta = $('#qa-text', sheet);
    const out = $('#qa-out', sheet);
    const saveBtn = $('[data-x="save"]', sheet);
    focusNoScroll(ta);
    const draw = () => {
      saveBtn.disabled = !entries.length;
      saveBtn.textContent = entries.length > 1 ? `Add ${entries.length}` : 'Add';
      if (entries.length) out.innerHTML = entries.map(card).join('');
      else if (ta.value.trim()) out.innerHTML = `<div class="card"><div class="empty"><b>No amount yet</b>Say a number, like “5 JD”, “خمس ليرات” or “5amseh lera”.</div></div>`;
      else out.innerHTML = `<h2>Try saying</h2><div class="card">${QA_EXAMPLES.map(x => `<button type="button" class="qa-ex" data-ex="${esc(x)}">“${esc(x)}”</button>`).join('')}</div>`;
    };
    const reparse = () => {
      try { entries = MasareefParser.parse(ta.value, ctx()); }
      catch (err) { entries = []; console.error(err); }
      draw();
    };
    draw();
    let timer;
    ta.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(reparse, 250); });
    const field = (el, redraw) => {
      const c = el.closest('[data-i]'); if (!c) return;
      const e = entries[+c.dataset.i], f = el.dataset.f;
      if (!f) return;
      if (f === 'amount') { e.amount = parseAmount(el.value); el.style.width = Math.max(4, el.value.length + 1) + 'ch'; }
      else e[f] = el.value;
      if (f === 'categoryId') e.why = 'chosen by you';
      if (redraw && f === 'accountId' && e.type === 'transfer') { if (e.toAccountId === e.accountId) e.toAccountId = state.accounts.find(a => !a.archived && a.id !== e.accountId)?.id || ''; draw(); }
    };
    out.addEventListener('input', e => field(e.target, false));
    out.addEventListener('change', e => field(e.target, true));
    sheet.addEventListener('click', ev => {
      const ex = ev.target.closest('[data-ex]');
      if (ex) { ta.value = ex.dataset.ex; reparse(); return; }
      const qt = ev.target.closest('[data-qtype]');
      if (qt) {
        const e = entries[+qt.closest('[data-i]').dataset.i];
        e.type = qt.dataset.qtype;
        if (e.type === 'transfer') { e.toAccountId = e.toAccountId && e.toAccountId !== e.accountId ? e.toAccountId : state.accounts.find(a => !a.archived && a.id !== e.accountId)?.id || ''; }
        else {
          const kind = e.type === 'income' ? 'income' : 'expense';
          if (!state.categories.some(c => c.id === e.categoryId && c.kind === kind)) {
            const cs = state.categories.filter(c => c.kind === kind);
            e.categoryId = (cs.find(c => /^other/i.test(c.name)) || cs[0])?.id || null; e.why = '';
          }
        }
        draw(); return;
      }
      const del = ev.target.closest('[data-qdel]');
      if (del) { entries.splice(+del.closest('[data-i]').dataset.i, 1); draw(); return; }
      const x = ev.target.closest('[data-x]');
      if (!x) return;
      if (x.dataset.x === 'cancel') return closeSheet();
      if (x.dataset.x === 'save') {
        if (!entries.length) return;
        for (const e of entries) {
          if (!(e.amount > 0)) { toast('One of the amounts is missing'); return; }
          if (!e.date) { toast('Pick a date'); return; }
          if (e.type === 'transfer' && (!e.toAccountId || e.toAccountId === e.accountId)) { toast('A transfer needs two different accounts'); return; }
        }
        for (const e of entries) {
          const isT = e.type === 'transfer';
          const name = (e.name || '').trim() || (isT ? `To ${accName(e.toAccountId)}` : cat(e.categoryId)?.name || '');
          state.txns.push({
            id: uid(), created: Date.now(), type: e.type, amount: e.amount, name, date: e.date,
            accountId: e.accountId, toAccountId: isT ? e.toAccountId : null, categoryId: isT ? null : e.categoryId,
          });
          if (!isT && e.name) MasareefParser.learn(state.vocab, e.name, e.categoryId);
        }
        lastAccountId = entries[entries.length - 1].accountId;
        const n = entries.length;
        save(); closeSheet(); render();
        toast(n === 1 ? 'Added' : `Added ${n} entries`);
      }
    });
  });
}

/* ---- accounts ---- */
function accountSheet(a) {
  const b = balances();
  const f = {
    name: a?.name || '', type: a?.type || 'checking', color: a?.color || PALETTE[state.accounts.length % PALETTE.length],
    inTotal: a ? a.inTotal !== false : true, archived: !!a?.archived, aliases: a?.aliases || '',
    balance: a ? (b[a.id] || 0) : 0,
  };
  const isCredit = () => f.type === 'credit';
  const shown = () => { const v = isCredit() ? -f.balance : f.balance; return v ? amountStr(v) : ''; };
  function body() {
    return `${sheetHead(a ? 'Edit account' : 'New account')}
      <div class="group">
        <label class="field"><span>Name</span><input id="a-name" placeholder="e.g. Chase checking" value="${esc(f.name)}" autocomplete="off"></label>
        <label class="field"><span>Type</span><select id="a-type">${Object.entries(ACCOUNT_TYPES).map(([k, v]) => opt(k, v, f.type)).join('')}</select></label>
        <label class="field"><span>${isCredit() ? 'Amount owed' : 'Current balance'}</span><input id="a-bal" inputmode="decimal" placeholder="0.00" value="${esc(shown())}"></label>
        <label class="field"><span>Nicknames</span><input id="a-alias" dir="auto" placeholder="e.g. البنك, el bank" value="${esc(f.aliases)}" autocomplete="off"></label>
        <label class="field"><span style="width:auto">Include in total balance</span><span class="switch"><input type="checkbox" id="a-total" ${f.inTotal ? 'checked' : ''}><i></i></span></label>
      </div>
      <p class="hint">${a ? 'Changing the balance adds an adjustment so it matches your real account.' : 'Enter what is in this account right now.'}${isCredit() ? ' Card spending increases what you owe.' : ''} Nicknames are what you call it when talking to Quick add (comma separated).</p>
      <div class="group">${swatches(f.color)}</div>
      ${a ? `<label class="group field" style="display:flex"><span style="width:auto">Archived (hidden)</span><span class="switch"><input type="checkbox" id="a-arch" ${f.archived ? 'checked' : ''}><i></i></span></label>
      <button class="btn danger block" data-x="del">Delete account</button>` : ''}`;
  }
  openSheet('', sheet => {
    const read = () => {
      f.name = $('#a-name', sheet).value;
      f.type = $('#a-type', sheet).value;
      f.inTotal = $('#a-total', sheet).checked;
      f.aliases = $('#a-alias', sheet).value;
      if ($('#a-arch', sheet)) f.archived = $('#a-arch', sheet).checked;
    };
    const draw = () => { sheet.innerHTML = body(); bindSwatches($('.swatches', sheet), f); };
    draw();
    let typedBal = null;
    sheet.addEventListener('input', e => { if (e.target.id === 'a-bal') typedBal = e.target.value; });
    sheet.addEventListener('change', e => {
      if (e.target.id === 'a-type') {
        const wasCredit = isCredit();
        if (typedBal !== null) { const v = parseAmount(typedBal) || 0; f.balance = wasCredit ? -v : v; typedBal = null; }
        read(); draw();
      }
    });
    sheet.addEventListener('click', e => {
      const x = e.target.closest('[data-x]');
      if (!x) return;
      if (x.dataset.x === 'cancel') return closeSheet();
      if (x.dataset.x === 'del') {
        const used = state.txns.some(t => t.accountId === a.id || t.toAccountId === a.id) || state.schedules.some(s => s.accountId === a.id || s.toAccountId === a.id);
        if (used && !confirm(`"${a.name}" has transactions. Deleting it also deletes those transactions and scheduled items. Tip: use Archive instead to keep history.\n\nDelete anyway?`)) return;
        if (!used && !confirm(`Delete "${a.name}"?`)) return;
        state.txns = state.txns.filter(t => t.accountId !== a.id && t.toAccountId !== a.id);
        state.schedules = state.schedules.filter(s => s.accountId !== a.id && s.toAccountId !== a.id);
        state.accounts = state.accounts.filter(z => z !== a);
        if (filters.account === a.id) filters.account = 'all';
        save(); closeSheet(); render(); toast('Account deleted');
        return;
      }
      if (x.dataset.x === 'save') {
        read();
        if (!f.name.trim()) { toast('Give it a name'); return; }
        const raw = $('#a-bal', sheet).value.trim();
        let target = raw === '' ? 0 : parseAmount(raw);
        if (isNaN(target)) { toast('Balance is not a number'); return; }
        if (isCredit()) target = -target;
        if (!a) {
          state.accounts.push({ id: uid(), name: f.name.trim(), type: f.type, color: f.color, inTotal: f.inTotal, archived: false, opening: target, aliases: f.aliases.trim() });
        } else {
          Object.assign(a, { name: f.name.trim(), type: f.type, color: f.color, inTotal: f.inTotal, archived: f.archived, aliases: f.aliases.trim() });
          const diff = target - (balances()[a.id] || 0);
          if (diff) a.opening = (a.opening || 0) + diff;
        }
        save(); closeSheet(); render(); toast(a ? 'Saved' : 'Account added');
      }
    });
  });
}

/* ---- categories ---- */
function categorySheet(c, kind = 'expense') {
  const f = { name: c?.name || '', kind: c?.kind || kind, color: c?.color || PALETTE[state.categories.length % PALETTE.length] };
  openSheet(`${sheetHead(c ? 'Edit category' : 'New category')}
    <div class="group">
      <label class="field"><span>Name</span><input id="c-name" value="${esc(f.name)}" placeholder="e.g. Gym" autocomplete="off"></label>
      <label class="field"><span>Type</span><select id="c-kind">${opt('expense', 'Expense', f.kind)}${opt('income', 'Income', f.kind)}</select></label>
    </div>
    <div class="group">${swatches(f.color)}</div>
    ${c ? `<button class="btn danger block" data-x="del">Delete category</button>` : ''}`, sheet => {
    bindSwatches($('.swatches', sheet), f);
    if (!c) focusNoScroll($('#c-name', sheet));
    sheet.addEventListener('click', e => {
      const x = e.target.closest('[data-x]');
      if (!x) return;
      if (x.dataset.x === 'cancel') return closeSheet();
      if (x.dataset.x === 'del') {
        if (!confirm(`Delete "${c.name}"? Existing transactions become Uncategorized.`)) return;
        state.categories = state.categories.filter(z => z !== c);
        save(); closeSheet(); render(); return;
      }
      if (x.dataset.x === 'save') {
        const name = $('#c-name', sheet).value.trim();
        if (!name) { toast('Give it a name'); return; }
        const data = { name, kind: $('#c-kind', sheet).value, color: f.color };
        if (c) Object.assign(c, data); else state.categories.push({ id: uid(), ...data });
        save(); closeSheet(); render();
      }
    });
  });
}

/* ================= backup ================= */
async function exportJSON() {
  const name = `masareef-backup-${today()}.json`;
  const json = JSON.stringify({ app: 'masareef', exported: new Date().toISOString(), ...state }, null, 2);
  await shareFile(new File([json], name, { type: 'application/json' }));
  state.settings.lastBackup = today();
  save(); render();
}
async function exportCSV() {
  const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = [['Date', 'Type', 'Description', 'Category', 'Account', 'To account', 'Amount']];
  for (const t of sortedTxns()) rows.push([t.date, t.type, t.name, cat(t.categoryId)?.name || '', accName(t.accountId), t.toAccountId ? accName(t.toAccountId) : '', amountStr(t.type === 'expense' ? -t.amount : t.amount)]);
  await shareFile(new File([rows.map(r => r.map(q).join(',')).join('\n')], `masareef-transactions-${today()}.csv`, { type: 'text/csv' }));
}
async function shareFile(file) {
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return; }
    catch (e) { if (e.name === 'AbortError') throw e; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
$('#import-file').addEventListener('change', async e => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (!data || !Array.isArray(data.accounts) || !Array.isArray(data.txns)) throw new Error('Not a Masareef backup');
    if (!confirm(`Restore backup with ${data.accounts.length} accounts and ${data.txns.length} transactions? This replaces everything currently on this phone.`)) return;
    delete data.app; delete data.exported;
    state = normalize(data);
    await save(); runAutoPost(); render(); toast('Backup restored');
  } catch (err) { toast('Restore failed: ' + err.message); }
});

/* ================= actions ================= */
const ACTIONS = {
  tab: d => { view = d.v; if (view !== 'activity') { filters.account = 'all'; activityLimit = 150; } if (view === 'stats') statsMonth = null; render(); window.scrollTo(0, 0); },
  add: () => entrySheet({ mode: view === 'plan' ? 'scheduled' : 'paid' }),
  quick: () => quickAddSheet(),
  addSch: () => entrySheet({ mode: 'scheduled' }),
  editTxn: d => { const t = state.txns.find(x => x.id === d.id); t && entrySheet({ txn: t }); },
  editSch: d => { const s = state.schedules.find(x => x.id === d.id); s && entrySheet({ schedule: s }); },
  pay: d => {
    const s = state.schedules.find(x => x.id === d.id);
    if (!s) return;
    const t = today();
    postSchedule(s, s.nextDate > t ? t : (s.autoPost ? s.nextDate : t));
    save(); render();
    toast(`${s.name} recorded`);
  },
  acct: d => { filters.account = d.id; filters.type = 'all'; view = 'activity'; render(); window.scrollTo(0, 0); },
  addAcct: () => accountSheet(),
  editAcct: d => accountSheet(acc(d.id)),
  addCat: d => categorySheet(null, d.v),
  editCat: d => categorySheet(cat(d.id)),
  ftype: d => { filters.type = d.v; render(); },
  more: () => { activityLimit += 300; render(); },
  month: d => {
    const cur = monthKey(today());
    statsMonth = shiftMonth(statsMonth || cur, +d.v);
    if (statsMonth > cur) statsMonth = cur;
    render();
  },
  export: () => exportJSON().catch(() => {}),
  csv: () => exportCSV().catch(() => {}),
  import: () => $('#import-file').click(),
  wipe: async () => {
    if (!confirm('Erase ALL accounts, transactions and scheduled items from this phone? This cannot be undone.')) return;
    if (!confirm('Really erase everything? Make sure you have a backup.')) return;
    state = defaultState(); await save(); view = 'home'; render(); toast('All data erased');
  },
};
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (!el || el.closest('#sheet-root')) return;
  const fn = ACTIONS[el.dataset.act];
  if (fn) { e.preventDefault(); fn(el.dataset, el); }
});
document.addEventListener('change', e => {
  if (e.target.id === 'set-cur') { state.settings.currency = e.target.value; save(); render(); }
});

/* ================= toast ================= */
let toastTimer;
function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
}

/* ================= boot ================= */
(async function boot() {
  const loaded = await loadState();
  state = loaded ? normalize(loaded) : defaultState();
  if (!loaded) await save();
  runAutoPost();
  render();
  // Ask iOS to keep our storage even under storage pressure
  try { if (navigator.storage?.persist) await navigator.storage.persist(); } catch {}
  // Re-check scheduled items when the app comes back to the foreground on a new day
  let lastDay = today();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && today() !== lastDay) { lastDay = today(); runAutoPost(); render(); }
  });
  setupUpdates();
  try { if (sessionStorage.getItem('masareef-updated')) { sessionStorage.removeItem('masareef-updated'); toast('Masareef updated ✓'); } } catch {}
})();

/* Auto-update: check for a new version every time the app is opened or brought back,
   and reload into it as soon as it has downloaded (but never while you're typing in a sheet). */
let pendingUpdateReload = false;
function reloadForUpdate() {
  try { sessionStorage.setItem('masareef-updated', '1'); } catch {}
  location.reload();
}
function setupUpdates() {
  if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
  const hadController = !!navigator.serviceWorker.controller;
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloading) return; // first install: nothing to refresh
    if (document.body.classList.contains('sheet-open')) { pendingUpdateReload = true; return; }
    reloading = true;
    reloadForUpdate();
  });
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => {
    const check = () => reg.update().catch(() => {});
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
    window.addEventListener('focus', check);
    setInterval(check, 30 * 60 * 1000);
  }).catch(() => {});
}
