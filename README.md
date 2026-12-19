# TiketKu

Event ticket registration and payment confirmation, with centrally governed
**master data** (participants, events, venues, organizers, ticket types, bank
accounts) and **reference data** (statuses, payment methods, bank codes,
regions, currencies, categories…).

It solves the problems in the original idea document:

| Problem                                                                    | How TiketKu handles it                                                                                                         |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| One person registers several times with different emails or name spellings | Matching engine (identity number, email, phone, Levenshtein name similarity) + steward merge into one **golden record**        |
| "Jkt", "Jakarta", "DKI Jakarta"                                            | Every city, bank, category and status is chosen from governed reference data. Legacy spellings are mapped with a **crosswalk** |
| Inconsistent payment statuses                                              | One `PAYMENT_STATUS` code list; gateway statuses are translated through the crosswalk                                          |
| Price and venue changes are not tracked                                    | **SCD Type 2** versioning (`valid_from`, `valid_to`, `is_current`) + audit trail                                               |

The whole app runs locally. No hosting, no external APIs, no social media
integrations. The interface is in English.

![Catalog](docs/screenshots/01-catalog.png)

---

## Mulai cepat (quick start)

```bash
unzip tiketku.zip && cd tiketku
npm install
npm run setup     # creates .env, the SQLite database and demo data
npm run dev       # http://localhost:3000
```

Requirements: **Node.js 22 or newer** (22 or 24 LTS) and npm. No database
server is needed; data lives in `data/tiketku.db`. No compiler is needed
either: better-sqlite3 ships prebuilt binaries for Windows, macOS and Linux.

### Demo accounts

All demo accounts use the password **`TiketKu#2026`**. The sign-in page has
buttons that fill them in.

| Role               | Email                      | What they do                                                                                   |
| ------------------ | -------------------------- | ---------------------------------------------------------------------------------------------- |
| Participant        | `participant@tiketku.test` | Books tickets, pays, shows the QR e-ticket                                                     |
| Admin (operations) | `admin@tiketku.test`       | Verifies payments, runs check-in, manages events, requests bank account changes, reads reports |
| Data steward       | `steward@tiketku.test`     | Merges duplicates, verifies records, approves sensitive changes, governs reference data        |

You can also create your own participant account at `/sign-up`.

---

## Scripts

| Command                          | What it does                                                          |
| -------------------------------- | --------------------------------------------------------------------- |
| `npm run setup`                  | First-time setup: `.env` with a random auth secret, schema, seed data |
| `npm run dev`                    | Development server with hot reload on port 3000                       |
| `npm run build` then `npm start` | Production build, served locally by srvx on port 3000                 |
| `npm run db:reset`               | Recreate the schema and reload demo data (wipes everything)           |
| `npm run db:studio`              | Browse the database in Drizzle Studio                                 |
| `npm run check` / `npm run fix`  | Ultracite (Biome) lint + format check / auto-fix                      |
| `npm run typecheck`              | TypeScript check                                                      |
| `npm run test:e2e`               | End-to-end tests with agent-browser (resets the database)             |

---

## How to use it

A full tour takes about ten minutes. Use two browser windows (or one normal and
one private window) so you can be the participant and staff at the same time.

### 1. Participant: book and pay

1. Open **Events**. Filter by category, city (grouped by province) or date.
   All filter options come from reference data.
2. Open an event, choose a ticket type and select **Continue to order**. The
   order starts as **Draft**.
3. Select **Confirm order and hold my seat**. The status becomes **Awaiting
   payment**, a seat is reserved against the quota and a 24-hour deadline
   starts.
4. Pay one of two ways:
   - **Bank transfer**: pick the destination account, enter the sender name,
     upload the receipt (PNG, JPG, WebP or PDF, up to 5 MB). An admin verifies
     it.
   - **Virtual account, QRIS or e-wallet**: you go to **MockPay**, a local
     stand-in for a gateway such as Midtrans. Choose _Pay now_, _Decline_ or
     _Let it expire_. MockPay sends a signed webhook to TiketKu, whose status
     is translated through the crosswalk (`settlement` → `VERIFIED`).
