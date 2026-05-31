/* 
                    TABLES
relation:    1:N              1:N
    Users            Cards           Payments
    
    id(PK)        users_id(FK)      users_id(FK)
  user_name                          card_id(FK)
    email                             amount
                                       state
*/

-- PK is the primary key (unique id)
-- FK is the foreign key (the idea is this ID exists on the other table)

CREATE TABLE IF NOT EXISTS users(
    id SERIAL PRIMARY KEY,
    user_name VARCHAR(100) NOT NULL,
    email VARCHAR(255) NOT NULL UNIQUE,    
    created TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS cards(
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL,              
    card_number VARCHAR(16) NOT NULL,      
    cardholder VARCHAR(100) NOT NULL,
    expires VARCHAR(5) NOT NULL,
    cvv VARCHAR(4) NOT NULL,                  
    created TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    
    -- Ensures that user_id exists in the users table
    CONSTRAINT cardfk 
        FOREIGN KEY (user_id) 
        REFERENCES users(id) 
        ON DELETE CASCADE                       
);

CREATE TABLE IF NOT EXISTS payments(
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL,
    card_id INTEGER NOT NULL,
    amount DECIMAL(10,2) NOT NULL,
    currency VARCHAR(3) DEFAULT 'USD'
        CHECK (currency IN ('USD', 'EUR', 'MLC', 'CUP')),
    pay_status VARCHAR(20) NOT NULL DEFAULT 'pending'
        CHECK (pay_status IN ('pending', 'approved', 'rejected')),
    created TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    -- It is returned by the python service upon approval    
    authorization_code VARCHAR(50),
    -- Save the FULL answer of python            
    processor_response JSONB,
    
    -- Ensures that user_id exists in the users table
    CONSTRAINT user_paymentfk 
        FOREIGN KEY (user_id) 
        REFERENCES users(id) 
        ON DELETE CASCADE,
        
    -- Ensures that card_id exists in the cards table
    CONSTRAINT card_paymentfk 
        FOREIGN KEY (card_id) 
        REFERENCES cards(id) 
        ON DELETE CASCADE,
    
    CONSTRAINT positive
        CHECK (amount > 0)
);

-- Indexes to speed up frequent lookups by user
CREATE INDEX IF NOT EXISTS payments_index ON payments(user_id);
CREATE INDEX IF NOT EXISTS cards_index ON cards(user_id);
