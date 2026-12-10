import 'reflect-metadata';
import { CallHandler, ExecutionContext, Injectable, Module, NestInterceptor } from '@nestjs/common';
import { APP_GUARD, APP_INTERCEPTOR, NestFactory } from '@nestjs/core';
import { ExpressAdapter } from '@nestjs/platform-express';
import { ServeStaticModule } from '@nestjs/serve-static';
import express from 'express';
import { join } from 'path';
import { concatMap } from 'rxjs';
import { AuthGuard } from './auth.guard';
import { AuthController, CatalogController, FavoriteController, HealthController, OrderController, ProfileController } from './controllers';
import { DbService } from './db.service';

/** Writes changed data to the store before the response goes out. */
@Injectable()
class SaveInterceptor implements NestInterceptor {
  constructor(private readonly db: DbService) {}

  intercept(_: ExecutionContext, next: CallHandler) {
    return next.handle().pipe(
      concatMap(async (body) => {
        await this.db.flush();
        return body;
      }),
    );
  }
}

@Module({
  // Pictures: GET /api/images/... On Vercel they are static files (see vercel.json).
  imports: process.env.VERCEL
    ? []
    : [ServeStaticModule.forRoot({ rootPath: join(__dirname, '..', 'public'), serveRoot: '/api' })],
  controllers: [HealthController, AuthController, ProfileController, CatalogController, OrderController, FavoriteController],
  providers: [
    DbService,
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_INTERCEPTOR, useClass: SaveInterceptor },
  ],
})
class AppModule {}

/** Builds the API. The express adapter is passed in so bundlers can trace it. */
export async function createApp() {
  const app = await NestFactory.create(AppModule, new ExpressAdapter(express()), {
    logger: process.env.VERCEL ? ['error', 'warn', 'log'] : undefined,
  });
  app.setGlobalPrefix('api');
  app.enableCors();
  const db = app.get(DbService);
  // Load the latest data before guards and handlers run.
  app.use(async (_req: unknown, _res: unknown, next: (error?: unknown) => void) => {
    try {
      await db.refresh();
      next();
    } catch (error) {
      next(error);
    }
  });
  return app;
}
