-- Run these SQL commands in your Supabase SQL Editor to create the real-world schema.
-- Note: If you already have the old tables, you might want to DROP them first or run this in a new project, 
-- or use ALTER TABLE commands. For a fresh start, you can run:
-- DROP TABLE IF EXISTS access_logs;
-- DROP TABLE IF EXISTS vehicles;

-- 1. Residents Table (For maintaining a registry of people in the society/building)
CREATE TABLE IF NOT EXISTS residents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    full_name TEXT NOT NULL,
    flat_number TEXT NOT NULL,
    contact_number TEXT,
    email TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW())
);

-- 2. Vehicles Table (Expanded for real-world use)
CREATE TABLE IF NOT EXISTS vehicles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    license_plate TEXT UNIQUE NOT NULL,
    resident_id UUID REFERENCES residents(id) ON DELETE SET NULL, -- Link to a resident if known
    owner_name TEXT,     -- Fallback if not linked to resident
    flat_number TEXT,    -- Fallback if not linked to resident
    contact_number TEXT, -- Fallback if not linked to resident
    vehicle_type TEXT DEFAULT 'Car', -- e.g., 'Car', 'Bike', 'Truck'
    is_active BOOLEAN DEFAULT TRUE,  -- To easily block a vehicle without deleting its record
    registered_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW())
);

-- 3. Access Logs Table (Expanded for security auditing)
CREATE TABLE IF NOT EXISTS access_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    license_plate TEXT NOT NULL,
    status TEXT NOT NULL, -- 'GRANTED', 'DENIED', 'MANUAL_OVERRIDE'
    access_time TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()),
    direction TEXT DEFAULT 'ENTRY', -- 'ENTRY', 'EXIT'
    gate_id TEXT DEFAULT 'MAIN_GATE_1', -- Identifies which boom barrier this is
    confidence_score FLOAT, -- OCR confidence score for auditing
    snapshot_url TEXT -- For later: store a link to the image crop of the plate
);

-- Optional: Create indexes for faster queries on large datasets
CREATE INDEX IF NOT EXISTS idx_vehicles_license_plate ON vehicles(license_plate);
CREATE INDEX IF NOT EXISTS idx_access_logs_plate ON access_logs(license_plate);
CREATE INDEX IF NOT EXISTS idx_access_logs_time ON access_logs(access_time DESC);
