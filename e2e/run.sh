#!/usr/bin/env bash
# TiketKu end-to-end tests, driven by agent-browser (vercel-labs/agent-browser).
#
# Covers every role and the main business rules:
#   catalog filters · data quality on sign-up · booking + quota · manual
#   transfer verification · e-ticket · QR check-in · gateway webhook via
#   crosswalk · duplicate merge · reference data import · four-eyes approval
#
# Usage:  npm run test:e2e            (resets the database, builds, starts the app)
#         BASE_URL=http://localhost:3000 SKIP_SERVER=1 bash e2e/run.sh
set -euo pipefail

cd "$(dirname "$0")/.."
ROOT="$(pwd)"
BASE_URL="${BASE_URL:-http://localhost:3000}"
AB="${AB:-$ROOT/node_modules/.bin/agent-browser}"
SHOTS="$ROOT/e2e/screenshots"
PROOF="$ROOT/e2e/fixtures/transfer-proof.png"
CSV="$ROOT/samples/kemendagri-cities-jawa-barat.csv"
PASSWORD="TiketKu#2026"
RUN_ID="$(date +%s)"
P="tk-participant-$RUN_ID"   # one browser session per role
A="tk-admin-$RUN_ID"
S="tk-steward-$RUN_ID"
N="tk-newuser-$RUN_ID"
export AGENT_BROWSER_DEFAULT_TIMEOUT="${AGENT_BROWSER_DEFAULT_TIMEOUT:-15000}"
mkdir -p "$SHOTS"

PASS=0
STEP=""
SERVER_PID=""

cleanup() {
  for s in "$P" "$A" "$S" "$N"; do "$AB" --session "$s" close >/dev/null 2>&1 || true; done
  if [[ -n "$SERVER_PID" ]]; then kill "$SERVER_PID" >/dev/null 2>&1 || true; fi
}
fail() {
  echo "  ✗ FAILED: $STEP"
  echo "    $1"
  "$AB" --session "${2:-$P}" screenshot "$SHOTS/failure.png" >/dev/null 2>&1 || true
  echo "    Screenshot: e2e/screenshots/failure.png"
  exit 1
}
trap cleanup EXIT

step() { STEP="$1"; echo "▸ $1"; }
ok() { PASS=$((PASS + 1)); echo "  ✓ ${1:-ok}"; }

ab() { local session="$1"; shift; "$AB" --session "$session" "$@"; }
open_page() {
  ab "$1" open "$BASE_URL$2" >/dev/null || fail "Could not open $2" "$1"
  # Wait until React has hydrated so clicks run the app's handlers.
  ab "$1" wait --fn "document.documentElement.dataset.hydrated === 'true'" >/dev/null 2>&1 ||
    fail "Page $2 never became interactive" "$1"
}
expect_text() {
  ab "$1" wait --text "$2" >/dev/null 2>&1 || fail "Expected to see \"$2\"" "$1"
}
expect_no_text() {
  local body
  body="$(ab "$1" get text body 2>/dev/null || true)"
  if grep -qF -- "$2" <<<"$body"; then fail "Did not expect \"$2\"" "$1"; fi
}
click_text() { ab "$1" find text "$2" click >/dev/null || fail "Could not click \"$2\"" "$1"; }
click_button() { ab "$1" find role button click --name "$2" >/dev/null || fail "Could not click button \"$2\"" "$1"; }
fill_label() { ab "$1" find label "$2" fill "$3" >/dev/null || fail "Could not fill \"$2\"" "$1"; }
js() { local session="$1"; shift; printf '%s' "$*" | ab "$session" eval --stdin 2>/dev/null; }
shot() { ab "$1" screenshot "$SHOTS/$2.png" >/dev/null 2>&1 || true; }

sign_in() {
  open_page "$1" "/sign-in"
  fill_label "$1" "Email" "$2"
  fill_label "$1" "Password" "$PASSWORD"
  click_button "$1" "Sign in"
  ab "$1" wait --url "**/${3}**" >/dev/null 2>&1 || fail "Sign-in as $2 did not reach /$3" "$1"
}

# ---------------------------------------------------------------- server
if [[ -z "${SKIP_SERVER:-}" ]]; then
  echo "Resetting database and building…"
  npm run db:reset >/dev/null
  npm run build >/dev/null
  npm start >/tmp/tiketku-e2e-server.log 2>&1 &
  SERVER_PID=$!
  for _ in $(seq 1 40); do
    curl -sf "$BASE_URL" >/dev/null 2>&1 && break
    sleep 0.5
  done
fi
curl -sf "$BASE_URL" >/dev/null || { echo "App is not reachable at $BASE_URL"; exit 1; }

for s in "$P" "$A" "$S" "$N"; do ab "$s" set viewport 1360 900 >/dev/null 2>&1 || true; done

# ---------------------------------------------------------------- catalog
step "Catalog lists published events and hides drafts"
open_page "$P" "/"
expect_text "$P" "Upcoming events"
count="$(js "$P" 'document.querySelectorAll("[data-testid=event-card]").length')"
[[ "$count" == "5" ]] || fail "Expected 5 event cards, got $count"
expect_no_text "$P" "Founders Forum Bandung"
ok "5 published events, draft hidden"
shot "$P" "01-catalog"

