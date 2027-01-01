const test=require('node:test');const assert=require('node:assert/strict');const {makeDefaultWorld,routeRequest}=require('../api/discord-emulator');const auth='Bot sim_discord_bot_lab';const call=(method,path,body={},world=makeDefaultWorld(),extra={})=>routeRequest({method,path,body,world,authorization:auth,...extra});
test('rejects real-looking tokens and accepts simulator-only token',()=>{assert.equal(routeRequest({method:'GET',path:'/api/v10/users/@me',world:makeDefaultWorld(),authorization:'Bot MTIzNDU2.fake.real'}).status,401);assert.equal(call('GET','/api/v10/users/@me').data.username,'ThukuSim');});
test('message create and read preserve state and emoji-rich embeds',()=>{const a=call('POST','/api/v10/channels/100000000000000020/messages',{content:'Hello 🌍',embeds:[{title:'🎫 Support Center'}]});assert.equal(a.status,200);assert.equal(a.data.embeds[0].title,'🎫 Support Center');const b=call('GET','/api/v10/channels/100000000000000020/messages',{},a.world);assert.equal(b.data.length,1);assert.equal(b.data[0].id,a.data.id);});
test('message edit and delete are stateful',()=>{const a=call('POST','/api/v10/channels/100000000000000020/messages',{content:'before'});const b=call('PATCH','/api/v10/channels/100000000000000020/messages/'+a.data.id,{content:'after'},a.world);assert.equal(b.data.content,'after');const c=call('DELETE','/api/v10/channels/100000000000000020/messages/'+a.data.id,{},b.world);assert.equal(c.status,204);assert.equal(c.world.messages.length,0);});
test('guild command overwrite validates input and rejects duplicates',()=>{const p='/api/v10/applications/100000000000000001/guilds/100000000000000010/commands';const a=call('PUT',p,[{name:'ping',description:'Check bot'},{name:'ticket',description:'Open support'}]);assert.equal(a.status,200);assert.equal(a.data.length,2);assert.equal(call('PUT',p,[{name:'ping',description:'A'},{name:'ping',description:'B'}],a.world).status,400);});
test('unknown channels, oversized messages and injected rate limits return expected errors',()=>{assert.equal(call('POST','/api/v10/channels/nope/messages',{content:'x'}).status,404);assert.equal(call('POST','/api/v10/channels/100000000000000020/messages',{content:'x'.repeat(2001)}).status,400);const a=call('GET','/api/v10/users/@me',{},makeDefaultWorld(),{fault:'429'});assert.equal(a.status,429);assert.equal(a.data.retry_after,1);});
test('unknown paths fail closed and message history is bounded',()=>{const w=makeDefaultWorld();w.messages=Array.from({length:300},(_,i)=>({id:String(i),channel_id:'100000000000000020'}));const a=call('GET','/api/v10/channels/100000000000000020/messages',{},w);assert.equal(a.status,200);assert.ok(a.world.messages.length<=250);assert.equal(call('POST','/api/v10/unknown').status,404);});


test('interaction reply supports one callback plus a follow-up webhook', () => {
  const path='/api/v10/interactions/100000000000000120/sim_interaction_token/callback';
  const first=call('POST',path,{type:4,data:{content:'Initial reply',flags:64}});
  assert.equal(first.status,204); assert.equal(first.world.messages[0].flags,64);
  const next=call('POST','/api/v10/webhooks/100000000000000001/sim_interaction_token',{content:'Follow-up'},first.world);
  assert.equal(next.status,200); assert.equal(next.world.messages.length,2);
});
test('deferred response can be edited as original webhook message', () => {
  const first=call('POST','/api/v10/interactions/100000000000000120/sim_interaction_token/callback',{type:5,data:{flags:64}});
  const next=call('PATCH','/api/v10/webhooks/100000000000000001/sim_interaction_token/messages/@original',{content:'Finished ✅'},first.world);
  assert.equal(first.status,204); assert.equal(next.status,200); assert.equal(next.data.content,'Finished ✅');
});
test('duplicate interaction acknowledgements and unknown interactions fail', () => {
  const path='/api/v10/interactions/100000000000000120/sim_interaction_token/callback';
  const first=call('POST',path,{type:4,data:{content:'once'}});
  const second=call('POST',path,{type:4,data:{content:'twice'},},first.world);
  assert.equal(second.status,400); assert.equal(second.data.code,40060);
  assert.equal(call('POST','/api/v10/interactions/999/sim_missing/callback',{type:4,data:{content:'bad'}}).status,404);
});
test('autocomplete and modal interaction acknowledgements are accepted', () => {
  assert.equal(call('POST','/api/v10/interactions/100000000000000120/sim_interaction_token/callback',{type:8,data:{choices:[{name:'One',value:'one'}]}}).status,204);
  assert.equal(call('POST','/api/v10/interactions/100000000000000120/sim_interaction_token/callback',{type:9,data:{custom_id:'reason',title:'Reason',components:[]}}).status,204);
});


test('upstream origin blocks official Discord and requires a bare HTTPS origin', () => {
  const { parseDiscordTestServerOrigin } = require('../api/discord-emulator');
  assert.throws(() => parseDiscordTestServerOrigin('https://discord.com'));
  assert.throws(() => parseDiscordTestServerOrigin('https://api.discord.com'));
  assert.equal(parseDiscordTestServerOrigin('https://mock.example.test').origin, 'https://mock.example.test');
  assert.throws(() => parseDiscordTestServerOrigin('https://mock.example.test/path'));
  assert.throws(() => parseDiscordTestServerOrigin('https://mock.example.test/?x=1'));
});

test('external proxy refuses requests without a browser proxy key before network access', async () => {
  const { proxyDiscordTestServer } = require('../api/discord-emulator');
  const result = await proxyDiscordTestServer({ method: 'GET', path: '/api/v10/users/@me' });
  assert.ok([403, 503].includes(result.status));
  assert.notEqual(result.status, 200);
});
