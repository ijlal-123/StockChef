-- Refresh the policy that lets a newly authenticated signup create its business.
-- Run this in Supabase SQL editor if signup shows:
-- "new row violates row-level security policy for table businesses"

DROP POLICY IF EXISTS "Businesses are insertable by authenticated users" ON businesses;

CREATE POLICY "Businesses are insertable by authenticated users" ON businesses
    FOR INSERT
    TO authenticated
    WITH CHECK (auth.uid() IS NOT NULL);

GRANT INSERT, SELECT, UPDATE ON businesses TO authenticated;
