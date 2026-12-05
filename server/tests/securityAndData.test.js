const fs = require('fs');
const path = require('path');
const jwt = require('jsonwebtoken');
const request = require('supertest');
const app = require('../src/app');
const env = require('../src/config/env');
const { getSupabase } = require('../src/config/supabase');
const { RECEIPT_BUCKET } = require('../src/utils/constants');
const { formatDateInTimeZone, shiftDateString } = require('../src/utils/date');

const TINY_PNG_BUFFER = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO7Z0XQAAAAASUVORK5CYII=',
  'base64'
);

describe('Phase 4 Security Matrix & Data Correctness', () => {
  let adminToken;
  let manager1Token;
  let manager2Token;
  let aliceToken;
  let bobToken;
  let aliceId;
  let manager1Id;
  let activeCategoryId;

  const createdExpenseIds = [];
  const uploadedReceiptPaths = [];
  const todayIst = formatDateInTimeZone(new Date(), 'Asia/Kolkata');

  beforeAll(async () => {
    const [adminRes, mgr1Res, mgr2Res, aliceRes, bobRes] = await Promise.all([
      request(app)
        .post('/api/auth/login')
        .send({ email: 'admin@demo.com', password: 'Admin@123' }),
      request(app)
        .post('/api/auth/login')
        .send({ email: 'manager1@demo.com', password: 'Manager@123' }),
      request(app)
        .post('/api/auth/login')
        .send({ email: 'manager2@demo.com', password: 'Manager@123' }),
      request(app)
        .post('/api/auth/login')
        .send({ email: 'alice@demo.com', password: 'User@123' }),
      request(app)
        .post('/api/auth/login')
        .send({ email: 'bob@demo.com', password: 'User@123' }),
    ]);

    adminToken = adminRes.body.token;
    manager1Token = mgr1Res.body.token;
    manager1Id = mgr1Res.body.user.id;
    manager2Token = mgr2Res.body.token;
    aliceToken = aliceRes.body.token;
    aliceId = aliceRes.body.user.id;
    bobToken = bobRes.body.token;

    const catRes = await request(app)
      .get('/api/categories')
      .set('Authorization', `Bearer ${aliceToken}`);
    activeCategoryId = catRes.body.data[0].id;
  });

  afterAll(async () => {
    const supabase = getSupabase();
    if (createdExpenseIds.length > 0) {
      await supabase.from('expenses').delete().in('id', createdExpenseIds);
    }
    if (uploadedReceiptPaths.length > 0) {
      await supabase.storage.from(RECEIPT_BUCKET).remove(uploadedReceiptPaths);
    }
  });

  it('rejects missing (401), tampered (401), expired (401), and wrong-role (403) tokens', async () => {
    const noToken = await request(app).get('/api/admin/users');
    expect(noToken.status).toBe(401);

    const tampered = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${aliceToken}tampered`);
    expect(tampered.status).toBe(401);

    const expiredToken = jwt.sign(
      { sub: aliceId, role: 'user' },
      env.jwtSecret,
      { expiresIn: '-10s' }
    );
    const expired = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${expiredToken}`);
    expect(expired.status).toBe(401);

    const userOnAdmin = await request(app)
      .get('/api/admin/expenses')
      .set('Authorization', `Bearer ${aliceToken}`);
    expect(userOnAdmin.status).toBe(403);
  });

  it('blocks User B from reading, editing, cancelling, or fetching receipt URL of User A expense', async () => {
    const createRes = await request(app)
      .post('/api/expenses')
      .set('Authorization', `Bearer ${aliceToken}`)
      .field('expense_date', todayIst)
      .field('amount', '55.00')
      .field('category_id', activeCategoryId)
      .field('remarks', 'Alice private receipt expense')
      .attach('receipt', TINY_PNG_BUFFER, {
        filename: 'receipt.png',
        contentType: 'image/png',
      });
    expect(createRes.status).toBe(201);
    const expId = createRes.body.expense.id;
    createdExpenseIds.push(expId);
    uploadedReceiptPaths.push(createRes.body.expense.receipt_path);

    const [bobGet, bobPatch, bobCancel, bobReceipt] = await Promise.all([
      request(app)
        .get(`/api/expenses/${expId}`)
        .set('Authorization', `Bearer ${bobToken}`),
      request(app)
        .patch(`/api/expenses/${expId}`)
        .set('Authorization', `Bearer ${bobToken}`)
        .send({ remarks: 'Tamper attempt' }),
      request(app)
        .post(`/api/expenses/${expId}/cancel`)
        .set('Authorization', `Bearer ${bobToken}`)
        .send({}),
      request(app)
        .get(`/api/expenses/${expId}/receipt`)
        .set('Authorization', `Bearer ${bobToken}`),
    ]);

    expect(bobGet.status).toBe(403);
    expect(bobPatch.status).toBe(403);
    expect(bobCancel.status).toBe(403);
    expect(bobReceipt.status).toBe(403);
  });

  it('blocks manager from deciding unassigned expense, rejects whitespace remarks (400), and blocks approve-after-reject (409)', async () => {
    const createRes = await request(app)
      .post('/api/expenses')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({
        expense_date: todayIst,
        amount: 88,
        category_id: activeCategoryId,
        remarks: 'Decision state checks',
      });
    const expId = createRes.body.expense.id;
    createdExpenseIds.push(expId);

    const wrongMgr = await request(app)
      .post(`/api/manager/expenses/${expId}/reject`)
      .set('Authorization', `Bearer ${manager2Token}`)
      .send({ remarks: 'Wrong manager attempt' });
    expect(wrongMgr.status).toBe(403);

    const emptyReject = await request(app)
      .post(`/api/manager/expenses/${expId}/reject`)
      .set('Authorization', `Bearer ${manager1Token}`)
      .send({ remarks: '' });
    expect(emptyReject.status).toBe(400);

    const whitespaceReject = await request(app)
      .post(`/api/manager/expenses/${expId}/reject`)
      .set('Authorization', `Bearer ${manager1Token}`)
      .send({ remarks: '     ' });
    expect(whitespaceReject.status).toBe(400);

    const validReject = await request(app)
      .post(`/api/manager/expenses/${expId}/reject`)
      .set('Authorization', `Bearer ${manager1Token}`)
      .send({ remarks: 'Not eligible under policy' });
    expect(validReject.status).toBe(200);

    const approveAfterReject = await request(app)
      .post(`/api/manager/expenses/${expId}/approve`)
      .set('Authorization', `Bearer ${manager1Token}`)
      .send({});
    expect(approveAfterReject.status).toBe(409);
  });

  it('rejects all invalid amount and date inputs with 400', async () => {
    const invalidAmounts = [0, -15, 'abc', 1e9, '12.345'];
    for (const amount of invalidAmounts) {
      const res = await request(app)
        .post('/api/expenses')
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({
          expense_date: todayIst,
          amount,
          category_id: activeCategoryId,
          remarks: 'Testing invalid amount',
        });
      expect(res.status).toBe(400);
    }

    const invalidDates = [
      shiftDateString(todayIst, 1),
      'not-a-date',
      '2026-02-30',
      shiftDateString(todayIst, -120),
    ];
    for (const expense_date of invalidDates) {
      const res = await request(app)
        .post('/api/expenses')
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({
          expense_date,
          amount: 25,
          category_id: activeCategoryId,
          remarks: 'Testing invalid date',
        });
      expect(res.status).toBe(400);
    }
  });

  it('rejects 10MB file, .exe disguised as .jpg, and disallowed mime types', async () => {
    const tenMbBuffer = Buffer.alloc(10 * 1024 * 1024, 0x41);
    const tooLarge = await request(app)
      .post('/api/expenses')
      .set('Authorization', `Bearer ${aliceToken}`)
      .field('expense_date', todayIst)
      .field('amount', '50')
      .field('category_id', activeCategoryId)
      .field('remarks', 'Oversized receipt test')
      .attach('receipt', tenMbBuffer, {
        filename: 'huge.jpg',
        contentType: 'image/jpeg',
      });
    expect(tooLarge.status).toBe(400);
    expect(tooLarge.body.error.code).toBe('FILE_TOO_LARGE');

    // Windows PE executable header ("MZ...") disguised as .jpg with image/jpeg Content-Type
    const fakeExeAsJpg = Buffer.from('MZ\x90\x00\x03\x00\x00\x00FakeExecutablePayload', 'binary');
    const exeRes = await request(app)
      .post('/api/expenses')
      .set('Authorization', `Bearer ${aliceToken}`)
      .field('expense_date', todayIst)
      .field('amount', '50')
      .field('category_id', activeCategoryId)
      .field('remarks', 'Spoofed exe receipt test')
      .attach('receipt', fakeExeAsJpg, {
        filename: 'malware.jpg',
        contentType: 'image/jpeg',
      });
    expect(exeRes.status).toBe(400);
    expect(exeRes.body.error.code).toBe('INVALID_FILE_TYPE');

    const txtRes = await request(app)
      .post('/api/expenses')
      .set('Authorization', `Bearer ${aliceToken}`)
      .field('expense_date', todayIst)
      .field('amount', '50')
      .field('category_id', activeCategoryId)
      .field('remarks', 'Text mime receipt test')
      .attach('receipt', Buffer.from('hello world'), {
        filename: 'notes.txt',
        contentType: 'text/plain',
      });
    expect(txtRes.status).toBe(400);
    expect(txtRes.body.error.code).toBe('INVALID_FILE_TYPE');
  });

  it('handles SQL/HTML injection strings safely in remarks and search queries', async () => {
    const payloadStr = `<script>alert(1)</script>' OR 1=1; DROP TABLE users;--`;
    const createRes = await request(app)
      .post('/api/expenses')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({
        expense_date: todayIst,
        amount: 33.33,
        category_id: activeCategoryId,
        remarks: payloadStr,
      });

    expect(createRes.status).toBe(201);
    createdExpenseIds.push(createRes.body.expense.id);
    expect(createRes.body.expense.remarks).toBe(payloadStr);

    const [searchExpenses, searchUsers] = await Promise.all([
      request(app)
        .get('/api/expenses')
        .query({ search: payloadStr })
        .set('Authorization', `Bearer ${aliceToken}`),
      request(app)
        .get('/api/admin/users')
        .query({ search: `' OR 1=1; --` })
        .set('Authorization', `Bearer ${adminToken}`),
    ]);

    expect(searchExpenses.status).toBe(200);
    expect(searchUsers.status).toBe(200);
  });

  it('never leaks password_hash in API responses and has no service role key in built client', async () => {
    const [meRes, usersRes, expRes, mgrRes, adminExpRes] = await Promise.all([
      request(app).get('/api/auth/me').set('Authorization', `Bearer ${aliceToken}`),
      request(app).get('/api/admin/users').set('Authorization', `Bearer ${adminToken}`),
      request(app).get('/api/expenses').set('Authorization', `Bearer ${aliceToken}`),
      request(app).get('/api/manager/expenses').set('Authorization', `Bearer ${manager1Token}`),
      request(app).get('/api/admin/expenses').set('Authorization', `Bearer ${adminToken}`),
    ]);

    for (const res of [meRes, usersRes, expRes, mgrRes, adminExpRes]) {
      expect(res.status).toBe(200);
      expect(JSON.stringify(res.body)).not.toContain('password_hash');
    }

    const distAssetsDir = path.resolve(__dirname, '../../client/dist/assets');
    if (fs.existsSync(distAssetsDir)) {
      const files = fs.readdirSync(distAssetsDir);
      for (const file of files) {
        const content = fs.readFileSync(path.join(distAssetsDir, file), 'utf8');
        if (env.supabaseServiceRoleKey) {
          expect(content).not.toContain(env.supabaseServiceRoleKey);
        }
        expect(content).not.toContain('SUPABASE_SERVICE_ROLE_KEY');
      }
    }
  });

  it('matches raw database aggregations for /api/admin/insights and enforces Asia/Kolkata today boundaries (23:30 vs 00:30 IST)', async () => {
    const supabase = getSupabase();
    const yesterdayIst = shiftDateString(todayIst, -1);

    // Insert 3 controlled boundary rows directly:
    // 1. Yesterday 23:30 IST -> must NOT be counted in today
    // 2. Today 00:30 IST (which is yesterday 19:00 UTC!) -> MUST be counted in today
    // 3. Today cancelled expense -> counted in requestsToday, EXCLUDED from amountToday & totalAmount
    const { data: boundaryRows, error: insertErr } = await supabase
      .from('expenses')
      .insert([
        {
          user_id: aliceId,
          manager_id: manager1Id,
          category_id: activeCategoryId,
          expense_date: yesterdayIst,
          amount: '100.00',
          remarks: 'IST boundary 23:30 yesterday',
          status: 'approved',
          created_at: new Date(`${yesterdayIst}T23:30:00+05:30`).toISOString(),
        },
        {
          user_id: aliceId,
          manager_id: manager1Id,
          category_id: activeCategoryId,
          expense_date: todayIst,
          amount: '250.00',
          remarks: 'IST boundary 00:30 today',
          status: 'pending',
          created_at: new Date(`${todayIst}T00:30:00+05:30`).toISOString(),
        },
        {
          user_id: aliceId,
          manager_id: manager1Id,
          category_id: activeCategoryId,
          expense_date: todayIst,
          amount: '999.00',
          remarks: 'IST boundary cancelled today',
          status: 'cancelled',
          created_at: new Date(`${todayIst}T01:00:00+05:30`).toISOString(),
        },
      ])
      .select('id');

    expect(insertErr).toBeNull();
    for (const r of boundaryRows) createdExpenseIds.push(r.id);

    const [insightsRes, { data: rawExpenses }] = await Promise.all([
      request(app)
        .get('/api/admin/insights')
        .set('Authorization', `Bearer ${adminToken}`),
      supabase.from('expenses').select('amount, status, category_id, created_at'),
    ]);

    expect(insightsRes.status).toBe(200);
    const ins = insightsRes.body;

    // Cross-check raw rows using Asia/Kolkata rules
    let expectedReqToday = 0;
    let expectedAmtToday = 0;
    let expectedTotal = 0;
    let expectedApproved = 0;
    let expectedPendingCount = 0;
    let expectedPendingAmount = 0;
    const expectedStatusCounts = { pending: 0, approved: 0, rejected: 0, cancelled: 0 };

    for (const row of rawExpenses) {
      const amt = Number(row.amount);
      const istDay = formatDateInTimeZone(new Date(row.created_at), 'Asia/Kolkata');
      expectedStatusCounts[row.status] += 1;

      if (istDay === todayIst) {
        expectedReqToday += 1;
        if (row.status !== 'cancelled') expectedAmtToday += amt;
      }
      if (row.status !== 'cancelled') expectedTotal += amt;
      if (row.status === 'approved') expectedApproved += amt;
      if (row.status === 'pending') {
        expectedPendingCount += 1;
        expectedPendingAmount += amt;
      }
    }

    expect(ins.requestsToday).toBe(expectedReqToday);
    expect(ins.amountToday).toBeCloseTo(expectedAmtToday, 2);
    expect(ins.totalAmount).toBeCloseTo(expectedTotal, 2);
    expect(ins.totalApprovedAmount).toBeCloseTo(expectedApproved, 2);
    expect(ins.pendingCount).toBe(expectedPendingCount);
    expect(ins.pendingAmount).toBeCloseTo(expectedPendingAmount, 2);
    expect(ins.statusBreakdown.pending.count).toBe(expectedStatusCounts.pending);
    expect(ins.statusBreakdown.approved.count).toBe(expectedStatusCounts.approved);
    expect(ins.statusBreakdown.rejected.count).toBe(expectedStatusCounts.rejected);
    expect(ins.statusBreakdown.cancelled.count).toBe(expectedStatusCounts.cancelled);
  });
});
