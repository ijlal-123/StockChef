-- ================================================================
-- StockChef multi-tenant isolation migration
-- Run this once in Supabase SQL editor after backing up the database.
-- ================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE TABLE IF NOT EXISTS businesses (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name TEXT NOT NULL,
    owner_email TEXT,
    active BOOLEAN DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

DROP TRIGGER IF EXISTS update_businesses_updated_at ON businesses;
CREATE TRIGGER update_businesses_updated_at
    BEFORE UPDATE ON businesses
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

ALTER TABLE businesses ENABLE ROW LEVEL SECURITY;

ALTER TABLE app_settings ADD COLUMN IF NOT EXISTS business_id UUID REFERENCES businesses(id) ON DELETE CASCADE;
ALTER TABLE categories ADD COLUMN IF NOT EXISTS business_id UUID REFERENCES businesses(id) ON DELETE CASCADE;
ALTER TABLE customers ADD COLUMN IF NOT EXISTS business_id UUID REFERENCES businesses(id) ON DELETE CASCADE;
ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS business_id UUID REFERENCES businesses(id) ON DELETE CASCADE;
ALTER TABLE products ADD COLUMN IF NOT EXISTS business_id UUID REFERENCES businesses(id) ON DELETE CASCADE;
ALTER TABLE product_batches ADD COLUMN IF NOT EXISTS business_id UUID REFERENCES businesses(id) ON DELETE CASCADE;
ALTER TABLE discounts ADD COLUMN IF NOT EXISTS business_id UUID REFERENCES businesses(id) ON DELETE CASCADE;
ALTER TABLE deals ADD COLUMN IF NOT EXISTS business_id UUID REFERENCES businesses(id) ON DELETE CASCADE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS business_id UUID REFERENCES businesses(id) ON DELETE CASCADE;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS business_id UUID REFERENCES businesses(id) ON DELETE CASCADE;
ALTER TABLE sales_tabs ADD COLUMN IF NOT EXISTS business_id UUID REFERENCES businesses(id) ON DELETE CASCADE;
ALTER TABLE waste_records ADD COLUMN IF NOT EXISTS business_id UUID REFERENCES businesses(id) ON DELETE CASCADE;

WITH legacy_business AS (
    INSERT INTO businesses (name, owner_email)
    SELECT 'Legacy StockChef Store', MIN(email)
    FROM users
    WHERE NOT EXISTS (SELECT 1 FROM businesses)
    RETURNING id
),
selected_business AS (
    SELECT id FROM legacy_business
    UNION ALL
    SELECT id FROM (SELECT id FROM businesses ORDER BY id LIMIT 1) existing_business
)
UPDATE users
SET business_id = (SELECT id FROM selected_business LIMIT 1)
WHERE business_id IS NULL;

UPDATE app_settings SET business_id = (SELECT business_id FROM users WHERE business_id IS NOT NULL LIMIT 1) WHERE business_id IS NULL;
UPDATE categories SET business_id = (SELECT business_id FROM users WHERE business_id IS NOT NULL LIMIT 1) WHERE business_id IS NULL;
UPDATE customers SET business_id = (SELECT business_id FROM users WHERE business_id IS NOT NULL LIMIT 1) WHERE business_id IS NULL;
UPDATE suppliers SET business_id = (SELECT business_id FROM users WHERE business_id IS NOT NULL LIMIT 1) WHERE business_id IS NULL;
UPDATE products SET business_id = (SELECT business_id FROM users WHERE business_id IS NOT NULL LIMIT 1) WHERE business_id IS NULL;
UPDATE product_batches SET business_id = (SELECT business_id FROM products WHERE products.id = product_batches.product_id LIMIT 1) WHERE business_id IS NULL;
UPDATE discounts SET business_id = (SELECT business_id FROM users WHERE business_id IS NOT NULL LIMIT 1) WHERE business_id IS NULL;
UPDATE deals SET business_id = (SELECT business_id FROM users WHERE business_id IS NOT NULL LIMIT 1) WHERE business_id IS NULL;
UPDATE sales SET business_id = (SELECT business_id FROM users WHERE business_id IS NOT NULL LIMIT 1) WHERE business_id IS NULL;
UPDATE sales_tabs SET business_id = (SELECT business_id FROM users WHERE users.id = sales_tabs.user_id LIMIT 1) WHERE business_id IS NULL;
UPDATE waste_records SET business_id = (SELECT business_id FROM users WHERE business_id IS NOT NULL LIMIT 1) WHERE business_id IS NULL;

CREATE OR REPLACE FUNCTION current_business_id()
RETURNS UUID
LANGUAGE SQL
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT business_id FROM users WHERE id = auth.uid() LIMIT 1
$$;

CREATE OR REPLACE FUNCTION current_user_app_role()
RETURNS TEXT
LANGUAGE SQL
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT role FROM users WHERE id = auth.uid() LIMIT 1
$$;

ALTER TABLE users ALTER COLUMN business_id SET NOT NULL;
ALTER TABLE app_settings ALTER COLUMN business_id SET NOT NULL;
ALTER TABLE categories ALTER COLUMN business_id SET NOT NULL;
ALTER TABLE customers ALTER COLUMN business_id SET NOT NULL;
ALTER TABLE suppliers ALTER COLUMN business_id SET NOT NULL;
ALTER TABLE products ALTER COLUMN business_id SET NOT NULL;
ALTER TABLE product_batches ALTER COLUMN business_id SET NOT NULL;
ALTER TABLE discounts ALTER COLUMN business_id SET NOT NULL;
ALTER TABLE deals ALTER COLUMN business_id SET NOT NULL;
ALTER TABLE sales ALTER COLUMN business_id SET NOT NULL;
ALTER TABLE sales_tabs ALTER COLUMN business_id SET NOT NULL;
ALTER TABLE waste_records ALTER COLUMN business_id SET NOT NULL;

DROP INDEX IF EXISTS idx_app_settings_business_id;
DROP INDEX IF EXISTS idx_categories_business_id;
DROP INDEX IF EXISTS idx_customers_business_id;
DROP INDEX IF EXISTS idx_suppliers_business_id;
DROP INDEX IF EXISTS idx_products_business_id;
DROP INDEX IF EXISTS idx_product_batches_business_id;
DROP INDEX IF EXISTS idx_discounts_business_id;
DROP INDEX IF EXISTS idx_deals_business_id;
DROP INDEX IF EXISTS idx_users_business_id;
DROP INDEX IF EXISTS idx_sales_business_id;
DROP INDEX IF EXISTS idx_sales_tabs_business_id;
DROP INDEX IF EXISTS idx_waste_records_business_id;

CREATE INDEX idx_app_settings_business_id ON app_settings(business_id);
CREATE INDEX idx_categories_business_id ON categories(business_id);
CREATE INDEX idx_customers_business_id ON customers(business_id);
CREATE INDEX idx_suppliers_business_id ON suppliers(business_id);
CREATE INDEX idx_products_business_id ON products(business_id);
CREATE INDEX idx_product_batches_business_id ON product_batches(business_id);
CREATE INDEX idx_discounts_business_id ON discounts(business_id);
CREATE INDEX idx_deals_business_id ON deals(business_id);
CREATE INDEX idx_users_business_id ON users(business_id);
CREATE INDEX idx_sales_business_id ON sales(business_id);
CREATE INDEX idx_sales_tabs_business_id ON sales_tabs(business_id);
CREATE INDEX idx_waste_records_business_id ON waste_records(business_id);

ALTER TABLE categories DROP CONSTRAINT IF EXISTS categories_name_key;
ALTER TABLE products DROP CONSTRAINT IF EXISTS products_sku_key;
ALTER TABLE sales DROP CONSTRAINT IF EXISTS sales_invoice_number_key;
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_username_key;

CREATE UNIQUE INDEX IF NOT EXISTS categories_business_name_key ON categories(business_id, name);
CREATE UNIQUE INDEX IF NOT EXISTS products_business_sku_key ON products(business_id, sku);
CREATE UNIQUE INDEX IF NOT EXISTS sales_business_invoice_number_key ON sales(business_id, invoice_number);
CREATE UNIQUE INDEX IF NOT EXISTS app_settings_one_per_business_key ON app_settings(business_id);
CREATE UNIQUE INDEX IF NOT EXISTS users_business_username_key ON users(business_id, username);

DROP POLICY IF EXISTS "Businesses are viewable by same business users" ON businesses;
DROP POLICY IF EXISTS "Businesses are insertable by authenticated users" ON businesses;
DROP POLICY IF EXISTS "Businesses are editable by same business users" ON businesses;
CREATE POLICY "Businesses are viewable by same business users" ON businesses
    FOR SELECT USING (id = current_business_id());
CREATE POLICY "Businesses are insertable by authenticated users" ON businesses
    FOR INSERT WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Businesses are editable by same business users" ON businesses
    FOR UPDATE USING (id = current_business_id());

DROP POLICY IF EXISTS "App settings are viewable by authenticated users" ON app_settings;
DROP POLICY IF EXISTS "App settings are editable by authenticated users" ON app_settings;
CREATE POLICY "App settings are viewable by business users" ON app_settings
    FOR SELECT USING (business_id = current_business_id());
CREATE POLICY "App settings are editable by business users" ON app_settings
    FOR ALL USING (business_id = current_business_id()) WITH CHECK (business_id = current_business_id());

DROP POLICY IF EXISTS "Categories are viewable by authenticated users" ON categories;
DROP POLICY IF EXISTS "Categories are editable by authenticated users" ON categories;
CREATE POLICY "Categories are viewable by business users" ON categories
    FOR SELECT USING (business_id = current_business_id());
CREATE POLICY "Categories are editable by business users" ON categories
    FOR ALL USING (business_id = current_business_id()) WITH CHECK (business_id = current_business_id());

DROP POLICY IF EXISTS "Customers are viewable by authenticated users" ON customers;
DROP POLICY IF EXISTS "Customers are editable by authenticated users" ON customers;
CREATE POLICY "Customers are viewable by business users" ON customers
    FOR SELECT USING (business_id = current_business_id());
CREATE POLICY "Customers are editable by business users" ON customers
    FOR ALL USING (business_id = current_business_id()) WITH CHECK (business_id = current_business_id());

DROP POLICY IF EXISTS "Suppliers are viewable by authenticated users" ON suppliers;
DROP POLICY IF EXISTS "Suppliers are editable by authenticated users" ON suppliers;
CREATE POLICY "Suppliers are viewable by business users" ON suppliers
    FOR SELECT USING (business_id = current_business_id());
CREATE POLICY "Suppliers are editable by business users" ON suppliers
    FOR ALL USING (business_id = current_business_id()) WITH CHECK (business_id = current_business_id());

DROP POLICY IF EXISTS "Products are viewable by authenticated users" ON products;
DROP POLICY IF EXISTS "Products are editable by authenticated users" ON products;
CREATE POLICY "Products are viewable by business users" ON products
    FOR SELECT USING (business_id = current_business_id());
CREATE POLICY "Products are editable by business users" ON products
    FOR ALL USING (business_id = current_business_id()) WITH CHECK (business_id = current_business_id());

DROP POLICY IF EXISTS "Product batches are viewable by authenticated users" ON product_batches;
DROP POLICY IF EXISTS "Product batches are editable by authenticated users" ON product_batches;
CREATE POLICY "Product batches are viewable by business users" ON product_batches
    FOR SELECT USING (business_id = current_business_id());
CREATE POLICY "Product batches are editable by business users" ON product_batches
    FOR ALL USING (business_id = current_business_id()) WITH CHECK (business_id = current_business_id());

DROP POLICY IF EXISTS "Discounts are viewable by authenticated users" ON discounts;
DROP POLICY IF EXISTS "Discounts are editable by authenticated users" ON discounts;
CREATE POLICY "Discounts are viewable by business users" ON discounts
    FOR SELECT USING (business_id = current_business_id());
CREATE POLICY "Discounts are editable by business users" ON discounts
    FOR ALL USING (business_id = current_business_id()) WITH CHECK (business_id = current_business_id());

DROP POLICY IF EXISTS "Deals are viewable by authenticated users" ON deals;
DROP POLICY IF EXISTS "Deals are editable by authenticated users" ON deals;
CREATE POLICY "Deals are viewable by business users" ON deals
    FOR SELECT USING (business_id = current_business_id());
CREATE POLICY "Deals are editable by business users" ON deals
    FOR ALL USING (business_id = current_business_id()) WITH CHECK (business_id = current_business_id());

DROP POLICY IF EXISTS "Users are publicly viewable" ON users;
DROP POLICY IF EXISTS "Authenticated users can insert their own profile" ON users;
DROP POLICY IF EXISTS "Users can update their own profile or admins can update any" ON users;
CREATE POLICY "Users are viewable within their business" ON users
    FOR SELECT USING (business_id = current_business_id() OR id = auth.uid());
CREATE POLICY "Authenticated users can insert their own profile" ON users
    FOR INSERT WITH CHECK (auth.uid() = id AND business_id IS NOT NULL);
CREATE POLICY "Users can update their own profile or same-business admins can update any" ON users
    FOR UPDATE USING (
        auth.role() = 'authenticated'
        AND (
            auth.uid() = id
            OR (business_id = current_business_id() AND current_user_app_role() = 'admin')
        )
    )
    WITH CHECK (business_id = current_business_id());

DROP POLICY IF EXISTS "Sales are viewable by authenticated users" ON sales;
DROP POLICY IF EXISTS "Sales are editable by authenticated users" ON sales;
CREATE POLICY "Sales are viewable by business users" ON sales
    FOR SELECT USING (business_id = current_business_id());
CREATE POLICY "Sales are editable by business users" ON sales
    FOR ALL USING (business_id = current_business_id()) WITH CHECK (business_id = current_business_id());

DROP POLICY IF EXISTS "Users can view their own sales tabs" ON sales_tabs;
DROP POLICY IF EXISTS "Users can manage their own sales tabs" ON sales_tabs;
CREATE POLICY "Users can view their own business sales tabs" ON sales_tabs
    FOR SELECT USING (business_id = current_business_id() AND user_id = auth.uid());
CREATE POLICY "Users can manage their own business sales tabs" ON sales_tabs
    FOR ALL USING (business_id = current_business_id() AND user_id = auth.uid())
    WITH CHECK (business_id = current_business_id() AND user_id = auth.uid());

DROP POLICY IF EXISTS "Waste records are viewable by authenticated users" ON waste_records;
DROP POLICY IF EXISTS "Waste records are editable by authenticated users" ON waste_records;
CREATE POLICY "Waste records are viewable by business users" ON waste_records
    FOR SELECT USING (business_id = current_business_id());
CREATE POLICY "Waste records are editable by business users" ON waste_records
    FOR ALL USING (business_id = current_business_id()) WITH CHECK (business_id = current_business_id());

GRANT USAGE ON SCHEMA public TO authenticated;
GRANT ALL ON businesses TO authenticated;
GRANT EXECUTE ON FUNCTION current_business_id() TO authenticated;
GRANT EXECUTE ON FUNCTION current_user_app_role() TO authenticated;
