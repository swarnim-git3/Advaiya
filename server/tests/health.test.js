const request = require('supertest');
const app = require('../src/app');

describe('System Health & Hardening', () => {
  it('returns consistent error shape on unknown route (404)', async () => {
    const res = await request(app).get('/api/unknown-route');

    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      error: {
        code: 'ROUTE_NOT_FOUND',
        message: 'Cannot GET /api/unknown-route',
      },
    });
  });

  it('GET /api/health confirms Supabase DB connectivity', async () => {
    const res = await request(app).get('/api/health');

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.db).toBe('connected');
    expect(typeof res.body.timestamp).toBe('string');
  });

  it('rejects malformed JSON bodies with 400 INVALID_JSON', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"bad": json');

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_JSON');
  });
});
