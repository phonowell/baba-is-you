# wasm 化（参考 ../ser）

目标：把 `src/logic` 规则+推进管线移植成 AssemblyScript → `baba-core.wasm`，
web 运行时经桥接消费；JS `src/logic` 保留作参照实现（solver/测试/工具
继续使用），goldens 双跑(JS↔wasm 逐拍比对)防语义漂移。ser 模式：
wasm 持全部仿真态，JS 侧只持句柄+物化快照；词表/槽位单源自 AS 生成。

## 架构（对齐 ser）

- `wasm/assembly/`：AS 源，镜像 src/logic 布局
  - `consts.ts`：词表（CORE_PROPERTIES/操作符/条件/特殊名词）+
    PROP_*/RK_*/CK_*/DIR_*/IB 无关——词码+快照槽位单源
  - `types.ts`：Item/Rule/RuleCondition/GameState/RuleRuntime 类
    （对象字面量→类；Direction/RuleKind/condition kind→i8 词码；
    props→u64×2 位掩码 over PROP_* 下标）
  - `rules*.ts`/`rule-match.ts`/`rule-runtime.ts`/`letter-words.ts`：规则层
  - `resolve*.ts`/`empty.ts`：属性求解
  - `step/*.ts`+`step.ts`+`state.ts`：推进管线
  - `load.ts`：LevelData pack 解码；`index.ts` 导出面；
    `index-deploy.ts` 部署剥缝入口
- `wasm/ABI.md`：边界契约单源（本计划落地时写全）
- `wasm/tsconfig.json`：编辑器面（asc 不读）
- `scripts/wasm-build.mjs`：asc→`public/assets/baba-core.wasm`+装载自检
  +stamp；`scripts/wasm-stamp.mjs`：源指纹闸入 check；
  `scripts/gen-vocab.mjs`：刮 AS 常量→`src/vocab-wasm.gen.ts`
- `src/wasm-pack.ts`：LevelData/GameState pack 编码端；
  `src/wasm-bridge.ts`：唯一装载点+物化 facade；
  `src/wasm-engine.ts`：`createInitialState`/`step` 同签名 wasm 实现
- `scripts/wasm-dual.ts`：goldens 全量 JS↔wasm 逐拍比对（语义主闸）

## ABI 草案

```
packAlloc(len)->usize                     // __pin 锚住，消费口 packDrop
gameNew(levelPtr,len,levelIndex)->u32
gameFree(id)
gameReset(id,statePtr,len)                // undo/replay 回灌物化态
gameStep(id,dir:i32)->u32                 // bit0 changed, bits1-2 status
gameClone(id)->u32                        // solver 兄弟展开
stateHash(id)->u64                        // 双跑逐拍比对+solver 去重键
statePack(id)->usize                      // [len][bytes] 序列化当前态
snapItems(id)->usize                      // [n][变长记录]
snapRules(id)->usize                      // [n][规则记录+条件子树]
gameScalars(id)->usize                    // 局标量定步
textMarks(id)->usize                      // active+overridden 文本 id
emptyConv(id)->usize                      // emptyConverted 格表
strRef(id,strid)->usize                   // strid→UTF-16 反查
```

- Item 变长记录 `[id,nameStrid,x,y,flags,dir,originStrid,prevX,prevY,
  followed,floatLatch,nProps,props×i32]`，全 i32；name 经 per-game 串表。
- dir i8 词码（-1 无），floatLatch i8（-1 未锁存），prevX/Y/followed -1 哨兵。
- statePack/GameState pack 格式与 load.ts 同序；装载后重跑规则收集
  （props/floatLatch/flag 位逐字段序列化，规则与派生集重算——与
  createInitialState 同径，规则只读字段对规则可见项幂等）。
- app-model 不改形：wasm-engine 的 `step(state,dir)` 读 facade 隐式
  (gameId,rev) 命中则就地推进，否则 packState→gameReset→step；
  undo 仍为 JS 物化态对象换回（下一步自然走 reset 路径）。

## AS 方言适配清单