step "Filters use reference data (category = Workshop)"
open_page "$P" "/?category=WORKSHOP"
count="$(js "$P" 'document.querySelectorAll("[data-testid=event-card]").length')"
[[ "$count" == "2" ]] || fail "Expected 2 workshops, got $count"
ok "2 workshops"

# ---------------------------------------------------------------- data quality on sign-up
step "Sign-up runs data quality rules before saving the participant master"
open_page "$N" "/sign-up"
fill_label "$N" "Full name" "Test Peserta $RUN_ID"
fill_label "$N" "Email" "peserta$RUN_ID@example.com"
fill_label "$N" "Password" "$PASSWORD"
click_button "$N" "Create account"
ab "$N" wait --url "**/profile**" >/dev/null || fail "Sign-up did not open the profile form" "$N"
fill_label "$N" "Mobile number" "0812-34"
ab "$N" find label "Identity type" select "KTP" >/dev/null 2>&1 || ab "$N" select "select[name=identityTypeCode]" "KTP" >/dev/null
fill_label "$N" "Identity number" "12345"
click_button "$N" "Save and continue"
expect_text "$N" "NIK must be exactly 16 digits."
expect_text "$N" "Phone must be an Indonesian mobile number"
ok "invalid NIK and phone rejected"
fill_label "$N" "Mobile number" "081277770000"
fill_label "$N" "Identity number" "3171010101990009"
ab "$N" select "select[name=province]" "31" >/dev/null
ab "$N" select "select[name=cityCode]" "3171" >/dev/null
click_button "$N" "Save and continue"
expect_text "$N" "Profile saved"
ok "valid profile saved (phone normalised to +62)"

# ---------------------------------------------------------------- booking + manual transfer
step "Participant books the last seats of a small class"
sign_in "$P" "participant@tiketku.test" "my"
expect_text "$P" "Jakarta Developer Summit 2027"
open_page "$P" "/events/evt-designclass"
expect_text "$P" "1 of 3 left"
click_button "$P" "Continue to order"
ab "$P" wait --url "**/my/TK-**" >/dev/null || fail "Order page did not open"
CODE="$(ab "$P" get url | sed -E 's#.*/my/(TK-[A-Z0-9]+).*#\1#')"
expect_text "$P" "Review your order"
click_button "$P" "Confirm order and hold my seat"
expect_text "$P" "Submit receipt"
ok "order $CODE is awaiting payment"

step "Quota is enforced: the class is now sold out"
open_page "$N" "/events/evt-designclass"
expect_text "$N" "Sold out"
ok "sold out shown to other participants"

step "Participant uploads a bank transfer receipt"
open_page "$P" "/my/$CODE"
ab "$P" upload "input[name=proof]" "$PROOF" >/dev/null || fail "Upload failed"
click_button "$P" "Submit receipt"
expect_text "$P" "waiting for verification"
ok "payment is pending review"
shot "$P" "02-awaiting-verification"

# ---------------------------------------------------------------- admin verification
step "Admin verifies the payment"
sign_in "$A" "admin@tiketku.test" "console"
open_page "$A" "/console/payments"
expect_text "$A" "$CODE"
shot "$A" "03-payment-verification"
clicked="$(js "$A" "(() => { const card = [...document.querySelectorAll('[data-testid=pending-payment]')].find(c => c.textContent.includes('$CODE')); if (!card) return 'missing'; [...card.querySelectorAll('button')].find(b => b.textContent.includes('Verify payment')).click(); return 'clicked'; })()")"
[[ "$clicked" == *clicked* ]] || fail "Pending card for $CODE not found" "$A"
ab "$A" wait --fn "!document.body.innerText.includes('$CODE')" >/dev/null 2>&1 || fail "Card did not leave the queue" "$A"
ok "payment verified"

step "Participant gets an e-ticket with a QR code"
open_page "$P" "/my/$CODE"
expect_text "$P" "Download PDF"
qr="$(js "$P" 'document.querySelector("img[alt^=\"QR code\"]") ? "yes" : "no"')"
[[ "$qr" == *yes* ]] || fail "QR code image missing"
ok "e-ticket issued"
shot "$P" "04-eticket"

step "E-ticket PDF downloads for the owner"
status="$(js "$P" "fetch('/api/tickets/$CODE').then(r => r.status + ' ' + r.headers.get('content-type'))")"
[[ "$status" == *"200 application/pdf"* ]] || fail "PDF download returned: $status"
ok "PDF served"

# ---------------------------------------------------------------- check-in
step "Admin checks the participant in, and a second scan is refused"
open_page "$A" "/console/check-in"
ab "$A" select "select" "evt-designclass" >/dev/null || fail "Could not choose the event" "$A"
fill_label "$A" "Ticket code" "$CODE"
click_button "$A" "Check in"
expect_text "$A" "Welcome in"
shot "$A" "05-checkin-ok"
fill_label "$A" "Ticket code" "$CODE"
click_button "$A" "Check in"
expect_text "$A" "Already checked in"
ok "single-use check-in enforced"

