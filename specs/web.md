# Web 与渲染

本文约定应用层可观察结果。规则解析见[规则](./rules.md)，单回合结果见[回合推进](./step.md)，录制匹配与校验见[关卡与记录](./levels.md)。实现入口见 [Web 架构](../docs/web-architecture.md) 和 [3D 渲染](../docs/rendering-3d.md)。

## 输入和状态

### WEB-001 命令仅在实际生效时报告已处理

菜单移动改变选中项时返回已处理，空命令返回未处理。视图快照未变化时不通知订阅者。游戏键盘输入遇到冷却阻断或处理失败时，不能标记为已处理或阻止浏览器默认行为。

场景：`createWebAppController reports handled commands by real state change`、`createWebAppStore notifies subscribers only on snapshot-visible changes`、`createWindowKeydownHandler respects cooldown and marks only handled input`

验收：`src/web/app-state.test.ts` `src/web/app-events.test.ts`

### WEB-002 菜单导航按网格定位关卡

横向越过首尾时环绕，纵向只在同一列存在的格子之间环绕。末行不满时不得选中空格。按网格顺序进入对应关卡，返回菜单后保留所选关卡并清空游戏历史、对话框和回放状态。

场景：`mapGameCommandToAction wraps menu navigation at the list ends`、`menuOrder translates between grid slots and campaign levels`、`return-to-menu clears history, dialog, and replay state`

验收：`src/web/app-state.test.ts`

### WEB-003 一次按压最多产生一条棋盘命令

棋盘轻触触发等待，滑动超过阈值按主轴移动。画面旋转后按应用坐标判断方向。取消手势、途中切换模式或已有对话框时，释放指针不得补发命令。

场景：`pointer swipe past threshold fires one move on the dominant axis`、`viewport delta mapping rotates gestures back into app space`、`pointer cancel resets the drag so a stale release cannot fire wait`

验收：`src/web/app-pointer.test.ts`

### WEB-004 手柄输入受对话框与连接状态约束

控制说明打开时，B 只关闭对话框，持续按住不得触发棋盘撤销。没有连接手柄时探测后停止轮询，重新连接时恢复。释放后迟到的轮询回调不得派发命令。

场景：`gamepad B held through a dialog close never bleeds into undo`、`gamepad polling stops itself once every pad disappears`、`gamepad dispose cancels the poll, removes the listener, and blocks ticks`

验收：`src/web/app-gamepad.test.ts`

## 界面与回放

### WEB-005 规则栏区分生效和刚失效的规则

生效规则显示在底部工具栏上方。刚失效的规则转为划除状态，余下规则沿用已有元素。界面初始没有规则时隐藏规则栏，仍显示失效条目时保留规则栏。

场景：`game view keeps a vanished rule as a ghost row and hides an empty HUD`、`game view reuses rule chip elements so layout shifts can FLIP-animate`

验收：`src/web/app-game-view.test.ts`

### WEB-006 回放必须经过确认

点击 Solution 先打开确认框，底层游戏操作此时无效。Escape 或点击遮罩可取消，点击对话框内部空白不得取消。确认按钮或 Enter 才提交播放请求。

场景：`createRootClickHandler asks before playing: play-replay opens the confirm, confirm-replay commits`、`createWindowKeydownHandler answers the replay confirm with Escape and Enter only`

验收：`src/web/app-events.test.ts`

### WEB-007 回放按需加载并反馈失败

菜单查找可用录制时只读索引。请求播放时共享数据只解码一次，仅解析所请求的记录。游戏中的加载失败应在状态栏给出提示，重试或切换棋盘时清除。菜单或播放中收到的失败通知不得污染状态。

场景：`answers menu lookups from the eager index without touching the payload`、`decodes the payload once and resolves only the requested golden`、`replay-load-failed flags the status line until a retry or board change`

验收：`src/web/app-goldens.test.ts` `src/web/app-replay.test.ts`

### WEB-008 播放与玩家操作互斥

