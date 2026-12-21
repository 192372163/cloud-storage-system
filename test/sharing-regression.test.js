import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import app from '../app.js';
import { shareSelection } from '../src/utils/shareSelection.js';
import { iceServers } from '../services/ice.js';
import { tokenParamSchema, fileIdParamSchema } from '../validators/schemas.js';
import { validate } from '../middleware/validate.js';

test('download validation retains both parameters and rejects malformed ids', () => {
  const schema = tokenParamSchema.concat(fileIdParamSchema);
  const params = {token:'a'.repeat(64),fileId:'file_12'};
  const req = {params:{...params}};
  validate(schema,'params')(req,{},assert.ifError);
  assert.deepEqual(req.params,params);
  assert.ok(schema.validate({...params,fileId:'../'}).error);
  assert.ok(schema.validate({...params,token:'bad'}).error);
});

test('both peers get time-limited relay access without exposing the secret', () => {
  const env = {TURN_URLS:'turn:relay.example.org:3478,turns:relay.example.org:5349?transport=tcp',TURN_SHARED_SECRET:'example-only'};
  const servers = iceServers('session',env,1000);
  assert.equal(servers[1].username,'1201:session');
  assert.equal(servers[1].urls.length,2);
  assert.ok(servers[1].credential);
  assert.ok(!JSON.stringify(servers).includes(env.TURN_SHARED_SECRET));
  assert.equal(iceServers('s',{}).length,1);
  assert.equal(iceServers('s',{...env,TURN_URLS:'https://invalid'}).length,1);
});

test('bulk invitations preserve item types and stop on rate limits', async () => {
  const items = ['folder','file','file','file'].map((type,id)=>({type,id}));
  const calls = [];
  const rows = await shareSelection(items,'test@example.org','viewer',async (...args)=>{
    calls.push(args);
    if (args[1]===1) throw new Error('Forbidden');
    if (args[1]===2) throw Object.assign(new Error('Limit'),{response:{status:429}});
    return {emailSent:false,pending:true,invitationUrl:'https://example.org/invite/test'};
  });
  assert.deepEqual(calls[0],['folder',0,'test@example.org','viewer']);
  assert.equal(calls.length,3);
  assert.ok(rows[0].result.pending);
  assert.ok(rows[1].error);
  assert.ok(rows[3].skipped);
});

test('local API checks health, protected routes and malformed public requests', async t=>{
  const server=app.listen(0,'127.0.0.1');
  t.after(()=>server.close());
  await once(server,'listening');
  const base='http://127.0.0.1:'+server.address().port;
  assert.equal((await (await fetch(base+'/health')).json()).success,true);
  for(const route of ['/shares/with-me','/files','/folders','/trash']){
    const res=await fetch(base+'/api/v1'+route);
    assert.equal(res.status,401,route);
  }
  const bad=await fetch(base+'/api/v1/shares/public/bad/download/abc');
  assert.equal(bad.status,400);
  const pair=await fetch(base+'/api/v1/screen-shares/pair',{method:'POST',headers:{'Content-Type':'application/json'},body:'{"code":"123"}'});
  assert.equal(pair.status,400);
});
