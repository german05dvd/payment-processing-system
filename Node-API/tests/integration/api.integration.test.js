const request = require('supertest');
const { Pool } = require('pg');
const app = require('../../application');

const testPool = new Pool({
  host:     process.env.DB_HOST     || 'localhost',
  port:     parseInt(process.env.DB_PORT || '5432'),
  database: process.env.DB_NAME     || 'historial',
  user:     process.env.DB_USER     || 'myuser',
  password: process.env.DB_PASSWORD || 'thepassword',
});

beforeAll(async () => {
  await testPool.query(`
    DROP TABLE IF EXISTS payments CASCADE;
    DROP TABLE IF EXISTS cards CASCADE;
    DROP TABLE IF EXISTS users CASCADE;
  `);

  await testPool.query(`
    CREATE TABLE users (
      id SERIAL PRIMARY KEY,
      user_name VARCHAR(100) NOT NULL,
      email VARCHAR(255) NOT NULL UNIQUE,
      created TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE cards (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      card_number VARCHAR(16) NOT NULL,
      cardholder VARCHAR(100) NOT NULL,
      expires VARCHAR(5) NOT NULL,
      cvv VARCHAR(4) NOT NULL,
      created TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE payments (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      card_id INTEGER NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
      amount DECIMAL(10,2) NOT NULL CHECK (amount > 0),
      currency VARCHAR(3) DEFAULT 'USD' CHECK (currency IN ('USD','EUR','MLC','CUP')),
      pay_status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (pay_status IN ('pending','approved','rejected')),
      authorization_code VARCHAR(50),
      processor_response JSONB,
      created TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    CREATE INDEX payments_index ON payments(user_id);
    CREATE INDEX cards_index ON cards(user_id);
  `);
});

beforeEach(async () => {
  await testPool.query('DELETE FROM payments');
  await testPool.query('DELETE FROM cards');
  await testPool.query('DELETE FROM users');
});

afterAll(async () => { await testPool.end(); });


async function seedUser(user_name = 'German Rojas', email = 'german@test.com') {
  const { rows } = await testPool.query(
    'INSERT INTO users (user_name, email) VALUES ($1, $2) RETURNING *', [user_name, email]);
  return rows[0]; }

async function seedCard(user_id) {
  const { rows } = await testPool.query(
    `INSERT INTO cards (user_id, card_number, cardholder, expires, cvv)
     VALUES ($1, '4111111111111111', 'German Rojas', '12/28', '1234') RETURNING *`, [user_id]);
  return rows[0]; }

const mockPythonApproved = () => {
  global.fetch = jest.fn().mockResolvedValue({
    ok: true, status: 200,
    json: async () => ({ pay_status: 'approved', authorization_code: 'AUTH-TEST01', timestamp: '' }), });
};

const mockPythonRejected = () => {
  global.fetch = jest.fn().mockResolvedValue({
    ok: true, status: 200,
    json: async () => ({ pay_status: 'rejected', reason: 'Insufficient funds', timestamp: '' }), });
};


// Users
describe('[Integration] POST /users', () => {

  test('creates user and persists in database', async () => {
    const response = await request(app).post('/users').send({ user_name: 'German', email: 'german@test.com' });
    expect(response.status).toBe(201);
    const { rows } = await testPool.query('SELECT * FROM users WHERE id = $1', [response.body.id]);
    expect(rows).toHaveLength(1); });

  test('409 duplicate email', async () => {
    await seedUser();
    const response = await request(app).post('/users').send({ user_name: 'Another', email: 'german@test.com' });
    expect(response.status).toBe(409); });

});


// Cards
describe('[Integration] POST /cards', () => {

  test('registers card for existing user', async () => {
    const user = await seedUser();
    const response = await request(app).post('/cards').send({
      user_id: user.id, card_number: '4111111111111111',
      cardholder: 'German Rojas', expires: '12/28', cvv: '1234', });
    expect(response.status).toBe(201);
    expect(response.body.user_id).toBe(user.id); });

  test('404 user not found', async () => {
    const response = await request(app).post('/cards').send({
      user_id: 9999, card_number: '4111111111111111',
      cardholder: 'X', expires: '01/30', cvv: '0000', });
    expect(response.status).toBe(404); });

});