5. Once verified the order is **Confirmed** and the **e-ticket with a QR
   code** appears under _My tickets_. Download it as a PDF.
6. A confirmed ticket can be cancelled; the admin then processes the refund
   (**Cancelled → Refunded**).

New participants must complete their profile first. The form checks the
data quality rules (email, `+62` phone, 16-digit NIK…) and runs duplicate
detection before the record is saved to the participant master.

### 2. Admin: operations

- **Payments**: each receipt is shown next to the expected amount and the
  destination account. _Verify payment_, or _Reject_ with a reason from the
  `REJECTION_REASON` list. The participant can then pay again before the
  deadline. Refunds to process are listed at the bottom.
- **Check-in**: pick the event at this gate, then _Scan with camera_ (uses the
  device camera, `localhost` counts as a secure context) or type the ticket
  code. A ticket enters once; a second scan shows _Already checked in_. Wrong
  event, unpaid or forged QR codes are refused.
- **Sales reports**: verified sales by event, category, city or payment method,
  with a date range and **Export CSV**.
- **Events and tickets, Venues, Organizers**: create and edit master data.
  Changing a ticket price or quota, or a venue, creates a new **version**;
  open _History_ to see every version.
- **Bank accounts**: request a new account, a change or a deactivation. It is
  only applied after a steward approves it.

### 3. Data steward: governance

- **Duplicates**: pairs with a match score and the reasons. Choose which
  record survives and, per field, which value to keep, then _Merge into golden
  record_. Orders move to the survivor; the other record is kept as `MERGED`
  for history. _Not the same person_ dismisses the pair.
- **Participants**: the full master with data issues, verification status and
  merged records.
- **Data quality**: completeness by field, invalid values, duplicate rate,
  unverified records, organizer NPWP issues and venue capacity breaches.
- **Approvals**: sensitive changes wait here. A steward cannot approve a
  change they submitted (four-eyes rule). Rejections need a note.
- **Reference data**: every code list in one place, with its standard source.
  Add or edit values, **deactivate instead of delete**, see the **hierarchy**
  (Province → City, Category → Subcategory), manage **crosswalk** mappings and
  **import CSV** files with a preview. Try `samples/kemendagri-cities-jawa-barat.csv`.
- **Audit trail**: who changed what, when, with old and new values.

---

## Mapping to the idea document

| Idea document                                          | TiketKu                                                        |
| ------------------------------------------------------ | -------------------------------------------------------------- |
| A. Registrasi akun dan profil, dropdown reference data | `/sign-up`, `/profile`                                         |
| A. Katalog event + filter kategori, kota, tanggal      | `/`                                                            |
| A. Pemesanan tiket, cek kuota                          | `/events/:id` → `/my/:code`                                    |
| A. Upload bukti atau VA/QRIS otomatis                  | `/my/:code`, `/mockpay/:id`, `POST /api/webhooks/mock-gateway` |
| A. Status pesanan + e-ticket QR                        | `/my`, `/my/:code`, `GET /api/tickets/:code` (PDF)             |
| B. Verifikasi pembayaran + alasan tolak                | `/console/payments`                                            |
| B. Check-in scan QR                                    | `/console/check-in`                                            |
| B. Laporan per event, kategori, kota, metode           | `/console/reports`, `GET /api/reports/sales` (CSV)             |
| C. Deteksi duplikat + golden record                    | `/console/duplicates`, `src/lib/matching.ts`                   |
| C. Data quality rules                                  | `src/lib/dq.ts` (shared by client and server)                  |
| C. SCD Type 2                                          | `m_ticket_type`, `m_venue`, _History_ buttons                  |
| C. Data stewardship workflow                           | `/console/bank-accounts`, `/console/approvals`                 |
| C. Audit trail                                         | `/console/audit`, table `audit_log`                            |
| C. Dashboard kualitas data                             | `/console/quality`                                             |
| D. CRUD reference data, aktif/nonaktif                 | `/console/reference/:domain`                                   |
| D. Mapping / crosswalk                                 | _Crosswalk_ tab, table `ref_crosswalk`                         |
| D. Hierarki                                            | _Hierarchy_ tab                                                |
| D. Import CSV                                          | _Import CSV_ tab, sample files in `samples/`                   |

