import { RemovalPolicy } from 'aws-cdk-lib';
import * as ec2 from 'aws-cdk-lib/aws-ec2';
import { Config, RDS, StackContext } from 'sst/constructs';

export function DatabaseStack({ app, stack }: StackContext) {
  const vpc = new ec2.Vpc(stack, 'AppVpc', {
    maxAzs: 3,
    natGateways: 1,
    subnetConfiguration: [
      {
        name: 'public-egress',
        subnetType: ec2.SubnetType.PUBLIC,
        cidrMask: 24,
      },
      {
        name: 'lambda',
        subnetType: ec2.SubnetType.PRIVATE_WITH_EGRESS,
        cidrMask: 24,
      },
      {
        name: 'data',
        subnetType: ec2.SubnetType.PRIVATE_ISOLATED,
        cidrMask: 24,
      },
    ],
  });

  const cluster = new RDS(stack, 'Database', {
    engine: 'postgresql16.1',
    defaultDatabaseName: `${app.name}_${app.stage}`,
    scaling: {
      autoPause: app.stage === 'prod' ? false : 15,
      minCapacity: 'ACU_2',
      maxCapacity: 'ACU_16',
    },
    cdk: {
      cluster: {
        vpc,
        vpcSubnets: {
          subnetGroupName: 'data',
        },
        deletionProtection: app.stage === 'prod',
      },
    },
  });

  cluster.cdk.cluster.applyRemovalPolicy(app.stage === 'prod' ? RemovalPolicy.RETAIN : RemovalPolicy.SNAPSHOT);

  const secret = cluster.cdk.cluster.secret!;

  const writerUrl = new Config.Secret(stack, 'DATABASE_WRITER_URL', `postgresql://${secret.secretValueFromJson('username')}:${secret.secretValueFromJson('password')}@${cluster.clusterEndpoint.hostname}:${cluster.clusterEndpoint.port}/${cluster.defaultDatabaseName}`);

  const readerEndpoint = cluster.cdk.cluster.clusterReadEndpoint;
  const readerUrl = new Config.Secret(stack, 'DATABASE_READER_URL', `postgresql://${secret.secretValueFromJson('username')}:${secret.secretValueFromJson('password')}@${readerEndpoint.hostname}:${readerEndpoint.port}/${cluster.defaultDatabaseName}`);

  const databaseName = new Config.Parameter(stack, 'DATABASE_NAME', cluster.defaultDatabaseName);

  stack.addOutputs({
    VpcId: vpc.vpcId,
    DbClusterArn: cluster.clusterArn,
    WriterEndpoint: cluster.clusterEndpoint.hostname,
    ReaderEndpoint: readerEndpoint.hostname,
  });

  return {
    vpc,
    cluster,
    writerUrl,
    readerUrl,
    databaseName,
  } as const;
}
