{
'use strict';
const E = window.Engine, CAT = E.CAT;
const $ = s => document.querySelector(s);
const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = n => (n < 0 ? '−' : '') + Math.abs(Math.round(n || 0)).toLocaleString('he-IL') + ' ₪';
const fmt2 = n => (n < 0 ? '−' : '') + Math.abs(n || 0).toLocaleString('he-IL', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ₪';
const HEB_M = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
const mName = m => m ? HEB_M[+m.slice(5, 7) - 1] + ' ' + m.slice(0, 4) : '';
const dShow = d => d ? d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(2, 4) : '';
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const catName = k => k ? (CAT[k] ? CAT[k].name : 'קטגוריה שנמחקה') : 'לא מסווג';
const catColor = k => k && CAT[k] ? CAT[k].color : '#c0c6cc';
const expCats = () => E.CATS.filter(c => c.kind !== 'income');
const incCats = () => E.CATS.filter(c => c.kind === 'income');
const globalCats = () => E.CATS.filter(c => !c.personal);
const NEW_OPT = '<option value="__new">＋ קטגוריה חדשה…</option>';
const PALETTE = ['#4263eb', '#12b886', '#f59f00', '#15aabf', '#845ef7', '#e64980', '#fd7e14', '#40c057', '#228be6', '#be4bdb'];
function applyCats() {
  E.setExtraCats((S.cfg.cats || []).concat(S.C && S.C.cats ? S.C.cats.map(c => Object.assign({}, c, { personal: true })) : []));
  E.buildIndex(S.cfg.extra || []);
}
const saveCfg = () => retry(() => S.db.doc('config/merchants').set(S.cfg));
const saveClientRules = () => retry(() => S.db.doc(P.rules(S.cid)).set({ rules: S.C.rules, cats: S.C.cats || [] }));
// יצירת קטגוריה חדשה: מחזיר את המפתח שלה, או null בביטול
async function createCategory(defKind) {
  const canG = S.owner, canP = !!S.cid;
  const ok = await modal('קטגוריה חדשה',
    '<div class="form" style="grid-template-columns:1fr"><label class="f">שם הקטגוריה<input type="text" id="nc-name" placeholder="למשל: חנות ערב שבת" maxlength="40"></label>' +
    '<label class="f">סוג<select id="nc-kind"><option value="expense"' + (defKind === 'income' ? '' : ' selected') + '>הוצאה</option><option value="income"' + (defKind === 'income' ? ' selected' : '') + '>הכנסה</option></select></label>' +
    '<fieldset style="border:0;padding:0;margin:0;display:grid;gap:6px"><legend style="font-weight:500;padding:0 0 4px">למי הקטגוריה זמינה?</legend>' +
    (canP ? '<label><input type="radio" name="nc-scope" value="personal" checked> רק ללקוח הזה</label>' : '') +
    (canG ? '<label><input type="radio" name="nc-scope" value="global"' + (canP ? '' : ' checked') + '> לכל הלקוחות</label>' : '') + '</fieldset></div>',
    [{ label: 'יצירה', value: true }, { label: 'ביטול', value: false }]);
  if (!ok) return null;
  const name = $('#nc-name').value.trim(); if (!name) { toast('צריך לכתוב שם לקטגוריה'); return null; }
  const dup = E.CATS.find(c => E.norm(c.name) === E.norm(name)); if (dup) { toast('הקטגוריה כבר קיימת'); return dup.key; }
  const sc = (document.querySelector('input[name=nc-scope]:checked') || {}).value || (canP ? 'personal' : 'global');
  const kind = $('#nc-kind').value, personal = sc === 'personal';
  const cat = { key: (personal ? 'p_' : 'x_') + uid(), name, kind, color: PALETTE[E.CATS.filter(c => c.custom).length % PALETTE.length] };
  try {
    if (personal) { S.C.cats = (S.C.cats || []).concat([cat]); await saveClientRules(); }
    else { S.cfg.cats = (S.cfg.cats || []).concat([cat]); await saveCfg(); }
    applyCats(); toast('הקטגוריה "' + name + '" נוצרה'); return cat.key;
  } catch (e) { dbErr(e); return null; }
}

// MODE 'admins': כמה מנהלים (בעלים + עורכים), בלי כניסת לקוחות. MODE 'clients': מנהל אחד ולקוחות שנכנסים בעצמם.
const MODE = 'admins';
const S = { db: null, user: null, me: null, owner: false, cfg: { rules: {}, extra: [] }, clients: [], cid: null, C: null, month: null, charts: [], pending: null };

function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('on'), 3600); }
function modal(title, bodyHTML, actions) {
  return new Promise(res => {
    $('#modal-title').textContent = title; $('#modal-body').innerHTML = bodyHTML;
    const a = $('#modal-actions'); a.innerHTML = '';
    actions.forEach((x, i) => { const b = document.createElement('button'); b.className = 'btn ' + (x.cls || (i ? 'sec' : '')); b.textContent = x.label; b.onclick = () => { $('#modal').hidden = true; res(x.value); }; a.appendChild(b); });
    $('#modal').hidden = false; a.firstChild && a.firstChild.focus();
  });
}
const confirmBox = (t, b) => modal(t, '<p>' + esc(b) + '</p>', [{ label: 'כן, להמשיך', value: true, cls: 'red' }, { label: 'ביטול', value: false }]);

// ---------- גישה לנתונים ----------
const P = {
  client: id => 'clients/' + id,
  months: id => 'clients/' + id + '/months',
  loans: id => 'clients/' + id + '/loans',
  imports: id => 'clients/' + id + '/imports',
  rules: id => 'clients/' + id + '/meta/rules'
};
async function retry(fn) { try { return await fn(); } catch (e) { if (e && e.code === 'unavailable') { await new Promise(r => setTimeout(r, 600 + Math.random() * 600)); return fn(); } throw e; } }
function dbErr(e) {
  console.error(e);
  if (e && e.code === 'quota_exceeded') toast('נגמר המקום במאגר הנתונים. צריך למחוק נתונים ישנים.');
  else if (e && e.code === 'invalid_argument') toast('אין הרשאה לשמור כאן, או שהנתונים גדולים מדי.');
  else toast('השמירה נכשלה. נסה שוב בעוד רגע.');
}
async function loadCfg() {
  const s = await retry(() => S.db.doc('config/merchants').get());
  S.cfg = s.exists ? Object.assign({ rules: {}, extra: [] }, s.data()) : { rules: {}, extra: [] };
  applyCats();
}
async function loadClients() {
  const q = await retry(() => S.db.collection('clients').get());
  S.clients = q.docs.map(d => Object.assign({ id: d.id }, d.data()));
  S.clients.sort((a, b) => (a.name || '').localeCompare(b.name || '', 'he'));
}
async function loadClient(cid) {
  const [p, ms, ls, is, rs] = await Promise.all([
    retry(() => S.db.doc(P.client(cid)).get()),
    retry(() => S.db.collection(P.months(cid)).get()),
    retry(() => S.db.collection(P.loans(cid)).get()),
    retry(() => S.db.collection(P.imports(cid)).get()),
    retry(() => S.db.doc(P.rules(cid)).get())
  ]);
  const months = {};
  ms.docs.forEach(d => { months[d.id] = (d.data().tx || []).map(t => Object.assign({}, t, { m: d.id })); });
  S.cid = cid;
  S.C = {
    profile: p.exists ? p.data() : null, months,
    loans: ls.docs.map(d => Object.assign({ id: d.id }, d.data())),
    imports: is.docs.map(d => Object.assign({ id: d.id }, d.data())).sort((a, b) => (b.at || '').localeCompare(a.at || '')),
    rules: rs.exists ? (rs.data().rules || {}) : {},
    cats: rs.exists ? (rs.data().cats || []) : []
  };
  applyCats();
  const ks = Object.keys(months).sort();
  if (!S.month || !months[S.month]) S.month = ks[ks.length - 1] || new Date().toISOString().slice(0, 7);
}
const allTx = () => Object.values(S.C.months).flat();
const ruleSets = () => [S.C ? S.C.rules : {}, S.cfg.rules || {}];
async function saveMonths(ms) {
  for (const m of ms) {
    const tx = (S.C.months[m] || []).map(({ m: _, ...t }) => t);
    if (!tx.length) { await retry(() => S.db.doc(P.months(S.cid) + '/' + m).delete()); delete S.C.months[m]; }
    else await retry(() => S.db.doc(P.months(S.cid) + '/' + m).set({ tx }));
  }
  await saveSummary();
}
async function saveSummary() {
  const sum = E.summarize(allTx());
  const keys = Object.keys(sum.months).sort().slice(-24);
  const months = {}; keys.forEach(k => months[k] = sum.months[k]);
  const loanBal = Math.round(S.C.loans.reduce((a, l) => a + (+l.balance || 0), 0));
  const loanPay = Math.round(S.C.loans.reduce((a, l) => a + (E.schedule(l)[0] || { pay: 0 }).pay, 0));
  const summary = { months, uncat: sum.uncat, pendingCards: sum.pendingCards, pendingAmt: sum.pendingAmt, loanBal, loanPay, at: new Date().toISOString() };
  await retry(() => S.db.doc(P.client(S.cid)).update({ summary }));
  S.C.profile.summary = summary;
}

// ---------- ניווט ----------
const IC = {
  home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  upload: '<path d="M12 16V4m0 0l-5 5m5-5l5 5M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  loan: '<rect x="2" y="6" width="20" height="13" rx="3"/><path d="M2 10h20M6 15h4"/>',
  file: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M9 14l2 2 4-4"/>',
  grid: '<rect x="3" y="3" width="7" height="9" rx="2"/><rect x="14" y="3" width="7" height="5" rx="2"/><rect x="14" y="12" width="7" height="9" rx="2"/><rect x="3" y="16" width="7" height="5" rx="2"/>',
  users: '<circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0 1 14 0M16 4a4 4 0 0 1 0 8M22 21a7 7 0 0 0-5-6.7"/>',
  tag: '<path d="M20 12l-8 8-9-9V3h8z"/><circle cx="7.5" cy="7.5" r="1.5"/>',
  in: '<path d="M12 19V5m0 14l-6-6m6 6l6-6"/>', out: '<path d="M12 5v14m0-14l-6 6m6-6l6 6"/>'
};
const icon = k => '<svg class="i" viewBox="0 0 24 24" aria-hidden="true">' + IC[k] + '</svg>';
const CLIENT_MENU = [
  { t: 'סקירה כללית', ic: 'home', items: [['overview', 'הדשבורד']] },
  { t: 'תנועות', ic: 'list', items: [['tx-bank', 'עובר ושב'], ['tx-credit', 'כרטיסי אשראי'], ['tx-uncat', 'לא מסווגות', 'uncat'], ['tx-manual', 'הזנה ידנית'], ['tx-rules', 'סיווגים אישיים']] },
  { t: 'ייבוא קבצים', ic: 'upload', items: [['import-bank', 'עובר ושב'], ['import-credit', 'פירוט אשראי', 'cards'], ['import-history', 'היסטוריה']] },
  { t: 'ניתוחים', ic: 'chart', items: [['compare-month', 'השוואה חודשית'], ['compare-year', 'מאזן שנתי'], ['by-category', 'לפי קטגוריות']] },
  { t: 'הלוואות', ic: 'loan', items: [['loans', 'ההלוואות שלי'], ['loan-new', 'הוספת הלוואה']] },
  { t: 'ייצוא לאקסל', ic: 'file', items: [['export', 'ייצוא']] }
];
const ADMIN_MENU = [
  { t: 'לוח בקרה', ic: 'grid', items: [['admin', 'כל הלקוחות']] },
  { t: 'לקוחות', ic: 'users', items: [['clients', 'רשימת לקוחות'], ['client-new', 'לקוח חדש']] },
  { t: 'בתי עסק וסיווג', ic: 'tag', items: [['merchants', 'קטגוריות ובתי עסק'], ['merchants-import', 'ייבוא רשימה מאקסל'], ['rules', 'כללים כלליים']] },
  { t: 'ייצוא כללי', ic: 'file', items: [['admin-export', 'ייצוא כל הלקוחות']] }
];
const CLIENT_ROUTES = new Set(CLIENT_MENU.flatMap(g => g.items.map(i => i[0])));
function renderNav(route) {
  const sum = S.C && S.C.profile && S.C.profile.summary || {};
  const badge = { uncat: sum.uncat, cards: sum.pendingCards };
  const link = g => {
    const act = g.items.some(i => i[0] === route);
    const b = g.items.reduce((a, i) => a + (i[2] && badge[i[2]] ? badge[i[2]] : 0), 0);
    return '<a href="#' + g.items[0][0] + '" class="' + (act ? 'active' : '') + '"' + (act ? ' aria-current="page"' : '') + '><span class="ni">' + icon(g.ic) + '</span>' + esc(g.t) + (b ? '<span class="badge" aria-label="' + b + ' דורשים טיפול">' + b + '</span>' : '') + '</a>';
  };
  let h = '';
  if (S.owner) h += '<div class="nav-label">ניהול</div>' + ADMIN_MENU.map(link).join('');
  if (S.cid) h += (S.owner ? '<div class="nav-label">תיק הלקוח</div>' : '') + CLIENT_MENU.map(link).join('');
  $('#nav').innerHTML = h;
  const grp = ADMIN_MENU.concat(CLIENT_MENU).find(g => g.items.some(i => i[0] === route));
  $('#tabs').innerHTML = grp && grp.items.length > 1 ? grp.items.map(i => '<a href="#' + i[0] + '" class="' + (i[0] === route ? 'active' : '') + '"' + (i[0] === route ? ' aria-current="page"' : '') + '>' + esc(i[1]) + (i[2] && badge[i[2]] ? ' <span class="badge">' + badge[i[2]] + '</span>' : '') + '</a>').join('') : '';
  const nm = S.C && S.C.profile && S.C.profile.name || '';
  $('#ctx').innerHTML = S.owner && S.cid ? '<div class="chip"><span class="av" aria-hidden="true">' + esc(nm.replace(/^משפחת\s*/, '').slice(0, 1)) + '</span><div><small>תיק לקוח פתוח</small><b>' + esc(nm) + '</b></div></div><button class="ghost" id="close-client" type="button">סגירת התיק</button>' : '';
  const cc = $('#close-client'); if (cc) cc.onclick = () => { S.cid = null; S.C = null; try { sessionStorage.removeItem('cid'); } catch (e) {} location.hash = 'admin'; };
}

