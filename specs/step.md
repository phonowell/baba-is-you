# 回合推进

入口为 `src/logic/step.ts` 的 `step(state, action)`。阶段顺序和同步方式统一由 `src/logic/step/phase-list.ts` 的 `STEP_STAGES` 定义。

### STEP-001 输入状态可复用

调用方持有的旧状态及嵌套数据在推进后应保持原值。条件控制的空格推动实体时，新状态反映移动，旧状态与调用前的深拷贝仍深度相等。

验收：`src/logic/step-official-vocabulary-level-empty.test.ts` 查看 conditional reversed EMPTY control，核对移动结果及 before 与 snapshot 的深比较。

### STEP-002 有效推进按持久变化判定

位置不变时，阻挡导致的朝向改变或 FOLLOW 首次锁定目标仍应返回 `changed=true`。仅清除回合临时标记返回 `changed=false`。等待允许自主移动继续，调用方只提交发生有效变化的结果。

验收：`src/logic/step-basics.test.ts` 查看 blocked YOU、FOLLOW only acquires a lock、turn-scoped flags 和 wait turn。提交后的撤销见 `src/web/app-state.test.ts` 的 game-mode moves push history。

### STEP-003 同步边界与缓存透明性

移动后按阶段约定复用规则、重算属性或重新收集规则。推动文本拆散原句时必须更新规则。只移动实体时，复用规则来源与逐步清除缓存重新收集所得状态应一致，比较时排除缓存字段本身。

验收：`src/logic/step-pipeline.test.ts` 依次检查 STEP_STAGES 阶段及同步方式、rule-source reuse 连续输入对照和 pushed text breaks a phrase。

### STEP-004 自主移动的生效时点

本回合推动文本形成的 MOVE 和转换后获得 MOVE 的对象都等到下一回合才自主移动。WRITE 创建的规则同样不能补做已结束的移动阶段。

验收：`src/logic/step-rule-timing.test.ts` `src/logic/step-empty-write.test.ts` 核对 newly formed MOVE、transformed MOVE 和 WRITE-created rule 前后两回合的结果。

### STEP-005 批量移动与阻挡

同阶段相向的 PUSH 移动者按批处理。MOVE 两侧均受阻时翻转朝向，SHIFT 即使受阻也保留移动前更新的朝向。

验收：`src/logic/step-batch-and-win.test.ts` 对照 MOVE 和 SHIFT 两个 opposite-direction PUSH 场景及各自的 blocked 场景。

### STEP-006 接触层与传送

已有实体按回合开始时锁定的 FLOAT 层参与传送和接触。回合中途形成的 FLOAT 不得改变当次传送层。传送只选同名传送点，STILL 实体留在原地，跨层接触不触发 SINK。

验收：`src/logic/step-float-tele-win.test.ts` 查看 turn-start latch、same-name pads、STILL units 和 SINK across different FLOAT layers。

### STEP-007 生成与重力

交互处理先于 MAKE 和 WRITE，随后检查 BONUS，最后执行重力。生成时源格已有相同目标不得重复生成。下落可穿过不构成阻挡的单位，遇到可推动单位时停在其上方，不推动该单位。

验收：`src/logic/step-pipeline.test.ts` `src/logic/step-ops.test.ts` `src/logic/step-empty-write.test.ts` `src/logic/step-conditions.test.ts` 核对阶段次序、does not duplicate 和 FALL lands on pushable units。

## 未决项

旧状态深比较覆盖了条件空格反向推动场景，尚不能证明所有阶段对每种嵌套数据均无写入。阶段序列断言也不能独立证明多个生成与破坏效果叠加时的最终棋盘。