开始回放时使用录制棋盘，从初始回合和空历史开始。每个计时周期消费一个输入，无法识别的输入仅推进游标。播放中阻止移动、等待、撤销、重开和下一关，允许返回菜单中止。播放结束停止计时，释放驱动后旧回调无效。

场景：`replay-step consumes inputs: moves advance, skips pass, cursor ends playback`、`replay playback is pure spectating: game commands blocked, back aborts`、`replay driver ticks only while playback is armed and cleans up on dispose`

验收：`src/web/app-replay.test.ts`

## 页面和 3D 生命周期

### WEB-009 取消导航或缓存恢复后保留输入

取消离开页面或收到 `pagehide.persisted === true` 后恢复时，原有点击和键盘监听继续生效。非缓存退出或显式释放应移除监听、取消待处理的尺寸更新并只释放一次。重新挂载后再调用旧释放函数不得影响新实例。

场景：`cancelled navigation and back-forward cache preserve input until permanent page exit`、`a stale disposer cannot tear down a remounted app`

验收：`src/web/app-lifecycle.test.ts`

### WEB-010 异步加载只挂载仍有效的棋盘

渲染模块到达时使用最新状态。等待期间棋盘已卸载则丢弃挂载请求。加载失败允许重试，显式释放后不可再次挂载。

场景：`mounts with the latest state once the chunk arrives`、`drops a pending mount when the board was unmounted before arrival`、`retries the load after a rejected module fetch`

验收：`src/web/board-3d-mount.test.ts`

释放时取消尚未执行的空闲预加载及其定时器回退。释放后迟到的回调和加载结果均不能新建渲染器或执行预热。

验收：`src/web/app-lifecycle.test.ts` `src/web/board-3d-mount.test.ts` 核对 cancels scheduled preload、ignores preload after disposal 和 disposal during loading。

### WEB-011 静止棋盘不维持连续帧循环

回合过渡或短时特效播放时可以连续请求帧。仅有待机动作或精灵换帧时按慢速计时器更新，不单独维持连续 RAF。卸载时取消帧请求和精灵计时器。

场景：`board-3d runtime does not keep RAF alive for idle micro-motion alone`、`board-3d runtime drives sprite frames on the slow timer without holding RAF`、`board-3d runtime keeps RAF alive while board effects animate`

验收：`src/web/board-3d-renderer-runtime.test.ts` `src/web/board-3d-renderer-runtime-sprites.test.ts` `src/web/board-3d-renderer-runtime-effects.test.ts`

### WEB-012 容器变化后同步视口和画布

挂载时读取视口。可用尺寸观察器时，静止期间避免逐帧读取尺寸，尺寸事件发生后重新读取。无观察器时在更新帧检查尺寸。重新挂载到新容器时移交画布，同一容器重复挂载不得重复添加。

场景：`board-3d runtime observes resize and re-reads the viewport once per event`、`board-3d runtime falls back to per-tick viewport reads without an observer`、`board-3d runtime remount moves canvas ownership to the new container`

验收：`src/web/board-3d-renderer-runtime-viewport.test.ts` `src/web/board-3d-renderer-runtime.test.ts`

### WEB-013 释放仅处理实例拥有的资源

释放渲染器应清理所属灯光的阴影资源、后处理器和天空纹理，保留无关灯光的资源。重复释放不得重复清理，释放后的挂载、同步和旧计时器回调不得恢复渲染。

场景：`dispose releases owned light shadows, composer and sky texture`、`board-3d runtime dispose clears resources once and blocks further work`、`board-3d runtime stops the sprite timer and ignores fires after dispose`

验收：`src/web/board-3d-renderer-dispose.test.ts` `src/web/board-3d-renderer-runtime.test.ts` `src/web/board-3d-renderer-runtime-sprites.test.ts`

## 验收边界

上述自动化用例使用可控制的事件目标、计时器和渲染依赖。真实浏览器的往返缓存资格、触屏与手柄硬件、GPU 画面和性能需要另行验证。
