# BodyWorks admin

Internal app for BodyWorks Massage, separate from the public site (repo bodyworks-website).

- **POS** for the cashier, landscape tablet first (stacks on a phone): services and therapists on the left, the order on the right. Pick a service and therapist ("＋ Add" for more people in one order), then **Start massage** when it begins: it shows under In progress and the therapist shows "Busy until" (start + the service minutes set in Settings). At the end tap it, pick the payment (cash shows the change to give), and record the sale. A sale can also be recorded straight away. Where is In house or Outbound (home or hotel). The top bar shows the time and today's customers and sales; the Today's sales tab shows totals by payment and lets the cashier void today's mistakes.
- **New booking count**: a red number on the corner of the POS Bookings tab, within 30 seconds of the owner saving a booking. It stays until someone taps "Got it".
- **Updates reach open screens by themselves**: every API answer carries the deploy id (`x-version`), and a screen on an older one reloads when nobody is typing or building an order.
- **Attendance** (POS tab, for therapists and receptionists): tap Time In or Time Out, look at the camera, turn the head to the side it asks. First in and last out count, at the server's time. Time Out is locked until the spa closes at 2 AM, and Time In after it. Anyone who can't scan or leaves early taps their name, and the time waits for the owner (Today, "Needs a look"). The owner adds faces under Employees; the POS then opens the camera for that person, for 30 minutes. The owner can also fix a time there, and every change is kept with the old time and the reason.
  - Day offs (Employees): weekdays or single dates per therapist. No Time In that day, so no ₱150, unless the owner approves one or they take a customer. Setting one never changes pay already earned.
  - The camera picture never leaves the tablet. It sends 128 numbers per look, and worker.js decides who it is (`public/match.js`), so saved faces are never sent to a device and are not in the backup. A face is deleted when the employee is removed.
  - The photo check (`real` in `public/face.js`) only saves a score with each scan. It refuses nobody, because in tests it called real people photos. The head turn and the owner's list are what stop tricks, so a photo that is tilted well could still pass.
- **Owner screens**, made for an owner in her 90s: big text, one thing per screen.
  - Today: sales, expenses, therapists' pay and profit, who is busy or free, the cash drawer, today's bookings and sales, and anything that needs a look.
  - Expenses: tap a picture button (Laundry, Electricity, Receptionist...), type the amount, Save.
  - Records: every sale, Time In and Time Out, and expense, one by one, by day, week or month, with a CSV download. Starts Dec 20, 2026.
  - Analytics (`#reports`): Week / Month / Year / All time, each compared with the same days a year before: sales, clients, per client, best weekdays, busiest hours, therapists, services, expenses, payments. Days from Jan 2025 until the app come from the old Google Sheet (daily sales and clients, in the `history` collection, imported once by SQL in the D1 console; never committed here).
  - Employees: add, remove and set roles (stay-in, stay-out, cashier, miscellaneous). Only therapists show in the POS.
  - Settings: cashier password, penalties, prices, gift certificate codes, backup.

## Pay rules (in worker.js, `RATE` and `ALLOWANCE`)
- Stay-in therapist: 40% of the service price. Stay-out: 30%, plus ₱150 for each day they had a customer, were marked in by the owner, or have both a Time In and a Time Out.
- Everyone is paid on Sunday for the week Monday to Sunday.
- Outbound service (home or hotel): 50% for either.
- Senior citizen / PWD: 20% off the service price for that person, ID number required and kept on the sale. Commission is on the discounted price.
- Penalties (₱150 for an absence or violation) are entered in Settings and taken off that therapist's pay.
- Commission is worked out on the server when the sale is recorded, so changing a rule only affects new sales.
- Receptionist (₱700 a day) and cleaner (₱2,000 a month) are entered as expenses; their buttons pre-fill those amounts.

`public/` is the page (`index.html` + `app.js`, no build). `worker.js` is the JSON API on D1 (table `docs`, see schema.sql), modelled on horizons-dashboard.

## Who sees what
Sign-in is a password, no email (the cashier has none). worker.js checks it and enforces the role.
- **Owner**: the `OWNER_PASSWORD` secret in Cloudflare. Changing the secret signs out every owner device.
- **Cashier**: a shared password the owner sets in Settings (stored as a PBKDF2 hash). Changing it signs out every cashier phone.
- A sign-in lasts 60 days (HttpOnly cookie), so the shop phone and the owner's device stay signed in.
- 8 wrong passwords from one address lock that address for 15 minutes.
- A cashier only gets the POS: services and prices, active therapists, today's sales (no commissions), and today's attendance. Every owner endpoint answers 403 to a cashier.
- The business day runs 6 AM to 6 AM Manila time, so sales after midnight count for the night they belong to.
- Price and commission are copied from the menu at the moment of sale; the phone can't change them. Sales are voided, never deleted.

## Set up (once)
1. Cloudflare → D1 → create database `bodyworks-admin`, run `schema.sql` in its console, put its id in wrangler.toml.
2. Workers → Create → Import this repo (Workers Builds). Pushing to `main` deploys.
3. Workers → bodyworks-admin → Settings → Variables and Secrets → add a **Secret** `OWNER_PASSWORD` (a long one; write it down for the owner).
4. Open admin.bodyworkscebu.com on the owner's device, sign in, then Settings → set the cashier password.

## Test
    node --no-warnings worker.test.mjs   # Node 22+, uses node:sqlite as a stand-in for D1

Never commit real sales, expense or customer data. It lives in D1 only.
