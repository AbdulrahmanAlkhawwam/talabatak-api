import 'reflect-metadata';
import { Logger, Module } from '@nestjs/common';
import { APP_GUARD, NestFactory } from '@nestjs/core';
import { ServeStaticModule } from '@nestjs/serve-static';
import { networkInterfaces } from 'os';
import { join } from 'path';
import { AuthGuard } from './auth.guard';
import { AuthController, CatalogController, FavoriteController, OrderController, ProfileController } from './controllers';
import { DbService } from './db.service';

@Module({
  imports: [
    // Images: GET /api/images/... (the app asks for http://HOST/api/<image path>)
    ServeStaticModule.forRoot({ rootPath: join(__dirname, '..', 'public'), serveRoot: '/api' }),
  ],
  controllers: [AuthController, ProfileController, CatalogController, OrderController, FavoriteController],
  providers: [DbService, { provide: APP_GUARD, useClass: AuthGuard }],
})
class AppModule {}

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.setGlobalPrefix('api');
  const port = Number(process.env.PORT ?? 8000);
  await app.listen(port, '0.0.0.0');

  const log = new Logger('FlashyCart');
  const lan = Object.values(networkInterfaces())
    .flat()
    .find((i) => i && i.family === 'IPv4' && !i.internal)?.address;
  log.log(`API ready on http://localhost:${port}/api`);
  if (lan) log.log(`From a phone on the same Wi-Fi, set HOST="${lan}:${port}" in the app's .env`);
  log.log('Demo login: phone 0912345678, password password123 · sign-up code: 123456');
}
bootstrap();
