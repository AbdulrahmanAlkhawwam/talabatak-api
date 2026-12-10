# FlashyCart API

The demo backend for [FlashyCart](https://github.com/AbdulrahmanAlkhawwam/Prog_Lang-pro), a
food-ordering app. A small NestJS server with sample shops, dishes, orders and one demo
account, made to run on **Vercel** (or locally) with no setup beyond an optional Redis database.

- **Demo account:** phone `0912345678`, password `password123`
- **Sign-up codes:** the server sends no text messages. It returns each six-digit code in its
  answer, and the app shows it on the code screen (set `SHOW_OTP=false` to stop that).
- **Pictures:** 34 generated shop and dish pictures, served as static files.

## Deploy on Vercel

1. Push this repository to GitHub, then in Vercel choose **Add New → Project** and import it.
   `vercel.json` sets the build, the function and the routes, so keep the defaults.
2. Under **Settings → Environment Variables** add `TOKEN_SECRET`: any long random string.
3. Recommended: **Storage → Create → Upstash for Redis** (free plan) and connect it to the
   project. It adds `KV_REST_API_URL` and `KV_REST_API_TOKEN`, which give every request the
   same, lasting data.
4. Deploy, then open `https://<your-project>.vercel.app/api`. It should answer:

   ```json
   {"name":"FlashyCart demo API","ok":true,"sharedStorage":true}
   ```

5. Build the app with `HOST=https://<your-project>.vercel.app` (see the app's README).

| Variable | Needed | Purpose |
|---|---|---|
| `TOKEN_SECRET` | yes | Signs the login tokens |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | recommended | Upstash Redis storage (also read as `UPSTASH_REDIS_REST_URL` / `_TOKEN`) |
| `SHOW_OTP` | no | `false` hides sign-up codes from the answers |
| `STORE_KEY` | no | Redis key for the data, default `flashycart:db` |

### Why Redis

Vercel runs the API as functions with no lasting disk, and two requests may reach two different
instances. Login tokens are signed and carry the account, so logging in and the demo account
always work. But without Redis each instance keeps its own copy of the data in `/tmp`, which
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
src/store.ts        storage: Upstash Redis, or a JSON file
src/tokens.ts       signed tokens and sign-up codes
src/seed.ts         sample shops, dishes and the demo account
public/images/      the pictures
scripts/make_images.py   draws the pictures (needs Pillow)
```

To redraw the pictures and refresh the app's bundled copy:

```bash
python3 scripts/make_images.py ../Prog_Lang-pro
```

## License

[MIT](LICENSE)
