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
    const unit = typeof body.unit === 'string' ? body.unit : '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(unit)) {
      return reply(400, { error: 'invalid_input' });
    }
    // This RPC checks the current admin role and unit, records the grant and limits retries.
    const { data: action, error: prepareError } = await caller.rpc('prepare_manager_invite', { p_email: email, p_unit: unit });
    if (prepareError) return reply(403, { error: 'not_allowed' });
    if (action === 'existing') return reply(200, { status: 'existing' });
    if (action === 'cooldown') return reply(429, { error: 'cooldown' });
    if (action !== 'invite') return reply(500, { error: 'prepare_failed' });
    const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
      auth: { persistSession: false, autoRefreshToken: false }
    });
    const { error } = await admin.auth.admin.inviteUserByEmail(email, { redirectTo: site });
    if (error) return reply(error.status === 429 ? 429 : 502, { error: error.status === 429 ? 'email_limit' : 'invite_failed' });
    return reply(200, { status: 'invited' });
  } catch {
    return reply(500, { error: 'unexpected' });
  }
});
