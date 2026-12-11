-- One row per guest. Email is the identity: submitting again updates the row.
CREATE TABLE rsvps (
  id         INTEGER PRIMARY KEY,
  name       TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 100),
  email      TEXT NOT NULL UNIQUE COLLATE NOCASE,
  dietary    TEXT NOT NULL CHECK (dietary IN ('jain', 'vegetarian', 'vegan')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX rsvps_created_at ON rsvps (created_at);
