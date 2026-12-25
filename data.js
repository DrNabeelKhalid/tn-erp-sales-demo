/* Fictional sample data. Rates and limits are made up for the demo. */
function seedData() {
  const E = Engine, s = {
    v: 1, nextId: 100, seq: {}, leads: [], customers: [], quotes: [], orders: [], events: [], exceptions: [], exports: [], audit: [],
    companies: [{ id: 'MT', name: 'Meridian Trading', address: '12 Harbour Road', taxNo: 'DEMO-1001' }, { id: 'MS', name: 'Meridian Services', address: '48 Station Avenue', taxNo: 'DEMO-2002' }],
    users: [
      { id: 'sara', name: 'Sara Malik', role: 'rep', companies: ['MT', 'MS'] }, { id: 'omar', name: 'Omar Sheikh', role: 'rep', companies: ['MT'] },
      { id: 'hina', name: 'Hina Qureshi', role: 'mgr', companies: ['MT', 'MS'] }, { id: 'usman', name: 'Usman Tariq', role: 'mgr', companies: ['MT', 'MS'] },
      { id: 'bilal', name: 'Bilal Ahmed', role: 'admin', companies: ['MT', 'MS'] }],
    products: [
      ['MT', 'DSK-100', 'Office desk, 140 cm', 'Each', 4500000, 'STD'], ['MT', 'CHR-200', 'Ergonomic chair', 'Each', 2850000, 'STD'], ['MT', 'CAB-310', 'Filing cabinet, 3 drawer', 'Each', 3200000, 'STD'],
      ['MT', 'LMP-050', 'Desk lamp', 'Each', 420000, 'STD'], ['MT', 'BKS-010', 'Reference manual', 'Each', 150000, 'ZERO'],
      ['MS', 'CLN-M', 'Office cleaning, monthly', 'Month', 6500000, 'STD'], ['MS', 'MNT-V', 'Maintenance visit', 'Visit', 1200000, 'STD'], ['MS', 'TRN-D', 'Safety training', 'Day', 8000000, 'ZERO']
    ].map(([co, code, name, unit, price, tax], i) => ({ id: 'P' + (i + 1), co, code, name, unit, price, tax })),
    policies: [
      { co: 'MT', version: 1, from: '2026-01-01', taxRate: 15, advancePct: 30, repDiscount: 10, maxDiscount: 25, approvalAbove: 100000000, terms: ['30 days', '15 days', 'Cash on delivery'], termsMode: 'warn', validDefault: 15, validMax: 45, by: 'Setup' },
      { co: 'MS', version: 1, from: '2026-01-01', taxRate: 10, advancePct: 50, repDiscount: 5, maxDiscount: 15, approvalAbove: 50000000, terms: ['15 days', 'Monthly in advance'], termsMode: 'block', validDefault: 10, validMax: 30, by: 'Setup' }],
    mappings: [{ co: 'MT', kind: 'customer', code: 'WEB-771', id: 'C1' }, { co: 'MT', kind: 'item', code: 'EXT-DESK', id: 'P1' }, { co: 'MT', kind: 'item', code: 'EXT-CHAIR', id: 'P2' }, { co: 'MS', kind: 'customer', code: 'WEB-771', id: 'C4' }, { co: 'MS', kind: 'item', code: 'EXT-DESK', id: 'P7' }]
  };
  s.customers = [['C1', 'MT', 'Northfield School', 'A. Rahman', 'office@northfield.example', '+00 300 111 2233', '5 College Lane', 'DEMO-7781'], ['C2', 'MT', 'Cedar Clinic', 'M. Aslam', 'admin@cedarclinic.example', '+00 300 444 5566', '90 Garden Street', 'DEMO-7782'], ['C3', 'MT', 'Bluewave Software', 'S. Iqbal', 'ops@bluewave.example', '+00 300 777 8899', '3 Tech Park', ''], ['C4', 'MS', 'Lakeside Apartments', 'N. Javed', 'manager@lakeside.example', '+00 301 222 3344', '17 Lake View', 'DEMO-8810']]
    .map(([id, co, name, contact, email, phone, address, taxNo]) => ({ id, co, name, contact, email, phone, address, taxNo }));
  const as = (u, co = 'MT') => ({ state: s, user: u, co });
  const line = (id, qty, disc = 0) => { const p = s.products.find(x => x.id === id); return { productId: id, code: p.code, name: p.name, unit: p.unit, qty, price: p.price, disc, tax: p.tax }; };
  const quote = (c, cust, lines, extra = {}) => E.saveQuote(c, { ...E.blankQuote(c, cust), lines, ...extra });
  const lead = (c, company, contact, email, phone, source, path = [], owner) => { const l = E.createLead(c, { company, contact, email, phone, source, owner }); path.forEach(x => E.leadStatus(c, l.id, x, x === 'Lost' ? 'Budget not approved' : '')); return l; };
  const S = as('sara'), O = as('omar'), H = as('hina'), U = as('usman'), SS = as('sara', 'MS');
  lead(S, 'Oakridge Logistics', 'T. Hassan', 'purchase@oakridge.example', '+00 302 555 0101', 'Website form');
  lead(S, 'Silverline Bank', 'R. Khan', 'facilities@silverline.example', '+00 302 555 0102', 'Referral', ['Contacted']);
  lead(S, 'Greenleaf Foods', 'F. Noor', 'info@greenleaf.example', '+00 302 555 0103', 'Exhibition', ['Contacted', 'Qualified']);
  lead(O, 'Summit Engineering', 'K. Ali', 'admin@summit.example', '+00 302 555 0104', 'Phone call', ['Contacted']);
  lead(O, 'Pearl Hotels', 'D. Shah', 'buying@pearl.example', '+00 302 555 0105', 'Website form', ['Contacted', 'Lost']);
  lead(SS, 'Harbour Mall', 'W. Raza', 'ops@harbourmall.example', '+00 303 555 0106', 'Referral', ['Contacted', 'Qualified']);
  let q = quote(S, 'C1', [line('P1', 6, 5), line('P2', 6, 5)], { charges: [{ name: 'Delivery', amount: 500000, tax: 'STD' }] });
  E.submitQuote(S, q.id); E.sendQuote(S, q.id); E.acceptQuote(S, q.id, { person: 'A. Rahman', po: 'PO-4471' }); E.convertQuote(S, q.id);
  q = quote(O, 'C2', [line('P3', 4, 18)]); E.submitQuote(O, q.id);
  q = quote(H, 'C3', [line('P2', 40, 12)]); E.submitQuote(H, q.id);
  q = quote(S, 'C2', [line('P4', 10), line('P5', 10)]); E.submitQuote(S, q.id); E.sendQuote(S, q.id);
  quote(S, 'C3', [line('P1', 3, 0)]);
  q = quote(O, 'C3', [line('P4', 5)]); E.submitQuote(O, q.id); E.sendQuote(O, q.id); q.date = E.addDays(E.today(), -40);
  q = quote(SS, 'C4', [line('P6', 3)]); E.submitQuote(SS, q.id);
  E.receive(H, { eventId: 'EV-1001', type: 'created', version: 1, orderId: 'WEB-5001', customer: { code: 'WEB-771', name: 'Northfield School' }, items: [{ code: 'EXT-CHAIR', qty: 2, price: 2850000 }] });
  E.sweep(s); return s;
}
const SAMPLE_CSV = `Company Name,Contact Person,Email,Mobile,Source,Notes
Falcon Textiles,Z. Ahmad,procurement@falcon.example,+00 304 555 0201,Exhibition,"Needs 20 desks, urgent"
Crescent Pharma,L. Baig,office@crescent.example,+00 304 555 0202,Referral,
,No Company,someone@nowhere.example,+00 304 555 0203,Website form,Company missing
Orchard Farms,P. Dar,not-an-email,,Phone call,Bad email
Oakridge Logistics,T. Hassan,purchase@oakridge.example,+00 302 555 0101,Website form,Already a lead
Falcon Textiles,Z. Ahmad,procurement@falcon.example,,Exhibition,Repeated row
Maple College,H. Zaman,admin@maple.example,+00 304 555 0204,Website form,`;
