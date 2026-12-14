CREATE TABLE IF NOT EXISTS teacher_list_entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  interview_id TEXT NOT NULL,
  submission_id TEXT NOT NULL,
  position INTEGER NOT NULL,
  teacher_name TEXT NOT NULL,
  subjects TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (interview_id) REFERENCES interviews(id)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_teacher_list_unique_entry
  ON teacher_list_entries (interview_id, teacher_name, subjects);

CREATE INDEX IF NOT EXISTS idx_teacher_list_interview_order
  ON teacher_list_entries (interview_id, id);
