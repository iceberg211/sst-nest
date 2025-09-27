import serverlessExpress from '@vendia/serverless-express';
import type { APIGatewayProxyHandler } from 'aws-lambda';
import type { Express } from 'express';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configureApp } from './app.bootstrap';

let cachedHandler: APIGatewayProxyHandler | null = null;

async function bootstrapServer(): Promise<APIGatewayProxyHandler> {
  const app = await NestFactory.create(AppModule);
  configureApp(app);
  await app.init();
  const expressApp = app.getHttpAdapter().getInstance() as Express;
  return serverlessExpress({ app: expressApp }) as APIGatewayProxyHandler;
}

export const handler: APIGatewayProxyHandler = async (
  event,
  context,
  callback,
) => {
  cachedHandler = cachedHandler ?? (await bootstrapServer());
  return cachedHandler(event, context, callback);
};