function clearCharts() { S.charts.forEach(c => c.destroy()); S.charts = []; }
async function route() {
  const r = (location.hash || '').slice(1);
  if (!r || r === 'welcome') { showWelcome(); return; }
  if (!S.db) { showWelcome(); return; }
  $('#welcome').hidden = true; $('#app').hidden = false;
  $('#side').classList.remove('open');
  clearCharts();
  applyCats();
  const main = $('#main');
  if (!S.owner && !S.cid) { // לקוח ללא תיק – הרשמה
    renderNav(''); $('#tabs').innerHTML = ''; crumbs('ברוכים הבאים'); main.innerHTML = viewRegister(); bindRegister(); return;
  }
  if (CLIENT_ROUTES.has(r) && !S.cid) { location.hash = 'clients'; return; }
  if (!S.owner && !CLIENT_ROUTES.has(r)) { location.hash = 'overview'; return; }
  renderNav(r);
  const V = VIEWS[r] || VIEWS[S.owner ? 'admin' : 'overview'];
  try { await V(main); } catch (e) { console.error(e); main.innerHTML = '<div class="card empty"><strong>משהו השתבש בטעינת המסך</strong>נסה לרענן את הדף.</div>'; }
  main.focus({ preventScroll: true }); window.scrollTo(0, 0);
}
function crumbs(t, sub) { $('#crumbs').innerHTML = '<b>' + esc(t) + '</b>' + (sub ? ' · ' + esc(sub) : ''); }
function head(title, sub, actions) { return '<div class="page-h"><div><h1>' + esc(title) + '</h1>' + (sub ? '<p>' + sub + '</p>' : '') + '</div><div class="row">' + (actions || '') + '</div></div>'; }
function monthPicker() {
  const ks = Object.keys(S.C.months).sort().reverse();
  if (!ks.length) return '';
  return '<label class="f" style="min-width:180px"><span class="mut">חודש</span><select id="mpick">' + ks.map(k => '<option value="' + k + '"' + (k === S.month ? ' selected' : '') + '>' + mName(k) + '</option>').join('') + '</select></label>';
}
function bindMonth(cb) { const s = $('#mpick'); if (s) s.onchange = () => { S.month = s.value; cb(); }; }

// ---------- התראות אשראי וסיווג ----------
function alertsHTML() {
  const tx = allTx().filter(t => !t.hid);
  const lumps = tx.filter(t => t.cat === 'credit_card');
  const unc = tx.filter(t => !t.cat);
  let h = '';
  if (lumps.length) {
    const tot = lumps.reduce((a, t) => a - t.amt, 0);
    h += '<div class="alert red"><span class="ic" aria-hidden="true">!</span><div><strong>יש בעובר ושב ' + lumps.length + ' חיובי אשראי מרוכזים, בסך ' + fmt(tot) + '</strong><p>כדי לראות על מה הלך הכסף, צריך להעלות גם את קובץ פירוט האשראי מהבנק או מחברת האשראי. אחרי ההעלאה החיוב המרוכז יורד מהעובר ושב אוטומטית, כדי שלא ייספר פעמיים. עד אז הוא נשאר ונספר כהוצאה.</p><a class="btn sm red" href="#import-credit">העלאת קובץ אשראי</a></div></div>';
  }
  if (unc.length) h += '<div class="alert gray"><span class="ic" aria-hidden="true">?</span><div><strong>' + unc.length + ' תנועות עדיין לא מסווגות</strong><p>שיוך אחד מספיק: המערכת זוכרת את בית העסק ומסווגת אותו לבד בפעם הבאה.</p><a class="btn sm sec" href="#tx-uncat">לסיווג התנועות</a></div></div>';
  return h;
}

// ---------- דשבורד לקוח ----------
const VIEWS = {};
VIEWS.overview = async main => {
  crumbs('סקירה כללית', S.C.profile.name);
  const sum = E.summarize(allTx());
  const ks = Object.keys(sum.months).sort();
  if (!ks.length) {
    main.innerHTML = head('שלום ' + esc(S.C.profile.name), 'עדיין אין נתונים. מתחילים מהעלאת דף עובר ושב.') +
      '<div class="grid g3 start"><a class="card" href="#import-bank"><span class="si">' + icon('upload') + '</span><h2>1. ייבוא עובר ושב</h2><p class="mut">קובץ CSV, אקסל או PDF מהבנק.</p></a><a class="card" href="#import-credit"><span class="si">' + icon('loan') + '</span><h2>2. ייבוא פירוט אשראי</h2><p class="mut">כדי לפרק את החיובים המרוכזים.</p></a><a class="card" href="#tx-manual"><span class="si">' + icon('list') + '</span><h2>3. הזנה ידנית</h2><p class="mut">הכנסות או הוצאות במזומן.</p></a></div>';
    return;
  }
  const m = S.month, cur = sum.months[m] || { inc: 0, exp: 0, cats: {} };
  const prevK = ks[ks.indexOf(m) - 1], prev = prevK ? sum.months[prevK] : null;
  const net = cur.inc - cur.exp;
  const delta = (a, b) => b == null ? '' : (a - b >= 0 ? '+' : '−') + Math.abs(Math.round(a - b)).toLocaleString('he-IL') + ' ₪ מול ' + HEB_M[+prevK.slice(5) - 1];
  const last12 = ks.slice(-12);
  const avgNet = last12.reduce((a, k) => a + sum.months[k].inc - sum.months[k].exp, 0) / last12.length;
  const loanBal = S.C.loans.reduce((a, l) => a + (+l.balance || 0), 0);
  const cats = Object.entries(cur.cats).filter(([k, v]) => v > 0 && !(CAT[k] && CAT[k].kind === 'income')).sort((a, b) => b[1] - a[1]);
  const maxC = cats.length ? cats[0][1] : 1;
  const verdict = net >= 0 ? 'החודש נשאר עודף של ' + fmt(net) : 'החודש ההוצאות עברו את ההכנסות ב-' + fmt(-net);
  main.innerHTML = head(verdict, mName(m) + ' · ממוצע מאזן חודשי ב-' + last12.length + ' החודשים האחרונים: <b class="' + (avgNet >= 0 ? 'pos' : 'neg') + '">' + fmt(avgNet) + '</b>', monthPicker()) +
    alertsHTML() +
    '<div class="hero"><div class="readout"><div><div class="lbl">מאזן ' + mName(m) + '</div><div class="big">' + fmt(net) + '</div></div><div class="pill">' + (prev ? delta(net, prev.inc - prev.exp) : 'החודש הראשון במערכת') + '</div></div>' +
    '<div class="strips"><div class="strip"><span class="si in">' + icon('in') + '</span><div class="tx"><div class="mut">הכנסות</div><div class="d">' + (prev ? delta(cur.inc, prev.inc) : '') + '</div></div><div class="v pos">' + fmt(cur.inc) + '</div></div>' +
    '<div class="strip"><span class="si out">' + icon('out') + '</span><div class="tx"><div class="mut">הוצאות</div><div class="d">' + (prev ? delta(cur.exp, prev.exp) : '') + '</div></div><div class="v">' + fmt(cur.exp) + '</div></div>' +
    '<div class="strip"><span class="si ln">' + icon('loan') + '</span><div class="tx"><div class="mut">יתרת הלוואות</div><div class="d">' + S.C.loans.length + ' הלוואות</div></div><div class="v">' + fmt(loanBal) + '</div></div></div></div>' +
    '<div class="grid g2"><div class="card"><h2>הכנסות מול הוצאות, 12 חודשים</h2><div class="fig"><canvas id="ch1" aria-label="תרשים הכנסות מול הוצאות"></canvas></div></div>' +
    '<div class="card"><h2>לאן הלך הכסף ב' + HEB_M[+m.slice(5) - 1] + '</h2><div class="bars">' + (cats.map(([k, v]) => '<div class="bar"><span><span class="dot" style="background:' + catColor(k === 'none' ? null : k) + '"></span>' + esc(catName(k === 'none' ? null : k)) + '</span><span class="t"><i style="width:' + (v / maxC * 100).toFixed(1) + '%;background:' + catColor(k === 'none' ? null : k) + '"></i></span><span class="n">' + fmt(v) + '</span></div>').join('') || '<p class="mut">אין הוצאות בחודש זה.</p>') + '</div></div></div>';
  bindMonth(() => VIEWS.overview(main));
  if (window.Chart) {
    const ink = getComputedStyle(document.body).color;
    S.charts.push(new Chart($('#ch1'), { type: 'bar', data: { labels: last12.map(k => HEB_M[+k.slice(5) - 1].slice(0, 3) + ' ' + k.slice(2, 4)), datasets: [{ label: 'הכנסות', data: last12.map(k => sum.months[k].inc), backgroundColor: '#12b886', borderRadius: 8, maxBarThickness: 26 }, { label: 'הוצאות', data: last12.map(k => sum.months[k].exp), backgroundColor: '#91a7ff', borderRadius: 8, maxBarThickness: 26 }] }, options: { maintainAspectRatio: false, plugins: { legend: { rtl: true, labels: { color: ink, font: { family: 'Heebo' } } }, tooltip: { rtl: true, callbacks: { label: c => c.dataset.label + ': ' + fmt(c.raw) } } }, scales: { x: { ticks: { color: ink, font: { family: 'Heebo' } }, grid: { display: false } }, y: { position: 'right', ticks: { color: ink, callback: v => v.toLocaleString('he-IL') } } } } }));
  }
};

