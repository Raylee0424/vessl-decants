import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { openDb } from '../server/db.js'
import * as constants from '../shared/constants.js'

test('CAPS is gone and the color rule is exported', () => {
  assert.equal('CAPS' in constants, false)
  assert.deepEqual(constants.BOTTLE_COLORS, ['silver', 'gold', 'black', 'midnight'])
  assert.equal(constants.COLOR_SIZE, 10)
})

test('a version 2 database with orders upgrades to version 4 and keeps everything', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vessl-mig3-'))
  try {
    openDb(dir).close()
    // Turn the fresh database back into a version 2 one: old order_items table, gold/silver only, cap required.
    const old = new DatabaseSync(path.join(dir, 'vessl.db'))
    old.exec('PRAGMA foreign_keys = ON')
    old.exec(`
      DROP TABLE order_items;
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
      ALTER TABLE orders DROP COLUMN discount;
      PRAGMA user_version = 2;
    `)
    old.exec("INSERT INTO fragrances (slug, brand, name, created_at, updated_at) VALUES ('a', 'A', 'B', 'x', 'x')")
    const mkOrder = (n) => Number(old.prepare(`INSERT INTO orders (reference, idem_key, payload_hash, name, mobile, method, total, created_at)
      VALUES (?, ?, 'h', 'Ana', '1234567', 'meetup', 100, 'x')`).run(`VD-${n}`, `key-${n}`).lastInsertRowid)
    const o1 = mkOrder(1)
    const o2 = mkOrder(2)
    const item = old.prepare('INSERT INTO order_items (order_id, fragrance_id, name, brand, size, cap, qty, price) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    item.run(o1, 1, 'B', 'A', 2, 'gold', 2, 300)
    item.run(o1, 1, 'B', 'A', 10, 'silver', 1, 900)
    item.run(o2, null, 'Gone', 'Z', 5, 'gold', 3, 500)
    const gap = Number(item.run(o2, 1, 'Temp', 'T', 5, 'silver', 1, 1).lastInsertRowid)
    old.prepare('DELETE FROM order_items WHERE id = ?').run(gap)
    const before = old.prepare('SELECT * FROM order_items ORDER BY id').all().map((r) => ({ ...r }))
    old.close()

    const db = openDb(dir)
    assert.equal(db.prepare('PRAGMA user_version').get().user_version, 4)
    assert.equal(db.prepare('PRAGMA foreign_keys').get().foreign_keys, 1)
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), [])
    assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok')
    const after = db.prepare('SELECT * FROM order_items ORDER BY id').all().map((r) => ({ ...r }))
    assert.deepEqual(after, before, 'ids, rows and old gold/silver values at any size are kept')
    assert.equal(db.prepare('SELECT count(*) AS n FROM orders').get().n, 2)
    assert.ok(db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'index' AND name = 'order_items_order' AND tbl_name = 'order_items'").get())
    assert.equal(db.prepare("SELECT count(*) AS n FROM sqlite_master WHERE name LIKE 'order_items%' AND type = 'table'").get().n, 1)
    const fks = db.prepare("PRAGMA foreign_key_list('order_items')").all()
    assert.deepEqual(fks.map((f) => [f.from, f.table, f.on_delete]).sort(), [['fragrance_id', 'fragrances', 'SET NULL'], ['order_id', 'orders', 'CASCADE']])
    // Autoincrement keeps counting past the deleted row.
    const next = Number(db.prepare("INSERT INTO order_items (order_id, name, brand, size, cap, qty, price) VALUES (?, 'n', 'b', 2, NULL, 1, 10)").run(o1).lastInsertRowid)
    assert.ok(next > gap, `next id ${next} must exceed ${gap}`)
    for (const c of ['silver', 'gold', 'black', 'midnight']) {
      db.prepare("INSERT INTO order_items (order_id, name, brand, size, cap, qty, price) VALUES (?, 'n', 'b', 10, ?, 1, 10)").run(o1, c)
    }
    assert.throws(() => db.prepare("INSERT INTO order_items (order_id, name, brand, size, cap, qty, price) VALUES (?, 'n', 'b', 10, 'bronze', 1, 10)").run(o1), /CHECK/)
    // Set-null and cascade still work.
    db.prepare('DELETE FROM fragrances WHERE id = 1').run()
    assert.equal(db.prepare('SELECT count(*) AS n FROM order_items WHERE fragrance_id IS NOT NULL').get().n, 0)
    db.prepare('DELETE FROM orders WHERE id = ?').run(o2)
    assert.equal(db.prepare('SELECT count(*) AS n FROM order_items WHERE order_id = ?').get(o2).n, 0)
    db.close()
    openDb(dir).close()
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})

test('a version 3 database with an order upgrades to version 4 with discount 0', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vessl-mig4-'))
  try {
    openDb(dir).close()
    const old = new DatabaseSync(path.join(dir, 'vessl.db'))
    old.exec('ALTER TABLE orders DROP COLUMN discount; PRAGMA user_version = 3;')
    old.exec(`INSERT INTO orders (reference, idem_key, payload_hash, name, mobile, method, total, created_at)
      VALUES ('VD-OLD', 'k', 'h', 'Ana', '1234567', 'meetup', 700, 'x')`)
    old.close()
    const db = openDb(dir)
    assert.equal(db.prepare('PRAGMA user_version').get().user_version, 4)
    const o = db.prepare('SELECT * FROM orders').get()
    assert.equal(o.reference, 'VD-OLD'); assert.equal(o.total, 700); assert.equal(o.discount, 0)
    assert.throws(() => db.prepare('UPDATE orders SET discount = -1').run(), /CHECK/)
    db.close()
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})
