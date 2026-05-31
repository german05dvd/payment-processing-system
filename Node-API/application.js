const express = require('express');
const pool = require('./database');

const application = express();
application.use(express.json());

const PYTHON_URL = process.env.PYTHON_SERVICE_URL || 'http://localhost:5000/process';

// Health Endpoint
application.get('/health', (request, response) => {
  response.json({ status: 'ok', service: 'Node-API' });
});

// Users Endpoint
application.post('/users', async (request, response) => {

  const { user_name, email } = request.body;
  if (!user_name || !email) {return response.status(400).json({ error: 'Username and email are required.' });}

  try {
    const result = await pool.query(
      'INSERT INTO users (user_name, email) VALUES ($1, $2) RETURNING *',
      [user_name, email]);
    response.status(201).json(result.rows[0]);}

  catch (error) {
    if (error.code === '23505') { return response.status(409).json({ error: 'The email is already registered.' });}
    console.error('Error creating user:', error);
    response.status(500).json({ error: 'Internal Server Error' });}

});


// Cards Endpoint
application.post('/cards', async (request, response) => {

  const { user_id, card_number, cardholder, expires, cvv } = request.body;
  if (!user_id || !card_number || !cardholder || !expires || !cvv) {
    return response.status(400).json({error: 'user_id, card_number, cardholder, expires and cvv are required' });
  }

  try {
    // Verify that the user exists before creating the card
    const userCheck = await pool.query(
      'SELECT id FROM users WHERE id = $1',
      [user_id]);
    if (userCheck.rows.length === 0) {return response.status(404).json({ error: 'User not found' });}

    // Insert card
    const result = await pool.query(
      `INSERT INTO cards (user_id, card_number, cardholder, expires, cvv) VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [user_id, card_number, cardholder, expires, cvv]);
    response.status(201).json(result.rows[0]);}

  catch (error) {
    console.error('Error creating card:', error);
    response.status(500).json({ error: 'Internal Server error' });}

});


// Payments Endpoint
application.post('/payments', async (request, response) => {

  const { user_id, card_id, amount, currency = 'USD' } = request.body;
  if (!user_id || !card_id || amount === undefined) { return response.status(400).json({ error: 'user_id, card_id and amount are required' }); }
  if (typeof amount !== 'number' || amount <= 0) {return response.status(400).json({ error: 'amount must be a number greater than zero' }); }

  const currencies = ['USD', 'EUR', 'MLC', 'CUP'];
  if (!currencies.includes(currency)) { return response.status(400).json({ error: 'Invalid currency. Allowed: USD, EUR, MLC, CUP' }); }

  try {
    // Verify that the user exists
    const userCheck = await pool.query(
      'SELECT id FROM users WHERE id = $1',
      [user_id]);
    if (userCheck.rows.length === 0) { return response.status(404).json({ error: 'User not found' }); }

    // Verify that the card exists and belongs to the user
    const cardCheck = await pool.query(
      'SELECT id FROM cards WHERE id = $1 AND user_id = $2',
      [card_id, user_id]);
    if (cardCheck.rows.length === 0) { return response.status(404).json({ error: 'Card not found or does not belong to the user' }); }

    // Call the python service (simulated payment gateaway)
    let pyResponse;
    try {
      const pyanswer = await fetch(PYTHON_URL, {
                                    method: 'POST',
                                    headers: { 'Content-Type': 'application/json' },
                                    body: JSON.stringify({ amount, currency }) });
      if (!pyanswer.ok) { throw new Error(`Python responded with status ${pyanswer.status}`); }
      pyResponse = await pyanswer.json(); }

    catch (error) {
      console.error('Error calling the Python service:', error.message);
      return response.status(502).json({ error: 'Payment processing service unavailable', detail: error.message  }); }

    const pay_status = pyResponse.pay_status;
    const authorization_code = pyResponse.authorization_code || null;

    const result = await pool.query(
      `INSERT INTO payments 
       (user_id, card_id, amount, currency, pay_status, authorization_code, processor_response)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING *`,
       [user_id, card_id, amount, currency, pay_status, authorization_code, JSON.stringify(pyResponse)]);

    response.status(201).json({ payment: result.rows[0], processor_result: pyResponse }); }

  catch (error) { console.error('Error creating payment:', error); response.status(500).json({ error: 'Internal Server Error' }); }

});


// Lists a user's payment history, inlcuding information about the card used and pagination
application.get('/users/:id/payments', async (request, response) => {

  const userId = parseInt(request.params.id);
  if (isNaN(userId)) { return response.status(400).json({ error: 'The user ID must be a number.' }); }

  const page  = Math.max(1, parseInt(request.query.page)  || 1);
  const limit = Math.min(100, Math.max(1, parseInt(request.query.limit) || 10));
  const offset = (page - 1) * limit;

  try {
    // Verify that the user exists
    const userCheck = await pool.query(
      'SELECT id FROM users WHERE id = $1',
      [userId]);
    if (userCheck.rows.length === 0) { return response.status(404).json({ error: 'User not found' }); }

    // Count the amount of results from a user
    const countResult = await pool.query(
      'SELECT COUNT(*) FROM payments WHERE user_id = $1',
      [userId]);
    const total = parseInt(countResult.rows[0].count);

    // Retrieve payments with associated card details
    const result = await pool.query(
      `SELECT p.id, p.amount, p.currency, p.pay_status, p.authorization_code, p.processor_response, p.created, c.card_number, c.cardholder, c.expires
       FROM payments p
       JOIN cards c ON p.card_id = c.id
       WHERE p.user_id = $1
       ORDER BY p.created DESC
       LIMIT $2 OFFSET $3`,
       [userId, limit, offset]);

    response.json({
      data: result.rows,
      pagination: { total, page, limit, total_pages: Math.ceil(total / limit) }
    });}

  catch (error) { console.error('Error retrieving history:', error); response.status(500).json({ error: 'Internal Server Error' }); }

});


application.use((request, response) => { response.status(404).json({ error: 'Endpoint not found' }); });

module.exports = application;