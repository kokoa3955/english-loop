# 初期設定とGitHub Pages公開

## Supabaseの無料プロジェクトを作る

1. [Supabase](https://supabase.com/dashboard)を開き、既存アカウントでログインします。アカウントを作る場合はメールの確認を終えます。
2. ダッシュボードで **New project** を選びます。組織とFreeプランを選択し、プロジェクト名を `english-loop` にします。利用地域に近い利用可能なリージョンを選び、DBパスワードはパスワードマネージャーへ保存します。
3. プロジェクトが起動したら、左の **SQL Editor → New query** を開きます。[`20261204000000_english_loop.sql`](../supabase/migrations/20261204000000_english_loop.sql) の内容をすべて貼り付け、**Run** を押します。
4. **Connect** または **Settings → API Keys** を開き、**Project URL** と **Publishable key** を控えます。古いプロジェクトなら公開用の `anon` キーも使えます。DBパスワード、secret key、`service_role` はこの画面やGitHubに入力する用途には使いません。
5. **Authentication → URL Configuration** で **Site URL** と **Redirect URLs** にPages URLを末尾の `/` まで登録します。例は `https://YOUR-NAME.github.io/english-loop/` です。ローカルの認証も試す場合は実際の開発URLもRedirect URLsへ追加します。
6. **Authentication → Sign In / Providers** で **Email** を有効にします。自分専用なら **Users → Add user → Create new user** で学習用メールアドレスとパスワードを設定し、必要に応じてメールを確認済みにします。ユーザーを作った後、外部からの新規登録を無効にできます。
7. アプリの「アカウント」でそのメールアドレスとパスワードを使ってログインします。パスワード再設定を使う場合は、[SMTPの設定](https://supabase.com/docs/guides/auth/auth-smtp)で送信先の条件を確認してください。デフォルトのメール送信はプロジェクトの組織メンバー宛てに制限されています。自分の別アドレス宛てなどに送るにはカスタムSMTPを設定するか、ダッシュボードからアカウントを管理します。

## GitHubにソースを置く

1. GitHubにログインし、[新規リポジトリ作成](https://github.com/new)で **Repository name** を `english-loop` にします。GitHub FreeでPagesを使う場合は **Public** を選びます。公開されるのはソースとWeb画面です。学習データは自分のSupabaseアカウントに保存します。バックアップや個人のURL・メモをリポジトリへ追加しないでください。
2. 初回のGitプッシュから始める場合は、**Add a README file** をオフにして **Create repository** を押します。この配布物を展開し、`package.json` があるフォルダーをターミナルで開きます。
3. GitHub CLIを使う場合は `gh auth login` の後に `gh auth setup-git` を実行します。既にGitの認証設定があればそのまま使えます。以下の `YOUR-NAME` は自分のGitHubユーザー名に置き換えます。

```sh
git init -b main
git add .
git commit -m "Build English Loop"
git remote add origin https://github.com/YOUR-NAME/english-loop.git
git push -u origin main
```

READMEを付けてリポジトリを作成した場合は、先にそのリポジトリをクローンし、展開したソースをクローン先へコピーしてコミットします。

## Pagesを有効にする

1. GitHubの対象リポジトリで **Settings → Pages** を開きます。**Build and deployment → Source** を **GitHub Actions** にします。
2. 推奨はSupabase接続情報をビルドに含める方法です。リポジトリの **Settings → Secrets and variables → Actions → Variables → New repository variable** で次を追加します。ここに登録するのはブラウザ向けの公開情報です。各端末でURLとキーを入力する方法も用意しています。

   | Name | Value |
   | --- | --- |
   | `VITE_SUPABASE_URL` | Project URL |
   | `VITE_SUPABASE_PUBLISHABLE_KEY` | Publishable key |

3. **Actions → Test and deploy English Loop → Run workflow** を開き、`main` を選んで **Run workflow** を押します。公開が終わると **Settings → Pages** にURLが表示されます。
4. 環境変数を使わない場合は、各端末でPagesを開き、「アカウント」に同じProject URLとPublishable keyを入力して保存します。再設定リンクを開くブラウザにも、あらかじめ接続情報を保存してください。
5. テスト用フレーズを登録し、「設定」または「アカウント」で最後の同期時刻と未同期0件を確認します。別端末で復元できることを[実機チェックリスト](verification.md)に沿って確認します。

## アカウント削除を有効にする場合

標準の学習・同期・バックアップだけなら、この設定は省略できます。個人用の学習アカウントを消す必要がある場合は、Supabase Dashboardの **Authentication → Users** からも操作できます。どちらの場合も事前にJSONを保存してください。

アプリ内から削除する場合は[Supabase CLI](https://supabase.com/docs/guides/local-development/cli/getting-started)を設定し、リポジトリのルートで以下を実行します。`EL_APP_ORIGIN` はサイトのオリジンなので `/english-loop/` を除きます。新しいPublishable keyで利用できるよう、関数はゲートウェイのJWT検証をオフにして、関数内の `auth.getUser` とパスワード再認証で本人を確認します。

```sh
supabase login
supabase link --project-ref YOUR_PROJECT_REF
supabase secrets set EL_APP_ORIGIN=https://YOUR-NAME.github.io
supabase functions deploy delete-account --no-verify-jwt
```

- [GitHub Pagesの公開ソース設定](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)
- [ViteのGitHub Pages向け設定](https://vite.dev/guide/static-deploy.html#github-pages)
- [Supabaseの公開キーと秘密キー](https://supabase.com/docs/guides/api/api-keys)
