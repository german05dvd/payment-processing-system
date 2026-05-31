jest.mock('../../database');
const pool = require('../../database');
const request = require('supertest');
const application = require('../../application');

const dbReturns = (rows) => pool.query.mockResolvedValueOnce({ rows });
const dbThrows  = (error)  => pool.query.mockRejectedValueOnce(error);

const mockFetch = (body, ok = true) => {
  global.fetch = jest.fn().mockResolvedValueOnce({
    ok, status: ok ? 200 : 500,
    json: async () => body, });
};

beforeEach(() => jest.clearAllMocks());


// Health
test('GET /health - 200', async () => {
  const answer = await request(application).get('/health');
  expect(answer.status).toBe(200);
  expect(answer.body).toEqual({ status: 'ok', service: 'Node-API' }); });


// Users
describe('POST /users', () => {

  test('400 missing fields', async () => {
    const answer = await request(application).post('/users').send({ email: 'email@1.com' });
    expect(answer.status).toBe(400); });

  test('201 user created', async () => {
    dbReturns([{ id: 1, user_name: 'German', email: 'email@2.com' }]);
    const answer = await request(application).post('/users').send({ user_name: 'German', email: 'email@2.com' });
    expect(answer.status).toBe(201);
    expect(answer.body.id).toBe(1); });

  test('409 duplicate email', async () => {
    const error = new Error('dup'); error.code = '23505';
    dbThrows(error);
    const answer = await request(application).post('/users').send({ user_name: 'German', email: 'email@2.com' });
    expect(answer.status).toBe(409); });

});


// Cards
describe('POST /cards', () => {

  const card = { user_id: 1, card_number: '4111111111111111', cardholder: 'German', expires: '12/28', cvv: '1234' };

  test('400 missing fields', async () => {
    const answer = await request(application).post('/cards').send({ user_id: 1 });
    expect(answer.status).toBe(400); });

  test('404 user not found', async () => {
    dbReturns([]);
    const answer = await request(application).post('/cards').send(card);
    expect(answer.status).toBe(404); });

  test('201 card created', async () => {
    dbReturns([{ id: 1 }]);
    dbReturns([{ id: 1, ...card }]);
    const answer = await request(application).post('/cards').send(card);
    expect(answer.status).toBe(201); });

});


// Payments
describe('POST /payments', () => {

  const payment = { user_id: 1, card_id: 1, amount: 150.50, currency: 'USD' };

  test('400 amount zero or negative', async () => {
    const answer = await request(application).post('/payments').send({ ...payment, amount: 0 });
    expect(answer.status).toBe(400); });

  test('400 amount is string', async () => {
    const answer = await request(application).post('/payments').send({ ...payment, amount: 'free' });
    expect(answer.status).toBe(400); });

  test('404 user not found', async () => {
    dbReturns([]);
    const answer = await request(application).post('/payments').send(payment);
    expect(answer.status).toBe(404); });

  test('404 card not found or wrong user', async () => {
    dbReturns([{ id: 1 }]);
    dbReturns([]);
    const answer = await request(application).post('/payments').send(payment);
    expect(answer.status).toBe(404); });

  test('502 python service down', async () => {
    dbReturns([{ id: 1 }]);
    dbReturns([{ id: 1 }]);
    global.fetch = jest.fn().mockRejectedValueOnce(new Error('ECONNREFUSED'));
    const answer = await request(application).post('/payments').send(payment);
    expect(answer.status).toBe(502); });

  test('201 approved payment', async () => {
    dbReturns([{ id: 1 }]);
    dbReturns([{ id: 1 }]);
    mockFetch({ pay_status: 'approved', authorization_code: 'AUTH-ABC123', timestamp: '' });
    dbReturns([{ id: 1, pay_status: 'approved', authorization_code: 'AUTH-ABC123' }]);
    const answer = await request(application).post('/payments').send(payment);
    expect(answer.status).toBe(201);
    expect(answer.body.payment.pay_status).toBe('approved'); });

  test('201 rejected payment', async () => {
    dbReturns([{ id: 1 }]);
    dbReturns([{ id: 1 }]);
    mockFetch({ pay_status: 'rejected', reason: 'Insufficient funds', timestamp: '' });
    dbReturns([{ id: 2, pay_status: 'rejected', authorization_code: null }]);
    const answer = await request(application).post('/payments').send(payment);
    expect(answer.status).toBe(201);
    expect(answer.body.payment.pay_status).toBe('rejected'); });

});


// History
describe('GET /users/:id/payments', () => {

  test('400 id not a number', async () => {
    const answer = await request(application).get('/users/abc/payments');
    expect(answer.status).toBe(400); });

  test('404 user not found', async () => {
    dbReturns([]);
    const answer = await request(application).get('/users/99/payments');
    expect(answer.status).toBe(404); });

  test('200 empty list with pagination shape', async () => {
    dbReturns([{ id: 1 }]);
    dbReturns([{ count: '0' }]);
    dbReturns([]);
    const answer = await request(application).get('/users/1/payments');
    expect(answer.status).toBe(200);
    expect(answer.body.data).toEqual([]);
    expect(answer.body.pagination).toMatchObject({ total: 0, page: 1, limit: 10 }); });

  test('limit capped at 100', async () => {
    dbReturns([{ id: 1 }]);
    dbReturns([{ count: '5' }]);
    dbReturns([]);
    const answer = await request(application).get('/users/1/payments?limit=9999');
    expect(answer.body.pagination.limit).toBe(100); });

});


// 404 catch-all
test('404 unknown route', async () => {
  const answer = await request(application).get('/nonexistent');
  expect(answer.status).toBe(404); });