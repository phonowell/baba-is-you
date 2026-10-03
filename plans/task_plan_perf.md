# CPU/GPU 性能优化

## 探针基线（wasm gameStep，30×5 步均）

| 关 | items | ms/step | 大项 |
|---|---|---|---|
| #347 DARKISH DUNGEON | 456 | 6.44 | sameItems+out 1.64 / transform 1.21 / make 0.86 / resolveStepFrame 0.81 / shift 0.66 / auto-move 0.64 |
| #344 BABA HOUR | 435 | 2.85 | sameItems+out 1.03 / transform 0.55 / resolve 0.37 / gravity 0.28 / shift 0.27 / player-move 0.26 |
| #263 JUMP UP, BABASTAR | 338 | 9.04 | gravity 5.36 / shift 0.80 / resolve 0.53 / auto-move 0.48 / sameItems 0.47 / transform 0.43 / make 0.41 |
| #256 THE END | 401 | 1.58 | sameItems 0.66 / player-move 0.27 / interactions 0.25 / gravity 0.14 |
| #0 BABA IS YOU | 67 | 0.85 | sameItems 0.27 / resolve 0.19 / player-move 0.15 |

materialize ~0.1-0.25ms 非热点；wasm 内核是主成本。

## 已完成（本轮）

- [x] sameItems：字符串签名多重集 → id 键 Map；大盘尾部 1.64→0.04ms
- [x] 稠密格索引 CellIndex/CellItems：rule-match/empty/grid/passDeparted/teleport/
      phases 全部 cell-keyed Map → 直接索引；byCell.size/values() 语义保留
- [x] propsFor：yes/no 字符串数组 → u64 propCode 位掩码（#0 小板 0.87→0.12ms/step）
- [x] gravity 持久移动上下文：openFallBoard/fallStepInPlace——
      工作板克隆一次 + sets/grid 建一次（引擎增量维护），途中 spawn 经
      indexItem/registerSpawned/pinLevelHeldUnit 注册；每格只重置 per-call 簿记
      #263 gravity.run 3.73→1.45ms；#347 gravity 4.05→0ms（benchmark 路径）

## 收尾数据（PROFILING=off，min of 5 runs）

| 关 | items | 基线 ms/step | 现在 ms/step | Δ |
|---|---|---|---|---|
| #347 DARKISH DUNGEON | 456 | 5.6 | 3.01 | -46% |
| #263 JUMP UP, BABASTAR | 338 | 5.6 | 3.33 | -40% |
| #0 BABA IS YOU | 67 | 0.87 | 0.42 | -52% |
| JS 侧 | — | 0.4–2.7 | ≤0.52（#263 跌出 top25） | -50%+ |

## 验证

- [x] tsc --noEmit ✓ / oxlint 0 warn ✓
- [x] 960/960 test ✓
- [x] wasm-dual 260 局全等 ✓（双端持久板对齐后复验）
- [x] PROFILING 已关（prof.ts 保留，`PROFILING=false` 编译期消除）

## 决策：wasm 方案废弃（2026-09-25）

wasm 核全量删除（wasm/、src/wasm-*、scripts/wasm-*、assemblyscript 依赖、
app-model/app.ts/构建脚本接线、docs）。原因：runtime 结构税无法靠算法抹平
（AS Map/GC/无 inline cache），JS 侧优化后 wasm 仍慢 3-6×；等价性维护成本
（双端镜像 + wasm-dual）不再值得。保留项全部在 `src/logic/`：
CellIndex 稠密索引、sameItems id 键 Map、持久 fall 板。

## 收尾复核发现的真 bug（已修）

- `carryHeldRiders` 直改 rider 坐标不维护 grid——持久 fall 板上残留幽灵格，
  后续落格判定读脏（rock 被已腾出的格挡住）。探针实证：修复后 rock@0,3
  正确落位，未修则 ghost keke@0,1 挡在 0,0。修法：可选 `grid` 参，
  fall 板传入；加回归测试 `step FALL frees a carried rider cell…`
- `byId` 尸体跨调用滞留——fall 步末从 byId 删 removed id，applyFall 的
  pos 查找顺便是 O(1)

## 剩余热点（未动）

- `applyProps`/`propsFor`：条件属性关每 item 全跑条件求值
- 阶段间 `rebindRuntime`（matchContext 重建）

## 工具

- `pnpm bench`（scripts/bench-step.mts）：min-of-N ms/step 榜单，
  噪声鲁棒——本会话 benchmark 全靠临时脚本且噪声 3×，已补常驻入口

## 约束

- JS/AS 双侧同步改，语义严格等价（changed 判定影响 undo 深度）
- prof.ts 临时垫片保留但 PROFILING=false