// ---------- טבלת תנועות ----------
function catSelect(t) {
  const opts = (t.amt > 0 && t.src !== 'credit' ? incCats().concat(expCats()) : expCats().concat(incCats())).filter(c => c.kind !== 'card' || t.src === 'bank');
  return '<select data-cat="' + esc(t.id) + '" aria-label="קטגוריה"><option value="">לא מסווג</option>' + opts.map(c => '<option value="' + c.key + '"' + (t.cat === c.key ? ' selected' : '') + '>' + esc(c.name) + '</option>').join('') + NEW_OPT + '</select>';
}
function txTable(list) {
  if (!list.length) return '<div class="card empty"><strong>אין תנועות להצגה</strong>אפשר לייבא קובץ או להזין תנועה ידנית.</div>';
  list = list.slice().sort((a, b) => b.d.localeCompare(a.d));
  const shown = list.slice(0, 600);
  return '<div class="tbl"><table class="stack"><thead><tr><th>תאריך</th><th>תיאור</th><th>קטגוריה</th><th class="n">סכום</th><th>מקור</th><th></th></tr></thead><tbody>' +
    shown.map(t => '<tr class="' + (t.hid ? 'hid' : '') + '"><td>' + dShow(t.d) + '</td><td>' + esc(t.desc) + (t.hid ? ' <span class="tag">הוחלף בפירוט האשראי</span>' : '') + (t.cat === 'credit_card' && !t.hid ? ' <span class="tag red">ממתין לקובץ אשראי</span>' : '') + '</td><td>' + (t.hid ? esc(catName(t.cat)) : catSelect(t)) + '</td><td class="n ' + (t.amt >= 0 ? 'pos' : '') + '">' + fmt2(t.amt) + '</td><td><span class="tag">' + ({ bank: 'עו"ש', credit: 'אשראי', manual: 'ידני' }[t.src] || '') + '</span></td><td><button class="btn sm sec" data-del="' + esc(t.id) + '" aria-label="מחיקת התנועה">מחיקה</button></td></tr>').join('') +
    '</tbody></table></div>' + (list.length > shown.length ? '<p class="mut">מוצגות 600 התנועות האחרונות מתוך ' + list.length + '.</p>' : '');
}
function bindTx(main, rerender) {
  main.querySelectorAll('select[data-cat]').forEach(s => s.onchange = async () => { let v = s.value; if (v === '__new') { const t0 = allTx().find(x => x.id === s.dataset.cat); const k = await createCategory(t0 && t0.amt > 0 ? 'income' : 'expense'); if (!k) { rerender(); return; } v = k; } setCategory(s.dataset.cat, v || null, rerender); });
  main.querySelectorAll('button[data-del]').forEach(b => b.onclick = async () => {
    if (!await confirmBox('מחיקת תנועה', 'למחוק את התנועה הזו?')) return;
    const t = allTx().find(x => x.id === b.dataset.del); if (!t) return;
    S.C.months[t.m] = S.C.months[t.m].filter(x => x.id !== t.id);
    try { await saveMonths([t.m]); toast('התנועה נמחקה'); rerender(); } catch (e) { dbErr(e); }
  });
}
async function setCategory(id, cat, rerender) {
  const t = allTx().find(x => x.id === id); if (!t) return;
  const key = E.merchantKey(t.desc);
  const same = allTx().filter(x => x.id !== id && !x.hid && E.merchantKey(x.desc) === key && x.cat !== cat);
  const touched = new Set([t.m]);
  let scope = 'one';
  if (cat && key) {
    const personalCat = !!(CAT[cat] && CAT[cat].personal);
    const btns = [];
    if (S.owner && !personalCat) btns.push({ label: 'לכל הלקוחות', value: 'global' });
    btns.push({ label: 'רק ללקוח הזה', value: 'client' }, { label: 'רק לתנועה הזו', value: 'one' }, { label: 'ביטול', value: null });
    scope = await modal('איך לשמור את הסיווג?',
      '<p>"' + esc(t.desc) + '" ← <b>' + esc(catName(cat)) + '</b></p><p class="mut">' + (S.owner && !personalCat ? '"לכל הלקוחות": כל לקוח שיש לו בית עסק כזה יסווג אותו כך אוטומטית.<br>' : '') + '"רק ללקוח הזה": נשמר רק בתיק הזה, ויגבר על הסיווג הכללי.<br>' + (same.length ? 'בשני המקרים הראשונים יסווגו גם ' + same.length + ' תנועות דומות בתיק הזה.' : '') + '</p>', btns);
    if (scope === null) { rerender && rerender(); return; }
  }
  t.cat = cat; t.manual = true;
  if (scope !== 'one') same.forEach(x => { x.cat = cat; touched.add(x.m); });
  try {
    if (cat && key && scope !== 'one') {
      if (scope === 'global') { S.cfg.rules = S.cfg.rules || {}; S.cfg.rules[key] = cat; if (S.C.rules[key]) delete S.C.rules[key]; await saveCfg(); await saveClientRules(); }
      else { S.C.rules[key] = cat; await saveClientRules(); }
    }
    await saveMonths([...touched]);
    toast(scope === 'global' ? 'נשמר לכל הלקוחות' : scope === 'client' ? 'נשמר בתיק הזה בלבד' : 'נשמר');
    rerender && rerender();
  } catch (e) { dbErr(e); }
}
function txView(title, filter, sub) {
  return async main => {
    crumbs('תנועות', title);
    const draw = () => {
      const q = (($('#q') || {}).value || '').trim();
      let list = allTx().filter(filter);
      const mSel = ($('#mf') || {}).value || 'all';
      if (mSel !== 'all') list = list.filter(t => t.m === mSel);
      if (q) list = list.filter(t => E.norm(t.desc).includes(E.norm(q)));
      const vis = list.filter(t => !t.hid);
      $('#tx-sum').innerHTML = vis.length + ' תנועות · הכנסות <b class="pos">' + fmt(vis.filter(t => t.amt > 0).reduce((a, t) => a + t.amt, 0)) + '</b> · הוצאות <b class="neg">' + fmt(vis.filter(t => t.amt < 0).reduce((a, t) => a - t.amt, 0)) + '</b>';
      $('#tx-body').innerHTML = txTable(list); bindTx($('#tx-body'), draw);
    };
    const ks = Object.keys(S.C.months).sort().reverse();
    main.innerHTML = head(title, sub || '') + (filter.name === 'uncat' ? '' : alertsHTML()) +
      '<div class="row" style="margin-bottom:12px"><label class="f" style="flex:1;min-width:200px"><span class="mut">חיפוש</span><input id="q" type="search" placeholder="שם בית עסק…"></label><label class="f" style="min-width:180px"><span class="mut">חודש</span><select id="mf"><option value="all">כל החודשים</option>' + ks.map(k => '<option value="' + k + '">' + mName(k) + '</option>').join('') + '</select></label></div><p id="tx-sum" class="mut"></p><div id="tx-body"></div>';
    $('#q').oninput = draw; $('#mf').onchange = draw; draw();
  };
}
function uncat(t) { return !t.cat && !t.hid; }
VIEWS['tx-bank'] = txView('עובר ושב', t => t.src === 'bank', 'כל התנועות שנקלטו מדפי הבנק. חיובי אשראי שהוחלפו בפירוט מופיעים מחוקים ואינם נספרים.');
VIEWS['tx-credit'] = txView('כרטיסי אשראי', t => t.src === 'credit', 'פירוט העסקאות מכל כרטיסי האשראי, לפי חודש החיוב.');
VIEWS['tx-uncat'] = txView('תנועות לא מסווגות', uncat, 'בחר קטגוריה לכל תנועה. המערכת תזכור את הבחירה לבית העסק הזה.');

VIEWS['tx-manual'] = async main => {
  crumbs('תנועות', 'הזנה ידנית');
  const today = new Date().toISOString().slice(0, 10);
  main.innerHTML = head('הזנה ידנית', 'הכנסה או הוצאה שלא מופיעה בבנק, למשל מזומן.') +
    '<form class="card" id="mf"><div class="form"><label class="f">סוג<select id="m-type"><option value="exp">הוצאה</option><option value="inc">הכנסה</option></select></label><label class="f">תאריך<input type="date" id="m-d" value="' + today + '" required></label><label class="f">תיאור / בית עסק<input type="text" id="m-desc" required placeholder="למשל: מכולת השכונה"></label><label class="f">סכום בש"ח<input type="number" id="m-amt" min="0.01" step="0.01" required inputmode="decimal"></label><label class="f">קטגוריה<select id="m-cat"></select></label></div><p class="mut" id="m-hint"></p><button class="btn" type="submit">שמירת התנועה</button></form>' +
    '<h2 style="margin-top:24px">תנועות שהוזנו ידנית</h2><div id="man-list"></div>';
  const fill = () => { const inc = $('#m-type').value === 'inc'; const cur = $('#m-cat').value; $('#m-cat').innerHTML = '<option value="">אוטומטי לפי התיאור</option>' + (inc ? incCats() : expCats().filter(c => c.kind !== 'card')).map(c => '<option value="' + c.key + '">' + esc(c.name) + '</option>').join('') + NEW_OPT; $('#m-cat').value = cur; };
  const hint = () => { const a = ($('#m-type').value === 'inc' ? 1 : -1) * (+$('#m-amt').value || 1); const r = E.categorize($('#m-desc').value, a, 'manual', ruleSets()); $('#m-hint').textContent = $('#m-desc').value ? 'סיווג אוטומטי: ' + catName(r.cat) : ''; };
  fill(); $('#m-cat').onchange = async () => { if ($('#m-cat').value !== '__new') return; const k = await createCategory($('#m-type').value === 'inc' ? 'income' : 'expense'); fill(); $('#m-cat').value = k || ''; }; $('#m-type').onchange = () => { fill(); hint(); }; $('#m-desc').oninput = hint;
  const list = () => { $('#man-list').innerHTML = txTable(allTx().filter(t => t.src === 'manual')); bindTx($('#man-list'), list); };
  list();
  $('#mf').onsubmit = async e => {
    e.preventDefault();
    const amt = ($('#m-type').value === 'inc' ? 1 : -1) * Math.abs(+$('#m-amt').value);
    const d = $('#m-d').value, desc = $('#m-desc').value.trim();
    if (!d || !desc || !amt) return;
    const cat = $('#m-cat').value || E.categorize(desc, amt, 'manual', ruleSets()).cat;
    const m = d.slice(0, 7);
    (S.C.months[m] = S.C.months[m] || []).push({ id: uid(), d, desc, amt, cat, src: 'manual', m });
    try { await saveMonths([m]); toast('התנועה נשמרה'); $('#m-desc').value = ''; $('#m-amt').value = ''; $('#m-hint').textContent = ''; list(); } catch (er) { dbErr(er); }
  };
};

