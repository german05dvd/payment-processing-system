// Auto-mock for the pg pool used in application.js
// Jest replaces the real database.js with this when tests call jest.mock('../../database')

const pool = {
  query: jest.fn(),
};

module.exports = pool;