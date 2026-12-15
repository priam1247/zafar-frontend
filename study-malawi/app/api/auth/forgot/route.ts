import { emailOk } from '../../../_store';

type ForgotBody = { email?: string };

/* Password reset request. Never reveals whether an account exists. */
export async function POST(req: Request): Promise<Response> {
  const body = (await req.json().catch(() => null)) as ForgotBody | null;
  const { email } = body ?? {};

  if (!emailOk(email)) {
    return Response.json(
      { ok: false, fieldErrors: { email: 'That email doesn’t look right — check the spelling.' } },
      { status: 422 },
    );
  }

  return Response.json({ ok: true });
}
