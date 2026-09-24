# notes_code-review-fix — code-review-2026-09-24 逐条处置

82 条全部核实。✅=已修(附测试) ◐=部分成立(实证缩小范围) ⏸=engine-dependent 暂缓 ✓=核实已正确,无需改动

## High(21)

- ✅ H1 solver 合并不同未来的状态 — `stateKey`/`scanItems` 补持久字段(id/prevX,Y/originName/followed/turn/levelDir/emptyConverted);per-turn 死字段(converted/spawned/teleported/floatLatch)实证不入——下步入口被清或重采样,存储值从不被读
- ✅ H2 条件 WIN 不求值 — `win.ts` levelYou 分支经 `ruleContext` 求 `rule.condition`
- ✅ H3 静态板误报 — static 判定计入 make/write 产生的差异
- ✅ H4 深度上限出错误结论 — `searchGuard` 区分 depth/exhausted 结果
- ◐ H5 语义变化报 unchanged — 成立部分已修:`sameItemFields` 补 `id`/`originName`/`prevX,Y`/`followed`;评审主张的 converted/spawned/teleported/floatLatch 经探针证伪(计入产生幽灵 push,`12-crab-storage` undo 回归),加注释+双向回归测试
- ✅ H6 OPEN/SHUT 已毁仍杀对方 — 对手方须仍存在
- ✅ H7 条件 EAT LEVEL — 经 `levelRuleMatches` 按边界 OR 求值
- ✅ H8 条件 DEFEAT 毁 LEVEL IS YOU — 同上
- ✅ H9 EMPTY 条件否定宾语 — `matchesEmptyCondition` 全分支接 `objectNegated`
- ✅ H10 条件 GROUP 成员不生效 — `GroupMembers` 分层(byName + per-item granted/denied)
- ✅ H11 规则重收丢条件上下文 — recollect/rebind 传 `idle`/`turn`
- ✅ H12 HAS 条件看不到属性规则 — `appendHasSpawns`/`appendEmptyHasSpawns` 带完整 rules 上下文
- ✅ H13 EMPTY IS YOU 丢失不报负 — lose 判定在前一步棋盘解 `emptyPropsByCell`
- ✅ H14 条件 MIMIC NOT 误挡 — `protectedPairs` 记录条件,仅同条件否决
- ✅ H15 双条件 MIMIC 丢条件 — `RuleCondition` 加 `and` 复合;复制条件 = 源∧mimic
- ✅ H16 条件恒等规则误压 transform — 仅否决同条件 transform
- ✅ H17 条件 GROUP 否定残留 — 负向规则按条件摘除 per-item 成员资格
- ✅ H18 否定主语命中无名 LEVEL 图标 — `subjectNegated` 不翻转 level 图标的 false
- ✅ H19 solver 剪掉可恢复的 lose — 四个搜索驱动不再丢 lose 后继
- ✅ H20 EMPTY IS SWAP 报而不换 — 移动分批 drain,swap 写入 clone
- ✅ H21 BOOM 跨行越界 — 爆炸格按矩形范围判定

## Medium(48)

