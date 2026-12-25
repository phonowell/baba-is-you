# Baba Is You

中文 | [English](./README.md) | [日本語](./README.ja.md)

采用纯 TypeScript 规则引擎与 Three.js 前端的 Baba Is You 实现。
[在线试玩](https://auvya.com/baba)。

## 本地运行

需要 Node.js 20+ 与 pnpm（版本见 `package.json`）。

```sh
pnpm install
pnpm build
```

浏览器直接打开 `release-local/baba-is-you.html`，单文件可离线运行。
`pnpm watch` 监听文件变化并重新构建。运行 `pnpm check` 执行[项目检查](./docs/README.md#checks-and-inspection)。
官方数据导入/校验需本地游戏 dump，不是普通启动的前置步骤。

## 操作

- 菜单：WASD/方向键选关，PgUp/PgDn 翻页，Enter/Space/N 或点击进入。
- 游戏：WASD/方向键移动，Space 等待，U/Z 撤销，R 重开，Q 返回菜单；胜利后 N/Enter 下一关。
- 触屏：滑动移动、点按等待；竖屏手机旋转为横屏布局。
- 标准手柄：十字键/左摇杆移动，A 等待/进入，B 撤销/返回，X 重开，Start 返回，Select 打开操作说明。
- 有已验证录制时，Solution 经确认后播放；回放期间 Q 返回菜单。当前规则显示在棋盘下方。

## 参与开发

先读 [AGENTS.md](./AGENTS.md) 的协作约束。调整行为前先查阅并更新[对应规格](./specs/README.md)，
再从[文档地图](./docs/README.md) 定位实现说明。命令定义见 [package.json](./package.json)，
规则词表声明见 [src/logic/types.ts](./src/logic/types.ts)，生成的关卡入口为
[src/levels.ts](./src/levels.ts)。

部署版使用壳、bundle 与懒加载载荷，和本地单文件产物分开。
构建/部署步骤与边界见 [docs/deploy.md](./docs/deploy.md)。
