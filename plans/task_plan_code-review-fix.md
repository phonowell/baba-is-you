# Plan: 处理 docs/code-review-2026-09-24.md 疑似缺陷

类型: implementation(逐条核实 → 修复确认 bug → 测试锁定)

## 范围
- High 21 条、Medium 48 条、Low 13 条
- 每条先对照代码核实:确认 = 修复 + 测试;误报/有意行为 = 记录结论,不改代码
- 评审文档本身保留,处理结论回写到本文档 notes

## 阶段
1. [x] High 1-8: solve.ts stateKey/静态板/深度、win.ts 条件 WIN、step.ts sameItems/recollect/lose、interactions open-shut/eat-level/defeat
2. [x] High 9-14: empty 否定对象、GROUP 条件成员、HAS 上下文、EMPTY IS YOU lose、MIMIC NOT/条件合并
3. [x] High 15-21: rules-override 条件身份、GROUP 否定残留、LEVEL 图标否定主语、solver defeat 剪枝、EMPTY IS SWAP、BOOM 越界
4. [x] Medium 1-16: web 交互类(solution 图标、replay 竞态、绑定、焦点、gamepad)+ logic 条件类
5. [x] Medium 17-32: rule-match visited 污染、WORD 稳定化、EMPTY 方向/FOLLOW、GROUP 动词目标、NUDGE 顺序、import 类
6. [x] Medium 33-48: FEAR 越界、EAT 否定主语、LEVEL 方向/SHIFT/LOCKED/SLEEP、border push/pull、import-solutions、solver CLI
7. [x] Low 1-13: 资源释放、CLI 校验、快照字段、minify、input Alt 等
8. [x] `pnpm check` 全量验证 + 回写评审结论

## 验证路径
- 逻辑改动: `pnpm test && pnpm type-check`(全部完成后跑 `pnpm check`)
- 测试准入从严:只锁定真实行为风险

## 状态
- 2026-09-24: 开始核实 High 项
- 2026-09-25: 全部 82 条处置完毕 — 79 修/已确认、1 部分成立(H5)、1 engine-dependent 暂缓(M19)、1 核实无误(M17);957 tests + build 全绿;逐条结论见 `plans/notes_code-review-fix.md`
