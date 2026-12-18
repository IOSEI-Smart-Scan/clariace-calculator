import { createClient } from 'npm:@supabase/supabase-js@2.118.0';

const site = 'https://clariace-calculator.iosei.co/';
const origins = new Set(['https://clariace-calculator.iosei.co', 'http://localhost:8765', 'http://127.0.0.1:8765']);

Deno.serve(async (req: Request) => {
  const origin = req.headers.get('origin') || '';
  const headers = {
    'Access-Control-Allow-Origin': origins.has(origin) ? origin : 'https://clariace-calculator.iosei.co',
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin', 'Content-Type': 'application/json', 'Cache-Control': 'no-store'
  };
  const reply = (status: number, body: object) => new Response(JSON.stringify(body), { status, headers });
  if (origin && !origins.has(origin)) return reply(403, { error: 'origin' });
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (req.method !== 'POST') return reply(405, { error: 'method' });
  const authorization = req.headers.get('Authorization') || '';
  if (!authorization.startsWith('Bearer ')) return reply(401, { error: 'unauthorized' });
  try {
    const url = Deno.env.get('SUPABASE_URL')!;
    const caller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: authorization } }, auth: { persistSession: false, autoRefreshToken: false }
    });
    const { data: { user }, error: authError } = await caller.auth.getUser(authorization.slice(7));
    if (authError || !user) return reply(401, { error: 'unauthorized' });
    const body = await req.json();
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return reply(400, { error: 'invalid_input' });
    // The RPC verifies the current global administrator and records the pending invitation.
    const { data: action, error: prepareError } = await caller.rpc('prepare_platform_admin_invite', { p_email: email });
    if (prepareError) return reply(403, { error: 'not_allowed' });
    if (action?.status === 'existing') return reply(200, { status: 'existing' });
    if (action?.status === 'cooldown') return reply(429, { error: 'cooldown' });
    if (action?.status !== 'invite' || !action.token) return reply(500, { error: 'prepare_failed' });
    const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
      auth: { persistSession: false, autoRefreshToken: false }
    });
    let invitedId = action.user_id;
    if (!invitedId) {
      // Auth may generate an initial password. Only bind the user created by this request.
      const { data: created, error: createError } = await admin.auth.admin.createUser({ email, email_confirm: false });
      if (createError || !created.user?.id) {
        if (createError?.status === 429) return reply(429, { error: 'email_limit' });
        if (['email_exists','user_already_exists'].includes(createError?.code || '')) return reply(409, { error: 'account_pending' });
        return reply(502, { error: 'creation_failed' });
      }
      invitedId = created.user.id;
      const { error: bindError } = await admin.rpc('bind_platform_admin_invite', {
        p_email: email, p_token: action.token, p_user: created.user.id
      });
      if (bindError) return reply(502, { error: 'binding_failed' });
    } else {
      const { data: existing, error: lookupError } = await admin.auth.admin.getUserById(action.user_id);
      if (lookupError || !existing.user || existing.user.email?.toLowerCase() !== email) {
        return reply(409, { error: 'account_pending' });
      }
    }
    const { data: invitation, error } = await admin.auth.admin.inviteUserByEmail(email, {
      redirectTo: site + '?clari_admin_invite=' + encodeURIComponent(action.token)
    });
    if (error) return reply(error.status === 429 ? 429 : 502, { error: error.status === 429 ? 'email_limit' : 'invite_failed' });
    if (invitation?.user?.id !== invitedId) return reply(502, { error: 'binding_failed' });
    return reply(200, { status: 'invited' });
  } catch {
    return reply(500, { error: 'unexpected' });
  }
});
