# Repository Guidelines

## 项目结构与模块组织

- `src/` 为 Nest 应用主体，`app.module.ts` 组合核心模块，`todo/` 持有业务领域，`prisma/` 封装数据库服务。
- `infra/` 定义 SST/CDK 堆栈，`api-stack.ts` 暴露 API Gateway，`database-stack.ts` 管理数据层资源。
- `prisma/schema.prisma` 维护数据模型，修改后需执行 Prisma 生成与迁移。
- `test/` 存放 e2e 脚本，单测位于 `src/**/*.spec.ts`。

## 构建、测试与开发命令

- `pnpm install` 初始化依赖，保持与锁文件一致。
- `pnpm start:dev` 启动本地 Nest 热更新服务；若以 Lambda 形态调试，使用 `pnpm sst:dev`。
- `pnpm build` 生成 `dist/`，并支撑 `pnpm start:prod` 运行编译产物。
- `pnpm test`、`pnpm test:cov`、`pnpm test:e2e` 分别执行单测、覆盖率与 e2e；提交前至少运行单测。

## 编码风格与命名约定

- 统一使用 TypeScript 与 ES2022 语法，Prettier 默认 2 空格缩进。
- ESLint 规则定义于 `eslint.config.mjs`，集成 `typescript-eslint` 与 `eslint-plugin-prettier`，提交前需 `pnpm lint` 保持零警告。
- Nest 约定 `*.module.ts`、`*.controller.ts`、`*.service.ts` 命名；DTO 使用 PascalCase，如 `CreateTodoDto`。

## 测试指南

- 单元测试文件命名 `*.spec.ts` 并放在同目录，使用 Nest TestingModule 与 Jest Mock。
- 端到端测试位于 `test/app.e2e-spec.ts`，通过 `supertest` 访问部署的 Express 适配层。
- 覆盖率门槛遵循 Jest 默认，若引入关键模块需补充场景并记录在 PR 描述。

## 提交与 Pull Request

- 沿用 Conventional Commits，如 `feat:`、`refactor:`，信息聚焦于影响范围。
- PR 需包含变更摘要、测试结果或执行命令、关联 issue；涉及基础设施改动时附上 `sst diff` 摘录。
- 请确保包含至少一次自检（lint/测试）说明，并同步更新相关文档或配置。

## 基础设施与配置提示

- SST 配置位于 `sst.config.ts`，默认区域 `ap-southeast-1`；变更区域需同步云端账户策略。
- Lambda 入口在 `src/lambda.ts`，若新增 Handler，请更新 `infra/api-stack.ts` 中的绑定。
- Prisma 迁移使用 `pnpm prisma:migrate:dev`，部署管线采用 `pnpm prisma:migrate:deploy`，避免手动改写数据库。
