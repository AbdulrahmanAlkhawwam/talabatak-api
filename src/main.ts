import { Logger } from '@nestjs/common';
import { networkInterfaces } from 'os';
import { createApp } from './app';

/** Local server: npm start. */
async function bootstrap() {
  const app = await createApp();
  const port = Number(process.env.PORT ?? 8000);
  await app.listen(port, '0.0.0.0');

  const log = new Logger('FlashyCart');
  const lan = Object.values(networkInterfaces())
    .flat()
    .find((i) => i && i.family === 'IPv4' && !i.internal)?.address;
  log.log(`API ready on http://localhost:${port}/api`);
  if (lan) log.log(`From a phone on the same Wi-Fi, set HOST="${lan}:${port}" in the app's .env`);
  log.log('Demo login: phone 0912345678, password password123 · sign-up codes are shown in the app');
}
bootstrap();
