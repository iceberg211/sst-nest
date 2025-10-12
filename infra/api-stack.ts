import * as ec2 from 'aws-cdk-lib/aws-ec2';
import { Api, StackContext, use } from 'sst/constructs';
import { DatabaseStack } from './database-stack';

export function ApiStack({ stack }: StackContext) {
  const { vpc, cluster, writerUrl, readerUrl, databaseName } =
    use(DatabaseStack);

  const lambdaSecurityGroup = new ec2.SecurityGroup(
    stack,
    'ApiLambdaSecurityGroup',
    {
      vpc,
      allowAllOutbound: true,
      description: 'Security group for Nest Lambda handlers',
    },
  );

  // RDS 入站规则：允许来自 Lambda 的连接
  cluster.cdk.cluster.connections.allowDefaultPortFrom(
    lambdaSecurityGroup,
    'Allow Lambda to connect to RDS',
  );

  const api = new Api(stack, 'RestApi', {
    defaults: {
      function: {
        runtime: 'nodejs20.x',
        timeout: 20,
        memorySize: 1024,
        bind: [writerUrl, readerUrl, databaseName],
        vpc,
        vpcSubnets: {
          subnetGroupName: 'private',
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
