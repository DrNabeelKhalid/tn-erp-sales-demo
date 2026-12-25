/* TN-ERP Sales demo: business rules. No screen code here.
   Money is held in whole minor units (1.00 = 100) so totals never drift. */
const Engine = (() => {
  const DAY = 864e5;
  const ROLE = { rep: 'Sales Representative', mgr: 'Sales Manager', admin: 'Company Administrator' };
  const clone = x => JSON.parse(JSON.stringify(x));
  const today = () => { const d = new Date(); return iso(d); };
  const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const addDays = (s, n) => { const [y, m, d] = s.split('-').map(Number); return iso(new Date(y, m - 1, d + n)); };
  const fail = m => { throw new Error(m); };
  const pct = (amount, p) => Math.round(amount * Math.round(p * 100) / 10000);
  const user = ctx => ctx.state.users.find(u => u.id === ctx.user);
  const role = ctx => user(ctx).role;
  const can = (ctx, what) => ({
    sell: ['rep', 'mgr'], approve: ['mgr'], assign: ['mgr'], policy: ['admin'], products: ['admin'],
    integration: ['mgr', 'admin'], export: ['mgr', 'admin'], audit: ['mgr', 'admin']
  }[what] || []).includes(role(ctx));
  const need = (ctx, what) => can(ctx, what) || fail(`${ROLE[role(ctx)]} is not allowed to do this.`);
  const guardCompany = ctx => user(ctx).companies.includes(ctx.co) || fail('You are not assigned to this company.');

  /* Every read goes through here: company first, then ownership for sales representatives. */
  function visible(ctx, kind) {
    guardCompany(ctx);
    let rows = ctx.state[kind].filter(r => r.co === ctx.co);
    if (role(ctx) === 'rep' && ['leads', 'quotes', 'orders'].includes(kind)) rows = rows.filter(r => r.owner === ctx.user);
    return rows;
  }
  const get = (ctx, kind, id) => visible(ctx, kind).find(r => r.id === id) || fail('Record not found.');
  const newId = (s, p) => `${p}${++s.nextId}`;
  function number(ctx, type) {
    const y = today().slice(0, 4), k = `${ctx.co}-${type}-${y}`;
    ctx.state.seq[k] = (ctx.state.seq[k] || 0) + 1;
    return `${k}-${String(ctx.state.seq[k]).padStart(4, '0')}`;
  }
  const audit = (ctx, action, ref, detail = '') => ctx.state.audit.unshift({ at: new Date().toISOString(), co: ctx.co, user: ctx.system || user(ctx).name, action, ref, detail });
  const hist = (ctx, r, text) => (r.history = r.history || []).unshift({ at: new Date().toISOString(), by: ctx.system || user(ctx).name, text });

  /* ---------- Policies ---------- */
  function policy(ctx) {
    const t = today();
    return ctx.state.policies.filter(p => p.co === ctx.co && p.from <= t).sort((a, b) => b.version - a.version)[0];
  }
  function savePolicy(ctx, values) {
    need(ctx, 'policy');
    const n = v => Number.isFinite(v) && v >= 0;
    if (![values.taxRate, values.advancePct, values.repDiscount, values.maxDiscount].every(v => n(v) && v <= 100)) fail('Percentages must be between 0 and 100.');
    if (values.repDiscount > values.maxDiscount) fail('The representative limit cannot be above the company maximum.');
    if (!(Number.isInteger(values.validDefault) && values.validDefault > 0 && values.validMax >= values.validDefault)) fail('Check the validity days.');
    if (!n(values.approvalAbove)) fail('Check the approval amount.');
    if (!values.terms.length) fail('Choose at least one payment term.');
    if (!/^\d{4}-\d\d-\d\d$/.test(values.from) || values.from < today()) fail('The start date cannot be in the past.');
    const last = Math.max(...ctx.state.policies.filter(p => p.co === ctx.co).map(p => p.version));
    const p = { ...values, co: ctx.co, version: last + 1, by: user(ctx).name };
    ctx.state.policies.push(p);
    audit(ctx, 'Policy version created', `Version ${p.version}`, `Starts ${p.from}`);
    return p;
  }

  /* ---------- Price calculation (SOW 6.5) ---------- */
  function calc(q, rates) {
    const lines = q.lines.map(l => {
      const gross = Math.round(l.qty * l.price), disc = pct(gross, l.disc || 0);
      return { ...l, gross, discAmt: disc, net: gross - disc };
    });
    const netBefore = lines.reduce((s, l) => s + l.net, 0), quoteDisc = pct(netBefore, q.quoteDisc || 0);
    let left = quoteDisc;
    lines.forEach((l, i) => {
      const share = i === lines.length - 1 ? left : Math.round(netBefore ? quoteDisc * l.net / netBefore : 0);
      left -= share; l.share = share; l.taxable = l.net - share;
    });
    const charges = (q.charges || []).filter(c => c.amount > 0), bases = {};
    lines.forEach(l => bases[l.tax] = (bases[l.tax] || 0) + l.taxable);
    charges.forEach(c => bases[c.tax] = (bases[c.tax] || 0) + c.amount);
    const taxes = Object.entries(bases).map(([code, base]) => ({ code, base, rate: rates[code] ?? 0, amount: pct(base, rates[code] ?? 0) }));
    const sum = (a, k) => a.reduce((s, x) => s + x[k], 0);
    const net = sum(lines, 'taxable'), charge = sum(charges, 'amount'), tax = sum(taxes, 'amount'), total = net + charge + tax;
    const advance = pct(total, q.advancePct || 0);
    return { lines, charges, gross: sum(lines, 'gross'), lineDisc: sum(lines, 'discAmt'), quoteDisc, net, charge, taxes, tax, total, advance, balance: total - advance };
  }
  const rates = p => ({ STD: p.taxRate, ZERO: 0 });

  function evaluate(ctx, q) {
    const p = policy(ctx), c = calc(q, rates(p)), out = [];
    const add = (type, level, text) => out.push({ type, level, text });
    add('Tax', 'info', `Standard tax of ${p.taxRate}% applied from policy version ${p.version}.`);
    q.advancePct === p.advancePct ? add('Advance payment', 'info', `Standard ${p.advancePct}% advance applied.`)
      : add('Advance payment', 'approval', `Advance changed from ${p.advancePct}% to ${q.advancePct}%. A manager must approve this.`);
    const eff = Math.max(0, ...q.lines.map(l => (1 - (1 - (l.disc || 0) / 100) * (1 - (q.quoteDisc || 0) / 100)) * 100));
    const e = Math.round(eff * 100) / 100;
    if (e > p.maxDiscount) add('Discount limit', 'block', `Highest line discount is ${e}%. The company maximum is ${p.maxDiscount}%.`);
    else if (e > p.repDiscount) add('Discount limit', 'approval', `Highest line discount is ${e}%, above the ${p.repDiscount}% limit. A manager must approve this.`);
    else add('Discount limit', 'info', `Discounts are within the ${p.repDiscount}% limit.`);
    p.terms.includes(q.terms) ? add('Payment terms', 'info', `${q.terms} is an allowed term.`)
      : add('Payment terms', p.termsMode, `${q.terms} is not a standard term for this company.`);
    q.validDays > p.validMax ? add('Quotation validity', 'block', `${q.validDays} days is above the ${p.validMax}-day maximum.`)
      : add('Quotation validity', 'info', `Valid for ${q.validDays} days.`);
    if (p.approvalAbove && c.total > p.approvalAbove) add('Quotation value', 'approval', 'The total is above the approval threshold.');
    return { results: out, calc: c, version: p.version, blocked: out.some(r => r.level === 'block'), approval: out.some(r => r.level === 'approval') };
  }

  /* ---------- Leads ---------- */
  const digits = s => (s || '').replace(/\D/g, '').replace(/^0+/, '').slice(-9);
  const email = s => (s || '').trim().toLowerCase();
  const same = (a, b) => (email(a.email) && email(a.email) === email(b.email)) || (digits(a.phone).length >= 7 && digits(a.phone) === digits(b.phone));
  function duplicates(ctx, x, skip) {   // Looks inside the current company only.
    return [...ctx.state.leads.filter(l => l.co === ctx.co && l.id !== skip && same(l, x)).map(l => ({ kind: 'Lead', id: l.id, name: l.company })),
      ...ctx.state.customers.filter(c => c.co === ctx.co && same(c, x)).map(c => ({ kind: 'Customer', id: c.id, name: c.name }))];
  }
  function checkLead(x) {
    const e = [];
    if (!(x.company || '').trim()) e.push('Company name is missing');
    if (!(x.email || '').trim() && !(x.phone || '').trim()) e.push('Email or phone is needed');
    if ((x.email || '').trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x.email.trim())) e.push('Email is not valid');
    if ((x.phone || '').trim() && digits(x.phone).length < 7) e.push('Phone is too short');
    return e;
  }
  function createLead(ctx, x, force) {
    guardCompany(ctx); need(ctx, 'sell');
    const e = checkLead(x); if (e.length) fail(e.join('. ') + '.');
    const d = duplicates(ctx, x); if (d.length && !force) { const er = new Error('Possible duplicate'); er.duplicates = d; throw er; }
    const l = { id: newId(ctx.state, 'L'), co: ctx.co, company: x.company.trim(), contact: (x.contact || '').trim(), email: (x.email || '').trim(), phone: (x.phone || '').trim(), source: x.source || 'Manual entry', notes: (x.notes || '').trim(), status: 'New', owner: x.owner || ctx.user, created: today() };
    hist(ctx, l, `Lead created from ${l.source}`); ctx.state.leads.unshift(l); audit(ctx, 'Lead created', l.company, l.source); return l;
  }
  const LEAD_NEXT = { New: ['Contacted', 'Lost'], Contacted: ['Qualified', 'Lost'], Qualified: ['Lost'], Lost: ['Contacted'], Converted: [] };
  function leadStatus(ctx, id, to, reason) {
    need(ctx, 'sell'); const l = get(ctx, 'leads', id);
    LEAD_NEXT[l.status].includes(to) || fail(`A ${l.status} lead cannot move to ${to}.`);
    if (to === 'Lost' && !(reason || '').trim()) fail('Give a reason for losing the lead.');
    hist(ctx, l, `${l.status} to ${to}${reason ? ': ' + reason : ''}`); l.status = to; audit(ctx, 'Lead status changed', l.company, to);
  }
  function assignLead(ctx, id, owner) {
    need(ctx, 'assign'); const l = get(ctx, 'leads', id), u = ctx.state.users.find(x => x.id === owner && x.companies.includes(ctx.co)) || fail('That user is not in this company.');
    l.owner = owner; hist(ctx, l, `Assigned to ${u.name}`); audit(ctx, 'Lead assigned', l.company, u.name);
  }
  function convertLead(ctx, id, existing, extra = {}) {
    need(ctx, 'sell'); const l = get(ctx, 'leads', id);
    l.status === 'Qualified' || fail('Only a Qualified lead can be converted.');
    const c = existing ? get(ctx, 'customers', existing) : createCustomer(ctx, { name: l.company, contact: l.contact, email: l.email, phone: l.phone, ...extra });
    l.status = 'Converted'; l.customerId = c.id; hist(ctx, l, `Converted to customer ${c.name}`); audit(ctx, 'Lead converted', l.company, c.name); return c;
  }
  function createCustomer(ctx, x) {
    guardCompany(ctx); need(ctx, 'sell'); if (!(x.name || '').trim()) fail('Customer name is missing.');
    const e = checkLead({ ...x, company: x.name }); if (e.length) fail(e.join('. ') + '.');
    const c = { id: newId(ctx.state, 'C'), co: ctx.co, name: x.name.trim(), contact: x.contact || '', email: x.email || '', phone: x.phone || '', address: x.address || '', taxNo: x.taxNo || '' };
    ctx.state.customers.unshift(c); audit(ctx, 'Customer created', c.name); return c;
  }

  /* ---------- CSV import ---------- */
  function parseCSV(text) {
    const rows = []; let row = [], v = '', q = false; text = text.replace(/^\uFEFF/, '');
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { v += '"'; i++; } else q = false; } else v += c; }
      else if (c === '"') q = true; else if (c === ',') { row.push(v); v = ''; }
      else if (c === '\n') { row.push(v); rows.push(row); row = []; v = ''; } else if (c !== '\r') v += c;
    }
    if (v || row.length) { row.push(v); rows.push(row); }
    return rows.filter(r => r.some(x => x.trim()));
  }
  function previewImport(ctx, rows, map) {
    const seen = [];
    return rows.map((r, i) => {
      const x = { source: 'File import' };
      Object.entries(map).forEach(([f, col]) => { if (col >= 0) x[f] = (r[col] || '').trim() || x[f] || ''; });
      const errors = checkLead(x), dup = !errors.length && (duplicates(ctx, x).length ? 'Already in the system' : seen.some(s => same(s, x)) ? 'Repeated in this file' : '');
      if (!errors.length) seen.push(x);
      return { row: i + 2, data: x, errors, dup, state: errors.length ? 'Error' : dup ? 'Duplicate' : 'Ready' };
    });
  }
  function commitImport(ctx, preview, includeDup) {
    const good = preview.filter(p => p.state === 'Ready' || (includeDup && p.state === 'Duplicate'));
    good.slice().reverse().forEach(p => createLead(ctx, p.data, true));
    audit(ctx, 'Lead file imported', `${good.length} added`, `${preview.length - good.length} not imported`); return good.length;
  }

  /* ---------- Quotations ---------- */
  function blankQuote(ctx, customerId = '', leadId = '') {
    const p = policy(ctx);
    return { id: '', co: ctx.co, customerId, leadId, lines: [], charges: [{ name: 'Delivery', amount: 0, tax: 'STD' }], quoteDisc: 0, advancePct: p.advancePct, terms: p.terms[0], validDays: p.validDefault, note: '' };
  }
  function checkQuote(ctx, q) {
    ctx.state.customers.some(c => c.id === q.customerId && c.co === ctx.co) || fail('Choose a customer.');
    q.lines.length || fail('Add at least one product or service.');
    q.lines.forEach((l, i) => {
      ctx.state.products.some(p => p.id === l.productId && p.co === ctx.co) || fail(`Line ${i + 1}: choose a product.`);
      l.qty > 0 || fail(`Line ${i + 1}: quantity must be above zero.`);
      l.price >= 0 || fail(`Line ${i + 1}: check the price.`); (l.disc >= 0 && l.disc <= 100) || fail(`Line ${i + 1}: discount must be 0 to 100.`);
    });
    [q.quoteDisc, q.advancePct].every(v => v >= 0 && v <= 100) || fail('Percentages must be between 0 and 100.');
    Number.isInteger(q.validDays) && q.validDays > 0 || fail('Validity must be at least 1 day.');
    q.charges.every(c => c.amount >= 0) || fail('Check the delivery charge.');
  }
  function saveQuote(ctx, d) {
    need(ctx, 'sell'); checkQuote(ctx, d); const body = clone(d);
    if (d.id) {
      const q = get(ctx, 'quotes', d.id); q.status === 'Draft' || fail('Only a Draft can be edited. Create a revision instead.'); q.owner === ctx.user || fail('Only the owner can edit this quotation.');
      ['customerId', 'lines', 'charges', 'quoteDisc', 'advancePct', 'terms', 'validDays', 'note'].forEach(k => q[k] = body[k]);
      hist(ctx, q, 'Draft updated'); audit(ctx, 'Quotation updated', q.no); return q;
    }
    const q = { ...body, id: newId(ctx.state, 'Q'), no: number(ctx, 'QT'), rev: 1, status: 'Draft', owner: ctx.user, date: today() };
    hist(ctx, q, 'Quotation created'); ctx.state.quotes.unshift(q); audit(ctx, 'Quotation created', q.no); return q;
  }
  const view = (ctx, q) => q.snapshot || evaluate(ctx, q);
  const setQ = (ctx, q, s, text) => { q.status = s; hist(ctx, q, text || s); audit(ctx, `Quotation ${s.toLowerCase()}`, `${q.no} r${q.rev}`, text || ''); };
  function own(ctx, id) { need(ctx, 'sell'); const q = get(ctx, 'quotes', id); (q.owner === ctx.user || role(ctx) === 'mgr') || fail('Not your quotation.'); return q; }
  function submitQuote(ctx, id) {
    const q = own(ctx, id); q.status === 'Draft' || fail('Only a Draft can be submitted.'); q.owner === ctx.user || fail('Only the owner can submit this quotation.'); checkQuote(ctx, q);
    const e = evaluate(ctx, q); if (e.blocked) fail('Company policy blocks this quotation. Fix the items marked Blocked.');
    q.snapshot = clone(e); q.date = today();
    if (e.approval) setQ(ctx, q, 'Pending Approval', 'Submitted for approval');
    else { q.approval = { by: 'Automatic', at: new Date().toISOString(), comment: 'Within policy limits' }; setQ(ctx, q, 'Approved', 'Approved automatically, within policy limits'); }
    return q;
  }
  function decide(ctx, id, ok, comment) {
    const q = get(ctx, 'quotes', id);
    if (q.owner === ctx.user) { audit(ctx, 'Self-approval denied', q.no); fail('You cannot approve or reject your own quotation. Another manager must decide.'); }
    if (!can(ctx, 'approve')) { audit(ctx, 'Approval denied', q.no, 'No permission'); fail(`${ROLE[role(ctx)]} is not allowed to do this.`); }
    q.status === 'Pending Approval' || fail('This quotation is not waiting for approval.');
    if (!ok && !(comment || '').trim()) fail('Give a reason for rejecting.');
    q.approval = { by: user(ctx).name, at: new Date().toISOString(), comment: comment || '' };
    setQ(ctx, q, ok ? 'Approved' : 'Rejected', `${ok ? 'Approved' : 'Rejected'}${comment ? ': ' + comment : ''}`);
  }
  function sweep(state) {
    const t = today();
    state.quotes.filter(q => ['Approved', 'Sent'].includes(q.status) && addDays(q.date, q.validDays) < t).forEach(q => { q.status = 'Expired'; (q.history = q.history || []).unshift({ at: new Date().toISOString(), by: 'System', text: 'Validity period ended' }); });
  }
  const fresh = (ctx, q) => { sweep(ctx.state); q.status === 'Expired' && fail('This quotation has expired. Create a revision.'); };
  function sendQuote(ctx, id) { const q = own(ctx, id); fresh(ctx, q); q.status === 'Approved' || fail('Only an Approved quotation can be sent.'); setQ(ctx, q, 'Sent', 'Marked as sent to customer'); }
  function acceptQuote(ctx, id, a) {
    const q = own(ctx, id); fresh(ctx, q); q.status === 'Sent' || fail('Only a Sent quotation can be accepted.');
    (a.person || '').trim() && (a.po || '').trim() || fail('Enter who accepted it and the purchase order or other evidence.');
    q.accept = { ...a, date: today() }; setQ(ctx, q, 'Accepted', `Accepted by ${a.person}, reference ${a.po}`);
  }
  function withdrawQuote(ctx, id, reason) { const q = own(ctx, id); ['Draft', 'Pending Approval', 'Approved', 'Sent'].includes(q.status) || fail('This quotation can no longer be withdrawn.'); (reason || '').trim() || fail('Give a reason.'); setQ(ctx, q, 'Withdrawn', `Withdrawn: ${reason}`); }
  function reviseQuote(ctx, id) {
    const q = own(ctx, id); ['Approved', 'Sent', 'Rejected', 'Expired'].includes(q.status) || fail('This quotation cannot be revised.');
    ctx.state.quotes.some(x => x.replaces === q.id) && fail('A newer revision already exists.');
    const n = clone(q); delete n.snapshot; delete n.approval; delete n.accept; delete n.orderId;
    Object.assign(n, { id: newId(ctx.state, 'Q'), rev: q.rev + 1, status: 'Draft', owner: ctx.user, date: today(), replaces: q.id, history: [] });
    if (['Approved', 'Sent'].includes(q.status)) setQ(ctx, q, 'Superseded', `Replaced by revision ${n.rev}`);
    hist(ctx, n, `Revision ${n.rev} created from revision ${q.rev}`); ctx.state.quotes.unshift(n); audit(ctx, 'Quotation revised', n.no, `Revision ${n.rev}`); return n;
  }
  function convertQuote(ctx, id) {
    const q = own(ctx, id); if (q.orderId) fail('This quotation already has a Sales Order.'); q.status === 'Accepted' || fail('Only an Accepted quotation can become an order.');
    const o = { id: newId(ctx.state, 'S'), no: number(ctx, 'SO'), co: ctx.co, customerId: q.customerId, source: 'Quotation', quoteId: q.id, owner: q.owner, status: 'Confirmed', date: today(), po: q.accept.po, terms: q.terms, calc: clone(q.snapshot.calc) };
    hist(ctx, o, `Created from ${q.no} revision ${q.rev}`); ctx.state.orders.unshift(o); q.orderId = o.id; setQ(ctx, q, 'Converted', `Sales Order ${o.no} created`); return o;
  }

  /* ---------- Sales Orders ---------- */
  const ORDER_NEXT = { Confirmed: ['Processing', 'On Hold', 'Cancelled'], Processing: ['Completed', 'On Hold', 'Cancelled'], 'On Hold': ['Confirmed', 'Cancelled'], Completed: [], Cancelled: [] };
  function orderStatus(ctx, id, to, reason) {
    need(ctx, 'sell'); const o = get(ctx, 'orders', id); ORDER_NEXT[o.status].includes(to) || fail(`A ${o.status} order cannot move to ${to}.`);
    if (['Cancelled', 'On Hold'].includes(to) && !(reason || '').trim()) fail('Give a reason.');
    hist(ctx, o, `${o.status} to ${to}${reason ? ': ' + reason : ''}`); o.status = to; audit(ctx, 'Order status changed', o.no, to);
    if (to === 'Cancelled' && o.exportId) o.alert = 'Cancelled after export. Tell the person who issues invoices.';
  }
  const exportable = ctx => visible(ctx, 'orders').filter(o => ['Confirmed', 'Processing', 'Completed'].includes(o.status) && !o.exportId);
  function exportOrders(ctx, ids) {
    need(ctx, 'export'); const rows = exportable(ctx).filter(o => ids.includes(o.id)); rows.length === new Set(ids).size && rows.length || fail('Choose orders that have not been exported.');
    const x = { id: newId(ctx.state, 'X'), co: ctx.co, no: number(ctx, 'EX'), at: new Date().toISOString(), by: user(ctx).name, orders: rows.map(o => o.id), total: rows.reduce((s, o) => s + o.calc.total, 0) };
    rows.forEach(o => { o.exportId = x.id; hist(ctx, o, `Exported for invoicing in ${x.no}`); }); ctx.state.exports.unshift(x); audit(ctx, 'Invoicing export created', x.no, `${rows.length} ${rows.length === 1 ? "order" : "orders"}`);
    const m = v => (v / 100).toFixed(2), cell = v => { v = String(v ?? ''); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return `"${v.replace(/"/g, '""')}"`; };
    const cust = id => ctx.state.customers.find(c => c.id === id);
    const csv = [['Export', 'Order', 'Date', 'Customer', 'Tax number', 'PO reference', 'Terms', 'Net', 'Charges', 'Tax', 'Total', 'Advance'], ...rows.map(o => [x.no, o.no, o.date, cust(o.customerId).name, cust(o.customerId).taxNo, o.po, o.terms, m(o.calc.net), m(o.calc.charge), m(o.calc.tax), m(o.calc.total), m(o.calc.advance)])].map(r => r.map(cell).join(',')).join('\r\n');
    return { export: x, csv };
  }

  /* ---------- Orders from an external platform ---------- */
  function receive(base, ev, viaException) {
    const s = base.state, ctx = { ...base, system: 'Integration' };
    const log = (result, detail, orderId) => { const r = { id: newId(s, 'E'), co: ctx.co, at: new Date().toISOString(), eventId: ev.eventId, type: ev.type, version: ev.version, extId: ev.orderId, result, detail, orderId }; s.events.unshift(r); audit(ctx, `External order: ${result}`, ev.orderId, detail); return r; };
    if (!viaException) { const old = s.events.find(e => e.co === ctx.co && e.eventId === ev.eventId); if (old) return log('Duplicate ignored', 'Same event ID was received before. Nothing changed.', old.orderId); }
    const o = s.orders.find(x => x.co === ctx.co && x.extId === ev.orderId);
    if (ev.type === 'created' && o) return log('Duplicate ignored', `Order already exists as ${o.no}.`, o.id);
    if (ev.type !== 'created') {
      if (!o) return log('Held for review', 'No matching order was found.');
      if (ev.version <= o.extVersion) return log('Held for review', 'This event is older than the current order.', o.id);
      if (['Completed', 'Cancelled'].includes(o.status) || o.exportId) return log('Held for review', `The order is ${o.exportId ? 'already exported' : o.status}. A person must decide.`, o.id);
      if (ev.type === 'cancelled') { hist(ctx, o, 'Cancelled by external platform'); o.status = 'Cancelled'; o.extVersion = ev.version; return log('Cancelled', `${o.no} cancelled.`, o.id); }
    }
    const map = (k, code) => (s.mappings.find(m => m.co === ctx.co && m.kind === k && m.code === code) || {}).id;
    const customerId = map('customer', ev.customer.code), missing = ev.items.filter(i => !map('item', i.code)).map(i => i.code);
    if (!customerId || missing.length) {
      s.exceptions.unshift({ id: newId(s, 'H'), co: ctx.co, at: new Date().toISOString(), event: clone(ev), missingCustomer: customerId ? '' : ev.customer.code, missingItems: missing, state: 'Open' });
      return log('Exception queue', `Unknown ${[!customerId && `customer ${ev.customer.code}`, missing.length && `item ${missing.join(', ')}`].filter(Boolean).join(' and ')}.`);
    }
    let diff = false;
    const lines = ev.items.map(i => { const p = s.products.find(x => x.id === map('item', i.code)); if (p.price !== i.price) diff = true; return { productId: p.id, code: p.code, name: p.name, unit: p.unit, qty: i.qty, price: i.price, disc: 0, tax: p.tax }; });
    const c = calc({ lines, charges: [], quoteDisc: 0, advancePct: 0 }, rates(policy(ctx))), alert = diff ? 'External price differs from the price list.' : '';
    if (o) { o.calc = c; o.extVersion = ev.version; o.alert = alert; hist(ctx, o, 'Updated by external platform'); return log('Updated', `${o.no} updated.`, o.id); }
    const n = { id: newId(s, 'S'), no: number(ctx, 'SO'), co: ctx.co, customerId, source: 'External', extId: ev.orderId, extVersion: ev.version, owner: s.users.find(u => u.role === 'mgr' && u.companies.includes(ctx.co)).id, status: 'Confirmed', date: today(), po: ev.orderId, terms: 'As agreed with platform', calc: c, alert };
    hist(ctx, n, `Received from external platform as ${ev.orderId}`); s.orders.unshift(n); return log('Order created', `${n.no} created.`, n.id);
  }
  function resolveException(ctx, id, m) {
    need(ctx, 'integration'); guardCompany(ctx); const x = ctx.state.exceptions.find(e => e.id === id && e.co === ctx.co && e.state === 'Open') || fail('Already resolved.');
    if (x.missingCustomer) { ctx.state.customers.some(c => c.id === m.customer && c.co === ctx.co) || fail('Choose the customer.'); }
    x.missingItems.forEach(c => ctx.state.products.some(p => p.id === m.items[c] && p.co === ctx.co) || fail(`Choose the product for ${c}.`));
    if (x.missingCustomer) ctx.state.mappings.push({ co: ctx.co, kind: 'customer', code: x.missingCustomer, id: m.customer });
    x.missingItems.forEach(c => ctx.state.mappings.push({ co: ctx.co, kind: 'item', code: c, id: m.items[c] }));
    x.state = 'Released'; audit(ctx, 'Exception resolved', x.event.orderId); return receive(ctx, x.event, true);
  }
  function rejectException(ctx, id, reason) { need(ctx, 'integration'); const x = ctx.state.exceptions.find(e => e.id === id && e.co === ctx.co && e.state === 'Open') || fail('Already resolved.'); (reason || '').trim() || fail('Give a reason.'); x.state = 'Rejected'; audit(ctx, 'Exception rejected', x.event.orderId, reason); }
  function saveProduct(ctx, x) {
    need(ctx, 'products'); guardCompany(ctx); x.code.trim() && x.name.trim() || fail('Enter a code and a name.'); x.price >= 0 || fail('Check the price.');
    ctx.state.products.some(p => p.co === ctx.co && p.code.toLowerCase() === x.code.trim().toLowerCase() && p.id !== x.id) && fail('That code is already used.');
    if (x.id) { const p = get(ctx, 'products', x.id); audit(ctx, 'Product updated', x.code, `Price ${p.price / 100} to ${x.price / 100}`); Object.assign(p, x); }
    else { ctx.state.products.push({ ...x, id: newId(ctx.state, 'P'), co: ctx.co }); audit(ctx, 'Product created', x.code); }
  }
  return { DAY, ROLE, LEAD_NEXT, ORDER_NEXT, clone, today, addDays, can, role, user, visible, get, policy, rates, savePolicy, calc, evaluate, duplicates, checkLead, createLead, leadStatus, assignLead, convertLead, createCustomer, parseCSV, previewImport, commitImport, blankQuote, saveQuote, view, submitQuote, decide, sendQuote, acceptQuote, withdrawQuote, reviseQuote, convertQuote, orderStatus, exportable, exportOrders, receive, resolveException, rejectException, saveProduct, sweep, audit };
})();
