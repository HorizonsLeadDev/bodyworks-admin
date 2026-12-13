# BodyWorks admin

Internal app for BodyWorks Massage, separate from the public site (repo bodyworks-website).

- **POS** for the cashier, phone-first: pick service, therapist and payment (cash, GCash, card or gift certificate), record the sale. Shows today's sales and lets the cashier void today's mistakes.
- **Owner dashboard**: sales, clients, commissions, expenses and profit by month, by day, by therapist, by service and by payment. Expenses entry. Setup for services (price and commission), therapists, gift certificate codes and cashiers. Backup download.

`public/` is the page (`index.html` + `app.js`, no build). `worker.js` is the JSON API on D1 (table `docs`, see schema.sql), modelled on horizons-dashboard.

## Who sees what
Cloudflare Access (One-time PIN) proves the email; the `users` collection decides the role, and worker.js enforces it.
- The first person to sign in becomes the **owner**.
- Anyone else gets a request form; the owner approves them as **cashier** under Setup.
- A cashier only gets the POS: services and prices (no commissions), active therapists, and today's sales. Every dashboard endpoint answers 403 to a cashier.
- The business day runs 6 AM to 6 AM Manila time, so sales after midnight count for the night they belong to.
- Price and commission are copied from the menu at the moment of sale; the phone can't change them. Sales are voided, never deleted.

## Set up (once)
1. Cloudflare → D1 → create database `bodyworks-admin`, run `schema.sql` in its console, put its id in wrangler.toml.
2. Zero Trust → Access → Applications → Self-hosted, domain `admin.bodyworkscebu.com`, login One-time PIN, policy Include: the owner's email. Put the team name and the app's Audience (AUD) tag in wrangler.toml.
3. Workers → Create → Import this repo (Workers Builds). Pushing to `main` deploys.
4. Open admin.bodyworkscebu.com and sign in as the owner first. Then set the Access policy to "Everyone" (or add the cashiers' emails) so cashiers can request access.

## Test
    node --no-warnings worker.test.mjs   # Node 22+, uses node:sqlite as a stand-in for D1

Never commit real sales, expense or customer data. It lives in D1 only.
