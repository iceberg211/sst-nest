# CLAUDE.md

本文件为 Claude Code (claude.ai/code) 提供在此代码库中工作的指导。

## 项目概述

这是一个使用 SST (Serverless Stack) 部署到 AWS Lambda 的无服务器 NestJS 应用程序。它使用 Prisma ORM 连接到 Aurora PostgreSQL Serverless v2，实现了读写分离。整个应用程序使用 PNPM 作为单体仓库管理工具。

**核心技术栈：**

- **框架：** NestJS 11.x
- **基础设施：** SST v2（基于 AWS CDK）
- **数据库：** Aurora PostgreSQL Serverless v2，通过 Prisma
- **运行时：** Node.js 20.x on AWS Lambda
- **包管理器：** PNPM 10.x

## 常用命令

### 开发

```bash
# 安装依赖
pnpm install

# 生成 Prisma 客户端（修改 schema 后必须执行）
pnpm prisma:generate

# 本地 HTTP 开发（运行在 localhost:3000）
pnpm start:dev

# 本地 Lambda 热重载开发（需要 AWS 凭据）
pnpm sst:dev --stage dev
```

### 数据库

```bash
# 开发环境执行数据库迁移
pnpm prisma:migrate:dev

# 生产环境部署迁移（用于 CI/CD）
pnpm prisma:migrate:deploy

# 生成 Prisma 客户端
pnpm prisma:generate
```

### 测试

```bash
# 运行所有测试
pnpm test

# 监视模式运行测试
pnpm test:watch

# E2E 测试
pnpm test:e2e

# 测试覆盖率
pnpm test:cov

# 调试测试
pnpm test:debug
```

### 代码质量与构建

```bash
# 代码检查并自动修复
pnpm lint

# 格式化代码
pnpm format

# 构建生产包
pnpm build
```

### 部署

```bash
# 部署到指定环境（创建所有 AWS 资源）
pnpm sst:deploy --stage <stage>

# 删除指定环境的所有基础设施
pnpm sst:remove --stage <stage>

# 启动本地开发模式
pnpm sst:dev --stage dev
```

## 架构说明

### 基础设施（SST + AWS CDK）

基础设施定义在两个按顺序部署的栈中：

1. **DatabaseStack**（`infra/database-stack.ts`）
   - 创建跨 3 个可用区的两层 VPC：
     - **public** 子网：NAT 网关，用于出站互联网访问
     - **private** 子网：Lambda 函数和 Aurora 数据库共享的私有子网
   - 部署 Aurora PostgreSQL Serverless v2 集群，支持自动扩缩容（ACU_2 到 ACU_16）
   - 通过 SST Config.Secret 暴露写入和只读连接 URL
   - 非生产环境启用自动暂停（空闲 15 分钟），生产环境禁用
   - 生产环境启用删除保护和 RETAIN 移除策略，开发环境为 SNAPSHOT

2. **ApiStack**（`infra/api-stack.ts`）
   - 创建 Lambda 安全组，配置精确的出站规则：
     - 允许 HTTPS (TCP 443) 访问外部服务
     - 允许 PostgreSQL (TCP 5432) 访问 RDS
   - 配置 RDS 安全组，仅允许来自 Lambda 安全组的入站连接
   - 部署单个 Lambda 函数，通过 `@vendia/serverless-express` 运行整个 NestJS 应用
   - 所有 API 路由（`ANY /{proxy+}`）由 `src/lambda.handler` 处理
   - Lambda 配置：1024MB 内存，20 秒超时，Node.js 20.x
   - Lambda 和 RDS 部署在同一 private 子网中，延迟更低

**入口点：** `sst.config.ts` 定义了区域（ap-southeast-1）和栈加载顺序。

### Lambda 集成

**文件：** `src/lambda.ts`

- Lambda 处理器缓存 NestJS 应用实例（冷启动优化）
- 使用 `@vendia/serverless-express` 将 Express/NestJS 适配到 API Gateway 事件
- 通过 `app.bootstrap.ts` 中的 `configureApp()` 应用配置

### Prisma 读写分离

**文件：** `src/prisma/prisma.service.ts`

`PrismaService` 实现了读写分离：

- 主实例连接到 `DATABASE_WRITER_URL`（所有写操作的默认连接）
- `this.reader` 属性连接到 `DATABASE_READER_URL`（可选）
- 如果未设置 `DATABASE_READER_URL`，`this.reader` 指向同一个写连接
- 在 `onModuleInit` 和 `onModuleDestroy` 中管理两个连接的生命周期

**使用模式：** 参见 `src/todo/todo.service.ts`：

- 写操作：`this.prisma.todo.create()`、`this.prisma.todo.update()`、`this.prisma.todo.delete()`
- 读操作：`this.prisma.reader.todo.findMany()`、`this.prisma.reader.todo.findUnique()`

### 应用程序引导

**文件：** `app.bootstrap.ts`

应用于本地（`main.ts`）和 Lambda（`lambda.ts`）入口点的共享配置：

- 全局验证管道，设置 `whitelist: true`、`forbidNonWhitelisted: true`、`transform: true`
- Prisma 关闭钩子，用于优雅终止

### 环境变量

这些变量由 SST 通过 `Config.Secret` 和 `Config.Parameter` 自动注入：

- `DATABASE_WRITER_URL`：写操作的 PostgreSQL 连接字符串
- `DATABASE_READER_URL`：读操作的 PostgreSQL 连接字符串
- `DATABASE_NAME`：数据库名称（格式：`sst-nest_{stage}`）
- `PORT`：本地开发端口（默认：3000）

## 项目结构

```
src/
├── app.module.ts           # 根模块，包含 ConfigModule、PrismaModule、功能模块
├── app.bootstrap.ts        # 共享应用配置（验证、关闭钩子）
├── main.ts                 # 本地开发入口点
├── lambda.ts               # AWS Lambda 处理器入口点
├── prisma/
│   ├── prisma.module.ts    # 全局 Prisma 模块
│   └── prisma.service.ts   # 带读写分离的 PrismaService
└── todo/                   # 示例 CRUD 模块
    ├── todo.controller.ts
    ├── todo.service.ts     # 演示 reader/writer 使用模式
    ├── dto/
    └── entities/

infra/
├── database-stack.ts       # VPC、Aurora PostgreSQL 集群、Config secrets
└── api-stack.ts            # Lambda、API Gateway、安全组

prisma/
├── schema.prisma          # Prisma schema，包含数据源读写配置
└── migrations/            # 数据库迁移历史
```

## 添加新功能

添加新的 CRUD 模块时：

1. 生成脚手架：`nest generate resource <name>`
2. 在服务类中注入 `PrismaService`
3. 写操作使用 `this.prisma.<model>.<method>()`（create、update、delete）
4. 读操作使用 `this.prisma.reader.<model>.<method>()`（findMany、findUnique 等）
5. 更新 `prisma/schema.prisma` 添加新模型，并运行 `pnpm prisma:migrate:dev`
6. 确保 DTO 使用 `class-validator` 装饰器（全局已启用 ValidationPipe）

## 部署策略

推荐的 CI/CD 流程：

1. `pnpm install` - 安装依赖
2. `pnpm lint` - 代码检查
3. `pnpm test` - 运行测试
4. `pnpm build` - 验证构建
5. `pnpm prisma:migrate:deploy` - 应用数据库迁移
6. `pnpm sst:deploy --stage <stage>` - 部署基础设施和应用

**注意：** 每个环境（dev、staging、prod）创建隔离的基础设施，包括独立的 VPC、数据库集群和 Lambda 函数。
