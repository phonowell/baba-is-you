# 关卡、胜负与求解

本页区分数据解析、关卡准入、运行时结果和求解证据。数据来源与回放文件的对应关系见 [关卡数据说明](../docs/level-data.md)。

### LEVEL-001 分层关卡解析

ASCII 输入中的图例应保留文本与实体的区别、方向后缀和叠放顺序。以分隔符划分的层应合并到同一坐标系，保留同格的多个单位。图例中的地图入口应被拒绝。

验收：`src/logic/parse-ascii-level.test.ts` 查看 uppercase text glyphs、bottom-to-top、direction suffix、separated layers 和 rejects map legend entries。

### LEVEL-002 胜利词准入

`levelHasWinCondition` 接受 WIN、END、DONE 文本或能提供相应拼字的字母。缺少胜利词及所需字母时拒绝，同名普通实体不能代替文本。该检查只判断词汇是否具备，不保证能实际拼成句子或通关。

验收：`src/logic/level-admission.test.ts` 核对 every win-like word、non-text win entity 及字母足够与不足的两种结果。

### LEVEL-003 接触胜利

同一实体兼具 YOU 和 WIN 时可获胜。不同实体同格时需要匹配 FLOAT 层，双方均浮空可获胜，只有一方浮空时不能凭该接触获胜。单独拾取 BONUS 不应触发胜利。

验收：`src/logic/step-batch-and-win.test.ts` `src/logic/step-float-tele-win.test.ts` `src/logic/step-official-vocabulary.test.ts` 对照 same object、different FLOAT layers、both are FLOAT 和 BONUS is picked up。

### LEVEL-004 失去控制与失败

所有受控单位被击败后状态为 `lose`。从未提供 YOU 的房间可保持 `playing`，不能只凭当前受控实体数量为零判负。

验收：`src/logic/step-basics.test.ts` 对照 all YOU are defeated 和 room that never grants YOU。

### LEVEL-005 录制回放校验

嵌入布局须与对应关卡索引或来源文件的布局签名一致。回放须匹配初始状态、每步摘要、快照数、最终状态和胜利结果。首次摘要偏差应给出步号、输入前缀及实际状态。

验收：`src/logic/goldens.test.ts` 逐个执行 golden replay 动态用例，检查来源绑定、snapshot count 和最终 win 断言。

### LEVEL-006 求解成功与搜索上限

默认广度优先搜索在三步直达样例中应返回最短路径，重放后获胜。贪心和宏搜索也须能重放其解，不承诺最短。封闭样例搜索完毕返回 `exhausted`；可解样例深度限制为 1 或状态上限为 2 时应返回 `cutoff`，原因分别为 `depth` 和 `states`。

验收：`src/logic/solve.test.ts` 核对 shortest path、sealed level、depth cutoff、state-space cutoff、greedy strategy 和 macro strategy。

### LEVEL-007 状态去重与中间目标

搜索键应忽略实体数组顺序，区分实体位置、重复数量、状态和影响后续行为的记忆字段。传送样例中回合数影响搜索键。布局键忽略回合数与关卡朝向，保留位置区别。中间目标返回的状态可继续求解，拼接输入后应从起点重放获胜。

验收：`src/logic/solve.test.ts` 核对 multiset-identity、layoutKey ignores turn 和 solveToLayout。

### LEVEL-008 等待与无受控单位的求解

等待能触发转换或接触结算。求解器应按 STEP-002 采用实际推进结果，即使初始棋盘没有受控实体也不能直接判定搜索耗尽。等待后出现受控实体且向右一步即可获胜时，各策略应给出可重放的解。若只有等待能在一步内到达目标布局，中间目标搜索应返回 `w`。

验收：`src/logic/solve.test.ts` 核对 conversion before control 和 wait-only waypoint。

## 未决项

当前求解样例没有直接覆盖超时退出和所有剪枝策略。超时或有限搜索未找到解时，关卡可解性仍待确认。录制回放只覆盖已有记录，不能推断未录制关卡的结果。