### Status codes (translated to English)

| Document                                                               | TiketKu code                                                                             |
| ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| DRAFT, MENUNGGU_BAYAR, TERKONFIRMASI, HADIR, BATAL, KADALUARSA, REFUND | `DRAFT`, `AWAITING_PAYMENT`, `CONFIRMED`, `ATTENDED`, `CANCELLED`, `EXPIRED`, `REFUNDED` |
| PENDING, DIVERIFIKASI, DITOLAK, REFUND                                 | `PENDING`, `VERIFIED`, `REJECTED`, `REFUNDED`                                            |
| Transfer Bank, QRIS, E-Wallet, Virtual Account                         | `BANK_TRANSFER`, `QRIS`, `E_WALLET`, `VIRTUAL_ACCOUNT`                                   |
| KTP, KTM, Paspor, SIM                                                  | `KTP`, `KTM`, `PASSPORT`, `SIM`                                                          |

Bank codes (Bank Indonesia), region codes (Kemendagri), currencies
(ISO 4217) and countries (ISO 3166-1) keep their official codes.

---

## How it works

### Tech stack

| Layer       | Choice                                               | Why                                                                                               |
| ----------- | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Framework   | **TanStack Start** (React 19, TanStack Router, Vite) | Full-stack with type-safe routing and server functions; one codebase                              |
| Database    | **SQLite** via **better-sqlite3** + **Drizzle ORM**  | Zero setup for local use, one file, real SQL; switching to PostgreSQL is a Drizzle dialect change |
| Auth        | **Better Auth** (email + password, `role` field)     | Mature, framework-agnostic, official TanStack Start integration                                   |
| Validation  | **Zod** + shared data quality rules                  | The same rules give instant feedback in the browser and are enforced on the server                |
| UI          | Tailwind CSS v4 + own components, lucide icons       | Small, accessible, token-driven                                                                   |
| QR / PDF    | `qrcode`, `qr-scanner`, `pdf-lib`                    | QR generation, camera scanning, PDF e-ticket                                                      |
| Lint/format | **Ultracite** (Biome preset)                         | `biome.jsonc` extends `ultracite/biome/{core,react,tanstack,drizzle}`                             |
| E2E         | **agent-browser**                                    | Accessibility-tree browser automation                                                             |

Library usage was checked against current documentation through Context7
(TanStack Start, Better Auth, agent-browser).

### Project layout

```
src/
  db/            schema.ts (all tables), seed-data.ts (reference data), index.ts
  lib/           pure logic shared by client and server: dq.ts, matching.ts,
                 status.ts (state machine), format.ts, refs.ts
  server/        *.fns.ts = server functions (RPC called by pages)
                 *-core.ts / core.ts = server-only helpers (auth guard, audit,
                 crosswalk, expiry sweep, matching scan, payment decisions)
  routes/        file-based routes
    _site/       public site and participant area
    console/     staff console (admin + steward)
    mockpay/     the simulated payment gateway page
    api/         auth, webhook, ticket PDF, receipt files, CSV export
  components/    ui.tsx (design system), common.tsx, forms.tsx
scripts/         setup.mjs, seed.ts
samples/         CSV files for the reference data import
e2e/             run.sh (agent-browser suite), fixtures/
```

### Data model

```mermaid
erDiagram
  ref_domain ||--o{ ref_value : "code list"
  ref_domain ||--o{ ref_crosswalk : "external → internal"
  m_participant ||--o{ t_registration : books
  m_participant |o--o| m_participant : "merged_into (golden record)"
  m_event ||--o{ m_ticket_type : "versions (SCD2)"
  m_event }o--|| m_organizer : "organized by"
  m_event }o--|| m_venue : "venue_id (SCD2)"
  m_ticket_type ||--o{ t_registration : "price version sold"
  t_registration ||--o{ t_payment : attempts
  t_registration ||--o| t_checkin : "single use"
  m_bank_account ||--o{ mdm_change_request : "four-eyes"
  m_participant ||--o{ mdm_match_candidate : "possible duplicate"
```

