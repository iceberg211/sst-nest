import serverlessExpress from '@vendia/serverless-express';
import { Callback, Context, Handler } from 'aws-lambda';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configureApp } from './app.bootstrap';

let cachedHandler: Handler | null = null;

async function bootstrapServer(): Promise<Handler> {
  const app = await NestFactory.create(AppModule);
  await configureApp(app);
  await app.init();
  const expressApp = app.getHttpAdapter().getInstance();
  return serverlessExpress({ app: expressApp });
}

export const handler: Handler = async (
  event: unknown,
  context: Context,
  callback: Callback,
) => {
  cachedHandler = cachedHandler ?? (await bootstrapServer());
  return cachedHandler(event, context, callback);
};
