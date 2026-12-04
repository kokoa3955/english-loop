# English Loop

[公開中のアプリを開く](https://kokoa3955.github.io/english-loop/)

好きなYouTube動画から気になった英語を記録し、元の音声で復習して、会話で使う練習につなげる日本語の学習PWAです。iPhone、iPad、Windows PCに対応するレイアウトを備えています。

## 起動する

Node.js 24とnpmを使います。

```sh
npm ci
npm run dev
```

ターミナルに表示されたURLを開きます。端末プレビューで動画、メモ、フレーズ、復習、バックアップを試せます。継続学習を始める前にSupabaseを設定し、ログインして同期完了を確認してください。

## GitHub Pagesとクラウド保存

1. [SupabaseとGitHub Pagesの設定手順](docs/setup.md)で、無料のSupabaseプロジェクトを作り、SQLを適用します。
2. GitHubリポジトリの **Settings → Pages → Build and deployment → Source** で **GitHub Actions** を選びます。
3. ソースを `main` に入れます。**Actions** でテストとPagesへの公開を確認します。
4. Pagesを開いてSupabase Authにログインし、「クラウドに保存済み」になることを確認します。

## ガイド

- [操作マニュアルとiPhoneへの追加](docs/guide.md)
- [バックアップ・復元と無料運用](docs/operation.md)
- [構成図・ER図・セキュリティ・制約](docs/design.md)
- [テスト結果・実機チェックリスト](docs/verification.md)
- [SQLマイグレーション](supabase/migrations/20261204000000_english_loop.sql)

## 検証コマンド

```sh
npm test
npm run build
npx playwright install chromium webkit
npm run test:e2e
npm run benchmark
```

GitHub Pagesのサブパスをローカルで試す場合は、ビルドとE2Eの両方で `VITE_BASE_PATH=/english-loop/` を設定します。PowerShellでは実行前に `$env:VITE_BASE_PATH="/english-loop/"` と入力できます。
