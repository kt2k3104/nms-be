import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';

async function bootstrap() {
  if (
    (process.env.TOKEN_JWT_SECRET_KEY || '').length < 32 ||
    (process.env.COLLECTOR_KEY || '').length < 24
  )
    throw new Error('Set TOKEN_JWT_SECRET_KEY (>=32) and COLLECTOR_KEY (>=24)');

  const app = await NestFactory.create(AppModule);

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
      .setVersion('0.2.0')
      .addBearerAuth()
      .build(),
  );

  SwaggerModule.setup('api/docs', app, doc);

  await app.listen(Number(process.env.APP_PORT || 9000), '0.0.0.0');
}
bootstrap();
