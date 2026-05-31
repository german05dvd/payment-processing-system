const { Pool } = require('pg');

const pool = new Pool({
  user: process.env.DB_USER || 'myuser',
  host: process.env.DB_HOST || 'localhost',
  database: process.env.DB_NAME || 'historial',
  password: process.env.DB_PASSWORD || 'thepassword',
  port: parseInt(process.env.DB_PORT || '5432'),
});

pool.on('connect', () => {
  console.log('Connected PostgreSQL');
});

pool.on('error', (err) => {
  console.error('Unexpected error in the PostgreSQL pool:', err);
});

module.exports = pool;