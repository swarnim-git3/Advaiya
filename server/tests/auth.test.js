const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const request = require('supertest');
const app = require('../src/app');
const { getSupabase } = require('../src/config/supabase');

describe('Auth Module', () => {
  const createdUserIds = [];

  afterAll(async () => {
    if (createdUserIds.length > 0) {
      const supabase = getSupabase();
      await supabase.from('users').delete().in('id', createdUserIds);
    }
  });

  it('logs in successfully with valid credentials and never leaks password_hash', async () => {
    const res = await request(app).post('/api/auth/login').send({
      email: 'ADMIN@DEMO.COM',
      password: 'Admin@123',
    });

    expect(res.status).toBe(200);
    expect(typeof res.body.token).toBe('string');
    expect(res.body.expiresIn).toBe('8h');
    expect(res.body.user).toMatchObject({
      email: 'admin@demo.com',
      role: 'admin',
      is_active: true,
    });
    expect(res.body.user.password_hash).toBeUndefined();
  });

  it('returns identical generic 401 error for wrong email and wrong password', async () => {
    const wrongEmail = await request(app).post('/api/auth/login').send({
      email: 'nobody-exists@demo.com',
      password: 'SomePassword@123',
    });

    const wrongPassword = await request(app).post('/api/auth/login').send({
      email: 'admin@demo.com',
      password: 'WrongPassword@123',
    });

    expect(wrongEmail.status).toBe(401);
    expect(wrongPassword.status).toBe(401);
    expect(wrongEmail.body).toEqual(wrongPassword.body);
    expect(wrongEmail.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('rejects inactive users on login (403) and rejects existing tokens once deactivated', async () => {
    const supabase = getSupabase();
    const tempEmail = `inactive-test-${crypto.randomUUID().slice(0, 8)}@demo.com`;
    const passwordHash = await bcrypt.hash('TestPass@123', 10);

    const { data: tempUser, error } = await supabase
      .from('users')
      .insert({
        name: 'Temp Auth User',
        email: tempEmail,
        password_hash: passwordHash,
        role: 'manager',
        is_active: true,
      })
      .select('id')
      .single();

    expect(error).toBeNull();
    createdUserIds.push(tempUser.id);

    // Log in while active
    const loginRes = await request(app).post('/api/auth/login').send({
      email: tempEmail,
      password: 'TestPass@123',
    });
    expect(loginRes.status).toBe(200);
    const token = loginRes.body.token;

    // Verify /me works while active
    const meActive = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${token}`);
    expect(meActive.status).toBe(200);
    expect(meActive.body.user.email).toBe(tempEmail);

    // Deactivate user
    await supabase
      .from('users')
      .update({ is_active: false })
      .eq('id', tempUser.id);

    // Existing token must be rejected
    const meInactive = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${token}`);
    expect(meInactive.status).toBe(403);
    expect(meInactive.body.error.code).toBe('ACCOUNT_INACTIVE');

    // Login must be rejected with 403
    const loginInactive = await request(app).post('/api/auth/login').send({
      email: tempEmail,
      password: 'TestPass@123',
    });
    expect(loginInactive.status).toBe(403);
    expect(loginInactive.body.error.code).toBe('ACCOUNT_INACTIVE');
  });

  it('allows an active user to change password after verifying current password', async () => {
    const supabase = getSupabase();
    const tempEmail = `pw-test-${crypto.randomUUID().slice(0, 8)}@demo.com`;
    const passwordHash = await bcrypt.hash('Initial@123', 10);

    const { data: tempUser } = await supabase
      .from('users')
      .insert({
        name: 'Password Test User',
        email: tempEmail,
        password_hash: passwordHash,
        role: 'manager',
        is_active: true,
      })
      .select('id')
      .single();

    createdUserIds.push(tempUser.id);

    const loginRes = await request(app).post('/api/auth/login').send({
      email: tempEmail,
      password: 'Initial@123',
    });
    const token = loginRes.body.token;

    // Wrong current password rejected
    const badCurrent = await request(app)
      .post('/api/auth/change-password')
      .set('Authorization', `Bearer ${token}`)
      .send({ currentPassword: 'Wrong@123', newPassword: 'NewPass@123' });
    expect(badCurrent.status).toBe(400);

    // Short new password rejected
    const shortNew = await request(app)
      .post('/api/auth/change-password')
      .set('Authorization', `Bearer ${token}`)
      .send({ currentPassword: 'Initial@123', newPassword: 'short' });
    expect(shortNew.status).toBe(400);

    // Valid change succeeds
    const okRes = await request(app)
      .post('/api/auth/change-password')
      .set('Authorization', `Bearer ${token}`)
      .send({ currentPassword: 'Initial@123', newPassword: 'Updated@123' });
    expect(okRes.status).toBe(200);

    // New password works
    const newLogin = await request(app).post('/api/auth/login').send({
      email: tempEmail,
      password: 'Updated@123',
    });
    expect(newLogin.status).toBe(200);
  });
});
