-- Sample guests for the live demo so the organizer view isn't empty.
-- All addresses are @example.com. Remove with: DELETE FROM rsvps WHERE email LIKE '%@example.com';
INSERT OR IGNORE INTO rsvps (name, email, dietary, created_at, updated_at) VALUES
  ('Priya Mehta',  'priya.mehta@example.com',  'jain',       '2026-10-19T14:12:00.000Z', '2026-10-19T14:12:00.000Z'),
  ('Arjun Shah',   'arjun.shah@example.com',   'vegetarian', '2026-10-20T01:47:00.000Z', '2026-10-20T01:47:00.000Z'),
  ('Neha Jain',    'neha.jain@example.com',    'jain',       '2026-10-21T16:05:00.000Z', '2026-10-21T16:05:00.000Z'),
  ('Sam Rivera',   'sam.rivera@example.com',   'vegan',      '2026-10-22T23:30:00.000Z', '2026-10-24T02:10:00.000Z'),
  ('Kavya Doshi',  'kavya.doshi@example.com',  'jain',       '2026-10-25T18:22:00.000Z', '2026-10-25T18:22:00.000Z'),
  ('Rohan Kapoor', 'rohan.kapoor@example.com', 'vegetarian', '2026-10-28T13:58:00.000Z', '2026-10-28T13:58:00.000Z'),
  ('Maya Thomas',  'maya.thomas@example.com',  'vegan',      '2026-11-02T20:41:00.000Z', '2026-11-02T20:41:00.000Z');
