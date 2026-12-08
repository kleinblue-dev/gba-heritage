# 湾区非遗 · 软件架构入口

> 一句话：**模块化单体 + 前端插件内核；先稳边界，再做插件；先自动验证，再重构；不一次性重写。**

---

## 1. 当前交付状态

| 项 | 状态 |
| --- | --- |
| v3.2 静态 H5 | 可运行，保留为回归基线 |
| **v4.0 全栈服务端** | **已实现并全量验收**（`server/`，契约 §5 全部接口） |
| **v4.1 体验升级** | **已实现并全量验收**：地图手势/筛选/联动 + 收藏/大字/朗读/分享 |
| **v4.2 真实地理地图** | **已实现并全量验收**：真实行政边界/经纬度锚点/网格/比例尺 + 地理断言 8 项 |
| **v4.3 公网安全演示版** | **已实现并全量验收**：HTTPS 隧道 + 匿名演示会话 + 无管理员/禁上传/noindex/限流 + P1-P11 安全断言 |
| **v4.4 第二批城市内容** | **已实现并全量验收**：7 份 docx / 74 条记录 / 74 图 → 项目 73→140（67 新增 + 7 合并增强），内容治理账 127/121/140 与 K1-K8 内容断言 |
| **v4.5 全量城市名录** | **已实现并全量验收**：8 份完整版 docx / 610 条 / 608 图 → 项目 140→729（589 新增 + 21 合并），registry/核心 165/9 城覆盖与 K9-K15 大数据量断言 |
| **v4.6 联网补全东莞/中山** | **已实现并全量验收**：官方站点补东莞183+中山99（每条有图）→ 项目 729→1011、无图0、web 来源展示/外链与 K16-K19 网络内容断言 |
| **v4.7 数据规范化修复** | **已实现并全量验收**：级别/registry 回填 1011/1011、长标签 0、共用图 0、8 项 legacy 取证+独立图、卡片类别单写与 K20/K21 不变量断言 |
| **v4.8 移动端性能优化** | **已实现并全量验收**：br/gzip+ETag/304+immutable 缓存、400px 缩略图、SW 小壳/延后注册 → 4G 冷启动 0.66MB / FCP 1.05s / load 2.74s |
| 架构设计 | 已完成（本目录文档） |
| 前端插件 SDK | 契约/清单/示例已完成，代码迁移待 Phase 1 |
| 后端设计 | 模块化单体 + OpenAPI（设计文档）；v4 实现为单机 SQLite 版，接口边界不变 |
| 自动 debug | `check.mjs`(324) + `smoke.mjs`(81) + `unit`(57) + `api.mjs`(19) + `security.mjs`(8) + `e2e-v4.mjs`(14) + `v41-map.mjs`(12) + `v42-geo.mjs`(8) + `v41-features.mjs`(12) + `v43-public.mjs`(11) + `content.mjs`(K1-K8)，一键 `run-v4.mjs` |
| 工程纪律 | CI、PR/issue 模板、ADR、DoD、迁移/回滚已定义 |
| 全量重写 | **没有做**；v4 是「服务端裁决 + 前端双模式接入」，不是重写 UI |

---

## 2. 目标结构

```text
Shell / Core Services
  ├── router / store / http / auth / telemetry / plugin-host
  └── feature plugins
        home-map / search / community / comments / commerce /
        experiences / profile / creator / moderation / wechat

API（模块化单体）
  identity / content / comments / moderation / creators /
  catalog / cart / experiences / bookings / search / media /
  notifications / admin
        │
PostgreSQL / Redis / Object Storage / Outbox
```

---

## 3. 为什么这样拆

- 前端按**用户可见能力**拆插件；
- 后端按**业务能力 + 数据所有权**拆模块；
- 外部供应商（微信/短信/存储/内容安全）用**端口/适配器**；
- 插件只在**稳定扩展点**存在，不做“为了插件而插件”；
- 生产只加载可信的构建期插件，不加载不可信远程 JS。

