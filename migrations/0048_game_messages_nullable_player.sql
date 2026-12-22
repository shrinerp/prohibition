-- game_messages.player_id must allow NULL for server-generated system messages
-- (market shocks, season announcements) that don't belong to any player.
-- SQLite cannot ALTER COLUMN, so we recreate the table preserving all data.

CREATE TABLE game_messages_new (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  game_id    TEXT    NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  player_id  INTEGER          REFERENCES game_players(id) ON DELETE CASCADE,
  message    TEXT    NOT NULL,
  is_system  INTEGER NOT NULL DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO game_messages_new (id, game_id, player_id, message, is_system, created_at)
  SELECT id, game_id, player_id, message, is_system, created_at FROM game_messages;

DROP TABLE game_messages;
ALTER TABLE game_messages_new RENAME TO game_messages;

CREATE INDEX game_messages_poll ON game_messages(game_id, id);