- ✅ M1 solution 图标点击无效 — `instanceof HTMLElement` → `Element`(SVG 节点),回归测试
- ✅ M2 旧 replay 抢占新访问 — `playReplay` 用 state 对象身份做访问令牌
- ✅ M3 replay 失败不可见 — `replayLoadFailed` → `statusEl`(aria-live),reducer 生命周期测试
- ✅ M4 golden 绑错板 — 布局签名为绑定前提,title 仅同布局消歧,pin 也要签名一致;测试与文档同步
- ✅ M5 条件否定词渲染颠倒 — 否定前缀在条件词前、`objectNegated` 在宾语前,递归处理 `and`
- ✅ M6 导入折叠同格同种单位 — 坐标计数(Map<coord,Map<name,count>>)而非 Set 去重;回归测试
- ✅ M7 导入丢异尺寸层 — `forEachBoardTile` 逐层按自身尺寸裁边+索引;回归测试
- ✅ M8 正则改写误认字符串 — `maskPackCodeText` 词法掩码(字符串/模板/注释),原码匹配+掩码判起点,位置 splice;注入 loader;测试
- ✅ M9 宏搜索同格丢态 — flood 键扩为 (cell,来向,奇偶)
- ✅ M10 宏路径用未处理输入的态 — `arrive()` 在 `changed=false` 保留前态
- ✅ M11 模态不管焦点 — inert 背景 + 焦点移入/还原
- ✅ M12 同帧手柄穿透对话框 — `dialogOpen` 在 select 后重采样
- ✅ M13 条件 LEVEL EAT X — 同 H7 共享 `levelRuleMatches`
- ✅ M14 EMPTY POWERED 恒否 — empty 侧 powered 走单元侧求值
- ✅ M15 empty 转换丢 IDLE/turn — `resolve-transforms` empty context 传 extras
- ✅ M16 HAS 丢 IDLE/turn — has-spawn 上下文透传 extras(随 H12)
- ✓ M17 递归条件污染兄弟 — `visited.delete` 回溯恢复已在,核实无误,不改
- ✅ M18 末关死 Next — `hasNextLevel` 走 snapshot→viewUpdate→view;customLevel 不跳关
- ⏸ M19 WORD 稳定化静默返回 — 需自激 `is word` 循环布局才可能触发,官方 `code()` 对不收敛情形同样无解;返回末轮 runtime 是确定性取舍,无分叉证据。deferred
- ✅ M20 条件 EMPTY IS <dir> — empty 方向从 per-cell props 读(条件已评估)
- ✅ M21 条件 EMPTY FOLLOW X — follow 规则按 cell 评估条件
- ✅ M22 FEAR/FOLLOW GROUP 找不到成员 — `matchesVerbTarget` 走 `matchesRuleObjectWord`
- ✅ M23 多 NUDGE 顺序 — 按 take 序而非字母序
- ✅ M24 部分覆盖丢 canonical text 型 — `_unittype` 缺省回退 canonical 槽位
- ✅ M25 字母拼词关卡被误拒 — `levelHasWordTile` 共享助手,准入与 capability 复用
- ✅ M26 3D canvas 脱落后台空转 — `releaseContainer` 拆 observer+sprite timer,tick 脱插件与 unmount 共用
- ✅ M27 密集堆叠字母压整行 — `letter-words` 按窗口枚举
- ✅ M28 MORE 副本继承记忆 — 复制剥离 per-unit 记忆字段
- ✅ M29 LEVEL IS TELE 越界 — 窄板钳制
- ✅ M30 同词异拼丢扫描区间 — dedupe 键含 endKey
- ✅ M31 堆叠 AND 少计实例 — 每个 and 卡各产一条链
- ✅ M32 WITHOUT NOT EMPTY 忽略自身格 — rule-match 条件求值排除主语占位
- ✅ M33 FEAR 跨边读错格 — 边缘格修正
- ✅ M34 否定主语 EAT 不参与碰撞 — move-core 接入
- ✅ M35 条件 LEVEL IS <dir> — level 方向经条件求值
- ✅ M36 LEVEL IS SHIFT 丢朝向 — 受阻 rider 保留朝向变更
- ✅ M37 FEAR+自移动丢 fear — 双属性独立处理
- ✅ M38 不同自主移动共享冻结批 — 分批 drain
- ✅ M39-43 LEVEL LOCKED/SLEEP/STILL/float 边框推拉 — `shared.ts` 边框 push/pull 全套条件化
- ✅ M44 同轮较劣解覆盖较优 — emit 后立即刷新 `covered`
- ✅ M45 嵌套 golden 丢子目录 — `path.relative(coverageDir ?? emitDir)` 保留路径+建父目录
- ✅ M46 skip 模式信陈旧索引 — `levelIndex` 快路径也回放验证,失败回落 layout 绑定;import-solutions `covered` 扫描同改
- ✅ M47 waypoint-stride 0/负挂起 — 正整数校验
- ✅ M48 构建暴露输局回放 — `buildGoldenIndex` 绑定点回放验证,golden 必须 win

## Low(13)

