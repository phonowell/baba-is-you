# Baba Is You

日本語 | [English](./README.md) | [中文](./README.zh-CN.md)

純粋な TypeScript ルールエンジンと Three.js フロントエンドによる Baba Is You 実装。
[オンラインで遊ぶ](https://auvya.com/baba)。

## ローカル実行

Node.js 20+ と pnpm が必要です（バージョンは `package.json` に指定）。

```sh
pnpm install
pnpm build
```

`release-local/baba-is-you.html` をブラウザーで直接開きます。単一ファイルで
オフライン実行できます。`pnpm watch` は変更時に再ビルドし、`pnpm check` は
[プロジェクトの検査](./docs/README.md#checks-and-inspection)を実行します。公式データのインポート/検証にはローカルの
ゲームデータが必要ですが、通常の起動には不要です。

## 操作

- メニュー：WASD/矢印キーで選択、PgUp/PgDn でページ移動、Enter/Space/N またはクリックで開始。
- ゲーム：WASD/矢印で移動、Space で待機、U/Z で戻す、R でリスタート、Q でメニューへ。勝利後は N/Enter で次へ。
- タッチ：スワイプで移動、タップで待機。縦画面のスマートフォンは横向きレイアウトに回転します。
- 標準ゲームパッド：十字キー/左スティックで移動、A で待機/開始、B で戻す/戻る、X でリスタート、Start で戻る、Select で操作説明。
- 検証済みの記録がある場合、Solution は確認後に再生します。再生中は Q でメニューへ戻れます。現在のルールは盤面の下に表示されます。

## 開発

[AGENTS.md](./AGENTS.md) の制約を確認してください。動作を変更する場合は、まず
[該当する仕様](./specs/README.md) を更新し、[ドキュメントマップ](./docs/README.md)
から実装の説明を参照してください。コマンドは [package.json](./package.json)、
ルール語彙の定義は [src/logic/types.ts](./src/logic/types.ts)、
生成されたレベルの入口は [src/levels.ts](./src/levels.ts) が管理します。

デプロイ版はシェル・bundle・遅延ペイロードに分かれ、ローカル単一ファイルとは別です。
手順と境界は [docs/deploy.md](./docs/deploy.md) を参照してください。
