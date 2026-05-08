-- Adds fixed-price inventory deals for existing StockChef POS databases.

CREATE TABLE IF NOT EXISTS deals (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name TEXT NOT NULL,
    description TEXT,
    price DECIMAL(10,2) NOT NULL,
    items JSONB NOT NULL DEFAULT '[]'::jsonb,
    valid_from TIMESTAMP WITH TIME ZONE NOT NULL,
    valid_to TIMESTAMP WITH TIME ZONE NOT NULL,
    active BOOLEAN DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    CONSTRAINT deals_price_positive CHECK (price > 0),
    CONSTRAINT deals_valid_date_range CHECK (valid_to > valid_from),
    CONSTRAINT deals_items_not_empty CHECK (jsonb_array_length(items) > 0)
);

CREATE INDEX IF NOT EXISTS idx_deals_active ON deals(active);
CREATE INDEX IF NOT EXISTS idx_deals_validity ON deals(valid_from, valid_to) WHERE active = true;

DROP TRIGGER IF EXISTS update_deals_updated_at ON deals;
CREATE TRIGGER update_deals_updated_at
    BEFORE UPDATE ON deals
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

ALTER TABLE deals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Deals are viewable by authenticated users" ON deals;
CREATE POLICY "Deals are viewable by authenticated users" ON deals
    FOR SELECT USING (auth.role() = 'authenticated');

DROP POLICY IF EXISTS "Deals are editable by authenticated users" ON deals;
CREATE POLICY "Deals are editable by authenticated users" ON deals
    FOR ALL USING (auth.role() = 'authenticated');
