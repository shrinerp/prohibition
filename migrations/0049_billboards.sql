-- Billboards an admin has placed beside the road in the driving game.
-- A board is either painted lettering (line1..line3 in one of the game's sign styles) or a
-- sponsor's own artwork (image_key names the file in the BILLBOARD_IMAGES bucket).
-- `sponsor` is for the admin's own records and is never sent to players.

CREATE TABLE IF NOT EXISTS billboards (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  sponsor    TEXT    NOT NULL,
  style      TEXT    NOT NULL DEFAULT 'advert' CHECK (style IN ('temperance', 'law', 'advert')),
  line1      TEXT,
  line2      TEXT,
  line3      TEXT,
  image_key  TEXT,
  active     INTEGER NOT NULL DEFAULT 1,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  CHECK (line1 IS NOT NULL OR image_key IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_billboards_active ON billboards(active);
