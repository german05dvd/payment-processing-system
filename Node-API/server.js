const application = require('./application');

const PORT = process.env.PORT || 3000;
application.listen(PORT, () => {
    console.log('API Payment System');
    console.log('Server running on http://localhost:' + PORT);
    console.log('');
    console.log('Endpoints availables:');
    console.log('  GET  /health');
    console.log('  POST /users');
    console.log('  POST /cards');
    console.log('  POST /payments');
    console.log('  GET  /users/:id/payments'); });
