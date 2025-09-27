import * as ec2 from 'aws-cdk-lib/aws-ec2';
import { Api, StackContext, use } from 'sst/constructs';
import { DatabaseStack } from './database-stack';

export function ApiStack({ stack }: StackContext) {
  const { vpc, cluster, writerUrl, readerUrl, databaseName } = use(DatabaseStack);

  const lambdaSecurityGroup = new ec2.SecurityGroup(stack, 'ApiLambdaSecurityGroup', {
    vpc,
    allowAllOutbound: true,
    description: 'Security group for Nest Lambda handlers',
  });

  cluster.cdk.cluster.connections.allowDefaultPortFrom(lambdaSecurityGroup);

  const api = new Api(stack, 'RestApi', {
    defaults: {
      function: {
        runtime: 'nodejs20.x',
        timeout: 20,
        memorySize: 1024,
        bind: [writerUrl, readerUrl, databaseName],
        vpc,
        vpcSubnets: {
          subnetGroupName: 'lambda',
        },
        securityGroups: [lambdaSecurityGroup],
        environment: {
          NODE_OPTIONS: '--enable-source-maps',
        },
      },
    },
    routes: {
      'ANY /{proxy+}': 'src/lambda.handler',
    },
  });

  stack.addOutputs({
    ApiEndpoint: api.url,
  });
}
