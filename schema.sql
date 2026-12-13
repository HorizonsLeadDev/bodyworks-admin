CREATE TABLE IF NOT EXISTS docs (col TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY (col, id));
-- Reports look rows up by day; without this every report reads the whole collection, which eats D1's free daily read allowance.
CREATE INDEX IF NOT EXISTS docs_day ON docs (col, json_extract(data, '$.day'));