Table prefixes follow the document: `m_` master, `ref_` reference, `t_`
transaction, plus `mdm_` workflow tables and `audit_log`.

**One reference store instead of one table per list.** `ref_domain` describes
each code list (name, standard source, parent list) and `ref_value` holds the
values with `parent_code` for hierarchies. This gives one CRUD screen, one
import, one crosswalk and one audit format for all lists, and adding a new
list needs no migration. Codes are validated against active values in the
server functions.

### Key mechanisms

- **State machine** (`src/lib/status.ts`): every status change goes through
  `assertTransition`, so an order can never jump from `DRAFT` to `CONFIRMED`.
- **Quota**: seats held = registrations in `AWAITING_PAYMENT`, `CONFIRMED` or
  `ATTENDED`, counted across all price versions. The check and the update run
  in one synchronous SQLite transaction, so two people cannot take the last
  seat. Expired or cancelled orders release the seat automatically.
- **Payment deadline**: `PAYMENT_WINDOW_HOURS` (default 24). A sweep runs every
  minute and on every relevant request; staff can also run it from the console
  overview. An order whose receipt is already waiting for review is not
  expired, because the deadline applies to paying, not to the review.
- **Crosswalk**: the webhook never hard-codes gateway vocabulary. It looks up
  `MOCKPAY / PAYMENT_STATUS / settlement` and gets `VERIFIED`. An unmapped status
  is logged and refused, so a steward can add the mapping.
- **SCD Type 2**: editing a ticket type or venue closes the current row
  (`valid_to = now`, `is_current = false`) and inserts a new one. Each order
  points at the exact ticket version it was sold at (`ticket_type_key`).
- **Matching**: score 0–100. Same identity number +50, same email +40, same
  phone +30, name similarity ≥ 80 % adds up to +30, same city +5. Pairs at
  50 or above become candidates. New sign-ups are checked immediately; staff
  can run a full scan. For large datasets, add blocking (compare only within
  the same city or name prefix) before the pairwise comparison.
- **Golden record**: the merge copies the chosen value per field to the
  survivor, marks the other record `MERGED` with `merged_into_id`, moves its
  orders and keeps its login linked, so both accounts resolve to one person.
- **Stewardship**: bank account changes are stored as `SUBMITTED` change
  requests with the old and new values and are applied only on approval by a
  different steward.
- **Audit trail**: every create, update, merge, approval, payment decision,
  check-in and expiry writes `audit_log` (entity, action, actor, old value,
  new value, time).

---

## Design

### Colour, based on colour psychology in UI design

