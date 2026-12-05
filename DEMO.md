# ExpenseFlow — 5-Minute Demo Script & Architecture Notes

## Demo Readiness Checklist
Before presenting:
1. Ensure `/server` is running (`npm run dev` on `http://localhost:5000`) and `GET /api/health` returns `{ "status": "ok", "db": "connected" }`.
2. Ensure `/client` is running (`npm run dev` on `http://localhost:5173`) with `VITE_SHOW_DEMO=true` in `client/.env`.
3. Ensure the database is freshly seeded (`cd server && npm run seed`).

---

## 5-Minute Demo Walkthrough

### Minute 0:00 – 0:45 | Login & Architecture Intro (`/login`)
- **Screen:** `/login` (highlight the **Demo Credentials** helper box, toggle show/hide password).
- **Click:** Click **Use** next to **User** (`alice@demo.com` / `User@123`) → **Sign In**.
- **Say:** *"This is ExpenseFlow, a role-based Expense Management System built with React, Express, and Supabase Postgres + Storage. The frontend never talks to Supabase directly—all auth, role checks, ownership rules, and receipt signed URLs are enforced in Express middleware."*

### Minute 0:45 – 1:45 | Employee Submits an Expense (`/expenses`)
- **Screen:** `My Expenses` (point out the **Pending Total** and **Approved This Month** summary cards, filters, and existing seeded history).
- **Click:**
  1. Click **New Expense**.
  2. Enter Amount `450.00`, select Category `Travel`, Remarks `Client kickoff cab fare`, attach a sample PNG/PDF receipt (point out the live preview and 5 MB / magic-byte validation).
  3. Click **Submit Expense**.
  4. Click **View** on the new row to show the **Audit Timeline** (`submitted`) and **View Receipt (60s Signed URL)**.
- **Say:** *"Employees only see their own claims. On submission, the server snapshots their currently assigned manager onto the expense so future org changes don't break in-flight approvals, stores the receipt in a private Supabase bucket, and logs an immutable audit entry."*

### Minute 1:45 – 2:45 | Manager Review, Required Rejection Remarks & Approval (`/manager`)
- **Click:** **Logout** → Click **Use** for **Manager** (`manager1@demo.com` / `Manager@123`) → **Sign In**.
- **Screen:** `Approvals Queue` (point out the 3 stat cards and **Pending / Approved / Rejected** tabs).
- **Click:**
  1. Click **Review** on Alice's claim.
  2. Click **Reject** with empty remarks → show the inline validation block.
  3. Enter `Missing itemized GST invoice`, click **Reject** → confirm **Yes, Reject**.
  4. (Optional quick second flow) Have Alice submit a `250.00` Food expense, then switch back to Manager and **Approve** it (`Yes, Approve`)—mentioning the atomic `WHERE status = 'pending'` update that returns `409` on concurrent double-approvals.
- **Say:** *"Managers only see requests assigned to them. Rejecting requires remarks, decisions are final, and updates are atomic so two concurrent clicks can never double-approve."*

### Minute 2:45 – 3:15 | Employee Sees Decision & Immutability (`/expenses`)
- **Click:** **Logout** → sign back in as **User** (`alice@demo.com`).
- **Click:** Show the **Rejected** badge and manager remarks right in the table; click **View** to show the audit timeline (`submitted` → `rejected`) and confirm Edit/Cancel are locked.
- **Say:** *"Once a manager decides an expense, the employee immediately sees the status and remarks, and editing or cancelling is locked."*

### Minute 3:15 – 5:00 | Admin Insights, Ledger Export & User Governance (`/admin`)
- **Click:** **Logout** → Click **Use** for **Admin** (`admin@demo.com` / `Admin@123`) → **Sign In**.
- **Screen 1 (`/admin`):** Point out **Requests Today**, **Amount Today** (IST `Asia/Kolkata`), **Pending Requests**, **Total Amount**, **Approved Amount**, the three Recharts visualizations (**7-Day Trend**, **Spend by Category**, **Status Breakdown**), and **Top Spenders**.
- **Screen 2 (`/admin/expenses`):** Apply a status/category filter and click **Export CSV** to download `expenses-export.csv`.
- **Screen 3 (`/admin/users`):** Click **Create User** (point out the Manager dropdown appears and is required only when `role = user`), and highlight that deactivating a manager with pending expenses is blocked with the pending count, while deactivating a user immediately invalidates active sessions on their next API request.
- **Screen 4 (`/admin/categories`):** Show adding/renaming/toggling active categories.
- **Say:** *"Admins get real-time insights in IST, full read-only auditability with formula-safe CSV export, and strict user/category governance."*

