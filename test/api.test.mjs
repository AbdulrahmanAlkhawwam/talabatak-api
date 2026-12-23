// End-to-end tests for the Talabatak API.
//
//   npm test                                         starts a local server with fresh data
//   API_URL=https://talabatak-api.vercel.app npm run test:live   checks a deployment
//
// Uses only Node's built-in test runner and fetch. Every account it creates is deleted.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const DEMO = { phone: '0912345678', password: 'password123' };
let base;
let close = async () => {};

before(async () => {
  if (process.env.API_URL) {
    base = process.env.API_URL.replace(/\/+$/, '');
    return;
  }
  const dir = mkdtempSync(join(tmpdir(), 'talabatak-test-'));
  process.env.DATA_FILE = join(dir, 'db.json');
  delete process.env.DATABASE_URL;
  delete process.env.POSTGRES_URL;
  delete process.env.KV_REST_API_URL;
  const { createApp } = await import('../dist/app.js');
  const app = await createApp();
  app.useLogger(false);
  await app.listen(0);
  base = (await app.getUrl()).replace('[::1]', 'localhost');
  close = async () => {
    await app.close();
    rmSync(dir, { recursive: true, force: true });
  };
});

after(() => close());

async function call(method, path, { body, token } = {}) {
  const res = await fetch(`${base}/api${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const type = res.headers.get('content-type') ?? '';
  return { status: res.status, type, data: type.includes('json') ? await res.json() : await res.text() };
}

const login = async (credentials = DEMO) => (await call('POST', '/login', { body: credentials })).data.token;
const newPhone = () => `09${Math.floor(10_000_000 + Math.random() * 89_999_999)}`;

describe('health and docs', () => {
  test('GET /api answers', async () => {
    const { status, data } = await call('GET', '');
    assert.equal(status, 200);
    assert.equal(data.ok, true);
    if (process.env.API_URL && process.env.EXPECT_SHARED !== 'false') {
      assert.equal(data.sharedStorage, true, 'deployment should use shared storage (database)');
    }
  });

  test('Swagger docs are served', async () => {
    const page = await call('GET', '/docs');
    assert.equal(page.status, 200);
    assert.match(page.data, /swagger/i);
    const spec = await call('GET', '/docs-json');
    assert.equal(spec.status, 200);
    assert.ok(spec.data.paths['/api/login'], 'login is documented');
  });
});

describe('login', () => {
  test('demo account logs in', async () => {
    const { status, data } = await call('POST', '/login', { body: DEMO });
    assert.equal(status, 200);
    assert.ok(data.token);
    assert.equal(data.user.first_name, 'Sam');
  });

  test('the shared demo account keeps its name and cannot be deleted', async () => {
    const token = await login();
    const { user } = (await call('GET', '/profile', { token })).data;
    const edited = await call('PUT', '/profile', {
      token,
      body: { first_name: 'Changed', last_name: 'Name', latitude: user.latitude, longitude: user.longitude },
    });
    assert.equal(edited.status, 200);
    assert.equal(edited.data.user.first_name, 'Sam');
    assert.equal((await call('DELETE', '/profile', { token })).status, 403);
    assert.ok(await login(), 'the demo account still logs in');
  });

  test('wrong password is refused', async () => {
    const { status } = await call('POST', '/login', { body: { ...DEMO, password: 'nope-nope' } });
    assert.equal(status, 401);
  });

  test('routes need a token', async () => {
    assert.equal((await call('GET', '/profile')).status, 401);
    assert.equal((await call('GET', '/profile', { token: 'forged.token' })).status, 401);
  });
});

describe('shops and dishes', () => {
  let token;
  before(async () => (token = await login()));

  test('types, categories and shops', async () => {
    for (const path of ['/type', '/category', '/store']) {
      const { status, data } = await call('GET', path, { token });
      assert.equal(status, 200, path);
      assert.ok(data.length > 0, path);
    }
  });

  test('a shop, its dishes and search', async () => {
    const shops = (await call('GET', '/store', { token })).data;
    const shop = (await call('GET', `/store/${shops[0].id}`, { token })).data;
    assert.equal(shop.id, shops[0].id);
    const dishes = (await call('GET', `/product/${shop.id}/store`, { token })).data;
    assert.ok(dishes.length > 0);
    const found = await call('POST', '/product/search', { token, body: { product_name: dishes[0].product_name.slice(0, 3) } });
    assert.ok(found.data.some((d) => d.id === dishes[0].id));
    const shopsFound = await call('POST', '/store/search', { token, body: { store_name: shop.store_name.slice(0, 3) } });
    assert.ok(shopsFound.data.some((s) => s.id === shop.id));
  });

  test('pictures are served as images', async () => {
    const shops = (await call('GET', '/store', { token })).data;
    const res = await fetch(`${base}/api/${String(shops[0].image).replace(/^\/+/, '')}`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') ?? '', /^image\//);
  });
});

describe('sign-up, orders and favourites with a new account', () => {
  const phone = newPhone();
  const password = 'secret123';
  let token;

  test('sign up, wrong code, new code, right code', async () => {
    const reg = await call('POST', '/register', { body: { first_name: 'Test', last_name: 'Runner', phone, password } });
    assert.equal(reg.status, 201);
    assert.match(reg.data.otp ?? '', /^\d{6}$/, 'demo server returns the code');
    assert.equal((await call('POST', '/register', { body: { first_name: 'Test', last_name: 'Runner', phone, password } })).status, 409);

    const resend = await call('POST', '/register/resend', { token: reg.data.token });
    assert.equal(resend.status, 200);
    const wrong = resend.data.otp === '000000' ? '111111' : '000000';
    assert.equal((await call('POST', '/register/otp', { token: resend.data.token, body: { otp: wrong } })).status, 400);
    const ok = await call('POST', '/register/otp', { token: resend.data.token, body: { otp: resend.data.otp } });
    assert.equal(ok.status, 200);
    token = ok.data.token;
    assert.equal((await call('GET', '/profile', { token })).data.user.is_verified, 1);
    assert.ok(await login({ phone, password }), 'the new account can log in');
  });

  test('place, list and cancel an order', async () => {
    const dish = (await call('GET', '/product/1/store', { token })).data[0];
    const placed = await call('POST', '/order', { token, body: [{ product_id: dish.id, quantity: 2 }] });
    assert.equal(placed.status, 201);
    // Several reads, so on a deployment more than one instance is likely asked.
    for (let i = 0; i < 3; i++) {
      const orders = (await call('GET', '/order', { token })).data;
      assert.ok(orders.some((o) => o.id === placed.data.id), `order seen on read ${i + 1}`);
    }
    assert.equal((await call('POST', '/order', { token, body: [] })).status, 400);
    assert.equal((await call('DELETE', `/order/cancelled/${placed.data.id}`, { token })).status, 200);
  });

  test('add, check and remove a favourite', async () => {
    assert.equal((await call('POST', '/favorite/1', { token })).status, 201);
    assert.equal((await call('GET', '/favorite/isFavorite/1', { token })).data.isFavorite, true);
    assert.ok((await call('GET', '/favorite', { token })).data.some((d) => d.id === 1));
    assert.equal((await call('DELETE', '/favorite/1', { token })).status, 200);
    assert.equal((await call('GET', '/favorite/isFavorite/1', { token })).data.isFavorite, false);
  });

  test('update the profile', async () => {
    const res = await call('PUT', '/profile', { token, body: { first_name: 'Tested', last_name: 'Runner', latitude: 33.5, longitude: 36.3 } });
    assert.equal(res.status, 200);
    assert.equal(res.data.user.first_name, 'Tested');
    token = res.data.token;
  });

  test('log out, then delete the account', async () => {
    const second = await login({ phone, password });
    assert.equal((await call('POST', '/logout', { token: second })).status, 200);
    assert.equal((await call('GET', '/profile', { token: second })).status, 401, 'logged-out token refused');
    assert.equal((await call('DELETE', '/profile', { token })).status, 200);
    assert.equal((await call('POST', '/login', { body: { phone, password } })).status, 401, 'account is gone');
  });
});