Sources: Interaction Design Foundation, _Color in UX Design_
(<https://ixdf.org/literature/topics/color>), and WCAG 2.1 contrast
requirements.

- **Trust Blue `#2450D6` as the accent.** Blue is the colour most consistently
  associated with trust and reliability, which matters most at the moment a
  participant sends money. It is used only for actions, links, focus and the
  current step.
- **60-30-10 rule.** 60 % cool neutrals (paper `#F6F7F9`, surface `#FFFFFF`),
  30 % ink navy `#13213F` for text and structure, 10 % trust blue.
- **Semantic colours only for status.** Green for verified, amber for waiting,
  red for rejected or expired, and each status badge always carries an icon
  and text, because colour must never be the only signal (about 8 % of men
  have a colour vision deficiency).
- **Contrast.** Every text/background pair meets WCAG AA (4.5:1) in light and
  dark mode, for example white on accent 6.58:1, ink-soft on surface 7.33:1,
  dark-mode accent on surface 6.82:1.

Tokens live in `src/styles.css` (`:root` and `.dark`). Dark mode follows the
system setting until the user picks one with the moon/sun button.

### Type

**Satoshi** (Fontshare, free for commercial use) is loaded from Fontshare's
CDN. **Plus Jakarta Sans**, an open-source family designed in Indonesia, is
bundled as the offline fallback, so the app still looks right without
internet. Prices, codes and counts use tabular figures.

### Signature element

The **ticket stub**: two notches and a dashed tear line separate the main body
from the stub. It appears on the hero, the event cards and the e-ticket, and
the PDF repeats it.

### About AffectUI

The AffectUI MCP server was not connected in the session that built this
project, so the components in `src/components/ui.tsx` are hand-built on
design tokens. To move to AffectUI, connect its MCP server, map its tokens to
the CSS variables in `src/styles.css`, and replace the components in `ui.tsx`;
the pages only use those exports.

---

## Testing

### Lint, format, types

```bash
npm run check       # Ultracite (Biome): 0 issues
npm run typecheck   # TypeScript: 0 errors
```

### End-to-end tests (agent-browser)

```bash
npx agent-browser install   # once: downloads Chrome for Testing
npm run test:e2e            # resets the DB, builds, starts the app, runs 21 checks
```

The suite (`e2e/run.sh`) drives a real browser through every role:

1. Catalog shows published events only; filters use reference data
2. Sign-up rejects an invalid NIK and phone, accepts and normalises valid ones
3. Booking the last seats of a class, then _Sold out_ for others (quota)
4. Receipt upload → admin verification → QR e-ticket → PDF download
5. Check-in admits once and refuses the second scan
6. Virtual account via MockPay; the webhook status is mapped by the crosswalk
7. Sales report by city and CSV export
8. Steward merges the Rina Wijaya duplicates; the legacy order moves to her account
9. CSV import of Kemendagri city codes with a rejected row; the new city
   appears in dropdowns immediately
10. Workflow status lists cannot be deactivated
11. Four-eyes approval of a bank account change, visible in the audit trail
12. Participants are redirected away from the console

Screenshots go to `e2e/screenshots/`. To use a Chrome you already have, set
`AGENT_BROWSER_EXECUTABLE_PATH=/path/to/chrome`. To run against a server that
is already running: `SKIP_SERVER=1 BASE_URL=http://localhost:3000 bash e2e/run.sh`
(the run changes data, so `npm run db:reset` afterwards).

The agent-browser skill stub is in `.claude/skills/agent-browser/` for
Claude Code; run `npx agent-browser skills get core` for the full guide.

---

## Configuration

`.env` (created by `npm run setup` from `.env.example`):

| Variable               | Default                    | Meaning                             |
| ---------------------- | -------------------------- | ----------------------------------- |
| `DATABASE_URL`         | `./data/tiketku.db`        | SQLite file                         |
| `BETTER_AUTH_SECRET`   | random                     | Session signing secret              |
| `BETTER_AUTH_URL`      | `http://localhost:3000`    | Base URL used by auth               |
| `PAYMENT_WINDOW_HOURS` | `24`                       | Time to pay before an order expires |
| `MOCKPAY_SERVER_KEY`   | `mockpay-local-server-key` | Secret for webhook signatures       |

To try expiry quickly, set `PAYMENT_WINDOW_HOURS=0.01` (36 seconds), restart,
book a ticket and wait a minute.

### Swapping MockPay for Midtrans Sandbox

1. Create a charge with Midtrans in `startGatewayPayment`
   (`src/server/booking.fns.ts`) instead of generating the VA number locally.
2. Point Midtrans' notification URL to `/api/webhooks/mock-gateway` (or a copy
   named for Midtrans) and verify Midtrans' `signature_key`
   (SHA-512 of `order_id + status_code + gross_amount + server_key`).
3. Add crosswalk rows with source `MIDTRANS`; the webhook code stays the same.

---

## Troubleshooting

- **`better-sqlite3` tries to compile (`node-gyp` errors)**: use Node 22 or
  newer and keep the project's `.npmrc`. Dependencies are pinned exactly in
  `package.json` and no lockfile is written, because npm drops
  better-sqlite3's "no compile" flag from lockfiles. On an unusual platform
  without a prebuilt binary, install Python 3 and a C++ compiler, then run
  `npm rebuild better-sqlite3`.
- **Port 3000 in use**: `npx vite dev --port 3100` (and set `BETTER_AUTH_URL`).
- **Fonts look different**: Satoshi needs internet; offline you see Plus
  Jakarta Sans.
- **Camera does not start**: allow camera access; it works on `localhost`.
  Typing the ticket code always works.
- **Start over**: `npm run db:reset`.
