require('dotenv').config();
const bcrypt = require('bcryptjs');
const { createClient } = require('@supabase/supabase-js');

const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in environment.');
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const SALT_ROUNDS = 10;

function daysAgoDate(daysAgo) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - daysAgo);
  return d.toISOString().slice(0, 10);
}

function daysAgoTimestamp(daysAgo, hoursOffset = 10) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - daysAgo);
  d.setUTCHours(hoursOffset, 15, 0, 0);
  return d.toISOString();
}

function deterministicUuid(prefix, index) {
  const padded = String(index).padStart(12, '0');
  return `${prefix}-0000-4000-8000-${padded}`;
}

async function upsertUser({ name, email, password, role, manager_id = null }) {
  const normalizedEmail = email.toLowerCase();
  const password_hash = await bcrypt.hash(password, SALT_ROUNDS);

  const { data, error } = await supabase
    .from('users')
    .upsert(
      {
        name,
        email: normalizedEmail,
        password_hash,
        role,
        manager_id,
        is_active: true,
      },
      { onConflict: 'email' }
    )
    .select('id, name, email, role, manager_id')
    .single();

  if (error) {
    throw new Error(`Failed to upsert user ${normalizedEmail}: ${error.message}`);
  }
  return data;
}

async function seed() {
  console.log('Starting idempotent database seed...');

  // 1. Admin
  const admin = await upsertUser({
    name: 'System Admin',
    email: 'admin@demo.com',
    password: 'Admin@123',
    role: 'admin',
  });
  console.log(`Seeded admin: ${admin.email}`);

  // 2. Managers
  const manager1 = await upsertUser({
    name: 'Priya Nair',
    email: 'manager1@demo.com',
    password: 'Manager@123',
    role: 'manager',
  });
  const manager2 = await upsertUser({
    name: 'Marcus Vance',
    email: 'manager2@demo.com',
    password: 'Manager@123',
    role: 'manager',
  });
  console.log(`Seeded managers: ${manager1.email}, ${manager2.email}`);

  // 3. Users assigned across the 2 managers
  const userConfigs = [
    { name: 'Alice Johnson', email: 'alice@demo.com', manager_id: manager1.id },
    { name: 'Bob Martinez', email: 'bob@demo.com', manager_id: manager1.id },
    { name: 'Charlie Kim', email: 'charlie@demo.com', manager_id: manager1.id },
    { name: 'Diana Patel', email: 'diana@demo.com', manager_id: manager2.id },
    { name: 'Evan Brooks', email: 'evan@demo.com', manager_id: manager2.id },
  ];

  const users = [];
  for (const u of userConfigs) {
    const created = await upsertUser({
      name: u.name,
      email: u.email,
      password: 'User@123',
      role: 'user',
      manager_id: u.manager_id,
    });
    users.push(created);
  }
  console.log(`Seeded ${users.length} users.`);

  // 4. Categories
  const categoryNames = [
    'Travel',
    'Food',
    'Accommodation',
    'Office Supplies',
    'Software',
    'Other',
  ];

  const { data: categories, error: catError } = await supabase
    .from('categories')
    .upsert(
      categoryNames.map((name) => ({ name, is_active: true })),
      { onConflict: 'name' }
    )
    .select('id, name');

  if (catError) {
    throw new Error(`Failed to upsert categories: ${catError.message}`);
  }

  const categoryByName = Object.fromEntries(categories.map((c) => [c.name, c.id]));
  console.log(`Seeded ${categories.length} categories.`);

  // 5. ~25 Realistic Expenses across statuses and last 30 days (including today)
  const expenseTemplates = [
    // Today's expenses (ensures "today" insights are non-zero)
    { userIdx: 0, cat: 'Travel', daysAgo: 0, amount: 48.50, status: 'pending', remarks: 'Airport cab for client kickoff meeting' },
    { userIdx: 1, cat: 'Food', daysAgo: 0, amount: 32.75, status: 'pending', remarks: 'Working lunch with onboarding partner' },
    { userIdx: 3, cat: 'Software', daysAgo: 0, amount: 99.00, status: 'approved', remarks: 'Monthly Figma Pro team seat renewal', reviewRemarks: 'Approved for Q4 design sprint' },
    { userIdx: 4, cat: 'Office Supplies', daysAgo: 0, amount: 24.90, status: 'pending', remarks: 'Whiteboard markers and sticky notes' },

    // Recent & last 30 days
    { userIdx: 0, cat: 'Accommodation', daysAgo: 1, amount: 215.00, status: 'approved', remarks: '1-night hotel stay in Austin for site visit', reviewRemarks: 'Within per-diem limit' },
    { userIdx: 2, cat: 'Food', daysAgo: 2, amount: 18.40, status: 'pending', remarks: 'Team coffee during release deployment' },
    { userIdx: 3, cat: 'Travel', daysAgo: 3, amount: 342.80, status: 'approved', remarks: 'Round-trip train ticket to regional summit', reviewRemarks: 'Confirmed against travel itinerary' },
    { userIdx: 4, cat: 'Food', daysAgo: 4, amount: 64.20, status: 'rejected', remarks: 'Late dinner order', reviewRemarks: 'Missing itemized receipt and client attendee note' },
    { userIdx: 1, cat: 'Software', daysAgo: 5, amount: 49.00, status: 'approved', remarks: 'Postman team workspace add-on', reviewRemarks: 'Approved' },
    { userIdx: 2, cat: 'Office Supplies', daysAgo: 6, amount: 87.65, status: 'pending', remarks: 'Ergonomic wrist rest and USB-C hub' },
    { userIdx: 0, cat: 'Food', daysAgo: 7, amount: 41.00, status: 'cancelled', remarks: 'Duplicate lunch claim submitted by mistake' },
    { userIdx: 3, cat: 'Accommodation', daysAgo: 9, amount: 389.00, status: 'approved', remarks: '2-night stay for customer workshop', reviewRemarks: 'Approved as budgeted' },
    { userIdx: 4, cat: 'Travel', daysAgo: 10, amount: 76.30, status: 'pending', remarks: 'Uber rides between vendor offices' },
    { userIdx: 1, cat: 'Other', daysAgo: 12, amount: 55.00, status: 'approved', remarks: 'Courier shipping for hardware demo kit', reviewRemarks: 'Approved' },
    { userIdx: 2, cat: 'Travel', daysAgo: 13, amount: 420.00, status: 'rejected', remarks: 'Business class flight upgrade', reviewRemarks: 'Policy only covers economy fares for domestic routes' },
    { userIdx: 0, cat: 'Software', daysAgo: 15, amount: 129.99, status: 'approved', remarks: 'Annual JetBrains license renewal', reviewRemarks: 'Approved for engineering tooling' },
    { userIdx: 3, cat: 'Food', daysAgo: 16, amount: 28.50, status: 'pending', remarks: 'Breakfast during early vendor call' },
    { userIdx: 4, cat: 'Accommodation', daysAgo: 18, amount: 175.00, status: 'approved', remarks: 'Hotel stay for partner training', reviewRemarks: 'Looks good' },
    { userIdx: 1, cat: 'Food', daysAgo: 19, amount: 53.10, status: 'approved', remarks: 'Client lunch downtown', reviewRemarks: 'Approved' },
    { userIdx: 2, cat: 'Other', daysAgo: 21, amount: 39.95, status: 'cancelled', remarks: 'Event parking pass (event rescheduled)' },
    { userIdx: 0, cat: 'Office Supplies', daysAgo: 22, amount: 112.40, status: 'approved', remarks: 'Printer toner and A4 paper reams', reviewRemarks: 'Approved' },
    { userIdx: 3, cat: 'Other', daysAgo: 24, amount: 95.00, status: 'rejected', remarks: 'Co-working day pass without prior approval', reviewRemarks: 'Please get pre-approval for external workspace passes' },
    { userIdx: 4, cat: 'Software', daysAgo: 26, amount: 29.00, status: 'approved', remarks: 'Cloud storage overage for media assets', reviewRemarks: 'Approved' },
    { userIdx: 1, cat: 'Travel', daysAgo: 28, amount: 61.25, status: 'approved', remarks: 'Fuel reimbursement for client field visit', reviewRemarks: 'Mileage verified' },
    { userIdx: 2, cat: 'Food', daysAgo: 29, amount: 44.80, status: 'pending', remarks: 'Lunch during Q3 planning offsite' },
  ];

  const expensesToUpsert = [];
  const auditLogsToUpsert = [];

  expenseTemplates.forEach((item, idx) => {
    const seq = idx + 1;
    const expenseId = deterministicUuid('11111111', seq);
    const owner = users[item.userIdx];
    const createdAt = daysAgoTimestamp(item.daysAgo, 9 + (idx % 6));
    const isReviewed = item.status === 'approved' || item.status === 'rejected';
    const reviewedAt = isReviewed ? daysAgoTimestamp(Math.max(0, item.daysAgo - 1), 16) : null;

    expensesToUpsert.push({
      id: expenseId,
      user_id: owner.id,
      manager_id: owner.manager_id,
      category_id: categoryByName[item.cat],
      expense_date: daysAgoDate(item.daysAgo),
      amount: item.amount.toFixed(2),
      remarks: item.remarks,
      receipt_path: null,
      status: item.status,
      reviewed_by: isReviewed ? owner.manager_id : null,
      reviewed_at: reviewedAt,
      review_remarks: isReviewed ? item.reviewRemarks : null,
      created_at: createdAt,
      updated_at: reviewedAt || createdAt,
    });

    // Initial 'created' audit log
    auditLogsToUpsert.push({
      id: deterministicUuid('22222222', seq * 2 - 1),
      expense_id: expenseId,
      actor_id: owner.id,
      action: 'created',
      from_status: null,
      to_status: 'pending',
      note: 'Expense request submitted',
      created_at: createdAt,
    });

    // Terminal state audit log if not pending
    if (item.status !== 'pending') {
      const actorId = item.status === 'cancelled' ? owner.id : owner.manager_id;
      auditLogsToUpsert.push({
        id: deterministicUuid('22222222', seq * 2),
        expense_id: expenseId,
        actor_id: actorId,
        action: item.status,
        from_status: 'pending',
        to_status: item.status,
        note: item.reviewRemarks || 'Cancelled by requester',
        created_at: reviewedAt || daysAgoTimestamp(Math.max(0, item.daysAgo - 1), 14),
      });
    }
  });

  const { error: expError } = await supabase
    .from('expenses')
    .upsert(expensesToUpsert, { onConflict: 'id', ignoreDuplicates: true });

  if (expError) {
    throw new Error(`Failed to seed expenses: ${expError.message}`);
  }

  const { error: auditError } = await supabase
    .from('expense_audit_log')
    .upsert(auditLogsToUpsert, { onConflict: 'id', ignoreDuplicates: true });

  if (auditError) {
    throw new Error(`Failed to seed expense_audit_log: ${auditError.message}`);
  }

  console.log(`Seeded ${expensesToUpsert.length} expenses and ${auditLogsToUpsert.length} audit log entries (idempotent).`);
  console.log('Database seed complete.');
}

seed().catch((err) => {
  console.error('Seed failed:', err);
  process.exitCode = 1;
});