- 对象字面量→类+`copy()`；spread→`item.copy()`+字段赋值
- union（RuleCondition/StepStageSync/LevelItem|Item）→kind 判别类/合并类
- `props: Property[]`→`propsLo/propsHi: u64` 位掩码（PROP_*≤127 槽；
  物化按位序输出=源 `.sort()` 序）
- `?.`→显式 null 判；模板串→`+` 拼；`.at(-1)`→`arr[arr.length-1]`
- `for..of Map`→keys 数组迭代；`Map.get` 缺键→has+get 或 `|| null` 形
- `WeakMap<Rule[],T>`→`Map<usize,T>` 以 changetype 指针为键（等价同数组共享）
- `'props' in item`→Item 单类恒有 props（词位掩码）
- 字符串 switch→if 链/词码 switch(i8)
- `ReadonlySet/Map`→`Set/Map`；`Array.isArray`→instanceof

## 阶段

- [x] P0 基建：assemblyscript devDep、wasm/ 骨架、build/stamp/gen 脚本、
  package.json scripts（`pnpm wasm`/`wasm-fresh` 入 check）、空 index 过编
- [x] P1 词表+模型：consts.ts、types.ts（Item/Rule/Condition/State/Runtime）
- [x] P2 规则层：rules-parse-terms→rules-parse→rules-subjects→letter-words
  →rules→rules-override→rule-match→rule-runtime
- [x] P3 求解层：resolve→resolve-transforms→empty
- [x] P4 推进层：shared→move-core→move-single-runtime→move-single
  →move-batch-runtime→move-batch→move-batch-apply→interactions
  →phases→phases-movement→teleport→win→make→write→spawn-by-rule
  →phase-list→step.ts→state.ts
  （落位：step-{shared,move-core,move-single,move-batch,teleport,phases,
  phases-movement,interactions,make,write,spawn-by-rule,win,orchestrate}.ts
  全过 asc；step.ts+phase-list.ts+state.ts 合编 step-orchestrate.ts——
  阶段表静态化 StageRun 函数引用，prepareStep→PreparedStep 类）
- [x] P5 边界：load.ts+index.ts+wasm-pack.ts+wasm-bridge.ts+wasm-engine.ts
  （ABI：packAlloc/gameNew/gameFree/gameReset/gameStep/clone/hash/statePack/
  snap{Items,Rules}/gameScalars/textMarks/emptyConv/strRef；usize 出参
  全数 >>>0 归一——≥2GB 指 i32 出桥呈负已踩；freeGame 后旧物化态走
  scratch 防 UAF）
- [x] P6 双跑验证：scripts/wasm-dual.ts 全量 goldens 逐拍位比对至全同
  （260 局全等——serializeState 逐拍比对 + 每局末态 stateHash 往返；
  `pnpm wasm-dual [--only 名片段]`）
- [x] P7 web 接入：app-model→wasm-engine 同签名换引擎；app.ts 经
  `baba-core-wasm` 虚拟模块 initEngine（esbuild binary loader 内联——
  本地 dev 档先过 stamp 闸；deploy 构建期现编 index-deploy 剥缝档入
  tmpdir）。cdp 验证：menu→enter→key:d turn 0→1→key:z undo 回 0。
  补漏：板边界（reset-level/start-replay/return-to-menu）freeGame
  释旧句柄——web 端原本零释放，活局随进关数线性积（实测 260 局
  2GB）；app-state.test.ts 补 liveGameCount 有界用例；watch-build
  补监听 wasm/assembly（改动触发 stamp 闸报错而非静默陈旧）
- [x] P8 闸与文档：check = lint+wasm-fresh+tsc+test+wasm-dual
  --sample 24；ABI.md 写全（导出面/包式/快照/内存契约/剥表规则）；
  docs/logic-architecture.md 补 WASM Core 节 + file map；
  docs/web-architecture.md/docs/README.md/AGENTS.md 同步登记

## 验证

- 每移植 1-2 文件跑 `pnpm wasm`（asc 编译即断方言）
- P6 全量 goldens 双跑：逐拍比对 item 语义字段+status+stateHash
- `pnpm check`（lint+type-check+test）+ `pnpm build`
- 汇报口径：完成/阻塞/剩余逐项
