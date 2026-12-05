# Expense Management System

A role-based Expense Management System built with **React (Vite + Tailwind CSS)**, **Node.js / Express**, and **Supabase (PostgreSQL + Storage)**.

> See [PROJECT_SPEC.md](PROJECT_SPEC.md) for the full product requirements, DB schema, API contract, and permission rules, and [DEMO.md](DEMO.md) for the 5-minute walkthrough script.

---

## Project Structure

```text
.
├── client/                 # React + Vite + Tailwind frontend
├── server/                 # Node.js + Express backend + SQL schema & seed
├── PROJECT_SPEC.md         # Source-of-truth specification
├── README.md
└── .gitignore
```

---

## Prerequisites

- **Node.js** >= 20.x (tested on v24) & **npm** >= 10.x
- A **Supabase** project (free tier works) with:
  - Project URL (`SUPABASE_URL`)
  - Service Role Key (`SUPABASE_SERVICE_ROLE_KEY`)

---

## Environment Variables

### Server (`/server/.env`)
Copy `/server/.env.example` to `/server/.env` and fill in your values:

```env
PORT=5000
NODE_ENV=development
CLIENT_URL=http://localhost:5173
SUPABASE_URL=https://your-project-ref.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your-supabase-service-role-key
JWT_SECRET=replace-with-a-long-random-secret
JWT_EXPIRES_IN=8h
```

### Client (`/client/.env`)
Copy `/client/.env.example` to `/client/.env`:

```env
VITE_API_URL=http://localhost:5000/api
VITE_SHOW_DEMO=false
```

> Set `VITE_SHOW_DEMO=true` only in local/demo environments to display the quick-fill demo credentials box on `/login`.
> In development, Vite also proxies `/api` requests to `http://localhost:5000` (configured in `client/vite.config.js`).

---

## Database & Storage Setup (Supabase)

### 1. Run `schema.sql` (and optional `insights.sql`)
1. Open your Supabase Dashboard → **SQL Editor**.
2. Copy the contents of [`server/db/schema.sql`](server/db/schema.sql) and execute it.
3. Verify that the enums (`user_role`, `expense_status`), tables (`users`, `categories`, `expenses`, `expense_audit_log`), and indexes were created cleanly.
4. *(Optional)* Execute [`server/db/insights.sql`](server/db/insights.sql) to enable native Postgres RPC SQL aggregation for `/api/admin/insights` (the server falls back automatically if omitted).
5. Ensure `/server/.env` uses the Supabase **`service_role` / `sb_secret_`** key (never the `anon` / `sb_publishable_` key).

### 2. Create the Private Storage Bucket (`receipts`)
1. Open your Supabase Dashboard → **Storage** → **New bucket**.
2. Name the bucket **`receipts`**.
3. Keep **Public bucket** **OFF** (the bucket must be **private**).
4. Save the bucket. All receipt uploads and signed URLs will be handled securely through the Express backend using the Service Role key.

### 3. Run the Idempotent Seed Script
From `/server`:

```bash
npm run seed
```

This creates:
- 1 Admin (`admin@demo.com`)
- 2 Managers (`manager1@demo.com`, `manager2@demo.com`)
- 5 Users assigned across the two managers
- 6 Categories (`Travel`, `Food`, `Accommodation`, `Office Supplies`, `Software`, `Other`)
- ~25 realistic expenses across `pending`, `approved`, `rejected`, and `cancelled` statuses over the last 30 days (including expenses created today), plus initial `expense_audit_log` rows.

The seed script is idempotent — running `npm run seed` multiple times will not duplicate users, categories, or seeded expenses.

---

## Running Locally

### Install Dependencies

```bash
# Server
cd server
npm install

# Client
cd ../client
npm install
```

### Start Development Servers

In terminal 1 (`/server`):
```bash
npm run dev
```
Server starts on `http://localhost:5000`. Verify DB connectivity:
```bash
curl http://localhost:5000/api/health
```

In terminal 2 (`/client`):
```bash
npm run dev
```
Client starts on `http://localhost:5173`.

---

## Testing & Verification

```bash
# Server integration tests (Jest + Supertest against Supabase)
cd server
npm test

# Client production build
cd ../client
npm run build

# End-to-end tests (Playwright, requires server & client running)
cd ../e2e
npm install
npx playwright test
```

---

## Demo Credentials (Seeded)

| Role | Email | Password |
| --- | --- | --- |
| **Admin** | `admin@demo.com` | `Admin@123` |
| **Manager 1** | `manager1@demo.com` | `Manager@123` |
| **Manager 2** | `manager2@demo.com` | `Manager@123` |
| **User 1** | `alice@demo.com` | `User@123` |
| **User 2** | `bob@demo.com` | `User@123` |
| **User 3** | `charlie@demo.com` | `User@123` |
| **User 4** | `diana@demo.com` | `User@123` |
| **User 5** | `evan@demo.com` | `User@123` |
