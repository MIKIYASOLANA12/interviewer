CREATE TABLE IF NOT EXISTS interviews (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  interview_id TEXT NOT NULL,
  client_msg_id TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('user', 'model')),
  text TEXT NOT NULL,
  choices_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL,
  FOREIGN KEY (interview_id) REFERENCES interviews(id)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_messages_interview_client_msg
  ON messages (interview_id, client_msg_id);

CREATE INDEX IF NOT EXISTS idx_messages_interview_order
  ON messages (interview_id, id);
