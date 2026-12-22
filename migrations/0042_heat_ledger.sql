-- Add heat_delta to ledger_entries so every heat change is auditable
ALTER TABLE ledger_entries ADD COLUMN heat_delta INTEGER;
