/* TN-ERP Sales demo: screens. Rules live in engine.js. */
(() => {
  const E = Engine, KEY = 'tnerp-sales-demo', $ = s => document.querySelector(s);
  let state, ctx, draft = null, imp = null, last = null, seqNo = 0, warned = false;
  const load = () => { try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && s.v === 1) return s; } catch (e) { /* start fresh */ } return seedData(); };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { if (!warned) toast('This browser is not saving changes. They will be lost on reload.', 1); warned = true; } };
  const h = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const m = v => (v / 100).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const day = s => new Date(s.length === 10 ? s + 'T00:00' : s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  const when = s => new Date(s).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const minor = v => Math.round(parseFloat(v || 0) * 100);
  const COLOR = { Approved: 'g', Accepted: 'g', Converted: 'g', Confirmed: 'b', Completed: 'g', Qualified: 'g', Sent: 'b', Processing: 'b', Contacted: 'b', 'Pending Approval': 'a', 'On Hold': 'a', Expired: 'a', Rejected: 'r', Lost: 'r', Cancelled: 'r', Withdrawn: 'r', Ready: 'g', Duplicate: 'a', Error: 'r', 'Order created': 'g', Updated: 'b', 'Exception queue': 'a', 'Held for review': 'a', Open: 'a', Released: 'g' };
  const tag = s => `<span class="tag t-${COLOR[s] || 'x'}">${h(s)}</span>`;
  const uname = id => (state.users.find(u => u.id === id) || {}).name || id;
  const cust = id => state.customers.find(c => c.id === id && c.co === ctx.co) || { name: 'Unknown' };
  const comp = () => state.companies.find(c => c.id === ctx.co);
  const btn = (act, text, cls = '', data = '') => `<button type="button" class="${cls}" data-act="${act}" ${data}>${text}</button>`;
  const opts = (list, v) => list.map(o => { const [a, b] = Array.isArray(o) ? o : [o, o]; return `<option value="${h(a)}" ${String(a) === String(v) ? 'selected' : ''}>${h(b)}</option>`; }).join('');
  const table = (heads, rows, empty) => rows.length ? `<div class="tw"><table><thead><tr>${heads.map(x => `<th class="${x[0] === '>' ? 'n' : ''}">${x.replace('>', '')}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>` : `<div class="empty">${empty}</div>`;
  const head = (t, sub, acts = '') => `<div class="head"><div><h1>${t}</h1>${sub ? `<p>${sub}</p>` : ''}</div><div class="acts np">${acts}</div></div>`;
  const history = r => `<div class="panel"><h2>History</h2><ul class="hist">${(r.history || []).map(x => `<li>${h(x.text)}<div class="sub">${h(x.by)}, ${when(x.at)}</div></li>`).join('')}</ul></div>`;
  function toast(t, bad) { const d = document.createElement('div'); d.textContent = t; if (bad) d.className = 'bad'; $('#toast').append(d); setTimeout(() => d.remove(), bad ? 7000 : 4000); }
  const download = (name, text) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\uFEFF' + text], { type: 'text/csv' })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); };
  /* One dialog for every question. onOk may throw; the message shows in place. */
  function ask(title, body, ok, onOk) {
    const d = $('#dlg'); d.innerHTML = `<form method="dialog"><h2>${title}</h2>${body}<div class="err" role="alert"></div><div class="acts"><button type="button" data-x>Cancel</button><button class="pri">${ok}</button></div></form>`;
    d.querySelector('[data-x]').onclick = () => d.close();
    d.querySelector('form').onsubmit = e => { e.preventDefault(); try { onOk(Object.fromEntries(new FormData(e.target)), e.target); if (e.target.isConnected) d.close(); save(); render(); } catch (x) { save(); const er = d.querySelector('.err'); if (er) er.textContent = x.message; } };
    d.showModal();
  }
  const fld = (n, l, v = '', a = '') => `<label>${l}<input name="${n}" value="${h(v)}" ${a}></label>`;
  const reason = (t, ok, fn, label = 'Reason') => ask(t, `<div class="form"><label class="w">${label}<textarea name="r" rows="3"></textarea></label></div>`, ok, f => fn(f.r));

  /* ---------- Screens ---------- */
  const NAV = [['home', 'Dashboard'], ['leads', 'Leads'], ['customers', 'Customers'], ['products', 'Products'], ['quotes', 'Quotations'], ['orders', 'Sales Orders'], ['inbox', 'External orders', 'integration'], ['policy', 'Company policy'], ['audit', 'Audit log', 'audit'], ['guide', 'Demo guide']];
  const pending = () => E.visible(ctx, 'quotes').filter(q => q.status === 'Pending Approval');
  const openEx = () => state.exceptions.filter(x => x.co === ctx.co && x.state === 'Open');
  const V = {
    home() {
      const L = E.visible(ctx, 'leads'), Q = E.visible(ctx, 'quotes'), O = E.visible(ctx, 'orders'), val = a => m(a.reduce((s, x) => s + x, 0));
      const live = Q.filter(q => ['Approved', 'Sent', 'Accepted'].includes(q.status)), oo = O.filter(o => ['Confirmed', 'Processing', 'On Hold'].includes(o.status)), todo = [];
      if (E.can(ctx, 'approve')) pending().forEach(q => todo.push([`#quotes/${q.id}`, `${q.no}`, q.owner === ctx.user ? 'Yours; waiting for another manager' : `Approve for ${uname(q.owner)}`]));
      Q.filter(q => q.owner === ctx.user && q.status === 'Approved').forEach(q => todo.push([`#quotes/${q.id}`, q.no, 'Send to customer']));
      Q.filter(q => q.owner === ctx.user && q.status === 'Accepted').forEach(q => todo.push([`#quotes/${q.id}`, q.no, 'Create Sales Order']));
      Q.filter(q => q.owner === ctx.user && q.status === 'Draft').forEach(q => todo.push([`#quotes/${q.id}`, q.no, 'Finish and submit']));
      L.filter(l => l.owner === ctx.user && l.status === 'New').forEach(l => todo.push([`#leads/${l.id}`, l.company, 'Make first contact']));
      if (E.can(ctx, 'integration')) openEx().forEach(x => todo.push(['#inbox', x.event.orderId, 'Match unknown codes']));
      const act = [...L, ...Q, ...O].flatMap(r => (r.history || []).slice(0, 1).map(x => ({ ...x, name: r.no || r.company }))).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 6);
      return head('Dashboard', `${h(comp().name)}${E.role(ctx) === 'rep' ? ', your records' : ', all records'}`, E.can(ctx, 'sell') ? btn('new-lead', 'New lead') + btn('new-quote', 'New quotation', 'pri') : '') +
        `<div class="stats"><a href="#leads"><span>Open leads</span><b>${L.filter(l => !['Lost', 'Converted'].includes(l.status)).length}</b></a><a href="#quotes"><span>Waiting for approval</span><b>${pending().length}</b></a><a href="#quotes"><span>Open quotations, PKR</span><b>${val(live.map(q => E.view(ctx, q).calc.total))}</b></a><a href="#orders"><span>Open orders, PKR</span><b>${val(oo.map(o => o.calc.total))}</b></a></div>
        <div class="cols"><div class="panel"><h2>To do</h2>${table(['Record', 'Next step'], todo.map(t => `<tr><td><a href="${t[0]}">${h(t[1])}</a></td><td>${h(t[2])}</td></tr>`), 'Nothing is waiting for you.')}</div>
        <div class="panel"><h2>Recent activity</h2><ul class="hist">${act.map(a => `<li><b>${h(a.name)}</b> ${h(a.text)}<div class="sub">${h(a.by)}, ${when(a.at)}</div></li>`).join('') || '<li>No activity yet.</li>'}</ul></div></div>`;
    },
    leads(id) {
      if (id === 'import') return importView();
      if (id) {
        const l = E.get(ctx, 'leads', id), sell = E.can(ctx, 'sell');
        return head(h(l.company), `${tag(l.status)} Lead from ${h(l.source)}, ${day(l.created)}`, (sell ? E.LEAD_NEXT[l.status].map(s => btn('lead-status', s === 'Lost' ? 'Mark as lost' : l.status === 'Lost' ? 'Reopen' : `Mark as ${s.toLowerCase()}`, s === 'Lost' ? 'dan' : l.status === 'Qualified' ? '' : 'pri', `data-id="${l.id}" data-to="${s}"`)).join('') + (l.status === 'Qualified' ? btn('lead-convert', 'Convert to customer', 'pri', `data-id="${l.id}"`) : '') + (l.status === 'Converted' ? btn('new-quote', 'Create quotation', 'pri', `data-cust="${l.customerId}" data-lead="${l.id}"`) : '') : '')) +
          `<div class="cols"><div class="panel"><h2>Details</h2><dl><dt>Contact</dt><dd>${h(l.contact) || 'Not given'}</dd><dt>Email</dt><dd>${h(l.email) || 'Not given'}</dd><dt>Phone</dt><dd>${h(l.phone) || 'Not given'}</dd><dt>Owner</dt><dd>${h(uname(l.owner))} ${E.can(ctx, 'assign') ? btn('lead-assign', 'Reassign', 'sm', `data-id="${l.id}"`) : ''}</dd>${l.customerId ? `<dt>Customer</dt><dd>${h(cust(l.customerId).name)}</dd>` : ''}<dt>Notes</dt><dd>${h(l.notes) || 'None'}</dd></dl></div>${history(l)}</div>`;
      }
      return head('Leads', '', E.can(ctx, 'sell') ? `<a class="btn" href="#leads/import">Import file</a>${btn('new-lead', 'New lead', 'pri')}` : '') + `<div class="panel">${filters(Object.keys(E.LEAD_NEXT))}${table(['Company', 'Contact', 'Source', 'Owner', 'Created', 'Status'], E.visible(ctx, 'leads').map(l => `<tr data-s="${h(l.status)}"><td><a href="#leads/${l.id}">${h(l.company)}</a></td><td>${h(l.contact)}</td><td>${h(l.source)}</td><td>${h(uname(l.owner))}</td><td>${day(l.created)}</td><td>${tag(l.status)}</td></tr>`), 'No leads yet. Add one or import a file.')}</div>`;
    },
    customers() {
      return head('Customers', '', E.can(ctx, 'sell') ? btn('new-customer', 'New customer', 'pri') : '') + `<div class="panel">${filters()}${table(['Customer', 'Contact', 'Email', 'Phone', 'Tax number', ''], E.visible(ctx, 'customers').map(c => `<tr><td><b>${h(c.name)}</b><div class="sub">${h(c.address)}</div></td><td>${h(c.contact)}</td><td>${h(c.email)}</td><td>${h(c.phone)}</td><td>${h(c.taxNo) || '<span class="sub">Missing</span>'}</td><td>${E.can(ctx, 'sell') ? btn('new-quote', 'Quote', 'sm', `data-cust="${c.id}"`) : ''}</td></tr>`), 'No customers yet.')}</div>`;
    },
    products() {
      const a = E.can(ctx, 'products');
      return head('Products and services', a ? '' : 'Only the Company Administrator can change these.', a ? btn('product', 'New product', 'pri') : '') + `<div class="panel">${filters()}${table(['Code', 'Name', 'Unit', 'Tax', '>Price, PKR', ''], E.visible(ctx, 'products').map(p => `<tr><td>${h(p.code)}</td><td>${h(p.name)}</td><td>${h(p.unit)}</td><td>${p.tax === 'STD' ? 'Standard' : 'Zero'}</td><td class="n">${m(p.price)}</td><td>${a ? btn('product', 'Edit', 'sm', `data-id="${p.id}"`) : ''}</td></tr>`), 'No products yet.')}</div>`;
    },
    quotes(id, sub) {
      if (id === 'edit') return editor();
      if (!id) return head('Quotations', '', E.can(ctx, 'sell') ? btn('new-quote', 'New quotation', 'pri') : '') + `<div class="panel">${filters(['Draft', 'Pending Approval', 'Approved', 'Rejected', 'Sent', 'Accepted', 'Converted', 'Expired', 'Withdrawn', 'Superseded'])}${table(['Quotation', 'Customer', 'Owner', 'Date', '>Total, PKR', 'Status'], E.visible(ctx, 'quotes').map(q => `<tr data-s="${q.status}"><td><a href="#quotes/${q.id}">${q.no}</a> <span class="sub">rev ${q.rev}</span></td><td>${h(cust(q.customerId).name)}</td><td>${h(uname(q.owner))}</td><td>${day(q.date)}</td><td class="n">${m(E.view(ctx, q).calc.total)}</td><td>${tag(q.status)}</td></tr>`), 'No quotations yet.')}</div>`;
      const q = E.get(ctx, 'quotes', id), v = E.view(ctx, q), mine = q.owner === ctx.user, act = E.can(ctx, 'sell'), st = q.status, D = `data-id="${q.id}"`;
      if (sub === 'doc') return document_(q, v);
      const newer = state.quotes.find(x => x.replaces === q.id), b = [];
      if (act) {
        if (st === 'Draft' && mine) b.push(btn('q-edit', 'Edit', '', D), btn('q-submit', 'Submit', 'pri', D));
        if (st === 'Approved') b.push(btn('q-send', 'Mark as sent', 'pri', D)); if (st === 'Sent') b.push(btn('q-accept', 'Record acceptance', 'pri', D)); if (st === 'Accepted') b.push(btn('q-convert', 'Create Sales Order', 'pri', D));
        if (['Approved', 'Sent', 'Rejected', 'Expired'].includes(st) && !newer) b.push(btn('q-revise', 'Revise', '', D));
        if (['Draft', 'Pending Approval', 'Approved', 'Sent'].includes(st)) b.push(btn('q-withdraw', 'Withdraw', 'dan', D));
      }
      if (st === 'Pending Approval' && E.can(ctx, 'approve')) b.unshift(btn('q-approve', 'Approve', 'pri', D), btn('q-reject', 'Reject', 'dan', D));
      if (['Approved', 'Sent', 'Accepted', 'Converted'].includes(st)) b.push(`<a class="btn" href="#quotes/${q.id}/doc">View document</a>`);
      return head(`${q.no} <span class="sub">revision ${q.rev}</span>`, `${tag(st)} ${h(cust(q.customerId).name)}, owned by ${h(uname(q.owner))}`, b.join('')) +
        (st === 'Pending Approval' && mine ? '<div class="note">You own this quotation, so another manager must approve it.</div>' : '') + (newer ? `<div class="note">Replaced by <a href="#quotes/${newer.id}">revision ${newer.rev}</a>.</div>` : '') +
        `<div class="cols"><div><div class="panel"><h2>Items</h2>${lines(v.calc)}</div><div class="panel"><h2>Terms</h2><dl><dt>Date</dt><dd>${day(q.date)}</dd><dt>Valid until</dt><dd>${day(E.addDays(q.date, q.validDays))}</dd><dt>Payment</dt><dd>${h(q.terms)}</dd>${q.approval ? `<dt>Decision</dt><dd>${h(q.approval.by)}${q.approval.comment ? ': ' + h(q.approval.comment) : ''}</dd>` : ''}${q.accept ? `<dt>Accepted by</dt><dd>${h(q.accept.person)}, reference ${h(q.accept.po)}</dd>` : ''}${q.orderId ? `<dt>Sales Order</dt><dd><a href="#orders/${q.orderId}">${h((state.orders.find(o => o.id === q.orderId) || {}).no)}</a></dd>` : ''}<dt>Note</dt><dd>${h(q.note) || 'None'}</dd></dl></div>${history(q)}</div>
        <div><div class="panel"><h2>Total</h2>${totals(v.calc, q)}</div><div class="panel"><h2>Policy check</h2>${q.snapshot ? `<p class="sub">Frozen with policy version ${v.version}. Later changes do not affect it.</p>` : ''}${pol(v)}</div></div></div>`;
    },
    orders(id) {
      if (!id) {
        const ex = E.can(ctx, 'export'), can = new Set(ex ? E.exportable(ctx).map(o => o.id) : []);
        return head('Sales Orders', '', ex ? btn('export', 'Export selected for invoicing', 'pri') : '') + `<div class="panel">${filters(Object.keys(E.ORDER_NEXT))}${table([...(ex ? ['Select'] : []), 'Order', 'Customer', 'Source', 'Date', '>Total, PKR', 'Invoicing', 'Status'], E.visible(ctx, 'orders').map(o => `<tr data-s="${o.status}">${ex ? `<td>${can.has(o.id) ? `<input type="checkbox" class="pick" value="${o.id}" aria-label="Select ${o.no}">` : ''}</td>` : ''}<td><a href="#orders/${o.id}">${o.no}</a></td><td>${h(cust(o.customerId).name)}</td><td>${o.source}</td><td>${day(o.date)}</td><td class="n">${m(o.calc.total)}</td><td>${o.exportId ? h(state.exports.find(x => x.id === o.exportId).no) : '<span class="sub">Not exported</span>'}</td><td>${tag(o.status)}</td></tr>`), 'No orders yet. Accept a quotation to create one.')}</div>`;
      }
      const o = E.get(ctx, 'orders', id), q = state.quotes.find(x => x.id === o.quoteId);
      return head(o.no, `${tag(o.status)} ${h(cust(o.customerId).name)}`, E.can(ctx, 'sell') ? E.ORDER_NEXT[o.status].map(s => btn('o-status', { Processing: 'Start processing', Completed: 'Mark as completed', 'On Hold': 'Put on hold', Cancelled: 'Cancel order', Confirmed: 'Release hold' }[s], s === 'Cancelled' ? 'dan' : s === 'On Hold' ? '' : 'pri', `data-id="${o.id}" data-to="${s}"`)).join('') : '') +
        (o.alert ? `<div class="note">${h(o.alert)}</div>` : '') + `<div class="cols"><div><div class="panel"><h2>Items</h2>${lines(o.calc)}</div>${history(o)}</div><div><div class="panel"><h2>Total</h2>${totals(o.calc)}</div><div class="panel"><h2>References</h2><dl><dt>Source</dt><dd>${o.source}</dd>${q ? `<dt>Quotation</dt><dd><a href="#quotes/${q.id}">${q.no}</a> rev ${q.rev}</dd>` : ''}<dt>Customer ref.</dt><dd>${h(o.po)}</dd><dt>Payment</dt><dd>${h(o.terms)}</dd><dt>Invoicing</dt><dd>${o.exportId ? h(state.exports.find(x => x.id === o.exportId).no) : 'Not exported'}</dd></dl></div></div></div>`;
    },
    inbox() {
      if (!E.can(ctx, 'integration')) return head('External orders', 'Your role cannot open this page.');
      const ev = state.events.filter(e => e.co === ctx.co), ex = openEx();
      return head('External orders', 'Act as the external platform and see how TN-ERP responds.') +
        `<div class="panel"><h2>Send a test message</h2><div class="acts">${btn('sim', 'New order', 'pri', 'data-k="new"')}${btn('sim', 'Repeat the last message', '', 'data-k="repeat"')}${btn('sim', 'Change the last order', '', 'data-k="change"')}${btn('sim', 'Send a late, older change', '', 'data-k="late"')}${btn('sim', 'Cancel the last order', '', 'data-k="cancel"')}${btn('sim', 'Order with an unknown item', '', 'data-k="unknown"')}</div></div>
        <div class="panel"><h2>Exception queue</h2>${table(['External order', 'Unknown codes', 'Received', ''], ex.map(x => `<tr><td><b>${h(x.event.orderId)}</b></td><td>${h([x.missingCustomer, ...x.missingItems].filter(Boolean).join(', '))}</td><td>${when(x.at)}</td><td><div class="acts">${btn('ex-fix', 'Match and release', 'sm', `data-id="${x.id}"`)}${btn('ex-no', 'Reject', 'sm dan', `data-id="${x.id}"`)}</div></td></tr>`), 'No orders are waiting.')}</div>
        <div class="panel"><h2>Message log</h2>${table(['Time', 'Event', 'External order', 'Type', 'Result', 'Detail'], ev.map(e => `<tr><td>${when(e.at)}</td><td>${h(e.eventId)}</td><td>${e.orderId ? `<a href="#orders/${e.orderId}">${h(e.extId)}</a>` : h(e.extId)}</td><td>${h(e.type)}</td><td>${tag(e.result)}</td><td>${h(e.detail)}</td></tr>`), 'No messages received yet.')}</div>`;
    },
    policy() {
      const p = E.policy(ctx), a = E.can(ctx, 'policy'), all = state.policies.filter(x => x.co === ctx.co).sort((x, y) => y.version - x.version);
      return head('Company policy', `${h(comp().name)}, version ${p.version} in use`, a ? btn('policy', 'Create new version', 'pri') : '') + (a ? '' : '<p class="sub">Only the Company Administrator can change policy.</p>') +
        `<div class="panel"><h2>Current rules</h2><dl><dt>Standard tax (sample rate)</dt><dd>${p.taxRate}%</dd><dt>Advance payment</dt><dd>${p.advancePct}%</dd><dt>Discount without approval</dt><dd>Up to ${p.repDiscount}%</dd><dt>Maximum discount</dt><dd>${p.maxDiscount}%</dd><dt>Approval above</dt><dd>${p.approvalAbove ? 'PKR ' + m(p.approvalAbove) : 'No value limit'}</dd><dt>Payment terms</dt><dd>${h(p.terms.join(', '))}. Other terms are ${p.termsMode === 'warn' ? 'allowed with a warning' : 'blocked'}.</dd><dt>Validity</dt><dd>${p.validDefault} days, up to ${p.validMax}</dd></dl></div>
        <div class="panel"><h2>Versions</h2>${table(['Version', 'Starts', 'Tax', 'Advance', 'Discount', 'Created by', ''], all.map(x => `<tr><td>${x.version}</td><td>${day(x.from)}</td><td>${x.taxRate}%</td><td>${x.advancePct}%</td><td>${x.repDiscount}% / ${x.maxDiscount}%</td><td>${h(x.by)}</td><td>${x === p ? tag('In use') : x.from > E.today() ? tag('Scheduled') : ''}</td></tr>`), '')}</div>`;
    },
    audit() {
      if (!E.can(ctx, 'audit')) return head('Audit log', 'Your role cannot open this page.');
      return head('Audit log', 'Records cannot be edited or deleted from any screen.') + `<div class="panel">${filters()}${table(['Time', 'User', 'Action', 'Record', 'Detail'], state.audit.filter(a => a.co === ctx.co).slice(0, 200).map(a => `<tr><td>${when(a.at)}</td><td>${h(a.user)}</td><td>${h(a.action)}</td><td>${h(a.ref)}</td><td>${h(a.detail)}</td></tr>`), 'Nothing recorded yet.')}</div>`;
    },
    guide() {
      return head('Demo guide', 'A 10-minute walkthrough. Change the user at the top of the page when a step says so.', btn('reset', 'Reset sample data', 'dan')) + `<div class="panel"><ol class="steps">
      <li><b>Qualify a lead.</b> As Sara Malik in Meridian Trading, open Leads, then Greenleaf Foods. Convert it to a customer and create a quotation.</li>
      <li><b>See policy at work.</b> Add chairs with a 5% discount, then try 18%, then 40%. The policy check changes from allowed, to approval needed, to blocked.</li>
      <li><b>Submit at 18%.</b> It waits for approval. Sara Malik has no approve button.</li>
      <li><b>Approve.</b> Change to Hina Qureshi and approve it. Then open Hina Qureshi's own waiting quotation for Bluewave Software and try to approve that: it is refused. Usman Tariq can approve it.</li>
      <li><b>Win the order.</b> Back as Sara Malik, mark it as sent, record acceptance with a purchase order number, and create the Sales Order.</li>
      <li><b>Change policy.</b> As Bilal Ahmed, create a policy version with a different tax rate. Draft quotations change. Submitted and approved ones do not.</li>
      <li><b>Receive external orders.</b> As Hina Qureshi, open External orders. Send a new order, repeat it, change it, and send one with an unknown item.</li>
      <li><b>Export for invoicing.</b> In Sales Orders, select orders and export. They cannot be exported twice.</li>
      <li><b>Check separation.</b> Change company to Meridian Services: different customers, prices, and policy. Omar Sheikh can only open Meridian Trading.</li></ol></div>
      <div class="panel"><h2>What this demo is not</h2><p>It runs only in this browser, with fictional data and sample rates. There is no login, server, or database, so company separation here shows the intended behavior but is not real security. Files import as CSV only. Emails are not sent.</p></div>`;
    }
  };
  const filters = st => `<div class="filters np"><input id="f" type="search" placeholder="Search this list" aria-label="Search this list">${st ? `<select id="fs" aria-label="Status"><option value="">All statuses</option>${opts(st)}</select>` : ''}</div>`;
  const lines = c => table(['Item', '>Qty', '>Price', '>Discount', '>Net'], [...c.lines.map(l => `<tr><td>${h(l.name)}<div class="sub">${h(l.code)}, ${l.tax === 'STD' ? 'standard tax' : 'zero tax'}</div></td><td class="n">${l.qty}</td><td class="n">${m(l.price)}</td><td class="n">${l.disc || 0}%</td><td class="n">${m(l.net)}</td></tr>`), ...c.charges.map(x => `<tr><td>${h(x.name)}</td><td></td><td></td><td></td><td class="n">${m(x.amount)}</td></tr>`)], 'No items yet.');
  const totals = (c, q) => { const r = (a, b, k = '') => `<tr class="${k}"><td>${a}</td><td class="n">${b}</td></tr>`; return `<table class="sum"><tbody>${r('Items', m(c.gross))}${c.lineDisc ? r('Line discounts', '−' + m(c.lineDisc)) : ''}${c.quoteDisc ? r('Quotation discount', '−' + m(c.quoteDisc)) : ''}${c.charge ? r('Charges', m(c.charge)) : ''}${c.taxes.filter(t => t.rate).map(t => r(`Tax ${t.rate}% on ${m(t.base)}`, m(t.amount))).join('')}${r('Total, PKR', m(c.total), 'tot')}${c.advance ? r('Advance', m(c.advance)) + r('Balance', m(c.balance)) : ''}</tbody></table>`; };
  const LV = { info: ['OK', 'g'], warn: ['Warning', 'a'], approval: ['Approval needed', 'a'], block: ['Blocked', 'r'] };
  const pol = v => `<ul class="pol">${v.results.map(r => `<li><b>${h(r.type)}</b><span class="tag t-${LV[r.level][1]}">${LV[r.level][0]}</span><div class="sub">${h(r.text)}</div></li>`).join('')}</ul>`;
  function document_(q, v) {
    if (!['Approved', 'Sent', 'Accepted', 'Converted'].includes(q.status)) return head('Document not available', 'The quotation must be approved first.');
    const c = cust(q.customerId), o = comp();
    return `<div class="head np"><a class="btn" href="#quotes/${q.id}">Back</a><button type="button" class="pri" data-act="print">Print or save as PDF</button></div><article class="doc"><header><div><h1>Quotation</h1><p>${q.no}, revision ${q.rev}</p></div><div><b>${h(o.name)}</b><br>${h(o.address)}<br>Tax number: ${h(o.taxNo)}</div></header><div class="form" style="margin-bottom:24px"><div><b>For</b><br>${h(c.name)}<br>${h(c.address)}<br>${h(c.contact)}</div><div><b>Date</b><br>${day(q.date)}<br><b>Valid until</b><br>${day(E.addDays(q.date, q.validDays))}</div></div>${lines(v.calc)}${totals(v.calc)}<h2>Terms</h2><p>Payment: ${h(q.terms)}. ${v.calc.advance ? `An advance of PKR ${m(v.calc.advance)} is due on acceptance.` : ''} Prices are in PKR.</p>${q.note ? `<p>${h(q.note)}</p>` : ''}<p class="sub">Sample document with fictional data.</p></article>`;
  }

  /* ---------- Quotation editor ---------- */
  function editor() {
    if (!draft || draft.co !== ctx.co) return head('No quotation open', '', btn('new-quote', 'New quotation', 'pri'));
    const p = E.policy(ctx), P = E.visible(ctx, 'products'), terms = [...new Set([...p.terms, '60 days', draft.terms])];
    return head(draft.id ? `Edit ${draft.no}` : 'New quotation', h(comp().name), `<a class="btn" href="#quotes${draft.id ? '/' + draft.id : ''}">Cancel</a>${btn('q-save', 'Save draft')}${btn('q-save', 'Save and submit', 'pri', 'data-go="1"')}`) +
      `<div class="cols"><div><div class="panel"><div class="form"><label>Customer<select data-f="customerId"><option value="">Choose a customer</option>${opts(E.visible(ctx, 'customers').map(c => [c.id, c.name]), draft.customerId)}</select></label><label>Payment terms<select data-f="terms">${opts(terms, draft.terms)}</select></label><label>Valid for, days<input type="number" min="1" step="1" data-f="validDays" value="${draft.validDays}"></label></div></div>
      <div class="panel"><h2>Items</h2><div class="tw"><table class="line"><thead><tr><th style="min-width:165px">Product or service</th><th class="n">Qty</th><th class="n">Price, PKR</th><th class="n">Discount %</th><th class="n">Net</th><th></th></tr></thead><tbody>${draft.lines.map((l, i) => `<tr><td><select data-l="${i}" data-k="productId" aria-label="Product, line ${i + 1}"><option value="">Choose a product</option>${opts(P.map(x => [x.id, x.name]), l.productId)}</select></td><td><input style="width:68px" type="number" min="0" step="any" data-l="${i}" data-k="qty" value="${l.qty}" aria-label="Quantity, line ${i + 1}"></td><td class="n" id="pr${i}">${m(l.price)}</td><td><input style="width:68px" type="number" min="0" max="100" step="any" data-l="${i}" data-k="disc" value="${l.disc}" aria-label="Discount, line ${i + 1}"></td><td class="n" id="ln${i}"></td><td>${btn('line-del', 'Remove', 'sm', `data-i="${i}"`)}</td></tr>`).join('')}</tbody></table></div><div style="margin-top:12px">${btn('line-add', 'Add item')}</div></div>
      <div class="panel"><div class="form"><label>Quotation discount %<input type="number" min="0" max="100" step="any" data-f="quoteDisc" value="${draft.quoteDisc}"></label><label>Delivery charge, PKR<input type="number" min="0" step="any" data-f="delivery" value="${draft.charges[0].amount / 100}"></label><label>Advance %<input type="number" min="0" max="100" step="any" data-f="advancePct" value="${draft.advancePct}"></label><label class="w">Note for customer<textarea rows="2" data-f="note">${h(draft.note)}</textarea></label></div></div></div>
      <div><div class="panel"><h2>Total</h2><div id="tot"></div></div><div class="panel"><h2>Policy check</h2><div id="pol"></div></div></div></div>`;
  }
  function live() {
    if (!draft || !$('#tot')) return; const v = E.evaluate(ctx, draft);
    $('#tot').innerHTML = totals(v.calc); $('#pol').innerHTML = pol(v); v.calc.lines.forEach((l, i) => { $('#ln' + i).textContent = m(l.net); $('#pr' + i).textContent = m(l.price); });
  }
  const num = v => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };
  function edit(t) {
    if (t.dataset.f) { const f = t.dataset.f; if (f === 'delivery') draft.charges[0].amount = minor(t.value); else draft[f] = ['validDays', 'quoteDisc', 'advancePct'].includes(f) ? num(t.value) : t.value; }
    else { const l = draft.lines[+t.dataset.l], k = t.dataset.k; if (k === 'productId') { const p = state.products.find(x => x.id === t.value); Object.assign(l, p ? { productId: p.id, code: p.code, name: p.name, unit: p.unit, price: p.price, tax: p.tax } : { productId: '', price: 0 }); } else l[k] = num(t.value); }
    live();
  }
  const newLine = () => ({ productId: '', code: '', name: '', unit: '', qty: 1, price: 0, disc: 0, tax: 'STD' });

  /* ---------- Lead import ---------- */
  const FIELDS = { company: ['Company', /company|customer|organi/i], contact: ['Contact', /contact|person/i], email: ['Email', /mail/i], phone: ['Phone', /phone|mobile|tel/i], source: ['Source', /source|channel/i], notes: ['Notes', /note|remark|comment/i] };
  function startImport(text) {
    const all = E.parseCSV(text); if (all.length < 2) throw new Error('The file has no data rows.'); if (all.length > 5001) throw new Error('The file has more than 5,000 rows.');
    const map = {}, used = new Set(); Object.entries(FIELDS).forEach(([k, [, re]]) => { map[k] = all[0].findIndex((x, i) => !used.has(i) && re.test(x)); used.add(map[k]); });
    imp = { heads: all[0], rows: all.slice(1), map, co: ctx.co, user: ctx.user };
  }
  function importView() {
    if (!E.can(ctx, 'sell')) return head('Import leads', 'Your role cannot import leads.');
    const top = head('Import leads', 'Nothing is saved until you confirm.', '<a class="btn" href="#leads">Cancel</a>'), pick = `<div class="panel"><h2>Choose a file</h2><p>Save your Excel sheet as CSV, with column names in the first row.</p><div class="acts"><input type="file" id="file" accept=".csv,text/csv" aria-label="CSV file" style="width:auto">${btn('sample', 'Use the sample file')}</div></div>`;
    if (!imp || imp.co !== ctx.co || imp.user !== ctx.user) return top + pick;
    const pv = E.previewImport(ctx, imp.rows, imp.map), n = s => pv.filter(p => p.state === s).length;
    return top + pick + `<div class="panel"><h2>Match columns</h2><div class="form">${Object.entries(FIELDS).map(([k, [l]]) => `<label>${l}<select data-map="${k}"><option value="-1">Not in file</option>${opts(imp.heads.map((x, i) => [i, x]), imp.map[k])}</select></label>`).join('')}</div></div>
      <div class="panel"><div class="head"><h2>${n('Ready')} ready, ${n('Duplicate')} possible duplicates, ${n('Error')} with errors</h2>${btn('commit', `Import ${n('Ready')} leads`, 'pri', n('Ready') ? '' : 'disabled')}</div>${table(['Row', 'Company', 'Contact', 'Email', 'Phone', 'Result'], pv.slice(0, 200).map(p => `<tr><td>${p.row}</td><td>${h(p.data.company)}</td><td>${h(p.data.contact)}</td><td>${h(p.data.email)}</td><td>${h(p.data.phone)}</td><td>${tag(p.state)} <span class="sub">${h(p.errors.join('. ') || p.dup)}</span></td></tr>`), '')}</div>`;
  }

  /* ---------- Actions ---------- */
  const leadForm = '<div class="form">' + fld('company', 'Company', '', 'required') + fld('contact', 'Contact person') + fld('email', 'Email', '', 'type="email"') + fld('phone', 'Phone') + `<label>Source<select name="source">${opts(['Phone call', 'Website form', 'Referral', 'Exhibition', 'Other'])}</select></label><label class="w">Notes<textarea name="notes" rows="2"></textarea></label></div>`;
  const go = x => { if (location.hash === x) render(); else location.hash = x; };
  const A = {
    'new-lead': () => { let force = false; ask('New lead', leadForm, 'Save lead', f => { try { const l = E.createLead(ctx, f, force); go('#leads/' + l.id); toast('Lead saved.'); } catch (e) { if (!e.duplicates) throw e; force = true; $('#dlg .pri').textContent = 'Save anyway'; throw new Error(`Possible duplicate of ${e.duplicates.map(d => `${d.kind.toLowerCase()} ${d.name}`).join(', ')}.`); } }); },
    'lead-status': d => d.to === 'Lost' ? reason('Mark as lost', 'Mark as lost', r => E.leadStatus(ctx, d.id, 'Lost', r)) : E.leadStatus(ctx, d.id, d.to),
    'lead-assign': d => ask('Reassign lead', `<div class="form"><label>New owner<select name="o">${opts(state.users.filter(u => u.companies.includes(ctx.co) && u.role !== 'admin').map(u => [u.id, u.name]), E.get(ctx, 'leads', d.id).owner)}</select></label></div>`, 'Reassign', f => E.assignLead(ctx, d.id, f.o)),
    'lead-convert': d => { const l = E.get(ctx, 'leads', d.id), dup = E.duplicates(ctx, l, l.id).filter(x => x.kind === 'Customer'); ask('Convert to customer', `<div class="form"><label class="w">Customer record<select name="c"><option value="">Create ${h(l.company)}</option>${opts(E.visible(ctx, 'customers').map(c => [c.id, 'Use ' + c.name]), dup[0] && dup[0].id)}</select></label>${fld('address', 'Address, for a new customer')}${fld('taxNo', 'Tax number, if known')}</div>`, 'Convert', f => { E.convertLead(ctx, d.id, f.c, f.c ? {} : { address: f.address, taxNo: f.taxNo }); toast('Converted to customer.'); }); },
    'new-customer': () => ask('New customer', '<div class="form">' + fld('name', 'Name', '', 'required') + fld('contact', 'Contact person') + fld('email', 'Email', '', 'type="email"') + fld('phone', 'Phone') + fld('address', 'Address') + fld('taxNo', 'Tax number') + '</div>', 'Save customer', f => { const d = E.duplicates(ctx, f).filter(x => x.kind === 'Customer'); if (d.length) throw new Error(`${d[0].name} already uses this email or phone.`); E.createCustomer(ctx, f); toast('Customer saved.'); }),
    product: d => { const p = d.id ? E.get(ctx, 'products', d.id) : { code: '', name: '', unit: 'Each', price: 0, tax: 'STD' }; ask(d.id ? 'Edit product' : 'New product', '<div class="form">' + fld('code', 'Code', p.code, 'required') + fld('name', 'Name', p.name, 'required') + fld('unit', 'Unit', p.unit) + fld('price', 'Price, PKR', p.price / 100, 'type="number" min="0" step="0.01" required') + `<label>Tax<select name="tax">${opts([['STD', 'Standard'], ['ZERO', 'Zero']], p.tax)}</select></label></div>`, 'Save product', f => { E.saveProduct(ctx, { ...(d.id ? { id: d.id } : {}), code: f.code.trim(), name: f.name.trim(), unit: f.unit, price: minor(f.price), tax: f.tax }); toast('Product saved.'); }); },
    'new-quote': d => { draft = E.blankQuote(ctx, d.cust || '', d.lead || ''); draft.lines = [newLine()]; go('#quotes/edit'); },
    'q-edit': d => { draft = E.clone(E.get(ctx, 'quotes', d.id)); go('#quotes/edit'); },
    'line-add': () => { draft.lines.push(newLine()); }, 'line-del': d => { draft.lines.splice(+d.i, 1); },
    'q-save': d => { const q = E.saveQuote(ctx, draft); draft = E.clone(q); save(); if (d.go) { E.submitQuote(ctx, q.id); toast(q.status === 'Approved' ? 'Approved automatically. It is within policy limits.' : 'Sent for approval.'); } else toast('Draft saved.'); draft = null; go('#quotes/' + q.id); },
    'q-submit': d => { const q = E.submitQuote(ctx, d.id); toast(q.status === 'Approved' ? 'Approved automatically. It is within policy limits.' : 'Sent for approval.'); },
    'q-approve': d => { const q = E.get(ctx, 'quotes', d.id); if (q.owner === ctx.user) E.decide(ctx, d.id, true); reason('Approve quotation', 'Approve', r => E.decide(ctx, d.id, true, r), 'Comment, optional'); },
    'q-reject': d => reason('Reject quotation', 'Reject', r => E.decide(ctx, d.id, false, r)),
    'q-send': d => { E.sendQuote(ctx, d.id); toast('Marked as sent. No email is sent from the demo.'); },
    'q-accept': d => ask('Record customer acceptance', '<div class="form">' + fld('person', 'Accepted by') + fld('po', 'Purchase order or other evidence') + '</div>', 'Record acceptance', f => E.acceptQuote(ctx, d.id, f)),
    'q-withdraw': d => reason('Withdraw quotation', 'Withdraw', r => E.withdrawQuote(ctx, d.id, r)),
    'q-revise': d => { const q = E.reviseQuote(ctx, d.id); toast(`Revision ${q.rev} created.`); go('#quotes/' + q.id); },
    'q-convert': d => { const o = E.convertQuote(ctx, d.id); toast(`${o.no} created.`); go('#orders/' + o.id); },
    'o-status': d => ['Cancelled', 'On Hold'].includes(d.to) ? reason(d.to === 'Cancelled' ? 'Cancel order' : 'Put order on hold', d.to === 'Cancelled' ? 'Cancel order' : 'Put on hold', r => E.orderStatus(ctx, d.id, d.to, r)) : E.orderStatus(ctx, d.id, d.to),
    export: () => { const ids = [...document.querySelectorAll('.pick:checked')].map(x => x.value); if (!ids.length) throw new Error('Select at least one order.'); const r = E.exportOrders(ctx, ids); download(r.export.no + '.csv', r.csv); toast(`${ids.length} ${ids.length === 1 ? "order" : "orders"} exported in ${r.export.no}.`); },
    sim: d => {
      const id = () => 'EV-' + Date.now().toString(36).toUpperCase() + (++seqNo), c = { code: 'WEB-771', name: 'External customer' }; let e; if (last && last.co !== ctx.co) last = null;
      const it = (code, qty) => { const mp = state.mappings.find(x => x.co === ctx.co && x.code === code), p = mp && state.products.find(x => x.id === mp.id); return { code, qty, price: p ? p.price : 990000 }; };
      if (d.k === 'new') e = { eventId: id(), type: 'created', version: 1, orderId: 'WEB-' + Date.now().toString().slice(-7), customer: c, items: [it('EXT-DESK', 2)] };
      else if (d.k === 'unknown') e = { eventId: id(), type: 'created', version: 1, orderId: 'WEB-' + Date.now().toString().slice(-7), customer: c, items: [it('EXT-DESK', 1), it('NEW-' + String(Date.now()).slice(-4), 1)] };
      else { if (!last) throw new Error('Send a new order first.'); if (d.k === 'repeat') e = last.e; else { const v = d.k === 'late' ? 1 : last.v + 1; e = { ...last.e, eventId: id(), type: d.k === 'cancel' ? 'cancelled' : 'updated', version: v, items: last.e.items.map(i => ({ ...i, qty: i.qty + (d.k === 'cancel' ? 0 : 1) })) }; } }
      const r = E.receive(ctx, e); last = { co: ctx.co, e: d.k === 'late' ? last.e : e, v: Math.max(e.version, last && last.e.orderId === e.orderId ? last.v : 0) }; toast(`${r.result}. ${r.detail}`);
    },
    'ex-fix': d => { const x = state.exceptions.find(e => e.id === d.id); ask(`Match codes for ${h(x.event.orderId)}`, `<div class="form">${x.missingCustomer ? `<label class="w">Customer ${h(x.missingCustomer)}<select name="customer"><option value="">Choose</option>${opts(E.visible(ctx, 'customers').map(c => [c.id, c.name]))}</select></label>` : ''}${x.missingItems.map((c, i) => `<label class="w">Item ${h(c)}<select name="i${i}"><option value="">Choose a product</option>${opts(E.visible(ctx, 'products').map(p => [p.id, p.name]))}</select></label>`).join('')}</div>`, 'Release order', f => { const r = E.resolveException(ctx, d.id, { customer: f.customer, items: Object.fromEntries(x.missingItems.map((c, i) => [c, f['i' + i]])) }); toast(`${r.result}. ${r.detail}`); }); },
    'ex-no': d => reason('Reject external order', 'Reject', r => E.rejectException(ctx, d.id, r)),
    policy: () => { const p = E.policy(ctx), n = (k, l, v = p[k]) => fld(k, l, v, 'type="number" min="0" step="any" required'); ask('New policy version', `<div class="form">${fld('from', 'Starts on', E.today(), 'type="date" required')}${n('taxRate', 'Standard tax %')}${n('advancePct', 'Advance %')}${n('repDiscount', 'Discount without approval %')}${n('maxDiscount', 'Maximum discount %')}${n('approvalAbove', 'Approval above, PKR', p.approvalAbove / 100)}${n('validDefault', 'Default validity, days')}${n('validMax', 'Maximum validity, days')}<label>Other payment terms<select name="termsMode">${opts([['warn', 'Allow with a warning'], ['block', 'Block']], p.termsMode)}</select></label>${fld('terms', 'Allowed terms, separated by commas', p.terms.join(', '))}</div>`, 'Create version', f => { const v = k => parseFloat(f[k]); const r = E.savePolicy(ctx, { from: f.from, taxRate: v('taxRate'), advancePct: v('advancePct'), repDiscount: v('repDiscount'), maxDiscount: v('maxDiscount'), approvalAbove: minor(f.approvalAbove), validDefault: v('validDefault'), validMax: v('validMax'), termsMode: f.termsMode, terms: f.terms.split(',').map(x => x.trim()).filter(Boolean) }); toast(`Policy version ${r.version} created.`); }); },
    sample: () => startImport(SAMPLE_CSV),
    commit: () => { const n = E.commitImport(ctx, E.previewImport(ctx, imp.rows, imp.map)); imp = null; toast(`${n} ${n === 1 ? "lead" : "leads"} imported.`); go('#leads'); },
    print: () => window.print(),
    reset: () => ask('Reset sample data', '<p>This removes everything you entered in the demo and restores the sample records.</p>', 'Reset', () => { state = seedData(); ctx.state = state; draft = imp = last = null; go('#home'); toast('Sample data restored.'); })
  };

  /* ---------- Shell ---------- */
  function render() {
    const [r = 'home', id, sub] = (location.hash.slice(1) || 'home').split('/'), page = V[r] ? r : 'home', u = E.user(ctx);
    E.sweep(state);
    $('#nav').innerHTML = NAV.filter(n => !n[2] || E.can(ctx, n[2])).map(([k, t]) => { const c = k === 'quotes' && E.can(ctx, 'approve') ? pending().length : k === 'inbox' ? openEx().length : 0; return `<a href="#${k}" ${k === page ? 'aria-current="page"' : ''}>${t}${c ? `<span class="count">${c}</span>` : ''}</a>`; }).join('');
    $('#top').innerHTML = `<label>Company<select id="co">${opts(state.companies.filter(c => u.companies.includes(c.id)).map(c => [c.id, c.name]), ctx.co)}</select></label><span class="sp"></span><label>Viewing as<select id="user">${opts(state.users.map(x => [x.id, `${x.name}, ${E.ROLE[x.role]}`]), ctx.user)}</select></label>`;
    try { $('#main').innerHTML = V[page](id, sub); } catch (e) { $('#main').innerHTML = head('Not available', `${h(e.message)} It may belong to another company or user.`, `<a class="btn" href="#${page}">Back to list</a>`); }
    live();
  }
  document.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (!b || b.disabled) return; try { A[b.dataset.act](b.dataset); save(); if (!['print', 'export'].includes(b.dataset.act) && !$('#dlg').open) render(); if (b.dataset.act === 'export') render(); } catch (x) { save(); toast(x.message, 1); } });
  document.addEventListener('input', e => { const t = e.target; if (t.dataset.f || t.dataset.l) return edit(t); if (t.id === 'f' || t.id === 'fs') { const q = $('#f').value.toLowerCase(), s = $('#fs') ? $('#fs').value : ''; document.querySelectorAll('main tbody tr').forEach(r => r.hidden = !(r.textContent.toLowerCase().includes(q) && (!s || r.dataset.s === s))); } });
  document.addEventListener('change', e => {
    const t = e.target;
    if (t.id === 'co' || t.id === 'user') { if (t.id === 'co') ctx.co = t.value; else { ctx.user = t.value; if (!E.user(ctx).companies.includes(ctx.co)) ctx.co = E.user(ctx).companies[0]; draft = null; } const [p, i] = location.hash.slice(1).split('/'); if (i && (t.id === 'co' || i === 'edit')) go('#' + p); else render(); }
    if (t.dataset.map) { imp.map[t.dataset.map] = +t.value; render(); }
    if (t.id === 'file' && t.files[0]) { if (t.files[0].size > 10485760) return toast('The file is larger than 10 MB.', 1); t.files[0].text().then(x => { startImport(x); render(); }).catch(x => toast(x.message, 1)); }
  });
  window.addEventListener('hashchange', () => { render(); $('#main').focus({ preventScroll: true }); scrollTo(0, 0); });
  state = load(); ctx = { state, user: 'sara', co: 'MT' }; save(); render();
})();
