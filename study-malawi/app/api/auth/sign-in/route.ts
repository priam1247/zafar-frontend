import { users, sessions, issueToken, emailOk } from '../../../_store';

type SignInBody = { email?: string; password?: string };

export async function POST(req: Request): Promise<Response> {
  const body = (await req.json().catch(() => null)) as SignInBody | null;
  const { email, password } = body ?? {};

  if (!emailOk(email)) {
    return Response.json(
      { ok: false, fieldErrors: { email: 'That email doesn’t look right — check the spelling.' } },
      { status: 422 },
    );
  }
  if (typeof password !== 'string' || password.length === 0) {
    return Response.json(
      { ok: false, fieldErrors: { password: 'Enter the password you created your account with.' } },
      { status: 422 },
    );
  }

  const key = email.trim().toLowerCase();
  const user = users.get(key);

  if (!user) {
    return Response.json(
      {
        ok: false,
        error: 'We couldn’t find an account for that email. Create one first — it’s free.',
        field: 'email',
      },
      { status: 404 },
    );
  }
  if (user.password !== password) {
    return Response.json(
      { ok: false, error: 'That password doesn’t match this account. Try again.', field: 'password' },
      { status: 401 },
    );
  }

  const token = issueToken();
  sessions.set(token, key);
  return Response.json({ ok: true, token, email: key });
}
