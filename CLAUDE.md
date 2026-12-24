# CLAUDE.md — nexus-starter-kit で AI が作業するときの決まり

このリポジトリは、NEXUS に子アプリをつなぐためのサンプル(Sandbox 用)です。返答は日本語で、短く。

## 1. 正本
- NEXUS との接続の決まりの正本は、NEXUS の開発者ガイド(DEVELOPER_GUIDE.md)と NEXUS_INTERFACE.md です。このリポジトリのコードとガイドが食い違うときは、ガイドを正とし、作業を止めて報告する。
- `lib/nexus.ts`・`public/nexus-checkout-return.js`・`templates/checkout-12-5.js` は、ガイドのコードと同じ文字にする。ガイドと違う形に直さない。差は `npm run check:dg -- <DEVELOPER_GUIDE.md のパス>` で確かめる。

## 2. 止まる場所
- 依頼を受けたら、計画(変えるファイル・手順・テスト)を出して止まる。
- 承認の後に、ブランチ → 編集 → テストまで進め、commit の前に止まって、差分とテストの結果を報告する。
- commit・push・PR は、保守者の承認の後。merge は保守者が決める。
- AI のレビューや提案は、承認ではない。

## 3. 値を書かない
- 次の値を、コード・テスト・commit・PR・ログ・会話に書かない:
  client_id、client_secret、Cookie の鍵、redirect URI・戻り先の実際の値、checkout_id、商品 ID、トークン、認可コード、state、sub、receipt、txId、requestId、メールアドレス、プロジェクト ID を含むホスト。
- 値は、手元の `.env.local` と、置き場所の環境変数にだけ置く。
- `.env.local` など値の入ったファイルは、開かない・読まない。`.env.example` は読んでよい(値が入っていたら、止めて報告する)。
- テストでは、形だけの値を使う。道具とテストの出力に値を出さない(一部も出さない)。
- commit の前に `npm run check:values` で足した行を検索し、結果を報告する。

## 4. Git
- `git add` はファイル名を指定する。`git add .`・`git add -A` は使わない。
- force push、履歴の書き換え、ブランチの削除をしない。
- 未追跡のファイルを、移動・削除しない。

## 5. テストと確かめ
- 依存を入れるときは `npm ci --ignore-scripts`。その後に `npm test`(単体。ネットワークを使わない)、`npm run typecheck`、`npm run check:dg`。
- 本物の NEXUS(Sandbox を含む)に送るスクリプトを動かさない。実機の確かめは保守者が行う。
- デプロイ(Vercel)の操作をしない。

## 6. 環境
- Windows と PowerShell、Node.js 22。Python は無い前提で、スクリプトは Node.js で書く。

## 7. 迷ったら
- 止めて、何に迷っているかを短く書いて聞く。
