ALTER TABLE gusts ADD COLUMN invited INTEGER NOT NULL DEFAULT 0;
CREATE INDEX gusts_invited ON gusts(invited) WHERE invited=1;