// ---------- ייבוא ----------
async function readFile(file, src) {
  const name = file.name.toLowerCase();
  const buf = await file.arrayBuffer();
  if (name.endsWith('.pdf')) {
    if (!window.pdfjsLib) throw new Error('רכיב קריאת PDF לא נטען');
    pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(buf), isEvalSupported: false }).promise;
    const lines = [];
    for (let p = 1; p <= pdf.numPages; p++) {
      const tc = await (await pdf.getPage(p)).getTextContent();
      const rows = {};
      tc.items.forEach(it => { if (!it.str.trim()) return; const y = Math.round(it.transform[5] / 3); (rows[y] = rows[y] || []).push({ x: it.transform[4], s: it.str }); });
      Object.keys(rows).sort((a, b) => b - a).forEach(y => lines.push(rows[y].sort((a, b) => b.x - a.x).map(i => i.s).join(' ')));
    }
    return { tx: E.linesToTx(lines, src), text: lines.join('\n'), kind: 'PDF' };
  }
  let rows;
  if (name.endsWith('.csv') || name.endsWith('.txt')) rows = E.parseCSV(E.decodeText(buf));
  else {
    if (!window.XLSX) throw new Error('רכיב קריאת אקסל לא נטען');
    const wb = XLSX.read(buf, { type: 'array', cellDates: true });
    rows = [];
    wb.SheetNames.forEach(sn => { rows = rows.concat(XLSX.utils.sheet_to_json(wb.Sheets[sn], { header: 1, raw: true, defval: '' })); });
  }
  const info = {};
  return { tx: E.rowsToTx(rows, src, info), info, text: rows.slice(0, 15).map(r => r.join(' ')).join('\n'), rows, kind: name.endsWith('.csv') ? 'CSV' : 'אקסל' };
}
function dirSummary(use, info) {
  const inc = use.filter(r => r.amt > 0), exp = use.filter(r => r.amt < 0);
  const sum = a => a.reduce((x, r) => x + Math.abs(r.amt), 0);
  const how = { balance: 'לפי היתרה הרצה בקובץ', columns: 'לפי עמודות חובה וזכות', direction: 'לפי עמודת הסימון בקובץ', signed: 'לפי הסימן של הסכום' }[info && info.by] || '';
  const bad = info && info.suspicious && !(inc.length && exp.length);
  return '<div class="alert ' + (bad ? 'red' : 'ok') + '"><span class="ic" aria-hidden="true">' + (bad ? '!' : '✓') + '</span><div><strong>זוהו ' + inc.length + ' הכנסות (' + fmt(sum(inc)) + ') ו-' + exp.length + ' הוצאות (' + fmt(sum(exp)) + ')</strong>' +
    (bad ? '<p>כל התנועות זוהו כאותו סוג, וזה כנראה לא נכון. אם הקובץ הפוך, אפשר להחליף הכל בלחיצה אחת, או לתקן שורות בודדות עם הכפתור ± בטבלה.</p>' : (how ? '<p class="mut">הכיוון נקבע ' + how + '. אפשר לתקן שורה עם ±.</p>' : '')) +
    '<div class="row"><button class="btn sm sec" type="button" id="flip-all">החלף הכל: הכנסות להוצאות ולהפך</button></div></div></div>';
}
function importView(src) {
  return async main => {
    const credit = src === 'credit';
    crumbs('ייבוא קבצים', credit ? 'ייבוא אשראי' : 'ייבוא עובר ושב');
    main.innerHTML = head(credit ? 'ייבוא פירוט כרטיס אשראי' : 'ייבוא דף עובר ושב', 'קבצי CSV, אקסל (xls, xlsx) או PDF. הקובץ נקרא בדפדפן ולא נשמר; נשמרות רק התנועות.') +
      (credit ? '<div id="top-alert">' + alertsHTML().split('<div class="alert gray">')[0] + '</div>' : '') +
      (credit ? '<div class="card" style="margin-bottom:12px"><label class="f" style="max-width:340px">חברת האשראי<select id="issuer">' + E.ISSUERS.map(i => '<option value="' + i.key + '">' + esc(i.name) + '</option>').join('') + '</select></label><p class="mut" style="margin:.5em 0 0">המערכת מזהה את החברה מהקובץ כשאפשר. לפי זה היא יודעת איזה חיוב מרוכז להוריד מהעובר ושב.</p></div>' : '') +
      '<label class="drop" id="drop" tabindex="0"><input type="file" id="file" accept=".csv,.xls,.xlsx,.pdf,.txt" hidden><span class="di">' + icon('upload') + '</span><strong>גרור לכאן קובץ, או לחץ לבחירה</strong><span class="mut">אפשר להעלות כמה קבצים, אחד אחרי השני</span></label><div id="prev"></div>';
    const drop = $('#drop'), inp = $('#file');
    drop.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); inp.click(); } };
    drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); };
    drop.ondragleave = () => drop.classList.remove('over');
    drop.ondrop = e => { e.preventDefault(); drop.classList.remove('over'); if (e.dataTransfer.files[0]) handle(e.dataTransfer.files[0]); };
    inp.onchange = () => { if (inp.files[0]) handle(inp.files[0]); inp.value = ''; };
    async function handle(file) {
      $('#prev').innerHTML = '<div class="card empty"><strong>קורא את הקובץ…</strong></div>';
      let res;
      try { res = await readFile(file, src); } catch (e) { console.error(e); $('#prev').innerHTML = '<div class="alert red"><span class="ic">!</span><div><strong>לא הצלחתי לקרוא את הקובץ</strong><p>' + esc(e.message || '') + '</p></div></div>'; return; }
      if (!res.tx.length) { $('#prev').innerHTML = '<div class="alert red"><span class="ic">!</span><div><strong>לא נמצאו תנועות בקובץ</strong><p>ייתכן שהמבנה שלו שונה ממה שהמערכת מכירה. אפשר לשלוח לי קובץ לדוגמה (עם מספרים מחוקים) ואתאים את הקריאה.</p></div></div>'; return; }
      if (credit) { const is = E.detectIssuer(file.name + ' ' + res.text); if (is !== 'other') $('#issuer').value = is; }
      const existing = new Set(allTx().map(t => t.d + '|' + t.amt + '|' + E.norm(t.desc)));
      const rows = res.tx.map(t => {
        const m = (credit && t.chargeD ? t.chargeD : t.d).slice(0, 7);
        const c = E.categorize(t.desc, t.amt, src, ruleSets());
        const dup = existing.has(t.d + '|' + t.amt + '|' + E.norm(t.desc));
        return Object.assign({}, t, { id: uid(), m, cat: c.cat, src, use: !dup, dup });
      });
      S.pending = { rows, file: file.name, kind: res.kind, info: res.info || {} };
      drawPreview();
    }
    function drawPreview() {
      const p = S.pending, rows = p.rows, use = rows.filter(r => r.use);
      const lumps = use.filter(r => r.cat === 'credit_card');
      $('#prev').innerHTML = '<div class="card" style="margin-top:14px"><div class="page-h" style="margin:0 0 10px"><div><h2 style="margin:0">' + esc(p.file) + '</h2><p>' + rows.length + ' תנועות נמצאו (' + esc(p.kind) + ') · ' + rows.filter(r => r.dup).length + ' כפולות סומנו ולא ייקלטו · ' + use.filter(r => !r.cat).length + ' ללא סיווג</p></div><div class="row">' + (p.kind === 'PDF' ? '<button class="btn sec sm" id="flip-heb" type="button">הטקסט הפוך? תקן כיוון</button>' : '') + '<button class="btn sec" id="cancel" type="button">ביטול</button><button class="btn" id="save" type="button">קליטת ' + use.length + ' תנועות</button></div></div>' +
        (!credit ? dirSummary(use, p.info) : '') +
        (lumps.length ? '<div class="alert red"><span class="ic">!</span><div><strong>נמצאו ' + lumps.length + ' חיובי כרטיס אשראי מרוכזים</strong><p>הם יישארו בעובר ושב בלי פירוט עד שתעלה את קובץ האשראי של אותו חודש.</p></div></div>' : '') +
        '<div class="tbl"><table class="stack"><thead><tr><th>לקלוט</th><th>תאריך</th><th>תיאור</th><th>קטגוריה</th><th class="n">סכום</th><th></th></tr></thead><tbody>' +
        rows.map((r, i) => '<tr class="' + (r.use ? '' : 'off') + '"><td><input type="checkbox" data-use="' + i + '"' + (r.use ? ' checked' : '') + ' aria-label="לקלוט שורה"></td><td>' + dShow(r.d) + (credit && r.chargeD ? '<br><small class="mut">חיוב ' + dShow(r.chargeD) + '</small>' : '') + '</td><td>' + esc(r.desc) + (r.dup ? ' <span class="tag">כבר קיים</span>' : '') + '</td><td>' + catSelect(Object.assign({}, r, { id: 'p' + i })) + '</td><td class="n ' + (r.amt > 0 ? 'pos' : '') + '">' + fmt2(r.amt) + '</td><td><button class="btn sm sec" type="button" data-flip="' + i + '" aria-label="הפוך סימן">±</button></td></tr>').join('') + '</tbody></table></div></div>';
      $('#prev').querySelectorAll('[data-use]').forEach(c => c.onchange = () => { rows[+c.dataset.use].use = c.checked; drawPreview(); });
      $('#prev').querySelectorAll('[data-flip]').forEach(b => b.onclick = () => { const r = rows[+b.dataset.flip]; r.amt = -r.amt; r.cat = E.categorize(r.desc, r.amt, src, ruleSets()).cat; drawPreview(); });
      $('#prev').querySelectorAll('select[data-cat]').forEach(s => s.onchange = async () => { const r = rows[+s.dataset.cat.slice(1)]; let v = s.value; if (v === '__new') { const k = await createCategory(r.amt > 0 ? 'income' : 'expense'); if (!k) { drawPreview(); return; } v = k; r.cat = v; r.manual = true; drawPreview(); return; } r.cat = v || null; r.manual = true; });
      const fa = $('#flip-all'); if (fa) fa.onclick = () => { rows.forEach(r => { r.amt = -r.amt; if (!r.manual) r.cat = E.categorize(r.desc, r.amt, src, ruleSets()).cat; }); p.info.suspicious = false; drawPreview(); };
      const fh = $('#flip-heb'); if (fh) fh.onclick = () => { rows.forEach(r => { r.desc = E.reverseHeb(r.desc); if (!r.manual) r.cat = E.categorize(r.desc, r.amt, src, ruleSets()).cat; }); drawPreview(); };
      $('#cancel').onclick = () => { S.pending = null; $('#prev').innerHTML = ''; };
      $('#save').onclick = commit;
    }
    async function commit() {
      const p = S.pending; const rows = p.rows.filter(r => r.use);
      if (!rows.length) return;
      $('#save').disabled = true; $('#save').textContent = 'שומר…';
      const imp = { id: uid(), type: src, file: p.file, at: new Date().toISOString(), count: rows.length, hidden: [] };
      const touched = new Set();
      rows.forEach(r => { const t = { id: r.id, d: r.d, desc: r.desc, amt: r.amt, cat: r.cat, src, imp: imp.id, m: r.m }; if (r.chargeD) t.chargeD = r.chargeD; if (r.manual) t.manual = true; (S.C.months[r.m] = S.C.months[r.m] || []).push(t); touched.add(r.m); });
      let removed = [], report = null;
      if (credit) {
        imp.issuer = $('#issuer').value;
        const res = E.matchLumps(allTx().filter(t => t.src === 'bank'), rows, imp.issuer, { ask: true });
        report = res.report;
        allTx().forEach(t => { if (res.ids.includes(t.id)) { t.hid = imp.id; touched.add(t.m); removed.push(t); } });
        imp.hidden = res.ids;
      } else {
        // עלה עובר ושב אחרי שכבר הועלה אשראי: מתאימים את החיובים החדשים לפירוט הקיים
        const credTx = allTx().filter(t => t.src === 'credit');
        if (credTx.length) {
          const res = E.matchLumps(allTx().filter(t => t.src === 'bank'), credTx, null, { period: false });
          allTx().forEach(t => { if (res.ids.includes(t.id)) { t.hid = imp.id; touched.add(t.m); removed.push(t); } });
          imp.hidden = res.ids;
        }
      }
      imp.months = [...touched].sort();
      try {
        await saveMonths([...touched]);
        const { id, ...body } = imp;
        await retry(() => S.db.doc(P.imports(S.cid) + '/' + imp.id).set(body));
        S.C.imports.unshift(imp); S.pending = null;
        const ks = Object.keys(S.C.months).sort(); S.month = ks[ks.length - 1];
        renderNav(location.hash.slice(1));
        let msg = '<div class="alert ok"><span class="ic">✓</span><div><strong>נקלטו ' + rows.length + ' תנועות</strong>';
        if (credit && report) {
          const gap = Math.round(report.creditTotal - report.hiddenAmt - report.unmatchedCredit);
          msg += '<p>סך קובץ האשראי: <b>' + fmt(report.creditTotal) + '</b>. ' + (removed.length ? 'הוסתרו מהעובר ושב <b>' + removed.length + ' חיובי כרטיס</b> בסך <b>' + fmt(report.hiddenAmt) + '</b>, כדי שלא ייספרו פעמיים.' : (report.proposal ? 'עדיין לא הוסתר דבר, עד שתאשר למטה.' : 'לא נמצאו בעובר ושב חיובי כרטיס שמתאימים בסכום, ולכן לא הוסתר דבר.')) + '</p>';
          if (report.proposal) msg += '<div class="alert red" style="margin:10px 0 0"><span class="ic" aria-hidden="true">?</span><div><strong>נמצאו ' + report.proposal.count + ' חיובי כרטיס בעובר ושב בסך ' + fmt(report.proposal.lumpTotal) + '</strong><p>הסכום קרוב מאוד לסך הקובץ שהועלה (' + fmt(report.proposal.creditTotal) + '), אבל לא תואם בדיוק, למשל בגלל עסקאות שיורדות בחודש אחר. להסתיר אותם מהעובר ושב כדי שלא ייספרו פעמיים?</p><div class="row"><button class="btn sm" type="button" id="apply-prop">כן, להסתיר</button><span class="mut">לא לחיצה: הם נשארים כפי שהם.</span></div></div></div>';
          if (report.left) msg += '<p>נשארו <b>' + report.left + ' חיובי כרטיס</b> בסך ' + fmt(report.leftAmt) + ' בעובר ושב בתקופה הזו בלי התאמה. אם הם שייכים לכרטיס אחר, זה תקין. אם הם שייכים לקובץ הזה, שלח לי דוגמה ואתקן.</p>';
          if (!removed.length && !report.left && !report.proposal) msg += '<p>אם עדיין לא העלית את דף העובר ושב של התקופה, החיובים יותאמו אוטומטית כשתעלה אותו.</p>';
        } else if (!credit && removed.length) msg += '<p>הוסתרו ' + removed.length + ' חיובי אשראי מרוכזים שהותאמו לפירוט האשראי שכבר הועלה.</p>';
        msg += '<div class="row"><a class="btn sm" href="#overview">לדשבורד</a><a class="btn sm sec" href="#' + (credit ? 'tx-credit' : 'tx-bank') + '">לרשימת התנועות</a></div></div></div>';
        const ta = $('#top-alert'); if (ta) ta.innerHTML = '';
        $('#prev').innerHTML = msg + alertsHTML();
        const ap = $('#apply-prop');
        if (ap) ap.onclick = async () => {
          ap.disabled = true; const pr = report.proposal, tm = new Set();
          allTx().forEach(t => { if (pr.ids.includes(t.id) && !t.hid) { t.hid = imp.id; tm.add(t.m); } });
          imp.hidden = (imp.hidden || []).concat(pr.ids); imp.months = [...new Set((imp.months || []).concat([...tm]))].sort();
          try {
            await saveMonths([...tm]);
            await retry(() => S.db.doc(P.imports(S.cid) + '/' + imp.id).update({ hidden: imp.hidden, months: imp.months }));
            ap.closest('.alert').outerHTML = '<p><b>הוסתרו ' + pr.count + ' חיובי כרטיס (' + fmt(pr.lumpTotal) + ').</b></p>';
            renderNav(location.hash.slice(1)); const t2 = $('#prev'); const al = t2.querySelectorAll('.alert.red,.alert.gray'); al.forEach(a => a.remove()); t2.insertAdjacentHTML('beforeend', alertsHTML());
          } catch (e) { dbErr(e); ap.disabled = false; }
        };
      } catch (e) { dbErr(e); $('#save').disabled = false; $('#save').textContent = 'נסה שוב'; }
    }
  };
}
VIEWS['import-bank'] = importView('bank');
VIEWS['import-credit'] = importView('credit');
VIEWS['import-history'] = async main => {
  crumbs('ייבוא קבצים', 'היסטוריה');
  const draw = () => {
    main.innerHTML = head('היסטוריית ייבוא', 'ביטול ייבוא מוחק את התנועות שנקלטו ממנו ומחזיר חיובי אשראי שהוסתרו בגללו.') +
      (S.C.imports.length ? '<div class="tbl"><table class="stack"><thead><tr><th>מתי</th><th>סוג</th><th>קובץ</th><th class="n">תנועות</th><th>חודשים</th><th></th></tr></thead><tbody>' + S.C.imports.map(i => '<tr><td>' + dShow(i.at.slice(0, 10)) + '</td><td>' + (i.type === 'credit' ? 'אשראי' : 'עובר ושב') + '</td><td>' + esc(i.file) + '</td><td class="n">' + i.count + '</td><td>' + esc((i.months || []).map(mName).join(', ')) + '</td><td><button class="btn sm sec" data-undo="' + esc(i.id) + '">ביטול הייבוא</button></td></tr>').join('') + '</tbody></table></div>' : '<div class="card empty"><strong>עדיין לא יובאו קבצים</strong></div>');
    main.querySelectorAll('[data-undo]').forEach(b => b.onclick = async () => {
      if (!await confirmBox('ביטול ייבוא', 'למחוק את כל התנועות שנקלטו מהקובץ הזה?')) return;
      const id = b.dataset.undo, touched = new Set();
      for (const m in S.C.months) { const before = S.C.months[m].length; S.C.months[m] = S.C.months[m].filter(t => t.imp !== id); if (S.C.months[m].length !== before) touched.add(m); S.C.months[m].forEach(t => { if (t.hid === id) { delete t.hid; touched.add(m); } }); }
      try { await saveMonths([...touched]); await retry(() => S.db.doc(P.imports(S.cid) + '/' + id).delete()); S.C.imports = S.C.imports.filter(i => i.id !== id); toast('הייבוא בוטל'); draw(); } catch (e) { dbErr(e); }
    });
  };
  draw();
};