- ✅ L1 prewarm 临时 InstancedMesh 未 dispose — `dispose()` 释放实例属性(共享几何/材质不释放)
- ✅ L2 closest 首个失败占位 — `Number('5/10')` NaN 守卫修正
- ✅ L3 parse-level 放行越界/非整数 — 非整数 token 跳过,越界按 Size 过滤(修一处既有 fixture 越界 Wall)
- ✅ L4 模板注入关卡文本 — `renderLevelsTs` 转义反引号/`${`
- ✅ L5 golden 快照漏字段 — `serializeState` 按 H5 同一边界扩持久字段;新增 `scripts/rerecord-goldens.ts` 重录 333 个
- ✅ L6 minify 误改无关 JS — 转义感知反引号匹配(shader 同步)
- ✅ L7 共享 toon 纹理被单 renderer 释放 — 模块生命周期持有,注释警告;context 销毁时 GPU 回收
- ✅ L8 堆叠字母全亮 — `SpelledWord.letters` 记录选中字母,marking 只认被选中者;回归测试
- ✅ L9 Alt 快捷键被吞 — `altKey` 字段 + 两 mapper 拒绝;测试
- ✅ L10 move/fall 家族栈优先级 — `STACK_MOVE_FALL_PROPS` 补全 11 个变体
- ✅ L11 `--only` 规格不一致 — 参数过 `normTitle`
- ✅ L12 `--mod` 分片无校验 — `0 <= k < n` 整数校验
- ✅ L13 目录 symlink 环 — `walkFiles` realpath 去重;回归测试

## 验证

- `rtk pnpm check`:957 tests 全绿,lint+type-check 通过
- `rtk pnpm build`:单文件产物正常(595 KiB)
- 333 个 golden 全部重录并通过回放断言

## 同类横扫(复盘后按缺陷类横扫全仓)

横扫中新发现并已修的同类残留:

- ✅ `levelItemSignature` 用 `new Set` 折叠 `name@x,y` —— 堆叠同种单位签名相同,golden 绑定无法区分(M6 同类)。改 multiset 排序拼接;corpus 全绿
- ✅ `convertOneLevel` 输出板尺寸只取第一层 —— M7 放开异尺寸层遍历后,更大层的 tile 坐标会越界并被 L3 静默过滤。改为全层裁切尺寸并集
- ✅ `scanItems`/`stateKey` 漏 `item.props` —— `word` prop 参与下一步规则解析,同位不同 props 的两态被合并(H1 残留)。按存储序折叠 prop 序列
- ✅ `changed` 判定漏 `emptyConverted` —— "empty 生成→同步销毁"净零步会让失标配格丢失(H5 同类)。集合单调递增,大小比较即精确
- ✅ `emitGolden` 不建父目录,improve 路径 `replaceAll('/','-')` 拍平嵌套名(M45 同类,且 `a/b` 与 `a-b` 撞名)。emitGolden 内建 dirname,调用点传嵌套原名
- ✅ solve-levels 三处 golden 读取无畸形守卫 —— `inputs`/`level` 缺失时 resolve/improve/skip 都会崩在中途(M46 同类)。统一 `typeof` 校验,跳过并计数

横扫确认干净的类:

- 事件目标收窄:全部 `instanceof Element`,`closest` 对 SVG 节点安全
- 键盘修饰符:`input-web` 单一映射源,alt/ctrl/meta 全部拒绝;无平行实现
- 规则条件求值:rule-match/resolve/empty/shared/move-core/interactions 全站点核对,条件均经 `matchesRuleSubject`/`matchesEmptyCondition`/`levelRuleMatches` 或按文档化意图跳过(静态组名推导、solver 启发式)
- dispose 覆盖:board-3d 全部 remove 点配套释放自有资源;toonGradientMap 为唯一模块级 GPU 单例,已文档化
- `serializeState`/`sameItemFields`/`itemSignature`/`scanItems` 字段集已对齐(持久字段全集一致,turn 内死字段一致排除)
- `decodeReplayInput` 未知字符→skip:回放必须 win 才绑定,垃圾输入自然被验证拦下,无需改严
- `minifyHtml` 的 `>` 属性值风险:输入全为受控静态标记,无含 `>` 的属性值——潜在脆弱点,非现行 bug,不引 parser
- `compressInputs`/`replayFrom`/`replayLevel` 的 `changed=false` 语义与 M10 修复一致
- 其余 `fs.readdir` 站点均为扁平遍历,无递归环风险
