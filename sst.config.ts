import { SSTConfig } from 'sst';
import { ApiStack } from './infra/api-stack';
import { DatabaseStack } from './infra/database-stack';

export default {
  config(_input) {
    return {
      name: 'sst-nest',
      region: 'ap-southeast-1',
    };
  },
  stacks(app) {
    app.stack(DatabaseStack).stack(ApiStack);
  },
} satisfies SSTConfig;
