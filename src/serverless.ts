import type { IncomingMessage, ServerResponse } from 'http';
import { createApp } from './app';

type Handler = (req: IncomingMessage, res: ServerResponse) => void;

let server: Promise<Handler> | undefined;

/** Vercel entry point (api/index.js): the app is built once per instance. */
export default async function handler(req: IncomingMessage, res: ServerResponse) {
  server ??= createApp().then(async (app) => {
    await app.init();
    return app.getHttpAdapter().getInstance() as Handler;
  });
  (await server)(req, res);
}
