-- Usernames should be unique inside a business, not globally across all StockChef businesses.
-- Run this after the multi-tenant migration if signup fails with users_username_key.

ALTER TABLE users DROP CONSTRAINT IF EXISTS users_username_key;

DROP INDEX IF EXISTS users_business_username_key;
CREATE UNIQUE INDEX users_business_username_key ON users(business_id, username);
