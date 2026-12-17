const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const esbuild = require('esbuild');

function handlerFor({ user = { id: 'admin' }, action = 'invite', rpcError = null, mailError = null } = {}) {
  let handler;
  let sends = 0;
  const source = fs.readFileSync('supabase/functions/invite-manager/index.ts', 'utf8')
    .replace(/^import .*;\s*/, 'const createClient = globalThis.mockClient;\n');
  const code = esbuild.transformSync(source, { loader: 'ts' }).code;
  vm.runInNewContext(code, {
    Request, Response, Headers, URL,
    Deno: { env: { get: () => 'test' }, serve: fn => { handler = fn; } },
    mockClient: () => ({
      auth: { getUser: async () => ({ data: { user }, error: user ? null : new Error() }),
        admin: { inviteUserByEmail: async () => { sends++; return { error: mailError }; } } },
      rpc: async () => ({ data: action, error: rpcError })
    })
  });
  const request = (headers = {}) => new Request('https://example.test/', {
    method: 'POST', headers: { Authorization: 'Bearer test', 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify({ email: 'gestor@example.com', unit: '12345678-1234-1234-1234-123456789012' })
  });
  return { handler, request, sends: () => sends };
}

test('rejects non-admin and does not send', async () => {
  const f = handlerFor({ rpcError: new Error() });
  assert.equal((await f.handler(f.request())).status, 403);
  assert.equal(f.sends(), 0);
});
test('rejects unauthenticated users', async () => {
  const f = handlerFor({ user: null });
  assert.equal((await f.handler(f.request())).status, 401);
  assert.equal(f.sends(), 0);
});
test('honors cooldown and existing accounts', async () => {
  for (const [action, status] of [['cooldown', 429], ['existing', 200]]) {
    const f = handlerFor({ action });
    assert.equal((await f.handler(f.request())).status, status);
    assert.equal(f.sends(), 0);
  }
});
test('requests invite and reports provider failure', async () => {
  const f = handlerFor();
  assert.equal((await f.handler(f.request())).status, 200);
  assert.equal(f.sends(), 1);
  const failed = handlerFor({ mailError: { status: 429 } });
  assert.equal((await failed.handler(failed.request())).status, 429);
});
