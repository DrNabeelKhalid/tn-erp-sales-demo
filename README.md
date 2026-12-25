# TN-ERP Sales demo

A clickable demo of a sales workflow, from lead to quotation, approval, and Sales Order. It runs in the browser with nothing to install.

- **Try it:** open <https://drnabeelkhalid.github.io/tn-erp-sales-demo/>, or download the files and open `index.html`.
- **Watch it:** [`demo-tour.mp4`](demo-tour.mp4) is a narrated tour of every tab (3 min 37 s).
- **Follow it:** the Demo guide tab has a 10-minute walkthrough.

## What it shows

- Leads, with CSV import, error checks, and duplicate checks
- Quotations with live totals and company policy checks
- Approval by role, with no self-approval
- Sales Orders and export for invoicing
- External orders, including repeats, changes, and unknown items
- Two companies with separate customers, prices, and rules

## Limits

This is a demo, not a production system. All names, prices, and tax rates are fictional. There is no login, server, or database, and entries stay in your own browser. Do not enter real customer data.

## Files

| File | Purpose |
|---|---|
| `index.html`, `styles.css`, `app.js` | Screens |
| `engine.js` | Business rules and calculations |
| `data.js` | Fictional sample data |
| `tests.html` | Rule tests; open it in a browser to run them |
