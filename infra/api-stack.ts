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
      allowAllOutbound: false,
      description: 'Security group for Nest Lambda handlers',
    },
  );

  // Lambda 出站规则：允许 HTTPS 访问外部服务
  lambdaSecurityGroup.addEgressRule(
    ec2.Peer.anyIpv4(),
    ec2.Port.tcp(443),
    'Allow HTTPS outbound for external API calls',
  );

  // Lambda 出站规则：允许访问 RDS PostgreSQL
  lambdaSecurityGroup.addEgressRule(
    cluster.cdk.cluster.connections.securityGroups[0],
    ec2.Port.tcp(5432),
    'Allow PostgreSQL connection to RDS',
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
