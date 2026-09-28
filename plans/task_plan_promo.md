# task_plan_promo — 30s 宣传视频

## 状态：已完成（工作流已入库，2K 输出）
产物：`baba-is-you-promo.mp4`（仓库根目录，2560x1440@30fps h264+aac，30.00s，23MB；未跟踪二进制，可整体重跑再生成）
- 工作流源码：`scripts/promo/`（已跟踪）
- 生成物：`tmp/promo/`（`/tmp` 已 gitignore）——frames/ 逐帧、clips/ 分段、gen/ 素材
- 路径单一事实源：`scripts/promo/paths.ts`（`PROMO_DIR` 源目录 / `OUT` 生成目录 / `stageGen()` 静态服务暂存 / `W`·`H`·`DSF` 输出分辨率）

## 管线（可复用/重跑）
1. `tsx scripts/promo/menu-map.ts` — 复刻构建期 golden 绑定 + `orderMenuLevels`，输出 campaign levelIndex → 菜单位置（tmp/promo/menu-order.json）
2. `tsx scripts/promo/capture.ts scripts/promo/scenario.json` — 复用 `scripts/lib/browser.ts` 起隔离 headless + 静态服务；`Page.startScreencast` 全程录帧（记录 `metadata.timestamp` 真实呈现时钟 + recv 时钟）；`li[data-level-index].click()` 进关；按 golden `inputs` 逐键回放（≥170ms 间隔防 100ms 输入冷却吞键，轮询 `__babaProbe().turn` 同步）；markers.json 记录 :enter/:go/:done/:status 细粒度打点
3. `tsx scripts/promo/card-shots.ts <card> <ms>` — 卡片页轮询截屏（screencast 在末次导航后断流，故卡片走独立通道）
4. `tsx scripts/promo/shots.ts` + `assets/caption.html?t=` — 透明底字幕 PNG（`Emulation.setDefaultBackgroundColorOverride` alpha=0）
5. `tsx scripts/promo/sprite-png.ts <names>` — 直接从 `PIXEL_SPRITES` 渲染 RGBA→PNG（卡片装饰用游戏原生 sprite）
6. `tsx scripts/promo/music.ts` — 纯 PCM 合成芯片曲（128bpm Am-F-C-G，kick/snare/hat/bass/arp/lead，drop@3.75s 对齐首个棋盘落点）
7. `tsx scripts/promo/assemble.ts [--skip-segs]` — 每段按目标时长归一化帧间隔 → fps=30 → concat → 字幕 overlay（PNG 需 `-loop 1`）→ 合成音频 → `-t 30` 收齐
8. `tsx scripts/promo/analyze.ts <golden 名…>` — 选关辅助：逐步 diff 回放状态（推文字/变形/胜负）
9. `tsx scripts/promo/snap.ts <card…>` — 卡片截图快检

## 关键坑位（勿复踩）
- 输入冷却 `GAME_INPUT_COOLDOWN_MS=100`：turn-wait 会压过间隔导致隔键被吞 → 必须保 ≥170ms 实键距
- screencast 帧靠 `metadata.timestamp` 而非到达时间排序；接收是成批的
- 末次 `Page.navigate` 后 screencast 断流 → 卡片录制走 `captureScreenshot` 轮询
- concat demuxer 的 `duration` 指令可信，但别用 0.033 下限钳位真实帧间隔（会膨胀）→ 改为按段目标时长归一化
- ffmpeg 无 drawtext/libass → 字幕走透明 PNG overlay
- scenario.json 的 `menuPos` 是菜单格子序号（解过/未解排序后），不是 campaign levelIndex —— 用 menu-map.ts 换算
- screencast 不吃 `deviceScaleFactor`（dsf=2 仍产 720p 帧）→ 游戏录制直接把 viewport 设为 2560×1440；`captureScreenshot` 吃 dsf → 卡片/字幕保持 1280×720 CSS 布局、dsf=2 出 2K
- 重跑管线顺序别漏：sprite-png → card-shots 要在 sprite 之后（卡片 img 引用 gen/ 下的 PNG）；music.wav/cap-*.png 在 gen/，assemble 依赖

## 时间轴
0.00-2.50 片头卡（BABA IS YOU 逐字弹入+sprite 列队）
2.50-3.55 菜单网格入场 → 进关过渡
3.55-6.95 关卡 000 BABA IS YOU 通关（字幕：规则写在棋盘上）
6.95-11.55 001 WHERE DO I GO 推文字改规则
11.55-15.35 066 BRICK WALL 拼 FLAG IS WIN
15.35-19.15 010 AFFECTION 变形 KEKE IS LOVE
19.15-23.55 三连胜快剪（ORB/BASICS?/BABA NEEDS FRIENDS）
23.55-30.00 片尾卡：484 官方关卡 · 251 回放验证 · 66 测试 · 单文件 HTML · 规则引擎词表 · GitHub

## 清理
`rm -rf tmp/promo` 可全删；成品在根目录。