// ---------- ניתוחים ----------
function catRows(sumA, sumB) {
  const keys = new Set([...Object.keys(sumA.cats || {}), ...Object.keys(sumB.cats || {})]);
  return [...keys].filter(k => !(CAT[k] && CAT[k].kind === 'income')).map(k => ({ k, a: (sumA.cats || {})[k] || 0, b: (sumB.cats || {})[k] || 0 })).filter(r => r.a > 0 || r.b > 0).sort((x, y) => Math.max(y.a, y.b) - Math.max(x.a, x.b));
}
VIEWS['compare-month'] = async main => {
  crumbs('ניתוחים', 'השוואה חודשית');
  const sum = E.summarize(allTx()), ks = Object.keys(sum.months).sort();
  if (ks.length < 1) { main.innerHTML = head('השוואה חודשית') + '<div class="card empty"><strong>אין עדיין נתונים</strong></div>'; return; }
  let a = ks[ks.length - 1], b = ks[ks.length - 2] || ks[0];
  const sel = (id, v) => '<select id="' + id + '">' + ks.slice().reverse().map(k => '<option value="' + k + '"' + (k === v ? ' selected' : '') + '>' + mName(k) + '</option>').join('') + '</select>';
  const draw = () => {
    const A = sum.months[a], B = sum.months[b], rows = catRows(A, B);
    const nA = A.inc - A.exp, nB = B.inc - B.exp;
    $('#cmp').innerHTML = '<div class="grid g3" style="margin-bottom:14px">' + [['הכנסות', A.inc, B.inc, 1], ['הוצאות', A.exp, B.exp, -1], ['מאזן', nA, nB, 1]].map(([l, x, y, s]) => '<div class="kpi"><div class="l">' + l + '</div><div class="v">' + fmt(x) + '</div><div class="' + ((x - y) * s >= 0 ? 'pos' : 'neg') + '">' + (x - y >= 0 ? '+' : '−') + fmt(Math.abs(x - y)) + ' מול ' + mName(b) + '</div></div>').join('') + '</div>' +
      '<div class="tbl"><table class="stack"><thead><tr><th>קטגוריה</th><th class="n">' + mName(a) + '</th><th class="n">' + mName(b) + '</th><th class="n">שינוי</th></tr></thead><tbody>' + rows.map(r => '<tr><td><span class="dot" style="background:' + catColor(r.k === 'none' ? null : r.k) + '"></span>' + esc(catName(r.k === 'none' ? null : r.k)) + '</td><td class="n">' + fmt(r.a) + '</td><td class="n">' + fmt(r.b) + '</td><td class="n ' + (r.a - r.b > 0 ? 'neg' : 'pos') + '">' + (r.a - r.b >= 0 ? '+' : '−') + fmt(Math.abs(r.a - r.b)) + '</td></tr>').join('') + '</tbody></table></div>';
  };
  main.innerHTML = head('השוואה חודשית', 'השוואת הוצאות לפי קטגוריה בין שני חודשים.') + '<div class="row" style="margin-bottom:14px"><label class="f">חודש<span>' + sel('ma', a) + '</span></label><label class="f">מול<span>' + sel('mb', b) + '</span></label></div><div id="cmp"></div>';
  $('#ma').onchange = e => { a = e.target.value; draw(); }; $('#mb').onchange = e => { b = e.target.value; draw(); };
  draw();
};
VIEWS['compare-year'] = async main => {
  crumbs('ניתוחים', 'מאזן שנתי');
  const sum = E.summarize(allTx());
  const years = {};
  for (const k in sum.months) { const y = k.slice(0, 4), s = sum.months[k], Y = years[y] || (years[y] = { inc: 0, exp: 0, n: 0, cats: {} }); Y.inc += s.inc; Y.exp += s.exp; Y.n++; for (const c in s.cats) Y.cats[c] = (Y.cats[c] || 0) + s.cats[c]; }
  const ys = Object.keys(years).sort().reverse();
  if (!ys.length) { main.innerHTML = head('מאזן שנתי') + '<div class="card empty"><strong>אין עדיין נתונים</strong></div>'; return; }
  const allCats = [...new Set(ys.flatMap(y => Object.keys(years[y].cats)))].filter(k => !(CAT[k] && CAT[k].kind === 'income')).sort((p, q) => (years[ys[0]].cats[q] || 0) - (years[ys[0]].cats[p] || 0));
  main.innerHTML = head('מאזן שנתי', 'סיכום כל שנה, וממוצע חודשי לפי מספר החודשים שיש עליהם נתונים.') +
    '<div class="grid ' + (ys.length > 2 ? 'g3' : 'g2') + '" style="margin-bottom:14px">' + ys.slice(0, 3).map(y => { const Y = years[y], n = Y.inc - Y.exp; return '<div class="readout"><div><div class="lbl">שנת ' + y + ' · ' + Y.n + ' חודשים</div><div class="big">' + fmt(n) + '</div></div><div class="lbl">הכנסות ' + fmt(Y.inc) + ' · הוצאות ' + fmt(Y.exp) + '<br>ממוצע חודשי: ' + fmt(n / Y.n) + '</div></div>'; }).join('') + '</div>' +
    '<div class="card" style="margin-bottom:14px"><h2>מאזן לפי חודש בכל שנה</h2><div class="fig"><canvas id="chy"></canvas></div></div>' +
    '<div class="tbl"><table><thead><tr><th>קטגוריה</th>' + ys.map(y => '<th class="n">' + y + '</th><th class="n">ממוצע לחודש</th>').join('') + '</tr></thead><tbody>' + allCats.map(k => '<tr><td><span class="dot" style="background:' + catColor(k === 'none' ? null : k) + '"></span>' + esc(catName(k === 'none' ? null : k)) + '</td>' + ys.map(y => '<td class="n">' + fmt(years[y].cats[k] || 0) + '</td><td class="n mut">' + fmt((years[y].cats[k] || 0) / years[y].n) + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>';
  if (window.Chart) {
    const ink = getComputedStyle(document.body).color, cols = ['#4263eb', '#12b886', '#f59f00', '#15aabf'];
    S.charts.push(new Chart($('#chy'), { type: 'line', data: { labels: HEB_M, datasets: ys.slice(0, 4).map((y, i) => ({ label: y, data: HEB_M.map((_, mi) => { const s = sum.months[y + '-' + String(mi + 1).padStart(2, '0')]; return s ? s.inc - s.exp : null; }), borderColor: cols[i], backgroundColor: cols[i], tension: .3, spanGaps: true })) }, options: { maintainAspectRatio: false, plugins: { legend: { rtl: true, labels: { color: ink } }, tooltip: { rtl: true, callbacks: { label: c => c.dataset.label + ': ' + fmt(c.raw) } } }, scales: { x: { ticks: { color: ink } }, y: { position: 'right', ticks: { color: ink } } } } }));
  }
};
VIEWS['by-category'] = async main => {
  crumbs('ניתוחים', 'לפי קטגוריות');
  const sum = E.summarize(allTx()), ks = Object.keys(sum.months).sort().slice(-6);
  if (!ks.length) { main.innerHTML = head('לפי קטגוריות') + '<div class="card empty"><strong>אין עדיין נתונים</strong></div>'; return; }
  const keys = [...new Set(ks.flatMap(k => Object.keys(sum.months[k].cats)))].filter(k => !(CAT[k] && CAT[k].kind === 'income'));
  const avg = k => ks.reduce((a, m) => a + (sum.months[m].cats[k] || 0), 0) / ks.length;
  keys.sort((p, q) => avg(q) - avg(p));
  main.innerHTML = head('הוצאות לפי קטגוריה', 'ששת החודשים האחרונים, עם ממוצע חודשי.') + '<div class="tbl"><table><thead><tr><th>קטגוריה</th>' + ks.map(k => '<th class="n">' + HEB_M[+k.slice(5) - 1] + '</th>').join('') + '<th class="n">ממוצע</th></tr></thead><tbody>' + keys.map(k => '<tr><td><span class="dot" style="background:' + catColor(k === 'none' ? null : k) + '"></span>' + esc(catName(k === 'none' ? null : k)) + '</td>' + ks.map(m => '<td class="n">' + fmt(sum.months[m].cats[k] || 0) + '</td>').join('') + '<td class="n"><b>' + fmt(avg(k)) + '</b></td></tr>').join('') + '</tbody></table></div>';
};

// ---------- הלוואות ----------
function loanStats(l) { const s = E.schedule(l); return { s, pay: s[0] ? s[0].pay : 0, interest: s.reduce((a, r) => a + r.interest, 0), end: s.length ? s[s.length - 1].date : '' }; }
VIEWS.loans = async main => {
  crumbs('הלוואות', 'ההלוואות שלי');
  if (!S.C.loans.length) { main.innerHTML = head('ההלוואות שלי') + '<div class="card empty"><strong>אין הלוואות רשומות</strong><p>אפשר להעלות קובץ מהבנק או להזין ידנית.</p><a class="btn" href="#loan-new">הוספת הלוואה</a></div>'; return; }
  const tot = S.C.loans.reduce((a, l) => a + (+l.balance || 0), 0), totPay = S.C.loans.reduce((a, l) => a + loanStats(l).pay, 0), totInt = S.C.loans.reduce((a, l) => a + loanStats(l).interest, 0);
  main.innerHTML = head('יתרת הלוואות: ' + fmt(tot), 'החזר חודשי כולל ' + fmt(totPay) + ' · ריבית שעוד תשולם עד הסוף ' + fmt(totInt), '<a class="btn" href="#loan-new">הוספת הלוואה</a>') +
    '<div class="grid g2">' + S.C.loans.map(l => { const st = loanStats(l); return '<div class="card"><div class="page-h" style="margin-bottom:8px"><div><h2 style="margin:0">' + esc(l.name) + '</h2><p>' + esc(l.lender || '') + ' · ' + (l.method === 'equal' ? 'קרן שווה' : 'שפיצר') + '</p></div><div class="row"><button class="btn sm sec" data-edit="' + esc(l.id) + '">עריכה</button><button class="btn sm sec" data-ldel="' + esc(l.id) + '">מחיקה</button></div></div><div class="grid g2"><div class="kpi"><div class="l">יתרה</div><div class="v">' + fmt(l.balance) + '</div></div><div class="kpi"><div class="l">החזר חודשי</div><div class="v">' + fmt(st.pay) + '</div></div><div class="kpi"><div class="l">ריבית שנתית</div><div class="v">' + (+l.rate || 0) + '%</div></div><div class="kpi"><div class="l">סיום משוער</div><div class="v" style="font-size:1.2rem">' + dShow(st.end) + '</div></div></div><p class="mut">ריבית שתשולם עד הסוף: ' + fmt(st.interest) + ' · ' + st.s.length + ' תשלומים</p><details><summary>לוח סילוקין</summary><div class="tbl" style="max-height:340px;margin-top:8px"><table><thead><tr><th>#</th><th>תאריך</th><th class="n">תשלום</th><th class="n">קרן</th><th class="n">ריבית</th><th class="n">יתרה</th></tr></thead><tbody>' + st.s.map(r => '<tr><td>' + r.i + '</td><td>' + dShow(r.date) + '</td><td class="n">' + fmt2(r.pay) + '</td><td class="n">' + fmt2(r.principal) + '</td><td class="n">' + fmt2(r.interest) + '</td><td class="n">' + fmt2(r.bal) + '</td></tr>').join('') + '</tbody></table></div></details></div>'; }).join('') + '</div>' +
    '<div class="card" style="margin-top:14px"><h2>יתרת ההלוואות לאורך זמן</h2><div class="fig"><canvas id="chl"></canvas></div></div>';
  main.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => { S.editLoan = b.dataset.edit; location.hash = 'loan-new'; });
  main.querySelectorAll('[data-ldel]').forEach(b => b.onclick = async () => { if (!await confirmBox('מחיקת הלוואה', 'למחוק את ההלוואה?')) return; try { await retry(() => S.db.doc(P.loans(S.cid) + '/' + b.dataset.ldel).delete()); S.C.loans = S.C.loans.filter(l => l.id !== b.dataset.ldel); await saveSummary(); VIEWS.loans(main); } catch (e) { dbErr(e); } });
  if (window.Chart) {
    const ink = getComputedStyle(document.body).color, cols = ['#4263eb', '#12b886', '#f59f00', '#15aabf', '#748ffc'];
    const sch = S.C.loans.map(l => E.schedule(l)); const len = Math.max(...sch.map(s => s.length));
    const step = Math.max(1, Math.ceil(len / 60)); const idx = []; for (let i = 0; i < len; i += step) idx.push(i);
    const base = new Date(); const lab = idx.map(i => { const d = new Date(base.getFullYear(), base.getMonth() + i + 1, 1); return HEB_M[d.getMonth()].slice(0, 3) + ' ' + String(d.getFullYear()).slice(2); });
    S.charts.push(new Chart($('#chl'), { type: 'line', data: { labels: lab, datasets: S.C.loans.map((l, j) => ({ label: l.name, data: idx.map(i => sch[j][i] ? Math.round(sch[j][i].bal) : 0), borderColor: cols[j % 5], backgroundColor: cols[j % 5] + '33', fill: true, pointRadius: 0, tension: .2 })) }, options: { maintainAspectRatio: false, plugins: { legend: { rtl: true, labels: { color: ink } } }, scales: { x: { ticks: { color: ink, maxTicksLimit: 10 } }, y: { position: 'right', stacked: true, ticks: { color: ink } } } } }));
  }
};
VIEWS['loan-new'] = async main => {
  crumbs('הלוואות', 'הוספת הלוואה');
  const ed = S.editLoan ? S.C.loans.find(l => l.id === S.editLoan) : null; S.editLoan = null;
  const L = ed || { name: '', lender: '', principal: '', balance: '', rate: '', months: '', method: 'spitzer', nextDate: new Date(new Date().getFullYear(), new Date().getMonth() + 1, 10).toISOString().slice(0, 10) };
  main.innerHTML = head(ed ? 'עריכת הלוואה' : 'הוספת הלוואה', 'אפשר להעלות קובץ הלוואה מהבנק (PDF, אקסל או CSV): המערכת תמלא את מה שהיא מזהה, ואתה בודק ומשלים.') +
    (ed ? '' : '<label class="drop" id="ldrop" tabindex="0" style="margin-bottom:14px"><input type="file" id="lfile" accept=".csv,.xls,.xlsx,.pdf" hidden><span class="di">' + icon('upload') + '</span><strong>העלאת קובץ הלוואה מהבנק</strong><span class="mut" id="lmsg">הקובץ לא נשמר, רק הנתונים</span></label>') +
    '<form class="card" id="lf"><div class="form">' +
    '<label class="f">שם ההלוואה<input type="text" id="l-name" required value="' + esc(L.name) + '" placeholder="למשל: משכנתא, הלוואת רכב"></label>' +
    '<label class="f">גוף מלווה<input type="text" id="l-lender" value="' + esc(L.lender) + '"></label>' +
    '<label class="f">סכום מקורי (₪)<input type="number" id="l-principal" step="0.01" value="' + esc(L.principal) + '"></label>' +
    '<label class="f">יתרה לסילוק היום (₪)<input type="number" id="l-balance" step="0.01" required value="' + esc(L.balance) + '"></label>' +
    '<label class="f">ריבית שנתית (%)<input type="number" id="l-rate" step="0.01" required value="' + esc(L.rate) + '"></label>' +
    '<label class="f">תשלומים שנותרו<input type="number" id="l-months" step="1" min="1" required value="' + esc(L.months) + '"></label>' +
    '<label class="f">שיטת החזר<select id="l-method"><option value="spitzer">שפיצר (תשלום קבוע)</option><option value="equal"' + (L.method === 'equal' ? ' selected' : '') + '>קרן שווה</option></select></label>' +
    '<label class="f">תאריך התשלום הבא<input type="date" id="l-next" value="' + esc(L.nextDate) + '"></label>' +
    '</div><p class="mut" id="l-calc"></p><button class="btn" type="submit">שמירה</button></form>';
  const calc = () => { const l = { balance: +$('#l-balance').value, rate: +$('#l-rate').value, months: +$('#l-months').value, method: $('#l-method').value, nextDate: $('#l-next').value }; if (l.balance && l.months) { const st = loanStats(l); $('#l-calc').textContent = 'תשלום חודשי ראשון: ' + fmt2(st.pay) + ' · ריבית עד הסוף: ' + fmt(st.interest) + ' · סיום: ' + dShow(st.end); } };
  main.querySelectorAll('#lf input,#lf select').forEach(i => i.oninput = calc); calc();
  const lf = $('#lfile');
  if (lf) {
    $('#ldrop').onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); lf.click(); } };
    lf.onchange = async () => {
      const f = lf.files[0]; if (!f) return; $('#lmsg').textContent = 'קורא…';
      try {
        const r = await readFile(f, 'bank');
        const text = r.rows ? r.rows.map(x => x.join(' ')).join('\n') : r.text;
        const v = E.loanFromText(text); let n = 0;
        [['principal', 'l-principal'], ['balance', 'l-balance'], ['rate', 'l-rate'], ['months', 'l-months'], ['lender', 'l-lender']].forEach(([k, id]) => { if (v[k] != null) { $('#' + id).value = v[k]; n++; } });
        if (!$('#l-name').value) $('#l-name').value = f.name.replace(/\.[^.]+$/, '');
        $('#lmsg').textContent = n ? 'זוהו ' + n + ' שדות. בדוק שהם נכונים והשלם את החסר.' : 'לא זיהיתי פרטים בקובץ. אפשר למלא ידנית, ואם תשלח לי קובץ לדוגמה אתאים את הקריאה.';
        calc();
      } catch (e) { $('#lmsg').textContent = 'לא הצלחתי לקרוא את הקובץ.'; }
      lf.value = '';
    };
  }
  $('#lf').onsubmit = async e => {
    e.preventDefault();
    const l = { name: $('#l-name').value.trim(), lender: $('#l-lender').value.trim(), principal: +$('#l-principal').value || null, balance: +$('#l-balance').value, rate: +$('#l-rate').value, months: Math.round(+$('#l-months').value), method: $('#l-method').value, nextDate: $('#l-next').value, at: new Date().toISOString() };
    const id = ed ? ed.id : uid();
    try { await retry(() => S.db.doc(P.loans(S.cid) + '/' + id).set(l)); S.C.loans = S.C.loans.filter(x => x.id !== id).concat([Object.assign({ id }, l)]); await saveSummary(); toast('ההלוואה נשמרה'); location.hash = 'loans'; } catch (er) { dbErr(er); }
  };
};

