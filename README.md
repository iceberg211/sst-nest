# SST + Nest 单体服务方案

本项目构建了一个使用 NestJS 的无服务器（Serverless）API，借助 SST 部署到 AWS Lambda，并连接 AWS Aurora PostgreSQL Serverless v2（读写分离）。ORM 层采用 Prisma，整体以 PNPM 作为包管理工具。

## 项目目标

- 使用 Nest CLI 在单个仓库中初始化 Nest 应用，并实现一个示例 CRUD 模块。
- 通过 Prisma 连接 Aurora PostgreSQL Serverless，区分写入端点与只读端点。
- 使用 SST 配置基础设施：VPC、子网、Lambda、Aurora 集群以及 Secrets 管理。
- 保持本地开发体验：`pnpm` 管理依赖，`sst dev` 热部署，Prisma 迁移脚本可直接运行。

## 架构概览

- **NestJS on Lambda**：使用 SST 的 `Api` 构造将 NestJS 编译产物打包成单个 Lambda 函数，处理 REST 请求。
- **Aurora PostgreSQL Serverless v2**：部署一个集群，使用写端点负责事务写入，读端点负责查询；通过 SST 的 `Config.Secret` 暴露读写连接串。
- **Prisma ORM**：使用单一 `datasource` + `directUrl` 配置读写分离，并在 Nest 中提供自定义 `PrismaService`。
- **VPC 与网络**：单个 VPC 内设置 1 个公有子网组（用于 NAT Gateway）与 1 个私有子网组（Lambda 与 Aurora 部署在同一层），确保所有资源在同一网络中，延迟更低。
- **配置与密钥管理**：数据库凭据存放在 AWS Secrets Manager；通过 SST 的 `Config.Secret`/`Config.Parameter` 提供给运行时。

## 网络架构详解

SST 基于 AWS CDK 的 `ec2.Vpc` 构造会自动创建和配置以下网络资源，无需手动配置：

### 自动创建的网络组件

1. **Internet Gateway (IGW)**
   - 自动创建并附加到 VPC
   - 为公有子网提供互联网访问能力
   - 支持双向流量（入站和出站）

2. **NAT 网关**
   - 当前配置：`natGateways: 1`（单个 NAT 网关，成本优化）
   - 部署在公有子网中，使用弹性 IP
   - 为私有子网提供单向出站互联网访问
   - 可选配置：
     - `natGateways: 3` - 每个 AZ 一个（高可用，成本较高）
     - `natGateways: 0` - 不创建（完全隔离，无法访问外部服务）

3. **路由表**
   - **公有路由表**：自动包含 `0.0.0.0/0 → IGW` 路由
   - **私有路由表（Lambda 子网）**：包含 `0.0.0.0/0 → NAT Gateway` 路由
   - **隔离路由表（Data 子网）**：仅包含 VPC 本地路由，完全隔离
   - 子网自动关联到对应路由表

4. **安全组**
   - **Lambda 安全组（LambdaSG）**：在 `api-stack.ts` 中显式创建，精确的出站规则
     - 出站：HTTPS (TCP 443, 0.0.0.0/0) - 访问外部 API
     - 出站：PostgreSQL (TCP 5432, RDSSG) - 访问数据库
   - **RDS 安全组（RDSSG）**：自动创建，严格的入站规则
     - 入站：PostgreSQL (TCP 5432, LambdaSG) - 仅允许 Lambda 访问
   - 安全组规则确保 Lambda 可以连接数据库和外部 HTTPS 服务，数据库不直接暴露

### 网络拓扑

```
┌────────────────────────────────────────────────────────────┐
│                       VPC (3 AZ)                           │
│                                                            │
│  ┌──────────────────────────────────────────────────┐    │
│  │      Public Subnets (public)                     │    │
│  │  ┌─────────┐  ┌─────────┐  ┌─────────┐          │    │
│  │  │ AZ-1    │  │ AZ-2    │  │ AZ-3    │          │    │
│  │  │ NAT GW  │  │         │  │         │          │    │
│  │  └─────────┘  └─────────┘  └─────────┘          │    │
│  └──────────────────────────────────────────────────┘    │
│          ↑ IGW ↑                                          │
│          互联网                                            │
│                                                            │
│  ┌──────────────────────────────────────────────────┐    │
│  │  Private Subnets (private - PRIVATE_WITH_EGRESS) │    │
│  │  ┌────────────┐  ┌────────────┐  ┌────────────┐ │    │
│  │  │   AZ-1     │  │   AZ-2     │  │   AZ-3     │ │    │
│  │  │            │  │            │  │            │ │    │
│  │  │  Lambda    │  │  Lambda    │  │  Lambda    │ │    │
│  │  │  函数       │  │  函数       │  │  函数       │ │    │
│  │  │            │  │            │  │            │ │    │
│  │  │  Aurora    │  │  Aurora    │  │  Aurora    │ │    │
│  │  │  Writer    │  │  Reader    │  │  Reader    │ │    │
│  │  │            │  │            │  │            │ │    │
│  │  └────────────┘  └────────────┘  └────────────┘ │    │
│  └──────────────────────────────────────────────────┘    │
│          ↓ (Lambda 通过 NAT 出站 HTTPS)                   │
│          ↕ (Lambda ←→ RDS 内部通信)                       │
└────────────────────────────────────────────────────────────┘

安全组规则：
  ■ LambdaSG → 0.0.0.0/0:443 (HTTPS)
  ■ LambdaSG → RDSSG:5432 (PostgreSQL)
  ■ RDSSG ← LambdaSG:5432 (仅接受 Lambda 连接)
```

