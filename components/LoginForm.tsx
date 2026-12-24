// 「NEXUS でログイン」。状態(Cookie)を変えるため、POST で送る(5.1)
export default function LoginForm({ afterLogout = false }: { afterLogout?: boolean }) {
  return (
    <form method="post" action="/api/nexus/login">
      {afterLogout ? <input type="hidden" name="after_logout" value="1" /> : null}
      <button type="submit">NEXUS でログイン</button>
    </form>
  );
}
