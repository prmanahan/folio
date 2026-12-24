-- Granted patents shown on the resume (#5142). Fixed reference data: seeded
-- here, with no admin CRUD. The runner applies this once, so the two rows are
-- inserted once.
--
-- Forward-only. Creates one table and alters no existing one.
CREATE TABLE patents (
    id INTEGER PRIMARY KEY,
    number TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    granted TEXT NOT NULL,
    assignee TEXT NOT NULL
) STRICT;

INSERT INTO patents (id, number, title, granted, assignee) VALUES
    (1, 'US 7,685,595 B1', 'Browser-controlled installation of software on remote computer system', '2010', 'IBM'),
    (2, 'US 8,904,379 B2', 'Centrally Controlled Proximity Based Software Installation', '2014', 'IBM');
