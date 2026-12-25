# AGENTS.md

@/Users/mimiko/.codex/RTK.md

## 默认执行

- 用户要求主代理只编排：拆解、委派、协调、验收与汇总；具体调查、修改、验证交给子代理。用户后续指令优先。
- 当前工作区多人并行；先查 `git status`，小而聚焦地修改，不撤销他人改动，不无关重排/改名/格式化，不使用 worktree。
- 禁止 `git stash`、丢弃工作区、清理未跟踪文件、改写历史或强推；确有必要时先解释影响并获用户确认。
- shell 命令一律经 `rtk`；需要原始输出用 `rtk proxy <cmd>`。新增/修改文件统一 UTF-8、LF。
- 三步以上任务在 `plans/task_plan_{suffix}.md` 维护目标、验收与接续状态；不采用 TDD，不要求先写失败测试。
- 结论先行，只报告可验证事实；报错格式 `✗ {位置}:{类型}`，项目内路径保持可定位。

## 规格优先

- [规格索引](./specs/README.md) 及其领域条目定义预期行为。先定位相关 ID。改变行为先更新或新增条目和验收场景，再同步实现、测试与受影响的架构说明。修复已明确的偏差时保留条目，直接修复并补回归验证。纯重构复验原契约。
- 代码描述现状，测试提供证据。与规格冲突时核实用户最新要求和最小复现，按索引中的冲突流程处理，不得仅为让测试通过而改写预期。未决项与生效条目分开。
- 交付按相关 ID 说明验证和未覆盖范围。规格结构与文件引用由 `pnpm spec:check` 检查，实际行为须跑对应测试。

## 架构硬边界

- `src/logic` 只做规则和状态推进，不依赖 IO、DOM、Three.js 或任何外层；`view → logic`，`web → view/logic`。`tools/` 是顶层入口；`levels*.ts` 由入口装配，内层不得反向引用。
- `step(state, action)` 返回新状态，不改旧状态。入口为 `src/logic/step.ts`，阶段实现在 `step/`，序列唯一归属 `step/phase-list.ts`；阶段命名和文档解释玩法时序及生效原因。
- Web 必须复用 `src/view` 的词表、渲染配置与输入映射；规则语法集合唯一归属 `src/logic/types.ts`，禁止 logic/view/web 各写镜像常量。
- 区分“命令存在”和“状态实际推进”：输入、命令映射、状态更新、视图刷新不得把无效操作计作已处理。
- 新抽象须真实改善职责、测试入口与依赖方向；不为缩短文件引入 model/store/controller/view/runtime 横切。小文件不是目标，低心智负担才是。
- [规则规格](./specs/rules.md) 约束规则语义。实现中，操作符、连接/否定、条件、特殊名词和 `CORE_PROPERTIES` 读 `types.ts`；字母单位与 PLAY 音符词典读 `letter-words.ts`。修改词表同步规则解析、名词 sprite 数据（`src/web/pixel-sprites/data/`）和相关测试；已有集中集合不得再手写副本。
- Web 入口为 `src/web/app.ts`；唯一场景为 `board-3d-renderer*.ts` 的 Three.js 3D，不新增 2D/无 WebGL 回退，资源必须可 `dispose`。
- 3D 按需渲染：常驻动效不能单独维持 RAF；持续渲染须说明原因与成本。runtime/资源生命周期须可注入验证，不只测 shared 纯函数。
- 渲染配置只按布局、相机、灯光、阴影、后处理、纹理、动效等稳定职责分组；行为不得外溢到巨型 config。

## 修改与验证

Node.js + TypeScript + ESM；tsx 执行，Three.js 渲染，oxlint 检查。命令定义以 [package.json](./package.json) 为准。

| 改动 | 必须锁定的风险 | 验证 |
| --- | --- | --- |
| 通用 | 只新增真实行为/回归测试，不凑覆盖率、重复快照或镜像实现 | 默认 `pnpm check`（含 spec:check、lint、type-check、test） |
| 规则/推进 | 优先 `src/logic/*.test.ts`；测试名表达行为域，不新增 step-2/3 等编号 | `pnpm test` + `pnpm type-check` |
| UI/渲染 | `src/view/*.test.ts` 或 `src/web/*.test.ts` | `pnpm test` |
| 输入/状态 | 有效和无效操作都覆盖 | `pnpm test` |
| 3D runtime | RAF 停止、资源释放、尺寸同步、dispose 后阻断后续工作 | `pnpm test` |
| 构建链 | 产物可打开 | `pnpm build` |

验收优先测试、脚本与探针；视觉确认才用浏览器。浏览器使用 `pnpm cdp`（隔离 headless + CDP），读取 `window.__babaProbe()`；**勿用 agent-browser**，避免劫持日常浏览器。操作说明见 [docs/README.md](./docs/README.md)。

## 按任务读取

先读本页，行为相关任务按规格索引进入对应领域，再按需查阅架构说明。[docs/README.md](./docs/README.md) 提供问题、归属页与代码入口。不用通读全部架构文档、历史计划或第三方 skill 规则。部署、数据导入、求解和宣传录制均按需读取对应说明。

## 代码风格

- 优先 `const fn = (...) => {}`、`type` 和 `import type`。
- 非空断言、lint 禁用只在必要点最小使用并解释；`try-catch` 只放可恢复的 IO/外部依赖/构建边界。
- 类型别名必须提供真实约束，不以裸 `string` 包装冒充类型安全。
