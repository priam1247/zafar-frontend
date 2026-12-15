import { users, sessions } from '../../../_store';

export async function GET(req: Request): Promise<Response> {
  const auth = req.headers.get('authorization') || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : null;

  if (!token || !sessions.has(token)) {
    return Response.json({ ok: false, error: 'Session expired or signed out.' }, { status: 401 });
  }

  const user = users.get(sessions.get(token) as string);
  if (!user) {
    return Response.json({ ok: false, error: 'Session expired or signed out.' }, { status: 401 });
  }

  return Response.json({ ok: true, email: user.email });
}
