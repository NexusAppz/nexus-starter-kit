import { cookies } from 'next/headers';
import { TOKEN_COOKIE, openTokenCookie } from '@/lib/nexus';
import { checkoutConfigProblems } from '@/lib/app';
import CheckoutReturn from '@/components/CheckoutReturn';
import LoginForm from '@/components/LoginForm';
import Notice from '@/components/Notice';

// サーバーのある確認画面の流れ(A.4)。この URL を、確認画面の戻り先(NEXUS_CHECKOUT_RETURN_URI)として登録する
export default async function BuyPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { notice } = await searchParams;
  const loggedIn = openTokenCookie((await cookies()).get(TOKEN_COOKIE)?.value) !== null;
  const problems = checkoutConfigProblems();
  return (
    <>
      <h1>確認画面で応援する(サーバーあり)</h1>
      <p>
        <small>
          NEXUS の確認画面で、商品と価格を見てから払います。確認画面で売ってよいのは、応援・投げ銭と、遊びの演出だけです。
          戻ってきたら、このアプリのサーバーが、受け取り(receipt)を NEXUS に照会してから受け取ります。
        </small>
      </p>
      <Notice code={notice} />
      <CheckoutReturn />
      {problems.length > 0 ? (
        <p className="notice">確認画面の環境変数が足りません: {problems.join('・')}</p>
      ) : !loggedIn ? (
        <>
          <p>応援の前に、NEXUS でログインしてください(払った人と同じ人かを確かめるため)。</p>
          <LoginForm />
        </>
      ) : (
        <form method="post" action="/api/nexus/checkout">
          <button type="submit">応援する</button>
        </form>
      )}
    </>
  );
}
