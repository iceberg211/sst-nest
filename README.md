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
- **VPC 与网络**：单个 VPC 内设置 1 个公有子网（用于 NAT/Egress）与 3 个私有子网（用于 Lambda 与 Aurora），确保所有资源在同一网络中。
- **配置与密钥管理**：数据库凭据存放在 AWS Secrets Manager；通过 SST 的 `Config.Secret`/`Config.Parameter` 提供给运行时。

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
- `infra/database-stack.ts` 与 `infra/api-stack.ts` 会将 Lambda 与 Aurora 放在同一 VPC，公有子网仅用于 NAT/Egress，私有子网承载 Lambda 与数据库。
- 部署阶段可在 CI/CD 中串联：安装依赖 → `pnpm lint`/`pnpm test` → `pnpm prisma:migrate:deploy` → `pnpm sst:deploy`。

## 下一步
1. 对接 AWS 账户凭据，执行 `pnpm sst:dev` 验证基础设施栈是否满足网络与权限需求。
2. 依据业务需求扩展 Prisma 模型与对应的 CRUD 接口、测试用例。
3. 根据实际 CI/CD 流程补充 GitHub Actions 或其他流水线配置。

如有任何结构或流程上的调整想法，欢迎继续提出，我们可以在单体项目的基础上灵活优化。
