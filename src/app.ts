import 'reflect-metadata';
import { CallHandler, ExecutionContext, Injectable, Module, NestInterceptor } from '@nestjs/common';
import { APP_GUARD, APP_INTERCEPTOR, NestFactory } from '@nestjs/core';
import { ExpressAdapter } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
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

  // API docs at /api/docs (JSON at /api/docs-json). The page loads Swagger UI
  // from a CDN, so it also works on Vercel without bundling its files.
  const docs = SwaggerModule.createDocument(
    app,
    new DocumentBuilder()
      .setTitle('Talabatak demo API')
      .setDescription(
        'Backend for the Talabatak food delivery app. Log in with phone 0912345678 and ' +
          'password password123, copy the token and press Authorize.',
      )
      .setVersion('1.0.0')
      .addBearerAuth()
      .build(),
  );
  const ui = 'https://cdn.jsdelivr.net/npm/swagger-ui-dist@5';
  SwaggerModule.setup('api/docs', app, docs, {
    customSiteTitle: 'Talabatak API docs',
    customCssUrl: `${ui}/swagger-ui.css`,
    customJs: [`${ui}/swagger-ui-bundle.js`, `${ui}/swagger-ui-standalone-preset.js`],
    swaggerOptions: { persistAuthorization: true },
  });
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
