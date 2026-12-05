const request = require('supertest');
const app = require('../src/app');
const { getSupabase } = require('../src/config/supabase');
const { RECEIPT_BUCKET } = require('../src/utils/constants');
const { formatDateInTimeZone, shiftDateString } = require('../src/utils/date');

// Minimal valid 1x1 PNG buffer for receipt upload integration test
const TINY_PNG_BUFFER = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO7Z0XQAAAAASUVORK5CYII=',
  'base64'
);

describe('Expenses, Manager Decisions, Insights & CSV Export', () => {
  let adminToken;
  let manager1Token; // manager of alice & bob
  let manager2Token; // manager of diana
  let aliceToken;
  let aliceId;
  let dianaToken;
  let activeCategoryId;

  const createdExpenseIds = [];
  const uploadedReceiptPaths = [];

  const todayIst = formatDateInTimeZone(new Date());

  beforeAll(async () => {
    const [adminRes, mgr1Res, mgr2Res, aliceRes, dianaRes] = await Promise.all([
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
        .send({ email: 'diana@demo.com', password: 'User@123' }),
    ]);

    adminToken = adminRes.body.token;
    manager1Token = mgr1Res.body.token;
    manager2Token = mgr2Res.body.token;
    aliceToken = aliceRes.body.token;
    aliceId = aliceRes.body.user.id;
    dianaToken = dianaRes.body.token;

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

  it('validates create expense rules (future date, >90 days, invalid amount, short remarks)', async () => {
    const futureDate = shiftDateString(todayIst, 2);
    const oldDate = shiftDateString(todayIst, -95);

    const futureRes = await request(app)
      .post('/api/expenses')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({
        expense_date: futureDate,
        amount: 50,
        category_id: activeCategoryId,
        remarks: 'Future taxi ride',
      });
    expect(futureRes.status).toBe(400);

    const oldRes = await request(app)
      .post('/api/expenses')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({
        expense_date: oldDate,
        amount: 50,
        category_id: activeCategoryId,
        remarks: 'Very old taxi ride',
      });
    expect(oldRes.status).toBe(400);

    const badAmount = await request(app)
      .post('/api/expenses')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({
        expense_date: todayIst,
        amount: '12.345',
        category_id: activeCategoryId,
        remarks: 'Three decimals invalid',
      });
    expect(badAmount.status).toBe(400);

    const shortRemarks = await request(app)
      .post('/api/expenses')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({
        expense_date: todayIst,
        amount: 25,
        category_id: activeCategoryId,
        remarks: 'ab',
      });
    expect(shortRemarks.status).toBe(400);
  });

  it('creates expense with receipt upload, enforces ownership, and serves signed URL + audit history', async () => {
    const createRes = await request(app)
      .post('/api/expenses')
      .set('Authorization', `Bearer ${aliceToken}`)
      .field('expense_date', todayIst)
      .field('amount', '145.75')
      .field('category_id', activeCategoryId)
      .field('remarks', 'Integration test expense with receipt')
      .attach('receipt', TINY_PNG_BUFFER, {
        filename: 'receipt.png',
        contentType: 'image/png',
      });

    expect(createRes.status).toBe(201);
    const expense = createRes.body.expense;
    createdExpenseIds.push(expense.id);
    expect(expense.user_id).toBe(aliceId);
    expect(expense.status).toBe('pending');
    expect(expense.receipt_path).toMatch(new RegExp(`^${aliceId}/.+\\.png$`));
    uploadedReceiptPaths.push(expense.receipt_path);

    // Ownership isolation: Diana (different user) cannot read Alice's expense -> 403
    const dianaRead = await request(app)
      .get(`/api/expenses/${expense.id}`)
      .set('Authorization', `Bearer ${dianaToken}`);
    expect(dianaRead.status).toBe(403);

    // Manager 2 (not Alice's manager) cannot read Alice's expense -> 403
    const mgr2Read = await request(app)
      .get(`/api/expenses/${expense.id}`)
      .set('Authorization', `Bearer ${manager2Token}`);
    expect(mgr2Read.status).toBe(403);

    // Owner, assigned manager (manager1), and admin CAN read signed receipt URL
    for (const tok of [aliceToken, manager1Token, adminToken]) {
      const receiptRes = await request(app)
        .get(`/api/expenses/${expense.id}/receipt`)
        .set('Authorization', `Bearer ${tok}`);
      expect(receiptRes.status).toBe(200);
      expect(typeof receiptRes.body.signedUrl).toBe('string');
      expect(receiptRes.body.expiresIn).toBe(60);
    }

    // Diana cannot read signed receipt URL -> 403
    const dianaReceipt = await request(app)
      .get(`/api/expenses/${expense.id}/receipt`)
      .set('Authorization', `Bearer ${dianaToken}`);
    expect(dianaReceipt.status).toBe(403);

    // Audit history contains "submitted"
    const historyRes = await request(app)
      .get(`/api/expenses/${expense.id}/history`)
      .set('Authorization', `Bearer ${aliceToken}`);
    expect(historyRes.status).toBe(200);
    expect(historyRes.body.data.length).toBe(1);
    expect(historyRes.body.data[0].action).toBe('submitted');
    expect(historyRes.body.data[0].actor.id).toBe(aliceId);
  });

  it('enforces manager assignment, reject remarks requirement, atomic double-approve 409, and blocks editing after approval', async () => {
    const createRes = await request(app)
      .post('/api/expenses')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({
        expense_date: todayIst,
        amount: 210.5,
        category_id: activeCategoryId,
        remarks: 'Client dinner for workflow test',
      });

    expect(createRes.status).toBe(201);
    const expenseId = createRes.body.expense.id;
    createdExpenseIds.push(expenseId);

    // Edit while pending succeeds and logs "edited"
    const patchPending = await request(app)
      .patch(`/api/expenses/${expenseId}`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ amount: 220, remarks: 'Updated client dinner total' });
    expect(patchPending.status).toBe(200);
    expect(Number(patchPending.body.expense.amount)).toBe(220);

    // Manager 2 (not assigned) cannot approve -> 403
    const wrongMgrApprove = await request(app)
      .post(`/api/manager/expenses/${expenseId}/approve`)
      .set('Authorization', `Bearer ${manager2Token}`)
      .send({ remarks: 'Trying wrong manager' });
    expect(wrongMgrApprove.status).toBe(403);

    // Reject without remarks -> 400
    const rejectNoRemarks = await request(app)
      .post(`/api/manager/expenses/${expenseId}/reject`)
      .set('Authorization', `Bearer ${manager1Token}`)
      .send({});
    expect(rejectNoRemarks.status).toBe(400);

    // Concurrent double-approve: one succeeds (200) and the other gets 409
    const [resA, resB] = await Promise.all([
      request(app)
        .post(`/api/manager/expenses/${expenseId}/approve`)
        .set('Authorization', `Bearer ${manager1Token}`)
        .send({ remarks: 'Approved' }),
      request(app)
        .post(`/api/manager/expenses/${expenseId}/approve`)
        .set('Authorization', `Bearer ${manager1Token}`)
        .send({ remarks: 'Concurrent approve' }),
    ]);

    const statuses = [resA.status, resB.status].sort();
    expect(statuses).toEqual([200, 409]);

    // Sequential double-approve also returns 409
    const secondApprove = await request(app)
      .post(`/api/manager/expenses/${expenseId}/approve`)
      .set('Authorization', `Bearer ${manager1Token}`)
      .send({});
    expect(secondApprove.status).toBe(409);
    expect(secondApprove.body.error.code).toBe('INVALID_STATUS_TRANSITION');

    // Edit after approval is blocked -> 409
    const editAfterApprove = await request(app)
      .patch(`/api/expenses/${expenseId}`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ remarks: 'Should fail after approval' });
    expect(editAfterApprove.status).toBe(409);
    expect(editAfterApprove.body.error.code).toBe('INVALID_STATUS_TRANSITION');
  });

  it('supports user cancel while pending and manager reject with remarks', async () => {
    const exp1Res = await request(app)
      .post('/api/expenses')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({
        expense_date: todayIst,
        amount: 40,
        category_id: activeCategoryId,
        remarks: 'Expense to cancel',
      });
    const exp1Id = exp1Res.body.expense.id;
    createdExpenseIds.push(exp1Id);

    const cancelRes = await request(app)
      .post(`/api/expenses/${exp1Id}/cancel`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ remarks: 'Duplicate entry' });
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.expense.status).toBe('cancelled');

    const exp2Res = await request(app)
      .post('/api/expenses')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({
        expense_date: todayIst,
        amount: 75,
        category_id: activeCategoryId,
        remarks: 'Expense to reject',
      });
    const exp2Id = exp2Res.body.expense.id;
    createdExpenseIds.push(exp2Id);

    const rejectRes = await request(app)
      .post(`/api/manager/expenses/${exp2Id}/reject`)
      .set('Authorization', `Bearer ${manager1Token}`)
      .send({ remarks: 'Missing itemized invoice' });
    expect(rejectRes.status).toBe(200);
    expect(rejectRes.body.expense.status).toBe('rejected');
    expect(rejectRes.body.expense.review_remarks).toBe('Missing itemized invoice');
  });

  it('serves manager stats, admin insights (Asia/Kolkata), filtered admin expenses, and CSV export', async () => {
    const [mgrStats, insights, adminExpenses, csvRes] = await Promise.all([
      request(app)
        .get('/api/manager/stats')
        .set('Authorization', `Bearer ${manager1Token}`),
      request(app)
        .get('/api/admin/insights')
        .set('Authorization', `Bearer ${adminToken}`),
      request(app)
        .get('/api/admin/expenses?page=1&limit=10')
        .set('Authorization', `Bearer ${adminToken}`),
      request(app)
        .get('/api/admin/expenses/export?status=approved')
        .set('Authorization', `Bearer ${adminToken}`),
    ]);

    expect(mgrStats.status).toBe(200);
    expect(typeof mgrStats.body.pendingCount).toBe('number');
    expect(typeof mgrStats.body.totalPendingAmount).toBe('number');

    expect(insights.status).toBe(200);
    expect(insights.body.timezone).toBe('Asia/Kolkata');
    expect(typeof insights.body.requestsToday).toBe('number');
    expect(typeof insights.body.totalAmount).toBe('number');
    expect(Array.isArray(insights.body.last7DaysTrend)).toBe(true);
    expect(insights.body.last7DaysTrend).toHaveLength(7);
    expect(Array.isArray(insights.body.topSpenders)).toBe(true);
    expect(insights.body.usersByRole.total).toBeGreaterThanOrEqual(8);

    expect(adminExpenses.status).toBe(200);
    expect(Array.isArray(adminExpenses.body.data)).toBe(true);
    expect(adminExpenses.body.total).toBeGreaterThanOrEqual(25);

    expect(csvRes.status).toBe(200);
    expect(csvRes.headers['content-type']).toContain('text/csv');
    expect(csvRes.headers['content-disposition']).toContain('expenses-export.csv');
    expect(csvRes.text).toContain('"ID","Expense Date","Employee Name"');
  });
});
