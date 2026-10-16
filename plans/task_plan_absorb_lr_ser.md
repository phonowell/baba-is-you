# 简化项目与 CPU/GPU 优化

## 目标与验收

吸收 `../lr`、`../ser` 的职责与事实源组织经验，降低 agent 必读负担；
审计并优化 CPU/GPU 的无用工作，保持规则、输入、视觉和生命周期语义。
主代理只编排；文档、CPU、渲染分别由子代理执行，统一验收。

验收：现行入口能按任务直达唯一归属；重复/过时文档退役，独有历史证据隔离，
真实未完成项保留；无坏链；全量 `pnpm check` 与本地 `pnpm build` 通过。
性能结论区分确定性工作量减少与真实端到端耗时，不用噪声宣称提速。

## 分工与状态

| 阶段 | 状态 | 证据 / 下一步 |
| --- | --- | --- |
| 相邻项目研究与当前文档/约束审计 | 已完成 | 采用现行事实、任务路由、单一归属；不复制技术栈/目录 |
| CPU/GPU 审计与基线 | 已完成 | CPU 受控回放基线；渲染实例数和上传区间基线 |
| 文档入口整理、归并退役 | 已完成 | AGENTS + 任务地图；三语README精简；领域正文去重复 |
| CPU 实现与复测 | 已完成 | 保留无消费者索引删除与无 mover 早退；端到端加速未稳定复现，不引入缓存复杂度 |
| 渲染实现与复测 | 已完成 | 尾部实例数收缩；矩阵/selector 分开 dirty；局部测试通过 |
| 引用核查与独立审阅 | 已完成 | gravity 归属已修正；57本地链接/锚点、13命令种类、30源码路径通过 |
| 统一验证与最终汇总 | 已完成 | lint/type-check/962 tests全过；build产出596KiB本地HTML；diff check通过 |

## 归属与退役

- 入口：`AGENTS.md` 只留执行方式、硬边界与验证；`docs/README.md` 按问题路由。
- 现行事实：logic / web / rendering / level-data / deploy / solver 六页按稳定职责维护。
- 旧 review 报告+处置说明合并到 `docs/archive/code-review-2026-09-24.md`；旧性能独有测量与 WASM 退役决策压缩到同目录性能记录。
- 旧 UI/重绘/代码清理/去重/构建接线/性能轮次计划退出当前树；历史由 Git 保留。
- promo 可复用操作迁移到 `scripts/promo/README.md`；成品与旧宣传数字不当现行事实。
- solver 计划只留目标/验收/下一步，真实未完成项由 `docs/solver-handoff.md` 承载。
- 未完成 mount+sync 分析与 drum/fire/bubble 视觉复核保留在渲染页末尾。
- 第三方 `.agents/skills` 不改动，按需读取，排除默认链。

## 性能证据边界

- GPU工作量：70 个 plate/shadow 释放尾部69个后，各提交实例 70→1；pose-only 属性上传 84→64 bytes（atlas cell/tint 不上传），frame-only 不使矩阵 dirty。没有硬件 GPU 计时，不能宣称 GPU 毫秒收益。
- CPU：相同 28 关/1328 步回放校验和一致；两轮受控时间方向不一致，保留确定性的无用索引/无 mover 克隆消除，撤回新增 WeakMap bucket 缓存。真实322实体初态的 reverse 无 mover 热点，1000次避免322000实体克隆与1000数组；3预热7交替中位20.178→7.093ms，仅代表该热点。

## 起始记录与保护

初始项目一方 tracked Markdown：31 文件、3511 行；根 AGENTS 94 行，三语 README 合计312行；第三方技能文档76文件单独统计。
初始 `git status --short` 仅有未跟踪 `baba-is-you-promo.mp4`，始终保留。
main 多人协作，不使用 worktree，不撤销他人源码改动；不修改 package 或全局环境。

## 最终验证

- `pnpm check`：lint + type-check + 962 tests / 13 suites，0 fail。
- `pnpm build`：`release-local/baba-is-you.html` 596 KiB，退出0。
- 57个维护文档本地链接/锚点、13种pnpm命令、30个显式源码路径均通过；无BOM/CRLF。
- `git diff --check` 通过；原有 `baba-is-you-promo.mp4` 仍未跟踪且保留，第三方技能与 package 无改动。
- 唯一未完成工作是域文档已列明的后续求解/视觉观察项，本任务不伪装已解决。