// Payments
describe('[Integration] POST /payments', () => {

  test('approved payment saved in database', async () => {
    const user = await seedUser();
    const card = await seedCard(user.id);
    mockPythonApproved();
    const response = await request(app).post('/payments').send({
      user_id: user.id, card_id: card.id, amount: 99.99, currency: 'USD', });
    expect(response.status).toBe(201);
    expect(response.body.payment.pay_status).toBe('approved');
    const { rows } = await testPool.query('SELECT * FROM payments WHERE id = $1', [response.body.payment.id]);
    expect(rows[0].amount).toBe('99.99'); });

  test('rejected payment saved in database', async () => {
    const user = await seedUser();
    const card = await seedCard(user.id);
    mockPythonRejected();
    const response = await request(app).post('/payments').send({
      user_id: user.id, card_id: card.id, amount: 50, currency: 'USD', });
    expect(response.status).toBe(201);
    expect(response.body.payment.pay_status).toBe('rejected');
    expect(response.body.payment.authorization_code).toBeNull(); });

  test('502 python down and nothing saved in database', async () => {
    const user = await seedUser();
    const card = await seedCard(user.id);
    global.fetch = jest.fn().mockRejectedValue(new Error('ECONNREFUSED'));
    const response = await request(app).post('/payments').send({
      user_id: user.id, card_id: card.id, amount: 10,});
    expect(response.status).toBe(502);
    const { rows } = await testPool.query('SELECT * FROM payments WHERE user_id = $1', [user.id]);
    expect(rows).toHaveLength(0); });

  test('404 card belongs to different user', async () => {
    const user1 = await seedUser('One', 'one@test.com');
    const user2 = await seedUser('Two', 'two@test.com');
    const card  = await seedCard(user1.id);
    const response = await request(app).post('/payments').send({
      user_id: user2.id, card_id: card.id, amount: 50,});
    expect(response.status).toBe(404); });

});


// History
describe('[Integration] GET /users/:id/payments', () => {

  test('returns payments with card details', async () => {
    const user = await seedUser();
    const card = await seedCard(user.id);
    await testPool.query(
      `INSERT INTO payments (user_id, card_id, amount, currency, pay_status, processor_response)
       VALUES ($1, $2, 75.00, 'USD', 'approved', '{}')`, [user.id, card.id]);
    const response = await request(app).get(`/users/${user.id}/payments`);
    expect(response.status).toBe(200);
    expect(response.body.data[0].card_number).toBe('4111111111111111'); });

  test('pagination metadata is correct', async () => {
    const user = await seedUser();
    const card = await seedCard(user.id);
    for (let i = 0; i < 5; i++) {
      await testPool.query(
        `INSERT INTO payments (user_id, card_id, amount, currency, pay_status, processor_response)
         VALUES ($1, $2, ${10 + i}, 'USD', 'approved', '{}')`, [user.id, card.id]); }

    const response = await request(app).get(`/users/${user.id}/payments?page=2&limit=2`);
    expect(response.body.pagination).toMatchObject({ total: 5, page: 2, limit: 2, total_pages: 3 }); });

  test('payments ordered newest first', async () => {
    const user = await seedUser();
    const card = await seedCard(user.id);
    await testPool.query(
      `INSERT INTO payments (user_id, card_id, amount, currency, pay_status, processor_response, created)
       VALUES ($1, $2, 10.00, 'USD', 'approved', '{}', NOW() - INTERVAL '1 hour'),
              ($1, $2, 99.00, 'USD', 'approved', '{}', NOW())`, [user.id, card.id]);
    const response = await request(app).get(`/users/${user.id}/payments`);
    expect(parseFloat(response.body.data[0].amount)).toBe(99); });

});


// Full flow
test('[Integration] Full flow: user -> card -> payment -> history', async () => {
  mockPythonApproved();

  const userresponse = await request(app).post('/users').send({ user_name: 'German', email: 'flow@test.com' });
  expect(userresponse.status).toBe(201);

  const cardresponse = await request(app).post('/cards').send({
    user_id: userresponse.body.id, card_number: '4111111111111111',
    cardholder: 'German Rojas', expires: '12/28', cvv: '1234', });
  expect(cardresponse.status).toBe(201);

  const payresponse = await request(app).post('/payments').send({
    user_id: userresponse.body.id, card_id: cardresponse.body.id, amount: 150.50, currency: 'USD',});
  expect(payresponse.status).toBe(201);

  const histresponse = await request(app).get(`/users/${userresponse.body.id}/payments`);
  expect(histresponse.body.pagination.total).toBe(1);
  expect(histresponse.body.data[0].authorization_code).toBe('AUTH-TEST01'); });