// ---------- ייצוא ----------
async function saveXlsx(wb, filename) {
  const downloads = await claude.use('downloads');
  if (!downloads) { toast('הורדת קבצים לא זמינה בתצוגה הזו. פתח את האתר בדפדפן במחשב.'); return; }
  wb.Workbook = { Views: [{ RTL: true }] };
  const data = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
  try { await downloads.save({ filename, data: new Blob([data]) }); toast('הקובץ נשמר'); } catch (e) { if (e && e.code !== 'declined') toast('ההורדה לא הצליחה'); }
}
function sheet(rows, widths) { const ws = XLSX.utils.aoa_to_sheet(rows); ws['!cols'] = (widths || []).map(w => ({ wch: w })); return ws; }
VIEWS.export = async main => {
  crumbs('דוחות', 'ייצוא לאקסל');
  main.innerHTML = head('ייצוא לאקסל', 'קובץ אחד עם סיכום חודשי, הוצאות לפי קטגוריה, כל התנועות וההלוואות.') + '<div class="card"><button class="btn" id="xbtn" type="button">הורדת קובץ אקסל</button><p class="mut">הקובץ נוצר כאן בדפדפן מהנתונים השמורים.</p></div>';
  $('#xbtn').onclick = async () => {
    if (!window.XLSX) { toast('רכיב האקסל לא נטען'); return; }
    const tx = allTx(), sum = E.summarize(tx), ks = Object.keys(sum.months).sort();
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, sheet([['חודש', 'הכנסות', 'הוצאות', 'מאזן']].concat(ks.map(k => [mName(k), sum.months[k].inc, sum.months[k].exp, sum.months[k].inc - sum.months[k].exp])), [16, 12, 12, 12]), 'סיכום חודשי');
    const ck = [...new Set(ks.flatMap(k => Object.keys(sum.months[k].cats)))];
    XLSX.utils.book_append_sheet(wb, sheet([['קטגוריה'].concat(ks.map(mName))].concat(ck.map(c => [catName(c === 'none' ? null : c)].concat(ks.map(k => sum.months[k].cats[c] || 0)))), [26].concat(ks.map(() => 13))), 'לפי קטגוריות');
    XLSX.utils.book_append_sheet(wb, sheet([['תאריך', 'תיאור', 'קטגוריה', 'סכום', 'מקור', 'חודש', 'סטטוס']].concat(tx.slice().sort((a, b) => a.d.localeCompare(b.d)).map(t => [t.d, t.desc, catName(t.cat), t.amt, { bank: 'עובר ושב', credit: 'אשראי', manual: 'ידני' }[t.src], t.m, t.hid ? 'הוחלף בפירוט אשראי' : ''])), [12, 34, 22, 12, 10, 9, 20]), 'תנועות');
    if (S.C.loans.length) {
      XLSX.utils.book_append_sheet(wb, sheet([['הלוואה', 'גוף מלווה', 'יתרה', 'ריבית %', 'תשלומים שנותרו', 'החזר חודשי', 'ריבית עד הסוף']].concat(S.C.loans.map(l => { const s = loanStats(l); return [l.name, l.lender, l.balance, l.rate, l.months, Math.round(s.pay), Math.round(s.interest)]; })), [20, 14, 12, 9, 14, 12, 14]), 'הלוואות');
      S.C.loans.slice(0, 10).forEach((l, i) => XLSX.utils.book_append_sheet(wb, sheet([['#', 'תאריך', 'תשלום', 'קרן', 'ריבית', 'יתרה']].concat(E.schedule(l).map(r => [r.i, r.date, +r.pay.toFixed(2), +r.principal.toFixed(2), +r.interest.toFixed(2), +r.bal.toFixed(2)])), [5, 12, 12, 12, 12, 14]), ('סילוקין ' + (i + 1) + ' ' + l.name).slice(0, 30).replace(/[\\\/?*\[\]:]/g, '')));
    }
    await saveXlsx(wb, 'מאזן משפחתי - ' + (S.C.profile.name || 'לקוח') + '.xlsx');
  };
};

