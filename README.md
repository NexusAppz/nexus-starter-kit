# nexus-starter-kit

NEXUS に子アプリをつなぐためのサンプルです(NEXUS の **Sandbox** 用)。Next.js(App Router)で書いています。

- 接続の決まりの正本は、NEXUS の開発者ガイド(DEVELOPER_GUIDE.md)です。このリポジトリとガイドが食い違うときは、ガイドに従ってください。
- `lib/nexus.ts`・`public/nexus-checkout-return.js`・`templates/checkout-12-5.js` は、ガイドのサンプルコードと同じ文字です。`npm run check:dg -- <DEVELOPER_GUIDE.md のパス>` で確かめられます。
- 消費(ゴールドの支払い)ができるのは、Sandbox の許可リストで有効な人だけです。
- Sandbox で動くことは、本番の許可ではありません。

## 2 つの流れ

| 流れ | ページ | 使うもの | 要るもの |
| --- | --- | --- | --- |
| サーバーのあるアプリ | `/`・`/spend`・`/buy` | authorize とトークン、消費 API、識別情報 API、確認画面、取引の照会 | `client_id`・`client_secret`(サーバーだけで持つ)、確認画面の登録 |
| サーバーを持たないアプリ | `/no-server` | 確認画面だけ | 確認画面の登録 |

- `/spend`(消費 API): このアプリのボタンで、すぐに支払います。2 つの例があります。
  - おみくじ: その場で使い切る物の例です。
  - 機能の解放: 後まで残る権利の例です。持っているかは、取引の照会で確かめます。
- `/buy`(確認画面。サーバーあり): NEXUS の確認画面で払います。戻ってきたら、このアプリのサーバーが受け取り(`receipt`)を NEXUS に照会してから受け取ります。
- `/no-server`(確認画面。サーバーなし): 結果を、タブの保存(`sessionStorage`)で照合します。受け取った結果は、利用者が書き換えられます。

### 確認画面で売ってよい物

確認画面(`/buy`・`/no-server`)で売ってよいのは、**応援・投げ銭**と、**遊びの演出**だけです。後まで残る権利やアイテムは、確認画面では売りません(消費 API で売ります)。

### 使い済みの受け取りについて

このサンプルは、データベースを持ちません。`/buy` では、使い済みの `receipt` を記録しない代わりに、次の 2 つで守っています。

1. 利用者の `sub` を添えて照会し、払った人と同じ人のときだけ受け取ります。
2. 受け取ったら、確認画面へ送るときに置いた Cookie を消します。同じ戻りが 2 回来ても、2 回目は受け取りません。

**本物のアプリでは、使い済みの `receipt` を永続の置き場所(データベースなど)に記録してください。**

受け取れなかった確認画面の戻り(照会が 500・503 だったとき、戻ったときにログインの期限が切れていたときなど)は、このページから送り直せません(戻りの情報は、読んだらすぐにアドレス欄から消すため)。払ったかどうかは、NEXUS のゴールドの明細で確かめてください。

### 消費の送り直しと、ログインし直した人

- 消費の結果が分からないとき(通信の失敗・500・503・ログインの期限切れ)は、購入の意図とキーを Cookie に残します。送り直すのは、利用者が「結果を確かめる」を押したときだけで、同じキーで送ります。
- このサンプルは `sub` を Cookie に入れないため、ログインし直した人が前と変わっても見分けられません。本物のアプリでは、購入の意図を誰のものか(`sub`)に結び付けて保存し、送り直す前に、同じ人かを確かめてください。

## 部品の決まり

ガイドのサンプル(付録 A)の決まりです。このサンプルの画面も、これに従っています。

1. 子アプリのページに、NEXUS のアカウント名・残高を出さない(子アプリのページは偽装できるため)。
2. iframe の中では「連携中」を出さない(iframe の中では、ログインの状態が分からないため)。
3. 消費 API の流れでは、購入のボタンの近くに価格を書く。書いた価格を、そのまま `expectedAmount` に入れて送る。表示の価格と送る値は、同じ所(このサンプルでは `SAMPLE_PRODUCT_*_PRICE`)から取る。
   - 画面に出した価格と違う値を送ってはならない(NEXUS は、子アプリの画面の表示を確かめられないため)。
   - NEXUS の商品カタログの価格とずれていれば、422 `price_mismatch` で払われない。このサンプルは「価格が変わりました。ページを読み直してください」と出す。
   - 確認画面の流れ(`/buy`・`/no-server`)では、価格は NEXUS の確認画面に出る。

