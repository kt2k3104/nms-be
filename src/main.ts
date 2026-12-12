import { RealtimeService } from './modules/realtime/realtime.service';
import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { validateAuthConfig } from './modules/auth/auth.config';
import { requestContext } from './common/security/request-context';
import { AppModule } from './app.module';

async function bootstrap() {
  validateAuthConfig();
  if (
    process.env.COLLECTOR_LEGACY_ENABLED === 'true' &&
    (process.env.COLLECTOR_KEY || '').length < 24
  )
    throw new Error('Legacy collector key must be at least 24 characters');

  const app = await NestFactory.create(AppModule);

  const proxyHops = process.env.TRUST_PROXY_HOPS || '0';

  if (!['0', '1'].includes(proxyHops))
    throw new Error('TRUST_PROXY_HOPS must be 0 or 1');

  if (proxyHops === '1')
    app.getHttpAdapter().getInstance().set('trust proxy', 1);

  app.use(requestContext);

  app.setGlobalPrefix('api/v1');

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  const allowedOrigins = (process.env.CORS_ORIGIN || 'http://localhost:3000')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.enableCors({
    origin: allowedOrigins,
  });

  app.enableShutdownHooks();

  const doc = SwaggerModule.createDocument(
    app,
    new DocumentBuilder()
      .setTitle('Network Monitoring System')
      .setVersion('0.3.0')
      .addBearerAuth()
      .build(),
  );

  SwaggerModule.setup('api/docs', app, doc);

  app.get(RealtimeService).attach(app.getHttpServer(), allowedOrigins);

  await app.listen(Number(process.env.APP_PORT || 9000), '0.0.0.0');
}
bootstrap();
