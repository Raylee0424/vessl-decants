import { DatabaseSync } from 'node:sqlite'
import fs from 'node:fs'
import path from 'node:path'

const MIGRATIONS = [
  `
  CREATE TABLE fragrances (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT NOT NULL UNIQUE CHECK (length(slug) BETWEEN 1 AND 120),
    brand TEXT NOT NULL CHECK (length(brand) BETWEEN 1 AND 100),
    name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 100),
    concentration TEXT NOT NULL DEFAULT '' CHECK (concentration IN ('', 'EDC', 'EDT', 'EDP', 'Parfum', 'Extrait')),
    family TEXT NOT NULL DEFAULT '' CHECK (family IN ('', 'Woody', 'Floral', 'Fresh', 'Amber/Gourmand')),
    seasons TEXT NOT NULL DEFAULT '[]',
    notes TEXT NOT NULL DEFAULT '{"top":[],"heart":[],"base":[]}',
    longevity INTEGER CHECK (longevity IS NULL OR longevity BETWEEN 1 AND 5),
    sillage INTEGER CHECK (sillage IS NULL OR sillage BETWEEN 1 AND 5),
    description TEXT NOT NULL DEFAULT '' CHECK (length(description) <= 2000),
    image TEXT,
    price_2 INTEGER CHECK (price_2 IS NULL OR price_2 BETWEEN 1 AND 1000000),
    price_5 INTEGER CHECK (price_5 IS NULL OR price_5 BETWEEN 1 AND 1000000),
    price_10 INTEGER CHECK (price_10 IS NULL OR price_10 BETWEEN 1 AND 1000000),
    in_stock INTEGER NOT NULL DEFAULT 1 CHECK (in_stock IN (0, 1)),
    featured INTEGER NOT NULL DEFAULT 0 CHECK (featured IN (0, 1)),
    published INTEGER NOT NULL DEFAULT 0 CHECK (published IN (0, 1)),
    fragrantica_url TEXT NOT NULL DEFAULT '' CHECK (length(fragrantica_url) <= 300),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    reference TEXT NOT NULL UNIQUE,
    idem_key TEXT NOT NULL UNIQUE,
    payload_hash TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'confirmed', 'completed', 'cancelled')),
    name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 100),
    mobile TEXT NOT NULL CHECK (length(mobile) BETWEEN 1 AND 30),
    email TEXT NOT NULL DEFAULT '' CHECK (length(email) <= 120),
    method TEXT NOT NULL CHECK (method IN ('delivery', 'meetup')),
    address TEXT NOT NULL DEFAULT '' CHECK (length(address) <= 300),
    meetup_place TEXT NOT NULL DEFAULT '' CHECK (length(meetup_place) <= 200),
    note TEXT NOT NULL DEFAULT '' CHECK (length(note) <= 500),
    total INTEGER NOT NULL CHECK (total >= 0),
    created_at TEXT NOT NULL
  );
  CREATE INDEX orders_status ON orders (status, id);
  CREATE TABLE order_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
    fragrance_id INTEGER REFERENCES fragrances (id) ON DELETE SET NULL,
    name TEXT NOT NULL,
    brand TEXT NOT NULL,
    size INTEGER NOT NULL CHECK (size IN (2, 5, 10)),
    cap TEXT NOT NULL CHECK (cap IN ('gold', 'silver')),
    qty INTEGER NOT NULL CHECK (qty BETWEEN 1 AND 10),
    price INTEGER NOT NULL CHECK (price BETWEEN 1 AND 1000000)
  );
  CREATE INDEX order_items_order ON order_items (order_id);
  CREATE TABLE sessions (
    token_hash TEXT PRIMARY KEY,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
  );
  CREATE TABLE settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
  `,
  `
  ALTER TABLE fragrances ADD COLUMN profile TEXT NOT NULL DEFAULT '{"accords":[],"longevity":"","sillage":"","day":null,"seasonLevels":null}';
  `,
  // v3: bottle color only for 10 ml, so cap becomes nullable and allows four colors. Old rows keep their value.
  // order_items is a leaf table (nothing references it), so drop and rename is safe with foreign keys on.
  `
  CREATE TABLE order_items_v3 (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
    fragrance_id INTEGER REFERENCES fragrances (id) ON DELETE SET NULL,
    name TEXT NOT NULL,
    brand TEXT NOT NULL,
    size INTEGER NOT NULL CHECK (size IN (2, 5, 10)),
    cap TEXT CHECK (cap IS NULL OR cap IN ('silver', 'gold', 'black', 'midnight')),
    qty INTEGER NOT NULL CHECK (qty BETWEEN 1 AND 10),
    price INTEGER NOT NULL CHECK (price BETWEEN 1 AND 1000000)
  );
  INSERT INTO order_items_v3 (id, order_id, fragrance_id, name, brand, size, cap, qty, price)
    SELECT id, order_id, fragrance_id, name, brand, size, cap, qty, price FROM order_items ORDER BY id;
  -- Keep the id counter, even past deleted rows. sqlite_sequence has no unique key, so replace by hand.
  CREATE TEMP TABLE keep_seq AS SELECT COALESCE((SELECT seq FROM sqlite_sequence WHERE name = 'order_items'), 0) AS seq;
  DELETE FROM sqlite_sequence WHERE name = 'order_items_v3';
  INSERT INTO sqlite_sequence (name, seq) SELECT 'order_items_v3', seq FROM keep_seq WHERE seq > 0;
  DROP TABLE keep_seq;
  DROP TABLE order_items;
  ALTER TABLE order_items_v3 RENAME TO order_items;
  CREATE INDEX order_items_order ON order_items (order_id);
  `,
  // v4: buy two, get the third half price. total is after the discount; item prices stay undiscounted. Old orders get 0.
  `
  ALTER TABLE orders ADD COLUMN discount INTEGER NOT NULL DEFAULT 0 CHECK (discount >= 0);
  `,
]

export function openDb(dataDir) {
  fs.mkdirSync(dataDir, { recursive: true })
  const db = new DatabaseSync(path.join(dataDir, 'vessl.db'))
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;')
  const current = db.prepare('PRAGMA user_version').get().user_version
  for (let v = current; v < MIGRATIONS.length; v++) {
    db.exec('BEGIN')
    try {
      db.exec(MIGRATIONS[v])
      db.exec(`PRAGMA user_version = ${v + 1}`)
      if (db.prepare('PRAGMA foreign_key_check').all().length) throw new Error(`Migration ${v + 1} broke foreign keys.`)
      db.exec('COMMIT')
    } catch (err) {
      db.exec('ROLLBACK')
      throw err
    }
  }
  return db
}

export function tx(db, fn) {
  db.exec('BEGIN IMMEDIATE')
  try {
    const out = fn()
    db.exec('COMMIT')
    return out
  } catch (err) {
    try { db.exec('ROLLBACK') } catch {}
    throw err
  }
}

export const getSetting = (db, key) => db.prepare('SELECT value FROM settings WHERE key = ?').get(key)?.value ?? null
export const putSetting = (db, key, value) =>
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value)