// ---------- מנהל ----------
function clientRow(c) {
  const s = c.summary || {}, ks = Object.keys(s.months || {}).sort(), last = ks[ks.length - 1], L = last ? s.months[last] : null;
  const l3 = ks.slice(-3), avg = l3.length ? l3.reduce((a, k) => a + s.months[k].inc - s.months[k].exp, 0) / l3.length : null;
  return { c, last, inc: L ? L.inc : null, exp: L ? L.exp : null, net: L ? L.inc - L.exp : null, avg, loan: s.loanBal || 0, cards: s.pendingCards || 0, uncat: s.uncat || 0, at: s.at };
}
VIEWS.admin = async main => {
  crumbs('לוח בקרה');
  await loadClients();
  const rows = S.clients.map(clientRow);
  const deficit = rows.filter(r => r.avg != null && r.avg < 0).length, cards = rows.filter(r => r.cards).length, totLoan = rows.reduce((a, r) => a + r.loan, 0);
  const maxAbs = Math.max(1, ...rows.map(r => Math.abs(r.avg || 0)));
  main.innerHTML = head(rows.length ? (deficit ? deficit + ' מתוך ' + rows.length + ' משפחות בגירעון' : 'כל ' + rows.length + ' המשפחות במאזן חיובי') : 'עדיין אין לקוחות', 'לפי ממוצע המאזן בשלושת החודשים האחרונים שיש עליהם נתונים.', '<a class="btn" href="#client-new">לקוח חדש</a>') +
    '<div class="grid g4" style="margin-bottom:14px"><div class="kpi"><div class="l">לקוחות</div><div class="v">' + rows.length + '</div></div><div class="kpi"><div class="l">בגירעון</div><div class="v neg">' + deficit + '</div></div><div class="kpi"><div class="l">ממתינים לקובץ אשראי</div><div class="v">' + cards + '</div></div><div class="kpi"><div class="l">סך יתרות הלוואות</div><div class="v">' + fmt(totLoan) + '</div></div></div>' +
    (rows.length ? '<div class="card" style="margin-bottom:14px"><h2>ממוצע מאזן חודשי לכל משפחה</h2><div class="bars">' + rows.filter(r => r.avg != null).sort((a, b) => a.avg - b.avg).map(r => '<div class="bar"><span>' + esc(r.c.name) + '</span><span class="t"><i style="width:' + (Math.abs(r.avg) / maxAbs * 100).toFixed(1) + '%;background:' + (r.avg < 0 ? '#ff922b' : '#12b886') + '"></i></span><span class="n ' + (r.avg < 0 ? 'neg' : 'pos') + '">' + fmt(r.avg) + '</span></div>').join('') + '</div></div>' : '') +
    clientsTable(rows);
  bindClients(main);
};
function clientsTable(rows) {
  if (!rows.length) return '<div class="card empty"><strong>אין לקוחות עדיין</strong><p>לקוח שנכנס בקישור עם החשבון שלו נרשם כאן אוטומטית. אפשר גם לפתוח תיק בעצמך ולהעלות עבורו קבצים.</p></div>';
  return '<div class="tbl"><table class="stack"><thead><tr><th>משפחה</th><th>חודש אחרון</th><th class="n">הכנסות</th><th class="n">הוצאות</th><th class="n">מאזן</th><th class="n">ממוצע 3 ח׳</th><th class="n">הלוואות</th><th>התראות</th><th></th></tr></thead><tbody>' +
    rows.map(r => '<tr><td><b>' + esc(r.c.name) + '</b><br><small class="mut">' + esc(r.c.phone || '') + (r.c.self ? ' · נכנס בעצמו' : ' · תיק ידני') + '</small></td><td>' + (r.last ? mName(r.last) : '—') + '</td><td class="n">' + (r.inc != null ? fmt(r.inc) : '—') + '</td><td class="n">' + (r.exp != null ? fmt(r.exp) : '—') + '</td><td class="n ' + (r.net < 0 ? 'neg' : 'pos') + '">' + (r.net != null ? fmt(r.net) : '—') + '</td><td class="n ' + (r.avg < 0 ? 'neg' : 'pos') + '">' + (r.avg != null ? fmt(r.avg) : '—') + '</td><td class="n">' + fmt(r.loan) + '</td><td>' + (r.cards ? '<span class="tag red">' + r.cards + ' חיובי אשראי</span> ' : '') + (r.uncat ? '<span class="tag">' + r.uncat + ' לא מסווגות</span>' : '') + '</td><td><button class="btn sm" data-open="' + esc(r.c.id) + '">פתיחת תיק</button></td></tr>').join('') + '</tbody></table></div>';
}
function bindClients(main) {
  main.querySelectorAll('[data-open]').forEach(b => b.onclick = async () => { b.disabled = true; await openClient(b.dataset.open); location.hash = 'overview'; });
}
async function openClient(cid) { await loadClient(cid); try { sessionStorage.setItem('cid', cid); } catch (e) {} }
VIEWS.clients = async main => {
  crumbs('לקוחות', 'רשימה');
  await loadClients();
  main.innerHTML = head('רשימת לקוחות', S.clients.length + ' משפחות', '<input type="search" id="cq" placeholder="חיפוש לפי שם" aria-label="חיפוש לקוח" style="width:220px"><a class="btn" href="#client-new">לקוח חדש</a>') + '<div id="cl"></div>';
  const draw = () => { const q = $('#cq').value.trim(); $('#cl').innerHTML = clientsTable(S.clients.filter(c => !q || (c.name || '').includes(q)).map(clientRow)); bindClients(main); };
  $('#cq').oninput = draw; draw();
};
VIEWS['client-new'] = async main => {
  crumbs('לקוחות', 'לקוח חדש');
  main.innerHTML = head('פתיחת תיק לקוח', (MODE === 'admins' ? 'פרטי המשפחה. אחרי פתיחת התיק מעלים עבורה את קבצי הבנק והאשראי.' : 'תיק שאתה מנהל בעצמך: אתה מעלה עבורו את הקבצים. לקוח שנכנס בקישור עם החשבון שלו נפתח לו תיק משלו אוטומטית.')) +
    '<form class="card" id="cf"><div class="form"><label class="f">שם המשפחה<input type="text" id="c-name" required></label><label class="f">טלפון<input type="tel" id="c-phone"></label><label class="f">מספר נפשות<input type="number" id="c-size" min="1"></label></div><label class="f" style="margin-top:12px">הערות<textarea id="c-notes" rows="3"></textarea></label><button class="btn" type="submit" style="margin-top:12px">פתיחת התיק</button></form>';
  $('#cf').onsubmit = async e => {
    e.preventDefault();
    const sb = $('#cf button[type=submit]'); if (sb.disabled) return; sb.disabled = true; sb.textContent = 'פותח…';
    const id = 'c-' + uid();
    const body = { name: $('#c-name').value.trim(), phone: $('#c-phone').value.trim(), size: +$('#c-size').value || null, notes: $('#c-notes').value.trim(), self: false, created: new Date().toISOString(), summary: {} };
    try { await retry(() => S.db.doc(P.client(id)).set(body)); await openClient(id); toast('התיק נפתח'); location.hash = 'import-bank'; } catch (er) { dbErr(er); sb.disabled = false; sb.textContent = 'פתיחת התיק'; }
  };
};
function catMgmtHTML(list, scope) {
  list = list || [];
  return '<div class="card" style="margin-bottom:14px"><div class="page-h" style="margin:0 0 8px"><div><h2 style="margin:0">' + (scope === 'global' ? 'קטגוריות שהוספת לכל הלקוחות' : 'הקטגוריות האישיות של הלקוח') + '</h2></div><button class="btn sm" type="button" id="cat-add">＋ קטגוריה חדשה</button></div>' +
    (list.length ? '<div class="row">' + list.map(c => '<span class="tag" style="background:' + c.color + '22;color:inherit"><span class="dot" style="background:' + c.color + '"></span>' + esc(c.name) + ' · ' + (c.kind === 'income' ? 'הכנסה' : 'הוצאה') + ' <button class="btn sm sec" type="button" data-catdel="' + esc(c.key) + '" aria-label="מחיקת הקטגוריה ' + esc(c.name) + '" style="min-height:24px;padding:0 8px">מחיקה</button></span>').join('') + '</div>' : '<p class="mut" style="margin:0">עדיין אין. אפשר ליצור למשל "חנות ערב שבת".</p>') + '</div>';
}
function bindCatMgmt(main, scope, redraw) {
  const add = main.querySelector('#cat-add'); if (add) add.onclick = async () => { await createCategory(); redraw(); };
  main.querySelectorAll('[data-catdel]').forEach(b => b.onclick = async () => {
    const key = b.dataset.catdel;
    if (!await confirmBox('מחיקת קטגוריה', 'למחוק את "' + catName(key) + '"? תנועות שסווגו אליה יוצגו כ"קטגוריה שנמחקה" עד שתסווג אותן מחדש.')) return;
    try {
      if (scope === 'global') { S.cfg.cats = (S.cfg.cats || []).filter(c => c.key !== key); Object.keys(S.cfg.rules || {}).forEach(k => { if (S.cfg.rules[k] === key) delete S.cfg.rules[k]; }); S.cfg.extra = (S.cfg.extra || []).filter(x => x.cat !== key); await saveCfg(); }
      else { S.C.cats = (S.C.cats || []).filter(c => c.key !== key); Object.keys(S.C.rules).forEach(k => { if (S.C.rules[k] === key) delete S.C.rules[k]; }); await saveClientRules(); }
      applyCats(); redraw();
    } catch (e) { dbErr(e); }
  });
}
VIEWS['tx-rules'] = async main => {
  crumbs('תנועות', 'סיווגים אישיים');
  const draw = () => {
    const r = Object.entries(S.C.rules).sort((a, b) => a[0].localeCompare(b[0], 'he'));
    main.innerHTML = head('סיווגים אישיים', 'מה שנשמר כאן חל רק על ' + esc(S.C.profile.name) + ' ומקבל עדיפות על הסיווג הכללי. כך אותה מילה יכולה להיות משהו אחד אצל לקוח אחד ומשהו אחר אצל לקוח אחר.') +
      '<div class="card" style="margin-bottom:14px"><h2>הוספת סיווג אישי</h2><div class="form"><label class="f">בית עסק או מילה בתיאור<input type="text" id="pr-name" placeholder="למשל: ברכה"></label><label class="f">קטגוריה<select id="pr-cat"><option value="">בחר קטגוריה</option>' + expCats().concat(incCats()).filter(c => c.kind !== 'card').map(c => '<option value="' + c.key + '">' + esc(c.name) + (c.personal ? ' (אישית)' : '') + '</option>').join('') + NEW_OPT + '</select></label></div><p class="mut">התנועות הקיימות של הלקוח עם אותו שם יתעדכנו מיד.</p><button class="btn" type="button" id="pr-add">הוספה</button></div>' +
      catMgmtHTML(S.C.cats, 'personal') +
      (r.length ? '<div class="tbl"><table><thead><tr><th>בית עסק</th><th>קטגוריה</th><th></th></tr></thead><tbody>' + r.map(([k, c]) => '<tr><td>' + esc(k) + '</td><td>' + esc(catName(c)) + '</td><td><button class="btn sm sec" data-rk="' + esc(k) + '">הסרה</button></td></tr>').join('') + '</tbody></table></div>' : '<div class="card empty"><strong>אין סיווגים אישיים</strong>הם נוצרים כשבוחרים "רק ללקוח הזה" בתיקון סיווג, או מהטופס למעלה.</div>');
    bindCatMgmt(main, 'personal', draw);
    $('#pr-cat').onchange = async () => { if ($('#pr-cat').value !== '__new') return; const k = await createCategory(); draw(); if (k) $('#pr-cat').value = k; };
    main.querySelectorAll('[data-rk]').forEach(b => b.onclick = async () => { delete S.C.rules[b.dataset.rk]; try { await saveClientRules(); draw(); } catch (e) { dbErr(e); } });
    $('#pr-add').onclick = async () => {
      const key = E.merchantKey($('#pr-name').value), cat = $('#pr-cat').value;
      if (!key || !cat || cat === '__new') { toast('צריך לכתוב שם ולבחור קטגוריה'); return; }
      S.C.rules[key] = cat; const touched = new Set();
      allTx().forEach(t => { if (!t.hid && E.merchantKey(t.desc).includes(key)) { t.cat = cat; touched.add(t.m); } });
      try { await saveClientRules(); if (touched.size) await saveMonths([...touched]); toast('נשמר. עודכנו ' + allTx().filter(t => E.merchantKey(t.desc).includes(key)).length + ' תנועות'); draw(); } catch (e) { dbErr(e); }
    };
  };
  draw();
};
VIEWS.merchants = async main => {
  crumbs('סיווג בתי עסק', 'קטגוריות');
  const extra = S.cfg.extra || [];
  const total = globalCats().reduce((a, c) => a + c.merchants.length, 0) + extra.length;
  main.innerHTML = head('קטגוריות ובתי עסק', total.toLocaleString('he-IL') + ' שמות בתי עסק ו-' + globalCats().reduce((a, c) => a + c.keywords.length, 0) + ' מילות מפתח. בדוק איך תיאור מסוים יסווג, או הוסף שם לקטגוריה.') +
    '<div class="card" style="margin-bottom:14px"><div class="form"><label class="f">בדיקת סיווג<input type="text" id="tq" placeholder="הקלד תיאור כמו בדף הבנק"></label><label class="f">הוספה לקטגוריה<select id="tc">' + globalCats().map(c => '<option value="' + c.key + '">' + esc(c.name) + '</option>').join('') + NEW_OPT + '</select></label></div><p id="tr" class="mut"></p><button class="btn" id="tadd" type="button">הוספת השם לקטגוריה</button></div>' +
    catMgmtHTML(S.cfg.cats, 'global') + '<div class="grid g2">' + globalCats().map(c => { const ex = extra.filter(x => x.cat === c.key).map(x => x.name); return '<details class="card"><summary><span class="dot" style="background:' + c.color + '"></span>' + esc(c.name) + ' <span class="mut">· ' + (c.merchants.length + ex.length) + ' שמות</span></summary><p style="margin-top:10px">' + esc(ex.concat(c.merchants).join(' · ')) + '</p>' + (c.keywords.length ? '<p class="mut">מילות מפתח: ' + esc(c.keywords.join(' · ')) + '</p>' : '') + '</details>'; }).join('') + '</div>';
  $('#tq').oninput = () => { const v = $('#tq').value; const r = E.categorize(v, -1, 'bank', [S.cfg.rules]); const r2 = E.categorize(v, 1, 'bank', [S.cfg.rules]); $('#tr').textContent = v ? 'כהוצאה: ' + catName(r.cat) + ' · כהכנסה: ' + catName(r2.cat) : ''; };
  $('#tc').onchange = async () => { if ($('#tc').value !== '__new') return; const k = await createCategory(); VIEWS.merchants(main).then(() => { if (k) { const el = $('#tc'); if (el) el.value = k; } }); };
  bindCatMgmt(main, 'global', () => VIEWS.merchants(main));
  $('#tadd').onclick = async () => { if ($('#tc').value === '__new') return; const n = $('#tq').value.trim(); if (!n) return; S.cfg.extra = (S.cfg.extra || []).concat([{ name: n, cat: $('#tc').value }]); try { await retry(() => S.db.doc('config/merchants').set(S.cfg)); E.buildIndex(S.cfg.extra); toast('נוסף ל' + catName($('#tc').value)); VIEWS.merchants(main); } catch (e) { dbErr(e); } };
};
VIEWS['merchants-import'] = async main => {
  crumbs('סיווג בתי עסק', 'ייבוא רשימה');
  main.innerHTML = head('ייבוא רשימת בתי עסק', 'קובץ אקסל או CSV עם שתי עמודות: שם בית העסק, ושם הקטגוריה (בדיוק כמו ברשימת הקטגוריות).') + '<label class="drop" tabindex="0"><input type="file" id="mfile" accept=".csv,.xls,.xlsx" hidden><span class="di">' + icon('upload') + '</span><strong>בחירת קובץ</strong></label><p id="mres"></p>' +
    '<div class="card"><h2>שמות הקטגוריות</h2><p>' + esc(globalCats().map(c => c.name).join(' · ')) + '</p></div>';
  $('#mfile').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    const buf = await f.arrayBuffer(); let rows;
    if (f.name.toLowerCase().endsWith('.csv')) rows = E.parseCSV(E.decodeText(buf)); else { const wb = XLSX.read(buf, { type: 'array' }); rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '' }); }
    const byName = Object.fromEntries(globalCats().map(c => [E.norm(c.name), c.key]));
    const add = [], bad = [];
    rows.forEach(r => { const n = String(r[0] || '').trim(), c = byName[E.norm(r[1])] || (CAT[String(r[1]).trim()] ? String(r[1]).trim() : null); if (!n) return; c ? add.push({ name: n, cat: c }) : bad.push(n); });
    const have = new Set((S.cfg.extra || []).map(x => E.norm(x.name)));
    const fresh = add.filter(x => !have.has(E.norm(x.name)));
    S.cfg.extra = (S.cfg.extra || []).concat(fresh);
    try { await retry(() => S.db.doc('config/merchants').set(S.cfg)); E.buildIndex(S.cfg.extra); $('#mres').innerHTML = '<div class="alert ok"><span class="ic">✓</span><div><strong>נוספו ' + fresh.length + ' בתי עסק</strong>' + (bad.length ? '<p>' + bad.length + ' שורות דולגו כי הקטגוריה לא זוהתה (למשל: ' + esc(bad.slice(0, 5).join(', ')) + ').</p>' : '') + '</div></div>'; } catch (er) { dbErr(er); }
  };
};
VIEWS.rules = async main => {
  crumbs('סיווג בתי עסק', 'כללים שנלמדו');
  const draw = () => {
    const r = Object.entries(S.cfg.rules || {}).sort((a, b) => a[0].localeCompare(b[0], 'he'));
    main.innerHTML = head('כללים שנלמדו', 'כל שיוך שעשית בעצמך נשמר כאן וחל על כל הלקוחות. שיוך שלקוח עושה חל רק עליו.') + (r.length ? '<div class="tbl"><table><thead><tr><th>בית עסק</th><th>קטגוריה</th><th></th></tr></thead><tbody>' + r.map(([k, c]) => '<tr><td>' + esc(k) + '</td><td>' + esc(catName(c)) + '</td><td><button class="btn sm sec" data-rk="' + esc(k) + '">הסרה</button></td></tr>').join('') + '</tbody></table></div>' : '<div class="card empty"><strong>עדיין אין כללים</strong>הם נוצרים כשמשייכים תנועה לקטגוריה.</div>');
    main.querySelectorAll('[data-rk]').forEach(b => b.onclick = async () => { delete S.cfg.rules[b.dataset.rk]; try { await retry(() => S.db.doc('config/merchants').set(S.cfg)); draw(); } catch (e) { dbErr(e); } });
  };
  draw();
};
VIEWS['admin-export'] = async main => {
  crumbs('דוחות', 'ייצוא כל הלקוחות');
  main.innerHTML = head('ייצוא כל הלקוחות לאקסל', 'גיליון סיכום עם שורה לכל משפחה, וגיליון מאזן חודשי לכל המשפחות.') + '<div class="card"><button class="btn" id="ax" type="button">הורדת קובץ אקסל</button></div>';
  $('#ax').onclick = async () => {
    await loadClients(); const rows = S.clients.map(clientRow);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, sheet([['משפחה', 'טלפון', 'חודש אחרון', 'הכנסות', 'הוצאות', 'מאזן', 'ממוצע 3 חודשים', 'יתרת הלוואות', 'חיובי אשראי ממתינים', 'לא מסווגות']].concat(rows.map(r => [r.c.name, r.c.phone || '', r.last ? mName(r.last) : '', r.inc, r.exp, r.net, r.avg != null ? Math.round(r.avg) : '', r.loan, r.cards, r.uncat])), [20, 13, 14, 11, 11, 11, 14, 13, 14, 11]), 'סיכום לקוחות');
    const allM = [...new Set(S.clients.flatMap(c => Object.keys((c.summary || {}).months || {})))].sort();
    XLSX.utils.book_append_sheet(wb, sheet([['משפחה'].concat(allM.map(mName))].concat(S.clients.map(c => [c.name].concat(allM.map(m => { const s = ((c.summary || {}).months || {})[m]; return s ? s.inc - s.exp : ''; })))), [20].concat(allM.map(() => 13))), 'מאזן חודשי');
    await saveXlsx(wb, 'כל הלקוחות - מאזן משפחתי.xlsx');
  };
};

