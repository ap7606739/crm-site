// מנוע: סיווג, פענוח קבצים, הלוואות וסיכומים. בלי תלות בממשק.
(function (root) {
  'use strict';
  const CATS = root.CATS || [];
  const CAT = Object.fromEntries(CATS.map(c => [c.key, c]));

  // ---------- טקסט ----------
  function norm(s) {
    return String(s == null ? '' : s).toLowerCase()
      .replace(/["'`׳״]/g, '')
      .replace(/[^0-9a-z֐-׿]+/g, ' ')
      .replace(/\s+/g, ' ').trim();
  }
  // מפתח בית עסק ללמידה: בלי ספרות, עד 4 מילים
  function merchantKey(s) {
    return norm(s).replace(/[0-9]+/g, ' ').replace(/\s+/g, ' ').trim().split(' ').slice(0, 4).join(' ');
  }

  // ---------- קטגוריות מותאמות (כלליות ואישיות) ----------
  function setExtraCats(list) {
    for (let i = CATS.length - 1; i >= 0; i--) if (CATS[i].custom) { delete CAT[CATS[i].key]; CATS.splice(i, 1); }
    const pos = CATS.findIndex(c => c.key === 'other');
    (list || []).forEach(c => {
      if (!c || !c.key || CAT[c.key]) return;
      const cat = { key: c.key, name: c.name, color: c.color || '#868e96', kind: c.kind === 'income' ? 'income' : 'expense', merchants: [], keywords: [], custom: true, personal: !!c.personal };
      CATS.splice(pos >= 0 ? pos : CATS.length, 0, cat); CAT[c.key] = cat;
    });
  }

  // ---------- סיווג ----------
  let INDEX = null;
  function buildIndex(extra) {
    const list = [];
    for (const c of CATS) {
      for (const m of c.merchants) { const t = norm(m); if (t) list.push({ t, cat: c.key, w: 2 }); }
      for (const k of c.keywords) { const t = norm(k); if (t.length >= 2) list.push({ t, cat: c.key, w: 1 }); }
    }
    for (const e of (extra || [])) { const t = norm(e.name); if (t && CAT[e.cat]) list.push({ t, cat: e.cat, w: 3 }); }
    list.sort((a, b) => b.w - a.w || b.t.length - a.t.length);
    INDEX = list;
    return list;
  }
  function hit(text, term, w) {
    const padded = ' ' + text + ' ';
    if (term.length <= 3) return padded.includes(' ' + term + ' ') || (w === 1 && padded.includes(' ' + term));
    if (w === 1) return padded.includes(' ' + term) || text.includes(term);
    return text.includes(term);
  }
  function kindOk(cat, amt, src) {
    const k = CAT[cat] && CAT[cat].kind;
    if (!k) return false;
    if (k === 'card') return src === 'bank' && amt < 0;
    if (src === 'credit') return k === 'expense';
    if (amt > 0) return k === 'income';
    return k === 'expense';
  }
  // rules: [{מפתח: קטגוריה}] לפי סדר עדיפות (לקוח, ואז כללי)
  function categorize(desc, amt, src, rules) {
    if (!INDEX) buildIndex([]);
    const key = merchantKey(desc);
    const okCat = c => c && CAT[c] && !(CAT[c].kind === 'income' && amt < 0);
    for (const r of (rules || [])) {
      if (!r || !key) continue;
      if (okCat(r[key])) return { cat: r[key], how: 'rule' };
      const padded = ' ' + key + ' '; let best = null;
      for (const k in r) { if (k.length >= 2 && okCat(r[k]) && padded.includes(' ' + k + ' ') && (!best || k.length > best.length)) best = k; }
      if (best) return { cat: r[best], how: 'rule' };
    }
    const text = norm(desc);
    if (!text) return { cat: null, how: 'none' };
    for (const e of INDEX) {
      if (hit(text, e.t, e.w) && kindOk(e.cat, amt, src)) return { cat: e.cat, how: e.w === 1 ? 'keyword' : 'list' };
    }
    if (amt > 0 && src !== 'credit') return { cat: 'income_other', how: 'default' };
    return { cat: null, how: 'none' };
  }

  // ---------- תאריכים וסכומים ----------
  const pad = n => String(n).padStart(2, '0');
  function ymd(y, m, d) {
    if (y < 100) y += 2000;
    if (m < 1 || m > 12 || d < 1 || d > 31 || y < 2000 || y > 2060) return null;
    return y + '-' + pad(m) + '-' + pad(d);
  }
  function parseDate(v) {
    if (v == null || v === '') return null;
    if (v instanceof Date && !isNaN(v)) { const x = new Date(v.getTime() + 12 * 3600e3); return ymd(x.getFullYear(), x.getMonth() + 1, x.getDate()); }
    if (typeof v === 'number') { // מספר סידורי של אקסל (טווח סביר בלבד)
      if (Number.isInteger(v) && v > 40000 && v < 56000) { const d = new Date(Math.round((v - 25569) * 86400000)); return ymd(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()); }
      return null;
    }
    const s = String(v).trim();
    let m = s.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})(?:[T\s].*)?$/);
    if (m) return ymd(+m[1], +m[2], +m[3]);
    m = s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2}|\d{4})(?:[T\s,].*)?$/);
    if (m) return ymd(+m[3], +m[2], +m[1]);
    m = s.match(/(?:^|\s)(\d{1,2})[\/.](\d{1,2})[\/.](\d{2}|\d{4})(?=\s|$)/);
    if (m && /[֐-׿]/.test(s)) return ymd(+m[3], +m[2], +m[1]);
    return null;
  }
  function parseAmount(v) {
    if (v == null || v === '') return null;
    if (typeof v === 'number') return isFinite(v) ? v : null;
    let s = String(v).trim();
    if (!/\d/.test(s)) return null;
    let neg = false;
    if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
    if (/-\s*$/.test(s) || /^\s*-/.test(s) || /^\s*[^\d\s]*\s*-/.test(s)) neg = true;
    s = s.replace(/[^\d.,]/g, '');
    if (/,\d{1,2}$/.test(s) && !/\./.test(s)) s = s.replace(',', '.');
    s = s.replace(/,/g, '');
    const n = parseFloat(s);
    if (!isFinite(n)) return null;
    return neg ? -n : n;
  }
  const monthOf = d => (d || '').slice(0, 7);

  // ---------- קבצים ----------
  function decodeText(buf) {
    try { return new TextDecoder('utf-8', { fatal: true }).decode(buf).replace(/^﻿/, ''); }
    catch (e) { try { return new TextDecoder('windows-1255').decode(buf); } catch (e2) { return new TextDecoder().decode(buf); } }
  }
  function parseCSV(text) {
    const first = text.split(/\r?\n/).slice(0, 10).join('\n');
    const cnt = ch => (first.match(new RegExp('\\' + ch, 'g')) || []).length;
    const delim = [',', ';', '\t', '|'].sort((a, b) => cnt(b) - cnt(a))[0];
    const rows = []; let row = [], cur = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
      else if (c === '"' && cur === '') q = true;
      else if (c === delim) { row.push(cur); cur = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; }
      else cur += c;
    }
    if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
    return rows.map(r => r.map(x => x.trim()));
  }

  const H = {
    date: ['תאריך עסקה', 'תאריך רכישה', 'תאריך העסקה', 'תאריך ביצוע', 'תאריך התנועה', 'תאריך פעולה', 'תאריך', 'date'],
    charge: ['תאריך חיוב', 'מועד חיוב', 'תאריך החיוב'],
    desc: ['שם בית העסק', 'שם בית עסק', 'בית העסק', 'בית עסק', 'תיאור התנועה', 'תאור התנועה', 'תיאור הפעולה', 'תיאור', 'תאור', 'פרטים', 'הפעולה', 'סוג פעולה', 'פעולה', 'description'],
    debit: ['חובה', 'בחובה', 'סכום חובה', 'משיכה'],
    credit: ['זכות', 'בזכות', 'סכום זכות', 'הפקדה', 'זיכוי'],
    amount: ['סכום חיוב', 'סכום החיוב', 'סכום לחיוב', 'סכום בש"ח', 'סכום בשח', 'סכום', 'סכום עסקה', 'סכום העסקה', 'amount'],
    balance: ['יתרה', 'יתרה בש"ח', 'היתרה', 'יתרה משוערכת'],
    extra: ['פרטים נוספים', 'הערות', 'אסמכתא']
  };
  function findCol(header, names, used) {
    const hs = header.map(h => norm(h));
    for (const n of names) {
      const t = norm(n);
      const i = hs.findIndex((h, idx) => !used.has(idx) && h === t);
      if (i >= 0) return i;
    }
    for (const n of names) {
      const t = norm(n);
      const i = hs.findIndex((h, idx) => !used.has(idx) && h && h.includes(t));
      if (i >= 0) return i;
    }
    return -1;
  }
  function mapHeader(header) {
    const used = new Set(); const map = {};
    for (const k of ['charge', 'date', 'desc', 'debit', 'credit', 'amount', 'balance']) {
      // "חיוב" כעמודת חובה רק אם אין עמודת "סכום חיוב"
      const i = findCol(header, H[k], used);
      if (i >= 0) { map[k] = i; used.add(i); }
    }
    return map;
  }
  // ---- זיהוי כיוון (הכנסה/הוצאה) בלי תלות בבנק ----
  const DIR_OUT = /^(ח|חו|חובה|חיוב|הוצאה|משיכה|debit|dr|d|out|-)$/i;
  const DIR_IN = /^(ז|זכות|זיכוי|הכנסה|הפקדה|credit|cr|c|in|\+)$/i;
  const dirOf = v => { const t = String(v == null ? '' : v).replace(/[\s"'׳״.\/]/g, ''); if (!t) return 0; if (DIR_OUT.test(t)) return -1; if (DIR_IN.test(t)) return 1; return 0; };
  // עמודה שכל ערכיה מילות כיוון (ח/ז, חובה/זכות...) – גם בלי כותרת מזהה
  function findDirCol(rows, from, skip) {
    const width = Math.max(...rows.slice(from, from + 60).map(r => (r || []).length), 0);
    for (let c = 0; c < width; c++) {
      if (skip.has(c)) continue;
      let n = 0, hit = 0;
      for (const r of rows.slice(from, from + 80)) { const v = (r || [])[c]; if (v == null || String(v).trim() === '') continue; n++; if (dirOf(v)) hit++; }
      if (n >= 3 && hit / n > 0.9) return c;
    }
    return -1;
  }
  // יתרה רצה: קובעת סימן לכל שורה לפי השינוי ביתרה (בודקת קובץ עולה ויורד)
  function signByBalance(items) {
    const n = items.length; if (n < 3) return null;
    const near = (a, b) => Math.abs(a - b) < 0.015 + 0.0001 * Math.abs(b);
    let okA = 0, okB = 0;
    for (let i = 1; i < n; i++) {
      const A = items[i].bal - items[i - 1].bal, B = items[i - 1].bal - items[i].bal;
      if (items[i].bal != null && items[i - 1].bal != null) { if (near(Math.abs(A), Math.abs(items[i].abs))) okA++; if (near(Math.abs(B), Math.abs(items[i - 1].abs))) okB++; }
    }
    const best = Math.max(okA, okB);
    if (best < (n - 1) * 0.6) return null;
    const asc = okA >= okB, sg = new Array(n).fill(0);
    for (let i = 1; i < n; i++) {
      const A = items[i].bal - items[i - 1].bal;
      if (asc) { if (near(Math.abs(A), Math.abs(items[i].abs)) && A !== 0) sg[i] = A > 0 ? 1 : -1; }
      else { const B = items[i - 1].bal - items[i].bal; if (near(Math.abs(B), Math.abs(items[i - 1].abs)) && B !== 0) sg[i - 1] = B > 0 ? 1 : -1; }
    }
    return sg;
  }
  // rows: מערך של מערכים. מחזיר [{d, chargeD, desc, amt}] ו-info על שיטת הזיהוי
  function rowsToTx(rows, src, info) {
    info = info || {};
    let hi = -1, map = null;
    for (let i = 0; i < Math.min(rows.length, 40); i++) {
      const m = mapHeader((rows[i] || []).map(x => String(x == null ? '' : x)));
      if ((m.date != null || m.charge != null) && m.desc != null && (m.amount != null || m.debit != null || m.credit != null)) { hi = i; map = m; break; }
    }
    if (hi < 0) return heuristicRows(rows, src);
    const items = [];
    for (let i = hi + 1; i < rows.length; i++) {
      const r = rows[i] || [];
      const d = parseDate(r[map.date != null ? map.date : map.charge]);
      const cd = map.charge != null ? parseDate(r[map.charge]) : null;
      const desc = String(r[map.desc] == null ? '' : r[map.desc]).trim();
      if (!d || !desc) continue;
      items.push({ r, d, cd, desc, bal: map.balance != null ? parseAmount(r[map.balance]) : null });
    }
    const sameCol = map.debit != null && map.debit === map.credit;
    const separate = map.debit != null && map.credit != null && map.debit !== map.credit;
    const used = new Set(Object.values(map));
    const dirCol = !separate ? findDirCol(rows, hi + 1, used) : -1;
    const credit = src === 'credit';
    // סכום גולמי לכל שורה
    for (const it of items) {
      const r = it.r;
      if (!credit && separate) {
        const db = parseAmount(r[map.debit]) || 0, cr = parseAmount(r[map.credit]) || 0;
        it.abs = db || cr ? (Math.abs(cr) || Math.abs(db)) : null;
        it.sign = Math.abs(cr) > 0 && !Math.abs(db) ? 1 : -1;
        it.net = db || cr ? Math.abs(cr) - Math.abs(db) : null;
        it.sure = true;
      } else {
        const col = map.amount != null ? map.amount : map.debit != null ? map.debit : map.credit;
        const v = parseAmount(r[col]);
        it.raw = v; it.abs = v == null ? null : Math.abs(v);
        it.sign = v == null ? 0 : v < 0 ? -1 : 1;
        if (dirCol >= 0) { const dd = dirOf(r[dirCol]); if (dd) { it.sign = dd; it.sure = true; it.byDir = true; } }
        it.net = v == null ? null : it.sign * Math.abs(v);
      }
    }
    // כיוון לפי יתרה רצה כשיש (הכי אמין כשהסימן בסכום לא אמין)
    if (!credit && !separate) {
      const sg = signByBalance(items.filter(it => it.abs != null));
      const hasBoth = items.some(it => it.raw < 0) && items.some(it => it.raw > 0);
      const bal = sg && !items.some(it => it.byDir);
      if (bal) { const list = items.filter(it => it.abs != null); list.forEach((it, i) => { if (sg[i]) { it.net = sg[i] * it.abs; it.sure = true; info.by = 'balance'; } }); }
      else if (items.some(it => it.byDir)) info.by = 'direction';
      else if (hasBoth) info.by = 'signed';
      if (sameCol && !info.by) info.by = 'signed';
    } else if (separate) info.by = 'columns';
    const out = [];
    for (const it of items) {
      if (it.net == null || it.net === 0) continue;
      let amt = it.net;
      if (credit) amt = -Math.abs(it.raw != null ? it.raw : amt); // בקובץ אשראי סכום חיובי = הוצאה
      out.push({ d: it.d, chargeD: it.cd, desc: it.desc, amt: Math.round(amt * 100) / 100 });
    }
    // זיהוי שלא ניתן לסמוך עליו: כל התנועות באותו כיוון
    const neg = out.filter(t => t.amt < 0).length, pos = out.length - neg;
    info.income = pos; info.expense = neg;
    info.suspicious = !credit && out.length >= 8 && (pos === 0 || neg === 0);
    return out;
  }
  // בלי שורת כותרת: תאריך ראשון, הטקסט הארוך, והסכום האחרון בשורה
  function heuristicRows(rows, src) {
    const out = [];
    for (const r of rows) {
      let d = null, desc = '', nums = [];
      for (const c of r) {
        if (!d && !(typeof c === 'number')) { const x = parseDate(c); if (x) { d = x; continue; } }
        const s = String(c == null ? '' : c).trim();
        if (/[֐-׿a-z]/i.test(s)) { if (s.length > desc.length) desc = s; }
        else { const n = parseAmount(c); if (n != null && n !== 0) nums.push(n); }
      }
      if (d && desc && nums.length) {
        let amt = nums[0];
        if (src === 'credit') amt = -Math.abs(nums[nums.length - 1]);
        out.push({ d, chargeD: null, desc, amt });
      }
    }
    return out;
  }
  // שורות טקסט מ-PDF
  function linesToTx(lines, src) {
    const out = []; let prevBal = null;
    const AMT = /-?\d{1,3}(?:,\d{3})*\.\d{2}-?|-?\d+\.\d{2}-?/g;
    for (const line of lines) {
      const dm = line.match(/(\d{1,2})[\/.](\d{1,2})[\/.](\d{2,4})/g);
      if (!dm) continue;
      const d = parseDate(dm[0]);
      if (!d) continue;
      const cd = dm[1] ? parseDate(dm[1]) : null;
      let rest = line;
      dm.forEach(x => { rest = rest.replace(x, ' '); });
      const amts = (rest.match(AMT) || []).map(parseAmount).filter(n => n != null);
      if (!amts.length) continue;
      const desc = rest.replace(AMT, ' ').replace(/₪|ש"ח/g, ' ').replace(/\s+/g, ' ').trim();
      if (!/[֐-׿a-z]/i.test(desc)) continue;
      let amt;
      if (src === 'credit') amt = -Math.abs(amts[amts.length - 1]);
      else {
        amt = amts[0];
        if (amts.length >= 2) {
          const bal = amts[amts.length - 1];
          if (prevBal != null) { const diff = Math.round((bal - prevBal) * 100) / 100; if (Math.abs(Math.abs(diff) - Math.abs(amt)) < 0.02) amt = diff; else amt = -Math.abs(amt); }
          else amt = amt < 0 ? amt : -Math.abs(amt);
          prevBal = bal;
        }
      }
      out.push({ d, chargeD: cd && src === 'credit' ? cd : null, desc, amt, pdf: true });
    }
    return out;
  }
  function reverseHeb(s) { // תיקון טקסט עברי הפוך מ-PDF
    return s.split(' ').reverse().map(w => /[֐-׿]/.test(w) ? w.split('').reverse().join('') : w).join(' ');
  }

  // ---------- כרטיסי אשראי ----------
  const ISSUERS = [
    { key: 'isracard', name: 'ישראכרט', kw: ['ישראכרט', 'isracard', 'אמריקן אקספרס', 'אמקס', 'american express'] },
    { key: 'cal', name: 'כאל (ויזה כאל / דיינרס)', kw: ['כאל', 'cal', 'ויזה כאל', 'דיינרס', 'diners'] },
    { key: 'max', name: 'מקס (לאומי קארד)', kw: ['מקס', 'max', 'לאומי קארד', 'לאומי כרטיסים'] },
    { key: 'other', name: 'אחר / לא ידוע', kw: [] }
  ];
  function detectIssuer(text) {
    const t = norm(text);
    for (const is of ISSUERS) if (is.kw.some(k => (' ' + t + ' ').includes(' ' + norm(k)))) return is.key;
    return 'other';
  }
  // התאמת חיובי אשראי מרוכזים בעו"ש לפירוט האשראי. מחזיר { ids, report }.
  // סדר ההתאמה: (א) קבוצת עסקאות עם אותו תאריך חיוב, (ב) עסקה בודדת באותו סכום,
  // (ג) סך חודש מול חיוב בודד, (ד) סך תקופה מול כמה חיובים (טווח של כ-1.5%).
  // חיוב שאין לו התאמה בסכום לא מוסתר לעולם.
  function matchLumps(bankTx, creditTx, issuer, opts) {
    opts = opts || {};
    const day = x => Date.UTC(+x.slice(0, 4), +x.slice(5, 7) - 1, +x.slice(8, 10)) / 864e5;
    const lumps = bankTx.filter(t => t.cat === 'credit_card' && !t.hid && t.amt < 0).map(t => ({ t, abs: -t.amt, day: day(t.d), used: false }));
    const rows = creditTx.filter(t => t.amt < 0).map(t => ({ t, abs: -t.amt, cd: day(t.chargeD || t.d), dd: day(t.d), used: false }));
    const report = { creditTotal: 0, hidden: 0, hiddenAmt: 0, left: 0, leftAmt: 0, unmatchedCredit: 0, how: {} };
    const ids = [];
    report.creditTotal = rows.reduce((a, r) => a + r.abs, 0);
    if (!lumps.length || !rows.length) return { ids, report };
    const hide = (l, how) => { l.used = true; ids.push(l.t.id); report.hidden++; report.hiddenAmt += l.abs; report.how[how] = (report.how[how] || 0) + 1; };
    // א: לפי תאריך חיוב
    const groups = {};
    rows.forEach(r => { (groups[r.cd] = groups[r.cd] || []).push(r); });
    Object.keys(groups).map(Number).sort((a, b) => a - b).forEach(cd => {
      const g = groups[cd], T = g.reduce((a, r) => a + r.abs, 0);
      let best = null;
      lumps.forEach(l => { if (!l.used && Math.abs(l.abs - T) <= Math.max(0.5, T * 0.005) && Math.abs(l.day - cd) <= 4 && (!best || Math.abs(l.day - cd) < Math.abs(best.day - cd))) best = l; });
      if (best) { hide(best, 'date'); g.forEach(r => { r.used = true; }); }
    });
    // א2: הבנק מפצל לפעמים חיוב יומי אחד לכמה ימים (או מאחד כמה ימים): סכומים רצופים שווים
    (function () {
      const gl = Object.keys(groups).map(Number).sort((a, b) => a - b).map(cd => ({ cd, rs: groups[cd], T: groups[cd].reduce((a, r) => a + r.abs, 0) }));
      const tryRun = (nL, nG) => {
        const ll = lumps.filter(l => !l.used).sort((a, b) => a.day - b.day);
        for (let i = 0; i + nL <= ll.length; i++) {
          const lr = ll.slice(i, i + nL);
          if (lr.some(l => l.used)) continue;
          const L = lr.reduce((a, l) => a + l.abs, 0);
          for (let k = 0; k + nG <= gl.length; k++) {
            const gr = gl.slice(k, k + nG);
            if (gr.some(g => g.rs[0].used)) continue;
            const G = gr.reduce((a, g) => a + g.T, 0);
            if (Math.abs(L - G) > 0.05) continue;
            if (lr[0].day < gr[0].cd - 1 || lr[0].day > gr[0].cd + 4 || lr[nL - 1].day > gr[nG - 1].cd + 5) continue;
            lr.forEach(l => hide(l, 'split')); gr.forEach(g => g.rs.forEach(r => { r.used = true; }));
            break;
          }
        }
      };
      [[2, 1], [1, 2], [3, 1], [2, 2], [4, 1], [3, 2], [1, 3], [2, 3]].forEach(a => tryRun(a[0], a[1]));
    })();
    // ב: עסקה בודדת
    rows.filter(r => !r.used && r.abs >= 1).sort((a, b) => b.abs - a.abs).forEach(r => {
      const l = lumps.find(l => !l.used && Math.abs(l.abs - r.abs) < 0.01 && (Math.abs(l.day - r.cd) <= 5 || Math.abs(l.day - r.dd) <= 5));
      if (l) { hide(l, 'single'); r.used = true; }
    });
    // ג: סך חודש מול חיוב בודד
    const mm = {};
    rows.filter(r => !r.used).forEach(r => { const d = new Date(r.cd * 864e5), k = d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1); (mm[k] = mm[k] || []).push(r); });
    Object.keys(mm).forEach(k => {
      const M = mm[k].reduce((a, r) => a + r.abs, 0);
      const l = lumps.find(l => !l.used && l.t.m === k && Math.abs(l.abs - M) <= Math.max(5, M * 0.03));
      if (l) { hide(l, 'month'); mm[k].forEach(r => { r.used = true; }); }
    });
    // ד: סך תקופה מול כמה חיובים
    const rest = rows.filter(r => !r.used);
    if (opts.period !== false && rest.length) {
      const R = rest.reduce((a, r) => a + r.abs, 0), lo = Math.min(...rest.map(r => r.cd)) - 4, hi = Math.max(...rest.map(r => r.cd)) + 4;
      const inWin = lumps.filter(l => !l.used && l.day >= lo && l.day <= hi), L = inWin.reduce((a, l) => a + l.abs, 0);
      if (L > 0 && Math.abs(L - R) <= Math.max(10, R * 0.015)) {
        if (opts.ask) { report.proposal = { ids: inWin.map(l => l.t.id), count: inWin.length, lumpTotal: Math.round(L * 100) / 100, creditTotal: Math.round(R * 100) / 100 }; inWin.forEach(l => { l.proposed = true; }); }
        else { inWin.forEach(l => hide(l, 'period')); rest.forEach(r => { r.used = true; }); }
      }
    }
    report.unmatchedCredit = rows.filter(r => !r.used).reduce((a, r) => a + r.abs, 0);
    const lo2 = Math.min(...rows.map(r => r.cd)) - 4, hi2 = Math.max(...rows.map(r => r.cd)) + 4;
    lumps.filter(l => !l.used && !l.proposed && l.day >= lo2 && l.day <= hi2).forEach(l => { report.left++; report.leftAmt += l.abs; });
    ['creditTotal', 'hiddenAmt', 'leftAmt', 'unmatchedCredit'].forEach(k => { report[k] = Math.round(report[k] * 100) / 100; });
    return { ids, report };
  }

  // ---------- הלוואות ----------
  function schedule(loan) {
    const bal0 = +loan.balance || +loan.principal || 0;
    const r = (+loan.rate || 0) / 100 / 12;
    const n = Math.max(1, Math.round(+loan.months || 1));
    const rows = []; let bal = bal0;
    const start = loan.nextDate || new Date().toISOString().slice(0, 10);
    let [y, m] = start.split('-').map(Number); const day = +(start.split('-')[2] || 1);
    const spitzer = loan.method !== 'equal';
    const pmt = spitzer ? (r ? bal0 * r / (1 - Math.pow(1 + r, -n)) : bal0 / n) : null;
    for (let i = 1; i <= n && bal > 0.005; i++) {
      const interest = bal * r;
      let principal = spitzer ? pmt - interest : bal0 / n;
      if (principal > bal || i === n) principal = bal;
      bal = bal - principal;
      rows.push({ i, date: y + '-' + pad(m) + '-' + pad(Math.min(day, 28)), pay: principal + interest, principal, interest, bal: Math.max(0, bal) });
      m++; if (m > 12) { m = 1; y++; }
    }
    return rows;
  }
  // קריאת פרטי הלוואה מטקסט חופשי של קובץ בנק
  function loanFromText(text) {
    const t = text.replace(/\s+/g, ' ');
    const num = re => { const m = t.match(re); return m ? parseAmount(m[1]) : null; };
    const N = '([\\d,]+(?:\\.\\d+)?)';
    const out = {};
    out.principal = num(new RegExp('(?:סכום ההלוואה|סכום הלוואה|סכום מקורי|קרן מקורית|סכום ההלוואה המקורי)[^\\d]{0,25}' + N));
    out.balance = num(new RegExp('(?:יתרה לסילוק|יתרת ההלוואה|יתרת הלוואה|יתרת קרן|יתרה לפירעון|יתרה)[^\\d]{0,25}' + N));
    out.rate = num(new RegExp('(?:ריבית שנתית|שיעור ריבית|ריבית נומינלית|ריבית)[^\\d]{0,25}' + '(\\d{1,2}(?:\\.\\d+)?)\\s*%'));
    out.monthly = num(new RegExp('(?:החזר חודשי|תשלום חודשי|סכום התשלום|גובה התשלום)[^\\d]{0,25}' + N));
    out.months = num(new RegExp('(?:מספר תשלומים שנותרו|תשלומים שנותרו|יתרת תשלומים|מספר תשלומים|תקופה בחודשים|מס\' תשלומים)[^\\d]{0,25}(\\d{1,3})'));
    const lender = ['לאומי', 'הפועלים', 'דיסקונט', 'מזרחי טפחות', 'הבינלאומי', 'מרכנתיל', 'ירושלים', 'אוצר החייל', 'מסד', 'יהב', 'פאגי', 'ישראכרט', 'כאל', 'מקס'].find(b => t.includes(b));
    if (lender) out.lender = lender;
    return out;
  }

  // ---------- סיכומים ----------
  function summarize(txs) {
    const months = {};
    let uncat = 0, pendingCards = 0, pendingAmt = 0;
    for (const t of txs) {
      if (t.hid) continue;
      const m = t.m; const s = months[m] || (months[m] = { inc: 0, exp: 0, cats: {} });
      if (t.amt > 0) s.inc += t.amt; else s.exp += -t.amt;
      const c = t.cat || 'none';
      s.cats[c] = (s.cats[c] || 0) + (-t.amt);
      if (!t.cat) uncat++;
      if (t.cat === 'credit_card') { pendingCards++; pendingAmt += -t.amt; }
    }
    for (const m in months) { const s = months[m]; s.inc = Math.round(s.inc); s.exp = Math.round(s.exp); for (const c in s.cats) s.cats[c] = Math.round(s.cats[c]); }
    return { months, uncat, pendingCards, pendingAmt: Math.round(pendingAmt) };
  }

  const api = { CATS, CAT, setExtraCats, norm, merchantKey, buildIndex, categorize, parseDate, parseAmount, monthOf, decodeText, parseCSV, rowsToTx, linesToTx, reverseHeb, ISSUERS, detectIssuer, matchLumps, schedule, loanFromText, summarize };
  root.Engine = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