### 子网配置说明

| 子网类型 | CIDR 掩码 | 用途 | 互联网访问 |
|---------|----------|------|-----------|
| `public` | /24 | NAT Gateway、未来的 Bastion Host | 双向（IGW） |
| `private` (PRIVATE_WITH_EGRESS) | /24 | Lambda 函数 + Aurora 数据库集群 | 仅出站（NAT） |

### 自定义配置示例

如需调整网络配置，可修改 `infra/database-stack.ts`：

```typescript
const vpc = new ec2.Vpc(stack, 'AppVpc', {
  maxAzs: 3,
  natGateways: 1, // 修改此值以调整 NAT 网关数量
  subnetConfiguration: [
    // 子网配置可按需调整 CIDR 掩码或添加新子网组
  ],
});
```

### 查看部署的网络资源

部署后可通过 AWS CLI 查看创建的资源：

```bash
# 查看 VPC
aws ec2 describe-vpcs --filters "Name=tag:aws:cloudformation:stack-name,Values=*sst-nest*"

# 查看 NAT 网关
aws ec2 describe-nat-gateways

# 查看 Internet Gateway
aws ec2 describe-internet-gateways

# 查看路由表
aws ec2 describe-route-tables --filters "Name=vpc-id,Values=<vpc-id>"

# 查看安全组
aws ec2 describe-security-groups --filters "Name=vpc-id,Values=<vpc-id>"
```

## 简化的目录规划

```
.
├── src/                 # NestJS 源码（控制器、服务、模块等）
├── prisma/              # Prisma schema、迁移文件、生成的客户端
├── infra/               # SST Stack 定义（VPC、Aurora、API 等基础设施）
├── sst.config.ts        # SST 入口配置，声明 stage 与 stack 引导逻辑
├── package.json         # 单体项目依赖与脚本定义（使用 pnpm）
├── pnpm-lock.yaml       # pnpm 锁文件（初始化后生成）
└── README.md
```

## 开发流程

1. **依赖安装**：`pnpm install`
2. **Prisma 客户端**：`pnpm prisma:generate`，如需本地迁移可执行 `pnpm prisma:migrate:dev`
3. **本地调试**：
   - HTTP 调试：`pnpm start:dev`
   - Lambda 热部署：`pnpm sst:dev`（需要 AWS 凭据与合法阶段名称）
4. **部署上线**：
   - `pnpm sst:deploy --stage prod` 发布生产环境
   - 如需清理资源执行 `pnpm sst:remove --stage <stage>`
5. **测试与质量**：`pnpm lint`、`pnpm test`

## 环境变量

- `DATABASE_WRITER_URL`：Aurora 写入端点连接串（SST 自动注入）。
- `DATABASE_READER_URL`：Aurora 只读端点连接串（SST 自动注入）。
- `DATABASE_NAME`：默认数据库名称。
- `PORT`：本地调试端口，默认 3000。

> `.env.example` 提供了本地调试时的占位符，请勿提交真实凭据。

## 部署与环境

- 通过 SST 的 `stage` 区分多环境（例如 `dev`、`staging`、`prod`）。
- `infra/database-stack.ts` 与 `infra/api-stack.ts` 创建两层 VPC 架构：
  - 公有子网：仅用于 NAT Gateway 提供出站互联网访问
  - 私有子网：Lambda 与 Aurora 部署在同一层，通过安全组隔离，内部通信延迟更低
- 部署阶段可在 CI/CD 中串联：安装依赖 → `pnpm lint`/`pnpm test` → `pnpm prisma:migrate:deploy` → `pnpm sst:deploy`。

## 下一步

1. 对接 AWS 账户凭据，执行 `pnpm sst:dev` 验证基础设施栈是否满足网络与权限需求。
2. 依据业务需求扩展 Prisma 模型与对应的 CRUD 接口、测试用例。
3. 根据实际 CI/CD 流程补充 GitHub Actions 或其他流水线配置。

如有任何结构或流程上的调整想法，欢迎继续提出，我们可以在单体项目的基础上灵活优化。