// ---------- הרשמת לקוח ----------
function viewRegister() {
  return head('ברוכים הבאים למאזן משפחתי', 'לפני שמתחילים, כמה פרטים כדי שהיועץ יזהה אותך.') + '<form class="card" id="rf" style="max-width:560px"><div class="form"><label class="f">שם המשפחה<input type="text" id="r-name" required autocomplete="family-name"></label><label class="f">טלפון<input type="tel" id="r-phone" autocomplete="tel"></label></div><button class="btn" type="submit" style="margin-top:12px">כניסה למערכת</button><p class="mut">הנתונים שלך גלויים רק לך וליועץ.</p></form>';
}
function bindRegister() {
  $('#rf').onsubmit = async e => {
    e.preventDefault();
    const body = { name: $('#r-name').value.trim(), phone: $('#r-phone').value.trim(), self: true, created: new Date().toISOString(), summary: {} };
    try { await retry(() => S.db.doc(P.client(S.me)).set(body)); await loadClient(S.me); location.hash = 'overview'; route(); } catch (er) { dbErr(er); toast('לא ניתן לשמור. ייתכן שהיועץ עוד לא נתן לך הרשאת עריכה לקישור.'); }
  };
}

// ---------- פתיחה ----------
function showWelcome() { $('#app').hidden = true; $('#welcome').hidden = false; clearCharts(); }
async function enter(asAdmin) {
  if (!S.db) { $('#who').textContent = 'כדי להיכנס צריך להיות מחובר לחשבון claude.ai (אפשר עם חשבון גוגל), ולפתוח את הקישור שהיועץ שלח.'; return; }
  if (asAdmin && !S.owner) { $('#who').textContent = MODE === 'admins' ? 'הכניסה פתוחה למנהלי המערכת בלבד. אם אתה מנהל, בקש מבעל המערכת הרשאת עריכה (Editor).' : 'כניסת מנהל פתוחה רק לבעל המערכת. לקוחות נכנסים ב"כניסת לקוח".'; return; }
  if (asAdmin) { S.cid = null; S.C = null; location.hash = 'admin'; return; }
  if (S.owner) { $('#who').textContent = 'אתה מחובר כמנהל. כדי לראות תיק של לקוח, היכנס כמנהל ופתח את התיק שלו.'; return; }
  location.hash = 'overview';
}
async function init() {
  $('#enter-client').onclick = () => enter(false);
  if (MODE === 'admins') { $('#enter-client').hidden = true; const ea = $('#enter-admin'); ea.classList.add('main'); ea.querySelector('strong').textContent = 'כניסה למערכת'; ea.querySelector('span:last-child').textContent = 'לוח הבקרה של כל הלקוחות'; $('.entries').style.gridTemplateColumns = 'minmax(0,340px)'; }
  $('#enter-admin').onclick = () => enter(true);
  $('#go-home').onclick = () => { location.hash = 'welcome'; };
  $('#open-side').onclick = () => $('#side').classList.add('open');
  $('#close-side').onclick = () => $('#side').classList.remove('open');
  let fs = 16; try { fs = +localStorage.getItem('fs') || 16; } catch (e) {}
  const setFs = v => { fs = Math.min(22, Math.max(14, v)); document.documentElement.style.setProperty('--fs', fs + 'px'); try { localStorage.setItem('fs', fs); } catch (e) {} };
  setFs(fs); $('#font-up').onclick = () => setFs(fs + 1); $('#font-down').onclick = () => setFs(fs - 1);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { $('#side').classList.remove('open'); } });
  window.addEventListener('hashchange', route);
  const timer = setTimeout(() => { if (!S.db) $('#who').textContent = 'החיבור למאגר הנתונים מתעכב. ודא שאתה מחובר ל-claude.ai.'; }, 10000);
  try {
    const [db, user] = await Promise.all([window.claude ? claude.use('db') : null, window.claude ? claude.use('user') : null]);
    S.db = db; S.user = user;
    S.owner = user ? !!(await user.isOwner() || (MODE === 'admins' && await user.canEdit())) : false;
    S.me = user ? await user.id() : null;
  } catch (e) { console.error(e); }
  clearTimeout(timer);
  if (!S.db || !S.me) { $('#who').textContent = 'לא זוהה חשבון. כדי להיכנס צריך להתחבר ל-claude.ai (אפשר עם חשבון גוגל) ולפתוח את הקישור שקיבלת.'; return; }
  try {
    await loadCfg();
    if (S.owner) {
      let cid = null; try { cid = sessionStorage.getItem('cid'); } catch (e) {}
      if (cid) await openClient(cid).catch(() => { S.cid = null; });
      $('#who').textContent = 'מחובר כמנהל המערכת.';
    } else if (MODE === 'admins') {
      $('#who').textContent = 'הכניסה פתוחה למנהלי המערכת בלבד.'; return;
    } else {
      const p = await retry(() => S.db.doc(P.client(S.me)).get());
      if (p.exists) { await loadClient(S.me); $('#who').textContent = 'מחובר: ' + (p.data().name || ''); }
      else $('#who').textContent = 'מחובר. בכניסה הראשונה נבקש כמה פרטים.';
    }
    const nm = S.user && S.user.me ? await S.user.me().catch(() => null) : null;
    $('#me').textContent = (S.owner ? 'מנהל' : 'לקוח') + (nm && nm.name ? ' · ' + nm.name : '');
  } catch (e) { console.error(e); $('#who').textContent = 'לא הצלחתי לטעון את הנתונים. רענן את הדף.'; return; }
  if (location.hash && location.hash !== '#welcome') route();
}
init();
}
