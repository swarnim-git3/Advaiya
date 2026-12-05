const crypto = require('crypto');
const request = require('supertest');
const app = require('../src/app');
const { getSupabase } = require('../src/config/supabase');

describe('Role Authorization, Admin Users & Categories', () => {
  let adminToken;
  let adminId;
  let manager1Token;
  let manager1Id;
  let userToken;
  const createdUserIds = [];
  const createdCategoryIds = [];

  beforeAll(async () => {
    const [adminRes, mgrRes, userRes] = await Promise.all([
      request(app)
        .post('/api/auth/login')
        .send({ email: 'admin@demo.com', password: 'Admin@123' }),
      request(app)
        .post('/api/auth/login')
        .send({ email: 'manager1@demo.com', password: 'Manager@123' }),
      request(app)
        .post('/api/auth/login')
        .send({ email: 'alice@demo.com', password: 'User@123' }),
    ]);

    adminToken = adminRes.body.token;
    adminId = adminRes.body.user.id;
    manager1Token = mgrRes.body.token;
    manager1Id = mgrRes.body.user.id;
    userToken = userRes.body.token;
  });

  afterAll(async () => {
    const supabase = getSupabase();
    if (createdUserIds.length > 0) {
      await supabase.from('users').delete().in('id', createdUserIds);
    }
    if (createdCategoryIds.length > 0) {
      await supabase.from('categories').delete().in('id', createdCategoryIds);
    }
  });

  it('enforces role authorization across admin, manager, and user routes', async () => {
    // User hitting admin routes -> 403
    const userOnAdmin = await request(app)
      .get('/api/admin/users')
      .set('Authorization', `Bearer ${userToken}`);
    expect(userOnAdmin.status).toBe(403);
    expect(userOnAdmin.body.error.code).toBe('FORBIDDEN');

    const userOnInsights = await request(app)
      .get('/api/admin/insights')
      .set('Authorization', `Bearer ${userToken}`);
    expect(userOnInsights.status).toBe(403);

    // User hitting manager routes -> 403
    const userOnManager = await request(app)
      .get('/api/manager/expenses')
      .set('Authorization', `Bearer ${userToken}`);
    expect(userOnManager.status).toBe(403);

    // Manager hitting admin routes -> 403
    const mgrOnAdmin = await request(app)
      .get('/api/admin/users')
      .set('Authorization', `Bearer ${manager1Token}`);
    expect(mgrOnAdmin.status).toBe(403);

    // Admin hitting user create expense -> 403
    const adminOnCreateExpense = await request(app)
      .post('/api/expenses')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({});
    expect(adminOnCreateExpense.status).toBe(403);
  });

  it('validates UUID params across endpoints', async () => {
    const badIdRes = await request(app)
      .get('/api/expenses/not-a-uuid')
      .set('Authorization', `Bearer ${userToken}`);

    expect(badIdRes.status).toBe(400);
    expect(badIdRes.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('admin user creation validates manager_id, duplicate email (409), and temp password', async () => {
    // Missing manager_id for role=user -> 400
    const missingMgr = await request(app)
      .post('/api/admin/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'No Manager User',
        email: `nomgr-${crypto.randomUUID().slice(0, 6)}@demo.com`,
        role: 'user',
      });
    expect(missingMgr.status).toBe(400);
    expect(missingMgr.body.error.code).toBe('MANAGER_REQUIRED');

    // Duplicate email -> 409
    const dupRes = await request(app)
      .post('/api/admin/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Dup Alice',
        email: 'alice@demo.com',
        role: 'user',
        manager_id: manager1Id,
      });
    expect(dupRes.status).toBe(409);
    expect(dupRes.body.error.code).toBe('DUPLICATE_EMAIL');

    // Create valid user without password -> returns temporaryPassword once
    const uniqueEmail = `created-${crypto.randomUUID().slice(0, 8)}@demo.com`;
    const createdRes = await request(app)
      .post('/api/admin/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Created Test User',
        email: uniqueEmail,
        role: 'user',
        manager_id: manager1Id,
      });

    expect(createdRes.status).toBe(201);
    expect(createdRes.body.user.email).toBe(uniqueEmail);
    expect(createdRes.body.user.password_hash).toBeUndefined();
    expect(typeof createdRes.body.temporaryPassword).toBe('string');
    createdUserIds.push(createdRes.body.user.id);

    // Created user can log in with temporaryPassword
    const loginRes = await request(app).post('/api/auth/login').send({
      email: uniqueEmail,
      password: createdRes.body.temporaryPassword,
    });
    expect(loginRes.status).toBe(200);
  });

  it('prevents admin from self-deactivating or self-demoting and blocks deactivating manager with pending expenses', async () => {
    const selfDeactivate = await request(app)
      .patch(`/api/admin/users/${adminId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ is_active: false });
    expect(selfDeactivate.status).toBe(400);
    expect(selfDeactivate.body.error.code).toBe('SELF_DEACTIVATION_FORBIDDEN');

    const selfDemote = await request(app)
      .patch(`/api/admin/users/${adminId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ role: 'user', manager_id: manager1Id });
    expect(selfDemote.status).toBe(400);
    expect(selfDemote.body.error.code).toBe('SELF_DEMOTION_FORBIDDEN');

    // manager1 has seeded pending expenses, so deactivating must be blocked with 409 + count
    const mgrDeactivate = await request(app)
      .patch(`/api/admin/users/${manager1Id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ is_active: false });
    expect(mgrDeactivate.status).toBe(409);
    expect(mgrDeactivate.body.error.code).toBe('MANAGER_HAS_PENDING_EXPENSES');
    expect(mgrDeactivate.body.error.details.pendingCount).toBeGreaterThan(0);
  });

  it('lists active categories for users and allows admin to create & toggle categories', async () => {
    const userCatRes = await request(app)
      .get('/api/categories')
      .set('Authorization', `Bearer ${userToken}`);
    expect(userCatRes.status).toBe(200);
    expect(userCatRes.body.data.length).toBeGreaterThanOrEqual(6);

    const catName = `TestCat-${crypto.randomUUID().slice(0, 6)}`;
    const createRes = await request(app)
      .post('/api/admin/categories')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: catName });
    expect(createRes.status).toBe(201);
    createdCategoryIds.push(createRes.body.category.id);

    const patchRes = await request(app)
      .patch(`/api/admin/categories/${createRes.body.category.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ is_active: false });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.category.is_active).toBe(false);
  });
});
