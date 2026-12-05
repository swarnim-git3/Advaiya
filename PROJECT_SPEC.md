# Expense Management System — Project Specification (Source of Truth)

> **Phase Status:** Phase 2 (Backend API implementation complete; `/client` remains Phase 1 skeleton).
> Later phases MUST reference this document as the single source of truth for schema, API contracts, error shapes, and permission rules.

---

## 1. Product Requirements

### Core Roles & Workflows
- **Admin**
  - Creates and manages users (including assigning a manager to each standard user, editing details, activating/deactivating users, resetting passwords).
  - Views system-wide insights (today's requests raised, total amount, pending requests count, plus breakdown/charts).
  - Views all expenses (read-only on approvals) with filtering/search and CSV export.
  - Manages expense categories (list, create, update/toggle active).
- **User (Employee)**
  - Creates expense requests with `expense_date`, `amount`, `category_id`, `remarks`, and an optional receipt upload.
  - Views, filters, edits, and cancels their own `pending` expense requests.
  - Views audit history and receipt for their own expenses.
- **Manager (Approver)**
  - Views expense requests assigned to them (filterable by status).
  - Approves or rejects `pending` requests assigned to them (remarks **required** on reject, optional on approve).
  - Views manager summary stats.

### Planned Extras (Beyond Minimum)
- Expense categories (`categories` table, active/inactive toggle).
- Receipt upload & secure access (private Supabase Storage bucket `receipts`, signed URLs served via Express).
- Assigned `manager_id` per standard user, snapshotted onto each expense at submission (`expenses.manager_id`).
- Immutable audit trail (`expense_audit_log`) for every status/lifecycle action.
- Filters & search (status, date range, category, search query, pagination).
- CSV export of filtered expenses for Admin.
- User activation/deactivation (`is_active`) enforced on login and every authenticated request.
- Admin charts/analytics (category breakdown, daily/status trends).
- Self-service change password (`/api/auth/change-password`).

---

## 2. Architecture Decisions

1. **Monorepo Layout**:
   - `/client`: React + Vite + Tailwind CSS + React Router + Axios.
   - `/server`: Node.js + Express.
2. **Supabase Usage (Postgres + Storage Only)**:
   - Supabase is used strictly as hosted PostgreSQL + Object Storage.
   - The Express server connects via `@supabase/supabase-js` using `SUPABASE_SERVICE_ROLE_KEY`.
   - The frontend **NEVER** communicates with Supabase directly (no Supabase client or keys in `/client`).
3. **Custom Authentication**:
   - Email + password authentication backed by `users.password_hash` (`bcryptjs`).
   - JWT signed with `JWT_SECRET`, **8-hour expiry (`8h`)**, issued from `POST /api/auth/login`.
   - No public signup endpoint; Admin provisions all user accounts.
4. **Authorization & Middleware Enforcement**:
   - All authentication, `is_active` validation, role checks, and resource ownership checks are enforced in Express middleware/services.
5. **Data Types**:
   - Monetary values use `numeric(12,2)` in PostgreSQL (positive values enforced via `CHECK (amount > 0)`).
   - Expense dates use `DATE` (`expense_date DATE NOT NULL`).
   - User emails are stored lowercase and unique.
6. **Application-Layer Constraints & Assumptions**:
   - **Manager Assignment Constraint**: Users with `role = 'user'` **must** have a non-null `manager_id` referencing an active user with `role = 'manager'` (enforced in the Express application layer on user creation/update; documented here rather than via a cross-row DB check constraint).
   - **Out-of-Scope Assumption**: Managers who need to submit their own expenses are out of scope for this system; a manager can never approve their own expense.
7. **Consistent Error JSON Shape**:
   All non-2xx API responses MUST follow:
   ```json
   {
     "error": {
       "code": "STRING_ERROR_CODE",
       "message": "Human-readable description",
       "details": {}
     }
   }
   ```
   (`details` is optional and used for validation field errors or diagnostic metadata.)

---

## 3. Database Schema (PostgreSQL / Supabase)

Source SQL file: [`server/db/schema.sql`](server/db/schema.sql)

### Enums
- `user_role`: `'admin'`, `'manager'`, `'user'`
- `expense_status`: `'pending'`, `'approved'`, `'rejected'`, `'cancelled'`

### Tables

#### `users`
| Column | Type | Constraints / Notes |
| --- | --- | --- |
| `id` | `uuid` | PK, `DEFAULT gen_random_uuid()` |
| `name` | `text` | `NOT NULL` |
| `email` | `text` | `NOT NULL UNIQUE`, stored lowercase (`CHECK (email = lower(email))`) |
| `password_hash` | `text` | `NOT NULL` (bcrypt hash) |
| `role` | `user_role` | `NOT NULL DEFAULT 'user'` |
| `manager_id` | `uuid` | `NULL REFERENCES users(id) ON DELETE SET NULL` (required by app when `role = 'user'`) |
| `is_active` | `boolean` | `NOT NULL DEFAULT true` |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` |
| `updated_at` | `timestamptz` | `NOT NULL DEFAULT now()` |

#### `categories`
| Column | Type | Constraints / Notes |
| --- | --- | --- |
| `id` | `uuid` | PK, `DEFAULT gen_random_uuid()` |
| `name` | `text` | `NOT NULL UNIQUE` |
| `is_active` | `boolean` | `NOT NULL DEFAULT true` |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` |
| `updated_at` | `timestamptz` | `NOT NULL DEFAULT now()` |

#### `expenses`
| Column | Type | Constraints / Notes |
| --- | --- | --- |
| `id` | `uuid` | PK, `DEFAULT gen_random_uuid()` |
| `user_id` | `uuid` | `NOT NULL REFERENCES users(id) ON DELETE RESTRICT` |
| `manager_id` | `uuid` | `NOT NULL REFERENCES users(id) ON DELETE RESTRICT` (snapshot of user's assigned approver at submission) |
| `category_id` | `uuid` | `NOT NULL REFERENCES categories(id) ON DELETE RESTRICT` |
| `expense_date` | `date` | `NOT NULL` |
| `amount` | `numeric(12,2)` | `NOT NULL CHECK (amount > 0)` |
| `remarks` | `text` | `NOT NULL` |
| `receipt_path` | `text` | `NULL` (object key inside private `receipts` Supabase Storage bucket) |
| `status` | `expense_status` | `NOT NULL DEFAULT 'pending'` |
| `reviewed_by` | `uuid` | `NULL REFERENCES users(id) ON DELETE SET NULL` |
| `reviewed_at` | `timestamptz` | `NULL` |
| `review_remarks` | `text` | `NULL` |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` |
| `updated_at` | `timestamptz` | `NOT NULL DEFAULT now()` |

#### `expense_audit_log`
| Column | Type | Constraints / Notes |
| --- | --- | --- |
| `id` | `uuid` | PK, `DEFAULT gen_random_uuid()` |
| `expense_id` | `uuid` | `NOT NULL REFERENCES expenses(id) ON DELETE CASCADE` |
| `actor_id` | `uuid` | `NOT NULL REFERENCES users(id) ON DELETE RESTRICT` |
| `action` | `text` | `NOT NULL` (e.g. `'created'`, `'updated'`, `'cancelled'`, `'approved'`, `'rejected'`) |
| `from_status` | `expense_status` | `NULL` |
| `to_status` | `expense_status` | `NULL` |
| `note` | `text` | `NULL` |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` |

### Indexes
- `idx_expenses_user_id` on `expenses(user_id)`
- `idx_expenses_manager_status` on `expenses(manager_id, status)`
- `idx_expenses_created_at` on `expenses(created_at)`
- `idx_expenses_status` on `expenses(status)`
- Supporting indexes: `idx_users_manager_id` on `users(manager_id)`, `idx_audit_expense_id` on `expense_audit_log(expense_id, created_at)`

### Storage
- **Bucket Name**: `receipts` (private bucket; never public).
- Express generates short-lived signed URLs after verifying authorization.

---

## 4. API Contract (Implemented in Subsequent Phases)

Base prefix: `/api`
Auth header for protected endpoints: `Authorization: Bearer <jwt>`

### System / Health (Implemented in Phase 1)
- `GET /api/health`
  - Public endpoint. Pings Supabase Postgres and returns:
  - `200 OK`: `{ "status": "ok", "db": "connected", "timestamp": "<ISO8601>" }`
  - `503 Service Unavailable`: `{ "error": { "code": "DB_UNAVAILABLE", "message": "..." } }`

### Auth
- `POST /api/auth/login`
  - Body: `{ email, password }`
  - Rejects inactive users (`403 ACCOUNT_INACTIVE`).
  - Returns: `{ token, expiresIn: "8h", user: { id, name, email, role, manager_id, is_active } }`
- `GET /api/auth/me`
  - Protected (any active role). Returns current user profile (plus assigned manager summary if applicable).
- `POST /api/auth/change-password`
  - Protected (any active role). Body: `{ currentPassword, newPassword }`.

### Admin (`/api/admin/*` — `role === 'admin'` only)
- `GET /api/admin/users`
  - Query: `role?`, `is_active?`, `search?`, `page?`, `limit?`
  - Returns paginated list of users (without `password_hash`).
- `POST /api/admin/users`
  - Body: `{ name, email, password, role, manager_id? }`
  - Enforces: if `role === 'user'`, `manager_id` is required and must reference an active `manager`.
- `PATCH /api/admin/users/:id`
  - Body: `{ name?, email?, role?, manager_id?, is_active?, password? }`
  - Supports edit profile, change assigned manager, activate/deactivate, and admin password reset.
- `GET /api/admin/insights`
  - Uses consistent timezone **`Asia/Kolkata`** for "today" and 7-day trend boundaries (SQL aggregation RPC defined in [`server/db/insights.sql`](server/db/insights.sql) with fallback query aggregation).
  - Returns KPI metrics & chart datasets:
    - `timezone` (`"Asia/Kolkata"`), `todayDate`
    - `requestsToday`, `amountToday`
    - `totalAmount` (all non-cancelled), `totalApprovedAmount`
    - `pendingCount`, `pendingAmount`
    - `statusBreakdown`, `spendByCategory`, `last7DaysTrend` (`[{ date, count, amount }]`), `topSpenders` (top 5), `usersByRole`
- `GET /api/admin/expenses`
  - Query: `status?`, `user_id?`, `manager_id?`, `category_id?`, `from_date?`, `to_date?`, `search?`, `page?`, `limit?`
  - Returns all matching expenses with user, manager, and category details (read-only for admin).
- `GET /api/admin/expenses/export`
  - Same filter params as `GET /api/admin/expenses`.
  - Returns `text/csv` attachment (`Content-Disposition: attachment; filename="expenses-export.csv"`).
- `GET /api/admin/categories`
  - Lists all categories (active & inactive).
- `POST /api/admin/categories`
  - Body: `{ name }`
- `PATCH /api/admin/categories/:id`
  - Body: `{ name?, is_active? }`

### User (`/api/expenses/*`, `/api/categories` — `role === 'user'` for mutations)
- `GET /api/categories`
  - Protected (any active role). Returns active categories for dropdowns.
- `POST /api/expenses` (`role === 'user'`)
  - `multipart/form-data`: `expense_date` (YYYY-MM-DD), `amount` (> 0), `category_id`, `remarks`, optional `receipt` file.
  - Snapshots `expenses.manager_id = req.user.manager_id` at submission and writes `'created'` audit log entry.
- `GET /api/expenses` (`role === 'user'`)
  - Query: `status?`, `category_id?`, `from_date?`, `to_date?`, `search?`, `page?`, `limit?`
  - Returns only expenses where `user_id === req.user.id`.
- `GET /api/expenses/:id`
  - Returns single expense detail (ownership/assigned-manager/admin rules apply).
- `PATCH /api/expenses/:id` (`role === 'user'`, owner only)
  - Allowed **only** while `status === 'pending'`. Updates `expense_date`, `amount`, `category_id`, `remarks`, and optional `receipt`. Logs `'updated'` audit entry.
- `POST /api/expenses/:id/cancel` (`role === 'user'`, owner only)
  - Allowed **only** while `status === 'pending'`. Transitions status to `'cancelled'` and logs `'cancelled'` audit entry.

### Manager (`/api/manager/*` — `role === 'manager'` only)
- `GET /api/manager/expenses`
  - Query: `status?`, `from_date?`, `to_date?`, `category_id?`, `search?`, `page?`, `limit?`
  - Returns only expenses where `manager_id === req.user.id`.
- `POST /api/manager/expenses/:id/approve`
  - Assigned manager only (`expense.manager_id === req.user.id`, and `expense.user_id !== req.user.id`).
  - Allowed **only** while `status === 'pending'`.
  - Body: `{ remarks? }` (optional). Sets `status = 'approved'`, `reviewed_by`, `reviewed_at`, `review_remarks`, logs `'approved'` audit entry.
- `POST /api/manager/expenses/:id/reject`
  - Assigned manager only (`expense.manager_id === req.user.id`, and `expense.user_id !== req.user.id`).
  - Allowed **only** while `status === 'pending'`.
  - Body: `{ remarks }` (**REQUIRED**, non-empty). Sets `status = 'rejected'`, `reviewed_by`, `reviewed_at`, `review_remarks`, logs `'rejected'` audit entry.
- `GET /api/manager/stats`
  - Returns summary counts and totals for expenses assigned to the logged-in manager (pending, approved, rejected, total amounts).

### Shared Resource Endpoints
- `GET /api/expenses/:id/receipt`
  - Protected. Allowed only if:
    - `req.user.role === 'admin'`, OR
    - `expense.user_id === req.user.id`, OR
    - `expense.manager_id === req.user.id`.
  - Returns a short-lived signed URL `{ signedUrl, expiresIn }` from Supabase Storage bucket `receipts`.
- `GET /api/expenses/:id/history`
  - Protected with the same visibility rule (owner, assigned manager, or admin).
  - Returns chronological `expense_audit_log` entries with actor name/role.

---

## 5. Role Permission Matrix & Rules

| Capability / Resource | Admin | Manager | User |
| --- | :---: | :---: | :---: |
| Login / View own profile (`/api/auth/me`) | Yes (if active) | Yes (if active) | Yes (if active) |
| Change own password | Yes | Yes | Yes |
| Manage users (create, edit, assign manager, activate/deactivate, reset password) | Yes | No | No |
| Manage categories (create, rename, toggle active) | Yes | No | No |
| View admin insights & charts | Yes | No | No |
| Export expenses CSV | Yes | No | No |
| Create expense request | No | No (out of scope) | Yes |
| Edit / Cancel own `pending` expense | No | No | Yes (own only) |
| View expenses | All (read-only) | Assigned (`manager_id = self`) | Own (`user_id = self`) |
| Approve / Reject `pending` expense | No (read-only) | Assigned only (never own) | No |
| View receipt signed URL & audit history | All | Assigned only | Own only |

### Mandatory Security & Business Invariants
1. **Strict Scope Isolation**:
   - A `user` sees **only** their own expenses (`user_id = req.user.id`).
   - A `manager` sees **only** expenses assigned to them (`manager_id = req.user.id`).
   - An `admin` sees all expenses, **read-only** on approvals (cannot approve/reject).
2. **Self-Approval Prevention**:
   - A manager can **never** approve or reject their own expense. Managers submitting expenses is out of scope.
3. **State Machine Finality**:
   - Only `pending` expenses can be edited, cancelled, approved, or rejected.
   - `approved`, `rejected`, and `cancelled` are terminal states. Attempting to mutate a non-pending expense returns `409 Conflict` (`INVALID_STATUS_TRANSITION`).
4. **Immediate Deactivation Enforcement**:
   - Deactivated users (`is_active = false`) cannot log in (`403 ACCOUNT_INACTIVE`).
   - Every authenticated request MUST re-fetch/verify `users.is_active` from PostgreSQL (do not trust JWT claims alone); tokens belonging to deactivated users must be rejected with `401` / `403`.