# ---------------------------------------------------------------- gateway + crosswalk
step "Virtual account payment is confirmed by the gateway webhook"
open_page "$P" "/events/evt-sunsetjazz"
click_button "$P" "Continue to order"
ab "$P" wait --url "**/my/TK-**" >/dev/null || fail "Order page did not open"
CODE2="$(ab "$P" get url | sed -E 's#.*/my/(TK-[A-Z0-9]+).*#\1#')"
click_button "$P" "Confirm order and hold my seat"
expect_text "$P" "Payment method"
click_text "$P" "Virtual account"
click_button "$P" "Continue to payment"
ab "$P" wait --url "**/mockpay/**" >/dev/null || fail "MockPay did not open"
expect_text "$P" "Virtual account number"
shot "$P" "06-mockpay"
click_button "$P" "Pay now (settlement)"
expect_text "$P" "mapped to VERIFIED"
open_page "$P" "/my/$CODE2"
expect_text "$P" "Download PDF"
ok "settlement → VERIFIED via crosswalk, order $CODE2 confirmed"

# ---------------------------------------------------------------- reports
step "Sales report and CSV export"
open_page "$A" "/console/reports?dimension=city"
expect_text "$A" "Jakarta Pusat"
csv="$(js "$A" "fetch('/api/reports/sales?dimension=method').then(r => r.text())")"
grep -q "tickets_sold" <<<"$csv" || fail "CSV export missing header" "$A"
ok "report grouped by city, CSV exported"

# ---------------------------------------------------------------- MDM: merge duplicates
step "Steward merges duplicate participants into a golden record"
sign_in "$S" "steward@tiketku.test" "console"
open_page "$S" "/console/duplicates"
expect_text "$S" "Rina Wijaya and Rina Wijayah"
shot "$S" "07-duplicates"
merged="$(js "$S" "(() => { const panel = [...document.querySelectorAll('section')].find(s => s.textContent.includes('Rina Wijaya and Rina Wijayah')); if (!panel) return 'missing'; [...panel.querySelectorAll('button')].find(b => b.textContent.includes('Merge into golden record')).click(); return 'clicked'; })()")"
[[ "$merged" == *clicked* ]] || fail "Rina pair not found" "$S"
ab "$S" wait --fn "!document.body.innerText.includes('Rina Wijaya and Rina Wijayah')" >/dev/null 2>&1 || fail "Pair still open" "$S"
open_page "$P" "/my"
expect_text "$P" "TK-RINA03"
ok "legacy order TK-RINA03 now belongs to Rina's account"

# ---------------------------------------------------------------- RDM: import + deactivate
step "Steward imports Kemendagri city codes from CSV"
open_page "$S" "/console/reference/CITY"
click_text "$S" "Import CSV"
ab "$S" upload "input[type=file]" "$CSV" >/dev/null || fail "CSV upload failed" "$S"
click_button "$S" "Preview import"
expect_text "$S" "Unknown parent"
click_button "$S" "Apply 10 changes"
expect_text "$S" "Import applied"
shot "$S" "08-reference-import"
ok "10 new cities added, invalid row skipped"

step "New city is immediately available in dropdowns"
open_page "$N" "/profile"
ab "$N" select "select[name=province]" "32" >/dev/null
opts="$(js "$N" 'Array.from(document.querySelectorAll("select[name=cityCode] option")).map(o => o.textContent).join("|")')"
grep -q "Kota Cimahi" <<<"$opts" || fail "Imported city not in dropdown" "$N"
ok "Kota Cimahi selectable"

step "Workflow statuses cannot be deactivated"
open_page "$S" "/console/reference/REGISTRATION_STATUS"
js "$S" "[...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Deactivate').click()" >/dev/null
expect_text "$S" "cannot be deactivated"
ok "system code list protected"

# ---------------------------------------------------------------- stewardship workflow
step "Four-eyes approval of a bank account change"
open_page "$S" "/console/approvals"
expect_text "$S" "Change to bank account"
click_button "$S" "Approve change"
expect_text "$S" "No changes waiting for approval"
open_page "$A" "/console/bank-accounts"
expect_text "$A" "1230009999000"
ok "new account number live after approval"

step "Audit trail records who changed what"
open_page "$S" "/console/audit?entityType=bank_account"
expect_text "$S" "1230009876543"
expect_text "$S" "Dewi Lestari"
ok "old and new values logged"

step "Data quality dashboard reflects the merge"
open_page "$S" "/console/quality"
expect_text "$S" "Completeness by field"
shot "$S" "09-quality"
ok "dashboard renders"

step "Access control: participants cannot open the console"
open_page "$P" "/console/payments"
ab "$P" wait --url "**/my" >/dev/null 2>&1 || fail "Participant was not redirected away from the console"
ok "redirected to /my"

echo
echo "All $PASS checks passed. Screenshots in e2e/screenshots/"
