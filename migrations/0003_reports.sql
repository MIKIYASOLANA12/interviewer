CREATE TABLE IF NOT EXISTS interview_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  interview_id TEXT NOT NULL,
  is_partial INTEGER NOT NULL CHECK (is_partial IN (0, 1)),
  missing_topics_json TEXT NOT NULL DEFAULT '[]',
  report_text TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (interview_id) REFERENCES interviews(id)
);

CREATE INDEX IF NOT EXISTS idx_interview_reports_interview_id
  ON interview_reports (interview_id, id);
