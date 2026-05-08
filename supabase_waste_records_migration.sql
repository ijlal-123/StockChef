-- ================================================================
-- StockChef POS - WASTE RECORDS MIGRATION
-- Adds persisted waste logs for expiry/waste management v1.
-- ================================================================

CREATE TABLE IF NOT EXISTS waste_records (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    product_id UUID REFERENCES products(id) ON DELETE SET NULL,
    product_name TEXT NOT NULL,
    batch_id UUID REFERENCES product_batches(id) ON DELETE SET NULL,
    batch_number TEXT,
    quantity DECIMAL(12,3) NOT NULL,
    reason TEXT NOT NULL CHECK (reason IN ('expired', 'spoiled', 'damaged', 'returned', 'overproduction', 'other')),
    estimated_loss DECIMAL(12,2) NOT NULL DEFAULT 0,
    note TEXT,
    recorded_by UUID REFERENCES users(id) ON DELETE SET NULL,
    recorded_by_name TEXT,
    recorded_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,

    CONSTRAINT waste_records_quantity_positive CHECK (quantity > 0),
    CONSTRAINT waste_records_loss_non_negative CHECK (estimated_loss >= 0)
);

CREATE INDEX IF NOT EXISTS idx_waste_records_product_id ON waste_records(product_id);
CREATE INDEX IF NOT EXISTS idx_waste_records_batch_id ON waste_records(batch_id);
CREATE INDEX IF NOT EXISTS idx_waste_records_reason ON waste_records(reason);
CREATE INDEX IF NOT EXISTS idx_waste_records_recorded_at ON waste_records(recorded_at);

DROP TRIGGER IF EXISTS update_waste_records_updated_at ON waste_records;
CREATE TRIGGER update_waste_records_updated_at
    BEFORE UPDATE ON waste_records
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

ALTER TABLE waste_records ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Waste records are viewable by authenticated users" ON waste_records;
CREATE POLICY "Waste records are viewable by authenticated users" ON waste_records
    FOR SELECT USING (auth.role() = 'authenticated');

DROP POLICY IF EXISTS "Waste records are editable by authenticated users" ON waste_records;
CREATE POLICY "Waste records are editable by authenticated users" ON waste_records
    FOR ALL USING (auth.role() = 'authenticated');
