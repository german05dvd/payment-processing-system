# Payment Processing System

A RESTful API for managing users, credit cards (fictional data), and payment processing. Built with Node.js, Python (FastAPI), and PostgreSQL.

**Author:** German David Rojas Lam

## Architecture

```
Client (Postman/Browser)
    |
    v
Node.js API (Express)  <-->  PostgreSQL (native pg)
    |                              users, cards, payments
    v
Python Service (FastAPI)
    Simulates payment gateway
    80% approved / 20% rejected
```

## Tech Stack

| Layer | Technology |
|-------|-----------|
| REST API | Node.js 18+ + Express |
| Payment Processor | Python 3.10+ + FastAPI |
| Database | PostgreSQL 15 |
| DB Client | pg (native, no ORM) |

## Project Structure

```

|- compose.yml (Docker file)        
|- postman.json (Pre-configured tests)
|- README.md
|- Database/
   |- init.sql              
|- Node-API/
   |- Dockerfile
   |- .dockerignore
   |- package.json
   |- database.js
   |- application.js (Express routes)
   |- server.js (Entry point)
   |- tests/
      |- unit/
         |- api.unit.test.js
      |- integration/
         |- api.integration.test.js
|- Python-Service/
    |- Dockerfile
    |- requirements.txt
    |- main.py (FastAPI service)
    |- test.py
```


## Setup & Run

### Option A: Docker Compose (Recommended)

```bash
docker-compose up -d
```

Starts:
- PostgreSQL at `localhost:5432`
- Node API at `localhost:3000`
- Python service at `localhost:5000`

Stop:
```bash
docker-compose down -v
```

### Option B: Manual Installation

#### 1. Database (PostgreSQL)

```bash
sudo -u postgres psql
```

Inside psql:
```sql
CREATE USER myuser WITH PASSWORD 'thepassword';
CREATE DATABASE historial OWNER myuser;
GRANT ALL PRIVILEGES ON DATABASE historial TO myuser;
\q
```

Run schema:
```bash
sudo -u postgres psql -d historial -f Database/init.sql
```

**Note:** If tables are created as `postgres`, grant permissions to `myuser`:
```sql
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO myuser;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO myuser;
```

#### 2. Python Service

```bash
cd python-service
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
python3 main.py
```

Service runs at `http://localhost:5000`
Interactive docs: `http://localhost:5000/docs`

#### 3. Node API

In another terminal:

```bash
cd node-api
npm install
node server.js
```

API runs at `http://localhost:3000`

## API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/users` | Create user |
| POST | `/cards` | Register fictional card |
| POST | `/payments` | Create payment (calls Python) |
| GET | `/users/:id/payments` | Payment history |

### Usage Examples

#### Create User
```bash
curl -X POST http://localhost:3000/users \
  -H "Content-Type: application/json" \
  -d '{"user_name": "German Rojas", "email": "german@example.com"}'
```

#### Register Card
```bash
curl -X POST http://localhost:3000/cards \
  -H "Content-Type: application/json" \
  -d '{
    "user_id": 1,
    "card_number": "4111111111111111",
    "cardholder": "German Rojas",
    "expires": "12/28",
    "cvv": "1234"
  }'
```

#### Create Payment
```bash
curl -X POST http://localhost:3000/payments \
  -H "Content-Type: application/json" \
  -d '{
    "user_id": 1,
    "card_id": 1,
    "amount": 150.50,
    "currency": "USD"
  }'
```

**Approved response (80% chance):**
```json
{
  "payment": {
    "id": 1,
    "pay_status": "approved",
    "authorization_code": "AUTH-XXXXXX",
    ...
  },
  "processor_result": {
    "pay_status": "approved",
    ...
  }
}
```

**Rejected response (20% chance):**
```json
{
  "payment": {
    "id": 1,
    "pay_status": "rejected",
    "authorization_code": null,
    ...
  },
  "processor_result": {
    "pay_status": "rejected",
    "reason": "Insufficient funds",
    ...
  }
}
```

#### View History
```bash
curl http://localhost:3000/users/1/payments
```

## Postman Collection

Import `postman.json` into Postman to get all endpoints pre-configured. No need to write curl commands — just click **Send** on each request.

**How to test with Postman:**
1. Install Postman from postman.com (free)
2. Click **Import** → select `postman.json`
3. Ensure PostgreSQL, Python, and Node are running
4. Run requests in order: 1 (User) → 2 (Card) → 3 (Payment) → 4 (History)
5. Green responses with JSON body = everything works

## Testing

### Python tests

```bash
cd Python-Service
pytest test.py -v
```

### Node unit tests (no database required)

```bash
cd Node-API
npm test
```

### Node integration tests (requires running PostgreSQL)

```bash
cd Node-API
npm run test:integration
```

### All Node tests

```bash
cd Node-API
npm run test:all
```

## Payment Flow

1. Client sends payment data to `POST /payments`
2. Node.js validates user and card exist
3. Node.js calls Python service at `POST /process`
4. Python responds `approved` (80%) or `rejected` (20%) randomly
5. Node.js stores result in PostgreSQL, including full Python response
6. Node.js responds to client with saved payment and processor result

## Error Handling

| HTTP Code | Situation |
|-----------|-----------|
| 400 | Invalid input data |
| 404 | User or card not found |
| 409 | Duplicate email |
| 502 | Python service unavailable |
| 500 | Internal server error |

## Design Decisions

- **Native pg instead of ORM:** SQL is visible and understandable. No hidden queries.
- **FastAPI for Python:** Automatic request validation, type hints, built-in Swagger docs at `/docs`
- **DECIMAL(10,2) for money:** Exact precision. Never FLOAT for currency.
- **processor_response as JSONB:** Stores complete Python gateway response for audit trail
- **Separate microservice for payments:** Simulates real architecture where payment gateway is external

## Notes

- Docker Hub may be unavailable in some regions. Manual setup works identically.
- The `compose.yml` uses `depends_on` with `condition: service_healthy` to ensure services start in correct order.
