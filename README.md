# Talabatak API

The demo backend for [Talabatak](https://github.com/AbdulrahmanAlkhawwam/talabatak), a
food-ordering app. A small NestJS server with sample shops, dishes, orders and one demo
account, made to run on **Vercel** (or locally) with no setup beyond an optional Redis database.

- **Demo account:** phone `0912345678`, password `password123`. It is shared, so it cannot be
  renamed or deleted, and the server restores it if the saved data ever loses it.
- **Sign-up codes:** the server sends no text messages. It returns each six-digit code in its
  answer, and the app shows it on the code screen (set `SHOW_OTP=false` to stop that).
- **Pictures:** 34 generated shop and dish pictures, served as static files.
- **Docs:** interactive Swagger docs at [`/api/docs`](https://talabatak-api.vercel.app/api/docs)
  (OpenAPI JSON at `/api/docs-json`). Log in, copy the token and press **Authorize**.
- **Live:** https://talabatak-api.vercel.app/api

## Deploy on Vercel

1. Push this repository to GitHub, then in Vercel choose **Add New → Project** and import it.
   `vercel.json` sets the build, the function and the routes, so keep the defaults.
2. Under **Settings → Environment Variables** add `TOKEN_SECRET`: any long random string.
3. Recommended: **Storage → Create → Neon** (Postgres, free plan) and connect it to the
   project. It adds `DATABASE_URL`, which gives every request the same, lasting data
   (the API creates its table on first use). Upstash Redis works too.
4. Deploy, then open `https://<your-project>.vercel.app/api`. It should answer:

   ```json
   {"name":"Talabatak demo API","ok":true,"sharedStorage":true}
   ```

5. Build the app with `HOST=https://<your-project>.vercel.app` (see the app's README).

| Variable | Needed | Purpose |
|---|---|---|
| `TOKEN_SECRET` | yes | Signs the login tokens |
| `DATABASE_URL` (or `POSTGRES_URL`) | recommended | Postgres storage (Neon) |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | alternative | Upstash Redis storage (also read as `UPSTASH_REDIS_REST_URL` / `_TOKEN`) |
| `SHOW_OTP` | no | `false` hides sign-up codes from the answers |
| `STORE_KEY` | no | Redis key for the data, default `talabatak:db` |

### Why a database

Vercel runs the API as functions with no lasting disk, and two requests may reach two different
instances. Login tokens are signed and carry the account, so logging in and the demo account
always work. But without a database each instance keeps its own copy of the data in `/tmp`, which
Vercel wipes from time to time: new accounts, orders and favourites can vanish or show up on
only some requests, and the health check reports `"sharedStorage":false`.

## Run locally

Needs Node.js 20 or newer.

```bash
npm install
npm start
```

The API listens on `http://localhost:8000/api` (set `PORT` to change it) and keeps its data in
`data/db.json`. Delete that file to start again from the sample data.

From an Android emulator the app reaches it at `10.0.2.2:8000`. From a phone on USB, run
`adb reverse tcp:8000 tcp:8000` and use `localhost:8000`.

## Tests

```bash
npm test                                                       # starts a local server with fresh data
API_URL=https://talabatak-api.vercel.app npm run test:live     # checks a deployment
```

They cover login, every catalogue route, pictures, the docs, the whole sign-up with codes,
orders, favourites, profile updates, logout and account deletion. Accounts they create are
deleted. GitHub Actions (`.github/workflows/test.yml`) runs them on every push; after a push
to `main` it waits until production serves that commit (the health check reports it) and runs
them again live. They also run against production every day.

## Endpoints

All under `/api`. Every route except `GET /`, login and sign-up needs
`Authorization: Bearer <token>`. Answers that change the account (verification, a new code,
a profile update) include a fresh `token`.

| Method | Path | Purpose |
|---|---|---|
| GET | `/` | Health check |
| POST | `/login` | Log in; returns the user and a token |
| POST | `/register` | Create an account; returns the user, a token and the demo `otp` |
| POST | `/register/otp` | Check the code |
| POST | `/register/resend` | Send a new code; returns the demo `otp` |
| POST | `/logout` | End the session |
| GET, PUT, DELETE | `/profile` | Read, update or delete the account |
| GET | `/type`, `/type/:shopId/store` | Shop types |
| GET | `/category` | Dish categories |
| GET | `/store`, `/store/:id`, `/store/:typeId/type` | Shops |
| POST | `/store/search`, `/product/search` | Search |
| GET | `/product/:shopId/store` | A shop's dishes |
| GET, POST | `/order` | List or place orders |
| DELETE | `/order/cancelled/:id` | Cancel a pending order |
| GET | `/favorite`, `/favorite/isFavorite/:id` | Favourites |
| POST, DELETE | `/favorite/:id` | Add or remove a favourite |
| GET | `/images/...` | Shop and dish pictures |

## Project layout

```
src/app.ts          Nest module, global guard and the app factory
src/main.ts         local server
src/serverless.ts   Vercel handler (api/index.js loads it)
src/controllers.ts  every route
src/db.service.ts   data, users and sessions
src/store.ts        storage: Postgres, Upstash Redis, or a JSON file
test/api.test.mjs   end-to-end tests (Node's test runner)
src/tokens.ts       signed tokens and sign-up codes
src/seed.ts         sample shops, dishes and the demo account
public/images/      the pictures
scripts/make_images.py   draws the pictures (needs Pillow)
```

To redraw the pictures and refresh the app's bundled copy:

```bash
python3 scripts/make_images.py ../talabatak
```

## License

[MIT](LICENSE)
