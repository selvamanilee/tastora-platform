import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { IN_MEMORY } from '@tastora/config';
import { Logger } from 'nestjs-pino';
import { RedisService } from './cache/redis.service';
import { ENV, type Env } from './config/config.module';
import { measureRequests } from './metrics/request-metrics';
import { SocketIoAdapter } from './realtime/socket-io.adapter';

/** Everything main.ts and the integration tests must set up identically. */
export function configureApp(app: NestExpressApplication): Env {
  const env = app.get<Env>(ENV);

  app.useLogger(app.get(Logger));
  // One proxy hop (Nginx) in front, so rate limits see the client's address.
  // Loopback and private peers only: a direct client cannot spoof X-Forwarded-For.
  app.set('trust proxy', 'loopback, linklocal, uniquelocal');
  app.use(measureRequests);
  app.use(helmet());
  app.use(cookieParser());
  app.enableCors({
    origin: env.CORS_ORIGINS,
    credentials: true,
    exposedHeaders: ['x-request-id'],
  });
  app.setGlobalPrefix('api/v1');
  const redis = env.REDIS_URL === IN_MEMORY ? null : app.get(RedisService);
  app.useWebSocketAdapter(new SocketIoAdapter(app, env.CORS_ORIGINS, redis));
  app.enableShutdownHooks();

  const document = SwaggerModule.createDocument(
    app,
    new DocumentBuilder().setTitle('Tastora API').setVersion('1').addBearerAuth().build(),
  );
  SwaggerModule.setup('api/docs', app, document);

  return env;
}