---

## Built Beyond the Minimum Brief (and Why)
- **Expense Categories (`categories`)**: Prevents free-text category drift so Admin charts and filters aggregate cleanly.
- **Private Receipt Storage + 60s Signed URLs + Magic-Byte Validation**: Keeps sensitive financial receipts private in Supabase Storage while verifying actual file signatures (`JPG`/`PNG`/`PDF`) to block spoofed extensions.
- **Manager Snapshot (`expenses.manager_id`)**: Preserves the historical approver if an employee is later reassigned to a new manager.
- **Immutable Audit Trail (`expense_audit_log`)**: Tracks every `submitted`, `edited`, `cancelled`, `approved`, and `rejected` transition with actor and timestamp.
- **Multi-Facet Filtering, Search & Pagination + CSV Export**: Makes the system usable beyond toy datasets while neutralizing spreadsheet formula injection (`=`, `+`, `-`, `@`).
- **Immediate Deactivation Enforcement & Manager Pending Guard**: Re-checks `users.is_active` from PostgreSQL on every request so deactivated users cannot continue using an issued JWT, and prevents orphaning pending claims by blocking manager deactivation while claims remain pending.
- **Self-Service Change Password & Admin Password Reset + Login Rate Limiting**: Hardens credential lifecycle without public signup.

---

## Assumptions & Trade-Offs
- **Custom JWT Auth vs. Supabase Auth**: Gives full control over admin-only user provisioning (no public signup), immediate `is_active` checks, and `bcrypt` password management inside Express without exposing Supabase keys to the browser.
- **Service-Role Backend Architecture**: Simplifies RLS/permissions by making Express the single trusted policy enforcement point; trade-off is that every query passes through Node rather than client-side Supabase subscriptions.
- **Single-Level Approval & Role Separation**: Assumes employees report to one assigned manager (`manager_id` required for `role = 'user'`). Managers submitting their own expenses is explicitly out of scope to prevent self-approval ambiguity.
- **90-Day Backdating & ₹10,00,000 Cap**: Prevents accidental typos and stale prior-quarter filings while keeping validation configurable via constants.
- **INR Currency & `Asia/Kolkata` Timezone**: All amounts are stored as `numeric(12,2)` in INR (`₹`), and "today" / monthly insight boundaries consistently use `Asia/Kolkata`.

---

## Known Limitations
1. **User Summary Strip Cap**: Because there is no dedicated `GET /api/expenses/stats` endpoint, the employee's *Pending Total* and *Approved This Month* cards sum from `GET /api/expenses?limit=100` (accurate up to 100 matching claims per bucket).
2. **Admin Dropdown Cap (`limit=100`)**: User/Manager filter dropdowns on `/admin/expenses` and `/admin/users` load up to 100 entries due to the `limit <= 100` pagination cap.
3. **Clearing an Attached Receipt**: `PATCH /api/expenses/:id` supports replacing a receipt while `pending`, but does not currently provide a flag to delete an existing receipt without uploading a new one.
4. **Optional `insights.sql` RPC**: `GET /api/admin/insights` ships with a built-in query fallback and switches to native PostgreSQL SQL aggregation once `server/db/insights.sql` is run in Supabase SQL Editor.

---

## What I'd Build Next
1. **Multi-level approval workflows** (e.g., Manager → Finance/VP escalation above threshold amounts).
2. **Per-category expense policies & limits** (daily per-diem caps, mandatory receipt over ₹500).
3. **Email & Slack notifications** on submission, approval, and rejection.
4. **Reimbursement / payout tracking** (`approved` → `scheduled` → `paid` with UTR/batch reference).
5. **Receipt OCR auto-fill** to pre-populate date, amount, and vendor from uploaded images/PDFs.
6. **Multi-currency support** with FX rate snapshots at expense date.
7. **Period-over-period financial reports** (month/quarter comparison and department rollups).
8. **Enterprise SSO (SAML / Google Workspace OAuth)** for zero-password employee onboarding.
