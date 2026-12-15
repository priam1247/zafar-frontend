/* Social sign-in is not wired to a real OAuth provider in this preview. */
export async function POST(): Promise<Response> {
  return Response.json(
    {
      ok: false,
      error:
        'Google sign-in gets connected when Study Malawi goes live with real Google keys. For now, use your email below.',
    },
    { status: 501 },
  );
}
