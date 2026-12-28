# Impano

**[Open the working preview](https://elvis1098.github.io/impano-registry/)**

A gift registry marketplace for Rwanda. People list the gifts they'd love for any occasion, share one link, and guests
give a whole gift or part of one. A registry can also hold personal goals, such as a flight or tuition, beside its gifts. Partner shops confirm and deliver; an administrator oversees money, orders and problems.

Everything in the demonstration is invented: people, shops, products, prices and orders. Payments run in a labelled test
environment and no money can move.

## Run it

Needs Node 22.5 or newer. There is nothing else to install; the database is SQLite, built into Node.

```bash
npm install
npm run build
npm start          # http://localhost:4000
```

`npm run dev` reloads as you edit (http://localhost:5173). Delete the `data/` folder to start again with fresh sample data.

| Sign in as | Email | Password |
| --- | --- | --- |
| Registry owner | aline@impano.example | impano-demo |
| Shop | shop@impano.example | impano-demo |
| Administrator | admin@impano.example | impano-demo |

Guests need no account. Try `/r/aline-and-eric`, `/r/alines-fellowship` (goals, moved money and a question waiting for a giver), or the private `/r/mamas-sixtieth` with code `MAMA60`.

## Test it

```bash
npm run typecheck
npm test              # money, orders, access and link-reading rules
npm run test:e2e      # buying, goals and moving money in a real browser, phone and desktop (needs Playwright; run the build first)
```

## Where things are

| Folder | What it holds |
| --- | --- |
| `shared/` | Brand name, occasions, categories, order statuses, RWF formatting. Rename the product in `brand.ts`. |
| `server/services/` | The rules: `gifting` (holds, contributions, late payments), `allocations` (where each franc is, moving it, consent), `goals` (targets, updates, payments), `orders` (status changes, refunds), `ledger` (double entry, payouts), `commission`, `payment-provider`, `link-meta`. |
| `server/routes/` | One file per audience: public, owner, retailer, admin, auth. Input is checked here. |
| `server/node/` | What only a server needs: SQLite, cookies, security headers, link fetching, WhatsApp link previews. |
| `client/` | React screens. `ui/` is shared; `pages/` has one file per area. Owner, shop and admin code loads only when needed. |
| `preview/` | Runs the same screens and API inside one web page, with SQLite in WebAssembly. Build with `npm run build:preview`; the `gh-pages` branch holds the built copy that GitHub Pages serves. |
| `tools/studio/` | Blender scripts that made every product and scene picture. |

## Rules worth knowing

- A gift is held for 15 minutes while someone pays, so it can't be sold twice or overfunded.
- **Fully funded is not bought.** A funded gift goes to the shop only when stock and a delivery address are there, and it is bought when the shop accepts.
- There is no cash withdrawal. Money pays a shop, pays the company or person a goal owes, or goes back to the giver.
- **Any partner gift can be given whole or in part**, from 500 RWF, whatever it costs. An owner can ask for a gift to come whole. When several of a gift are wanted, parts fill one at a time.
- The first payment fixes a shared gift's price. If a price changes while someone is at the checkout, they are shown the new one before paying.
- Commission (5% by default) is recorded on delivery. The most specific rate wins: shop and category, shop, category, base. An order keeps the rate it was placed at.
- A shop isn't paid for an order with an open problem.
- Payment events are signed and applied once, however often they arrive. A payment that arrives late counts if the gift is still free, and is queued for refund if not.
- Wrong passwords and wrong registry codes are limited, and changing a password signs out every other device.
- Gifts from other websites are reserved, never charged, tracked or commissioned.

## Goals and changing plans

- Money is **specific** (ask me first, or refund me) unless the giver changes it to **flexible** (may go to something else on the same registry). The checkout says so in one line.
- **Any amount, they choose** is a contribution with no gift or goal. It's always flexible, sits in `waiting_funds` until the owner places it, can't exceed what the list still needs, and is refunded on the registry's refund date if it's unused. Owners can switch it off.
- A question to givers is tied to the name they were shown. A goal or gift can't be renamed while one is open.
- A complaint is refunded from wherever that person's money is now, and touches nobody else's.
- A contribution never changes: who gave, how much, what for and their choice. `allocations` rows say where the money is now. A move ends one row and starts another, so the history is complete.
- Flexible money moves when the owner confirms a preview, and the giver is told. Specific money moves only after its giver says yes. No answer in 14 days means no.
- A shared gift that never reaches its price is refunded 30 days after the event (90 days after the first payment if there's no date). `services/deadline.ts` gives both the date guests see and the refund that follows. Goals keep their own deadline.
- A gift outside our shops can't be bought with part of its price unless the owner says they're paying the rest, and givers are told.
- An unfinished payment can be cancelled by the person who started it. A reservation can be undone by the guest or the owner.
- Password help is manual until messages can be sent: an administrator makes a one-day link and sends it only to the contact on the account.
- If a gift or goal falls through, specific money is refunded. Flexible money waits up to 30 days for a new purpose and is then refunded.
- Collecting, moving, paying shops, paying for goals and refunding are separate ledger entries. Moving money never marks anything as bought.
- What a goal is for can't change once someone has given. A raised target or a new date is posted on the goal.
- To use a goal's money, the owner names who should be paid. An administrator checks it, pays outside this system and records the reference.
- Goals earn no commission today, so money moved from a gift to a goal lowers income. The admin overview shows how much.

## Going live

The server refuses to start with `NODE_ENV=production` unless `DEMO_MODE=1` is set, because only the test payment provider is installed.

1. **Decide who holds the money.** Pooling contributions, holding them for goals and paying third parties may need a licence from the National Bank of Rwanda, or a licensed partner that holds the funds. Get legal advice before choosing a provider. The ledger works either way.
2. **Add a payment provider.** Implement `PaymentProvider` in `server/services/payment-provider.ts`, return it from `server/node/env.ts`, and point its webhook at `/api/webhooks/payments/<id>`. Its events may carry our own payment id as `reference`, so a charge that timed out can still be matched, and may report `refund_succeeded` or `refund_failed` later. An administrator can also close a refund left in `processing` by hand.
3. **Send messages.** Owners and shops see notifications inside the product. Messages to givers appear on their receipt and queue under Admin, Messages, where someone sends each by WhatsApp. `server/services/notify.ts` is the one place to automate SMS, WhatsApp or email. Resetting a forgotten password and verifying a phone number need this first.
4. **Move to shared storage.** One process with SQLite is fine for a pilot. For more, implement `Db` for PostgreSQL, keep uploads in object storage, and move rate limits out of memory.

   Known gap: money for a goal or shared gift that reached its price but was never used stays put until the owner or an administrator acts. There's no automatic refund for it.
5. **Review** the privacy and terms drafts, data-protection registration, tax on commission, and the name "Impano" as a trademark.

| Variable | Meaning |
| --- | --- |
| `PORT`, `DATA_DIR` | Default 4000 and `./data` |
| `HOST` | Address to listen on. The demonstration answers only this computer unless you set this or `DEMO_MODE=1` |
| `PUBLIC_URL` | Your address, used in link previews |
| `TRUST_PROXY=1` | Only behind a proxy that sets `X-Forwarded-For` |
| `DEMO_MODE` | `1` loads sample data, `0` starts empty |
| `PAYMENT_SANDBOX_SECRET` | Signs test payment events |
