import { INestApplication, ValidationPipe } from '@nestjs/common';
import { PrismaService } from './prisma/prisma.service';

export async function configureApp(app: INestApplication) {
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  await app.get(PrismaService).enableShutdownHooks(app);
}
