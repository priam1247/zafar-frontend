import { users, sessions, issueToken, emailOk } from '../../../_store';

type SignUpBody = { email?: string; password?: string };

export async function POST(req: Request): Promise<Response> {
  const body = (await req.json().catch(() => null)) as SignUpBody | null;
  const { email, password } = body ?? {};

  if (!emailOk(email)) {
    return Response.json(
      { ok: false, fieldErrors: { email: 'That email doesn’t look right — check the spelling.' } },
      { status: 422 },
    );
  }
  if (typeof password !== 'string' || password.length < 8) {
    return Response.json(
      { ok: false, fieldErrors: { password: 'Use at least 8 characters so your account stays safe.' } },
      { status: 422 },
    );
  }

  const key = email.trim().toLowerCase();
  if (users.has(key)) {
    return Response.json(
      { ok: false, error: 'An account with this email already exists. Try signing in instead.', field: 'email' },
      { status: 409 },
    );
  }

  users.set(key, { email: key, password, createdAt: Date.now() });
  const token = issueToken();
  sessions.set(token, key);

  return Response.json({ ok: true, token, email: key });
}
