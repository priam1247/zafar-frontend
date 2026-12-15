import { sessions } from '../../../_store';

type SignOutBody = { token?: string };

export async function POST(req: Request): Promise<Response> {
  const body = (await req.json().catch(() => null)) as SignOutBody | null;
  const { token } = body ?? {};
  if (token) sessions.delete(token);
  return Response.json({ ok: true });
}
