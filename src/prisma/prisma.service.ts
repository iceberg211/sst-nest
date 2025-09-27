import {
  INestApplication,
  Injectable,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  readonly reader: PrismaClient;

  constructor() {
    super();
    const readerUrl = process.env.DATABASE_READER_URL;
    this.reader = readerUrl
      ? new PrismaClient({ datasources: { db: { url: readerUrl } } })
      : this;
  }

  async onModuleInit() {
    await this.$connect();
    if (this.reader !== this) {
      await this.reader.$connect();
    }
  }

  async onModuleDestroy() {
    await this.$disconnect();
    if (this.reader !== this) {
      await this.reader.$disconnect();
    }
  }

  async enableShutdownHooks(app: INestApplication) {
    this.$on('beforeExit', async () => {
      await app.close();
    });
  }
}