完整推理：[`00-first-principles.md`](./docs/architecture/00-first-principles.md)

---

## 4. 文档地图

| 文档 | 用途 |
| --- | --- |
| [00 第一性原理](./docs/architecture/00-first-principles.md) | 模块/包/插件/服务、变更成本、debug 与纪律的本质 |
| [01 系统架构](./docs/architecture/01-system-architecture.md) | 前端内核、后端模块、数据所有权、部署 |
| [02 插件 SDK](./docs/architecture/02-plugin-sdk.md) | manifest、生命周期、slots、依赖规则 |
| [03 后端设计](./docs/architecture/03-backend-design.md) | 数据库、API、预约锁名额、上传、权限 |
| [04 自动 debug](./docs/architecture/04-automated-debug.md) | 测试金字塔、证据、CI、排障 |
| [05 工程纪律](./docs/architecture/05-engineering-discipline.md) | DoR/DoD、PR、ADR、发布、复盘 |
| [06 迁移路线](./docs/architecture/06-migration-roadmap.md) | 从 v2.1 渐进迁移 |
| [07 插件目录](./docs/architecture/07-plugin-catalog.md) | 每个积木的职责/权限/数据 |
| [OpenAPI](./docs/architecture/openapi.yaml) | 前后端契约 |
| [Manifest Schema](./docs/architecture/plugin-manifest.schema.json) | 插件清单校验 |

---

## 5. 质量门禁

```bash
node tools/qa/check.mjs   # 静态：语法/资源/数据/版本/PWA/文档/兼容性
node tools/qa/smoke.mjs   # 真实 Chrome：HTTP + file:// + standalone
```

当前结果：

- 静态门禁：198 项通过；
- 浏览器 smoke：81 项通过；
- 控制台 0 应用异常；
- file:// 与 standalone 均可交互。

---

## 6. 迁移顺序（v4 后的现状）
**已完成**：v4.0 采用「模块化单体服务端 + 前端双模式接入」，后端按业务能力拆 routes/lib（契约 §5），前端插件内核仍保留为后续演进项（不阻塞上线）。

原计划：

1. 抽 Shell/Core（不改 UI）；
2. 将现有页面逐个包成插件（先 search，再 commerce/experiences/community）；
3. 接后端 identity/content/moderation；
4. 接 catalog/cart/experiences/bookings；
5. 删除旧实现，保留 feature flag 与回滚；
6. 每步跑 smoke。

详见 [`06-migration-roadmap.md`](./docs/architecture/06-migration-roadmap.md)。

---

## 7. 三条硬规则

1. **没有 manifest / 权限 / 数据所有权说明的功能，不算插件；**
2. **没有测试和回滚方案的改动，不合并；**
3. **架构变更必须写 ADR；事故复盘必须产生自动门禁。**

---

## 8. 怎么学 / 怎么用这套东西

1. **先读 00**：理解模块/包/插件/服务的区别，别把“拆文件”当插件化。
2. **读 01 + 07**：看系统边界和每个积木的职责/数据/权限。
3. **跟一条链路**：从 `search` 或 `booking` 出发，读插件 manifest、slot、API、DB 表。
4. **跑门禁**：`node tools/qa/check.mjs`，然后故意改坏一张图片/一个版本号，看它是否拦住。
5. **跑 smoke**：`node tools/qa/smoke.mjs`，看失败截图和 report.json 如何定位。
6. **读 03 + openapi.yaml**：理解服务端裁决、事务、锁名额、审核状态机。
7. **按 06 迁移一个小功能**：先 search，不先动登录/Shell。
8. **每次变更写 ADR/测试/回滚**：把纪律变成默认路径。

> 学习架构最有效的方式不是背模式，而是：**选一条真实链路，画出数据所有权，找出耦合点，做一次可回滚的重构，再用自动测试证明行为没变。**