## 環境変数

値は、手元の `.env.local` と、置き場所(Vercel など)の環境変数にだけ置きます。値をリポジトリに書かないでください。名前は `.env.example` にあります。

| 名前 | 使い道 |
| --- | --- |
| `NEXUS_BASE_URL` | NEXUS の基底の URL(https から。末尾の `/` なし) |
| `NEXUS_CLIENT_ID`・`NEXUS_CLIENT_SECRET` | 運営から受け取る client の認証情報(secret はサーバーだけで持つ) |
| `NEXUS_REDIRECT_URI` | 登録したリダイレクト先(このアプリの `/api/nexus/callback`) |
| `APP_COOKIE_SECRET` | Cookie の暗号化の秘密(暗号論的な乱数で作った 32 バイト以上を Base64 に。`client_secret` とは別) |
| `NEXUS_CHECKOUT_ID` | 確認画面の登録の識別子 |
| `NEXUS_CHECKOUT_RETURN_URI` | 確認画面の戻り先(サーバーあり。このアプリの `/buy`) |
| `SAMPLE_PRODUCT_TA_ID`・`SAMPLE_PRODUCT_TA_PRICE` | 消費 API の商品(おみくじ)と、その価格 |
| `SAMPLE_PRODUCT_TB_ID`・`SAMPLE_PRODUCT_TB_PRICE` | 消費 API の商品(機能の解放)と、その価格 |
| `SAMPLE_CHECKOUT_PRODUCT_ID` | 確認画面の商品(応援) |
| `NO_SERVER_CHECKOUT_RETURN_URI` | 確認画面の戻り先(サーバーなし。このアプリの `/no-server`) |

- 価格(`SAMPLE_PRODUCT_*_PRICE`)は、消費 API の画面のボタンの近くに出し、同じ値を消費 API の要求の `expectedAmount` に入れます。NEXUS の商品カタログの価格と合わせてください(違うと `price_mismatch` で払われません)。
- `NO_SERVER_CHECKOUT_RETURN_URI` があると、`npm run build` の前に `public/no-server/checkout.js` を作ります。このファイルは公開されるため、ここに入るのは公開してよい値(基底の URL・登録の識別子・戻り先)だけです。

## 動かす

Node.js 22.18 以上を使います(テストは、Node.js が TypeScript をそのまま動かす機能を使います)。

```sh
npm ci --ignore-scripts
npm test
npm run typecheck
npm run build
npm start
```

- NEXUS との接続は、**https の URL が要ります**。リダイレクト先と戻り先は https で登録し、Cookie には `Secure` を付けています。`localhost` では、最後まで通りません。Vercel など、https で公開できる置き場所で動かしてください。
- `npm test` はネットワークを使いません(`fetch` を差し替えています)。

## ファイル

| ファイル | 中身 |
| --- | --- |
| `lib/nexus.ts` | ガイドの付録 A のコード(authorize・トークン・消費 API・Cookie・識別情報 API・取引の照会・確認画面・ログアウト) |
| `lib/app.ts` | このアプリのつなぎ(環境変数・Cookie の読み取り・Origin の確かめ・結果の振り分け) |
| `app/` | ページと route |
| `components/` | ブラウザで動く部品 |
| `public/nexus-checkout-return.js` | ガイドの付録 A の、戻り先のページの JavaScript |
| `templates/checkout-12-5.js` | ガイド 12.5 の、サーバーを持たないアプリの JavaScript(伏せ字のまま) |
| `scripts/` | ガイドとの突き合わせ、伏せ字の埋め込み、値の検索 |
| `tests/` | 単体テスト(`node:test`) |

## ライセンス

MIT(`LICENSE`)
