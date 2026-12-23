// The server repairs saved data that has lost the demo account. Runs on local
// files only, so it is skipped when the tests are pointed at a deployment.
import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PHONE = 912345678;
const dir = mkdtempSync(join(tmpdir(), 'talabatak-demo-'));
const file = join(dir, 'db.json');
after(() => rmSync(dir, { recursive: true, force: true }));

async function load(data) {
  writeFileSync(file, JSON.stringify(data));
  process.env.DATA_FILE = file;
  for (const name of ['DATABASE_URL', 'POSTGRES_URL', 'KV_REST_API_URL', 'UPSTASH_REDIS_REST_URL']) {
    delete process.env[name];
  }
  const { DbService } = await import('../dist/db.service.js');
  const db = new DbService();
  await db.refresh();
  return db;
}

const someone = { id: 5000, first_name: 'Some', last_name: 'One', phone: 944000111, password_hash: 'a:b', is_verified: 1, latitude: null, longitude: null };
const order = { id: 1, user_id: 5000, status: 'PENDING', items: [], created_at: '2026-12-01T00:00:00.000Z', updated_at: '2026-12-01T00:00:00.000Z' };

function assertRepaired(db) {
  const demo = db.data.users.find((u) => u.phone === PHONE);
  assert.equal(demo.id, 1);
  assert.equal(demo.first_name, 'Sam');
  assert.ok(db.checkPassword(demo, 'password123'));
  assert.equal(db.data.users.filter((u) => u.id === 1).length, 1);
  const ids = db.data.orders.map((o) => o.id);
  assert.equal(new Set(ids).size, ids.length, 'order ids stay unique');
  assert.equal(db.data.orders.filter((o) => o.user_id === 1).length, 4);
  const saved = JSON.parse(readFileSync(file, 'utf8'));
  assert.ok(saved.users.some((u) => u.id === 1 && u.password_hash), 'the repair is saved');
}

describe('demo account repair', { skip: Boolean(process.env.API_URL) }, () => {
  test('a deleted demo account comes back and others are kept', async () => {
    const db = await load({ users: [someone], revoked: [], orders: [order], favorites: { 5000: [3] } });
    assertRepaired(db);
    assert.ok(db.data.users.some((u) => u.id === 5000));
    assert.deepEqual(db.data.favorites[5000], [3]);
  });

  test('one re-created from a token without a password is repaired', async () => {
    const ghost = { ...someone, id: 1, first_name: 'Changed', phone: PHONE, password_hash: '' };
    assertRepaired(await load({ users: [someone, ghost], revoked: [], orders: [order], favorites: {} }));
  });

  test('it wins over an account that took its number', async () => {
    const taker = { ...someone, phone: PHONE };
    assertRepaired(await load({ users: [taker], revoked: [], orders: [], favorites: {} }));
  });

  test('healthy data is left alone', async () => {
    const first = await load({ users: [], revoked: [], orders: [], favorites: {} });
    const before = JSON.stringify(first.data);
    const again = await load(first.data);
    assert.equal(JSON.stringify(again.data), before);
  });
});
