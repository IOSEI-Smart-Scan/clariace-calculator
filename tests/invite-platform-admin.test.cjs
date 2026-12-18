const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const esbuild = require('esbuild');

function makeHandler({ user = {id:'admin'}, action = {status:'invite',token:'private-token'}, rpcError = null, mailError = null, createError = null } = {}) {
  let handler;
  const sent = [];
  const source = fs.readFileSync('supabase/functions/invite-platform-admin/index.ts','utf8')
    .replace(/^import .*;\s*/, 'const createClient = globalThis.mockClient;\n');
  vm.runInNewContext(esbuild.transformSync(source,{loader:'ts'}).code, {
    Request, Response, Headers, URL, encodeURIComponent,
    Deno:{env:{get:()=> 'test'},serve:fn=>{handler=fn;}},
    mockClient:()=>({auth:{getUser:async()=>({data:{user},error:user?null:new Error()}),
      admin:{createUser:async()=>({data:{user:createError?null:{id:'new-user'}},error:createError}),
        getUserById:async()=>({data:{user:{email:'admin@example.com'}},error:null}),
        inviteUserByEmail:async(email,options)=>{sent.push({email,options});return {error:mailError,data:{user:{id:'new-user'}}};}}},
      rpc:async(name)=>name==='bind_platform_admin_invite'?{error:null}:{data:action,error:rpcError}})
  });
  const request = (origin='https://clariace-calculator.iosei.co') => new Request('https://example.test/', {
    method:'POST',headers:{Authorization:'Bearer test','Content-Type':'application/json',Origin:origin},
    body:JSON.stringify({email:'admin@example.com'})
  });
  return {handler,request,sent};
}
test('rejects unauthenticated and unauthorized callers without sending',async()=>{
  for (const [options,status] of [[{user:null},401],[{rpcError:new Error()},403]]) {
    const f=makeHandler(options); assert.equal((await f.handler(f.request())).status,status); assert.equal(f.sent.length,0);
  }
});
test('does not send for existing accounts, cooldown or disallowed origin',async()=>{
  for (const [status,http] of [['existing',200],['cooldown',429]]) {
    const f=makeHandler({action:{status}}); assert.equal((await f.handler(f.request())).status,http); assert.equal(f.sent.length,0);
  }
  const f=makeHandler(); assert.equal((await f.handler(f.request('https://evil.example'))).status,403);
});
test('sends token only in redirect and reports provider failure',async()=>{
  const f=makeHandler(); const r=await f.handler(f.request());
  assert.equal(r.status,200); assert.deepEqual(await r.json(),{status:'invited'});
  assert.equal(new URL(f.sent[0].options.redirectTo).searchParams.get('clari_admin_invite'),'private-token');
  const failed=makeHandler({mailError:{status:429}}); assert.equal((await failed.handler(failed.request())).status,429);
});
test('never adopts an unknown pending account',async()=>{
  const f=makeHandler({createError:{code:'email_exists'}});
  assert.equal((await f.handler(f.request())).status,409); assert.equal(f.sent.length,0);
});
test('keeps the bound identity on resend and rejects an identity mismatch',async()=>{
  for(const [user_id,status] of [['new-user',200],['different-user',502]]) {
    const f=makeHandler({action:{status:'invite',user_id,token:'new-token'}});
    assert.equal((await f.handler(f.request())).status,status);
  }
});
test('does not report an Auth outage as a duplicate account',async()=>{
  const f=makeHandler({createError:{status:500}});
  assert.equal((await f.handler(f.request())).status,502);
  assert.equal(f.sent.length,0);
});
