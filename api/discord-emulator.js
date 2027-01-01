// Partial Discord REST v10 compatibility adapter for the Studio.
// Stateless Vercel requests carry an isolated world snapshot; no real Discord calls.
'use strict';
const crypto = require('node:crypto');
const MAX_BYTES=500*1024, MAX_MESSAGES=128;
function seed(){return {version:1,nextId:100,bot:{id:'100000000000000001',username:'ThukuSim',discriminator:'0000',bot:true},user:{id:'100000000000000002',username:'TestUser',discriminator:'0000',bot:false},guilds:[{id:'100000000000000010',name:'Bot Lab Test Server',owner_id:'100000000000000002',member_count:2,roles:[{id:'100000000000000011',name:'@everyone',permissions:'104324673'}],channels:[{id:'100000000000000020',guild_id:'100000000000000010',name:'general',type:0,position:0},{id:'100000000000000021',guild_id:'100000000000000010',name:'bot-logs',type:0,position:1}]}],messages:[],commands:[],reactions:[],interactions:[{id:'100000000000000120',token:'sim_interaction_token',application_id:'100000000000000001',channel_id:'100000000000000020',guild_id:'100000000000000010',acknowledged:false,deferred:false,callback_type:null,original_message_id:null,response_data:null}],requestCount:0};}
function clone(v){return JSON.parse(JSON.stringify(v));}
function worldOf(v){const s=seed(),w=v&&typeof v==='object'&&!Array.isArray(v)?{...s,...v}:s;for(const k of ['guilds','messages','commands','reactions','interactions'])if(!Array.isArray(w[k]))w[k]=s[k]; w.interactions=w.interactions.filter(x=>x&&typeof x==='object').slice(-50);w.messages=w.messages.slice(-MAX_MESSAGES);w.commands=w.commands.slice(0,100);w.requestCount=Math.max(0,Number(w.requestCount)||0);w.nextId=Number.isSafeInteger(Number(w.nextId))?Number(w.nextId):s.nextId;return w;}
function err(status,code,message,extra={}){return {status,data:{message,code,...extra}};}
function channel(w,id){for(const g of w.guilds){const c=(g.channels||[]).find(c=>c.id===id);if(c)return {g,c};}return null;}
function id(w){return '100000000000000'+String(w.nextId++);}

function interactionMakeMessage(w, channelId, body = {}) {
  if (body.content != null && typeof body.content !== 'string') return { error: err(400, 50035, 'Invalid Form Body') };
  if (typeof body.content === 'string' && body.content.length > 2000) return { error: err(400, 50035, 'Invalid Form Body') };
  if (body.embeds != null && (!Array.isArray(body.embeds) || body.embeds.length > 10)) return { error: err(400, 50035, 'Invalid Form Body') };
  if (body.components != null && (!Array.isArray(body.components) || body.components.length > 5)) return { error: err(400, 50035, 'Invalid Form Body') };
  if (!channel(w, channelId)) return { error: err(404, 10003, 'Unknown Channel') };
  for (const e of body.embeds || []) {
    if (!e || typeof e !== 'object' || (typeof e.title === 'string' && e.title.length > 256) ||
        (typeof e.description === 'string' && e.description.length > 4096) ||
        (Array.isArray(e.fields) && e.fields.length > 25)) return { error: err(400, 50035, 'Invalid Form Body') };
  }
  const message = { id: id(w), channel_id: channelId, author: clone(w.bot), content: body.content || '',
    timestamp: new Date().toISOString(), edited_timestamp: null, tts: !!body.tts, mention_everyone: false,
    mentions: [], attachments: [], embeds: clone(body.embeds || []), pinned: false, type: 0,
    flags: Number(body.flags) || 0, components: clone(body.components || []) };
  w.messages.push(message); w.messages = w.messages.slice(-128);
  return { message };
}
function interactionEditMessage(message, body) {
  if (body.content != null && (typeof body.content !== 'string' || body.content.length > 2000)) return err(400, 50035, 'Invalid Form Body');
  if (body.embeds != null && (!Array.isArray(body.embeds) || body.embeds.length > 10)) return err(400, 50035, 'Invalid Form Body');
  if (body.components != null && (!Array.isArray(body.components) || body.components.length > 5)) return err(400, 50035, 'Invalid Form Body');
  if (body.content !== undefined) message.content = body.content;
  if (body.embeds !== undefined) message.embeds = clone(body.embeds);
  if (body.components !== undefined) message.components = clone(body.components);
  if (body.flags !== undefined) message.flags = Number(body.flags) || 0;
  message.edited_timestamp = new Date().toISOString();
  return null;
}
async function selfTestV2() {
  const tests = [];
  const check = (name, fn) => { try { fn(); tests.push({name, ok:true}); } catch (e) { tests.push({name, ok:false, error:String(e && e.message || e)}); } };
  const call = (method,path,body={},world=seed(),extra={}) => route({method,path,body,world,authorization:'Bot sim_selftest',...extra});
  check('identity and fake-token guard',()=>{if(call('GET','/api/v10/users/@me').data.username!=='ThukuSim')throw Error('identity mismatch');if(route({method:'GET',path:'/api/v10/users/@me',world:seed(),authorization:'Bot real-token-example'}).status!==401)throw Error('real-looking token accepted');});
  check('stateful messages',()=>{const a=call('POST','/api/v10/channels/100000000000000020/messages',{content:'🌍 hello'});const b=call('GET','/api/v10/channels/100000000000000020/messages',{},a.world);if(a.status!==200||b.data.length!==1||b.data[0].content!=='🌍 hello')throw Error('message persistence failed');});
  check('command overwrite',()=>{const a=call('PUT','/api/v10/applications/100000000000000001/guilds/100000000000000010/commands',[{name:'ping',description:'Ping'}]);if(a.status!==200||a.data.length!==1)throw Error('command registration failed');});
  check('rate limit fixture',()=>{if(call('GET','/api/v10/users/@me',{},seed(),{fault:'429'}).status!==429)throw Error('rate limit missing');});
  check('interaction reply and follow-up',()=>{const a=call('POST','/api/v10/interactions/100000000000000120/sim_interaction_token/callback',{type:4,data:{content:'Initial'}});const b=call('POST','/api/v10/webhooks/100000000000000001/sim_interaction_token',{content:'Follow-up'},a.world);if(a.status!==204||b.status!==200||b.world.messages.length!==2)throw Error('interaction flow failed');});
  check('deferred original response edit',()=>{const a=call('POST','/api/v10/interactions/100000000000000120/sim_interaction_token/callback',{type:5,data:{flags:64}});const b=call('PATCH','/api/v10/webhooks/100000000000000001/sim_interaction_token/messages/@original',{content:'Done ✅'},a.world);if(a.status!==204||b.status!==200||b.data.content!=='Done ✅')throw Error('deferred edit failed');});
  check('duplicate acknowledgement rejected',()=>{const path='/api/v10/interactions/100000000000000120/sim_interaction_token/callback';const a=call('POST',path,{type:4,data:{content:'once'}});const b=call('POST',path,{type:4,data:{content:'twice'}},a.world);if(b.status!==400||b.data.code!==40060)throw Error('duplicate acknowledgement accepted');});
  check('unknown route and invalid message rejected',()=>{if(call('POST','/api/v10/unknown').status!==404)throw Error('unknown route accepted');if(call('POST','/api/v10/channels/100000000000000020/messages',{content:'x'.repeat(2001)}).status!==400)throw Error('long message accepted');});
  check('official Discord cannot be selected as upstream',()=>{let rejected=false;try{parseDiscordTestServerOrigin('https://discord.com');}catch(_){rejected=true;}if(!rejected)throw Error('official Discord host was allowed');});
  check('upstream origin rejects URL paths and queries',()=>{for(const u of ['https://mock.example.test/path','https://mock.example.test/?x=1']){let rejected=false;try{parseDiscordTestServerOrigin(u);}catch(_){rejected=true;}if(!rejected)throw Error('bad origin accepted: '+u);}});
  check('proxy access key comparison rejects mismatches',()=>{const key='a'.repeat(32);if(!timingSafeSecretMatch(key,key))throw Error('correct key rejected');if(timingSafeSecretMatch(key,'b'.repeat(32)))throw Error('incorrect key accepted');});
  const proxyCheck = await proxyDiscordTestServer({method:'GET',path:'/api/v10/users/@me'});
  tests.push({name:'external upstream rejects requests without the browser proxy key',ok:[403,503].includes(proxyCheck.status),...([403,503].includes(proxyCheck.status)?{}:{error:'unexpected upstream response status '+proxyCheck.status})});
  return {passed:tests.filter(t=>t.ok).length,failed:tests.filter(t=>!t.ok).length,tests};
}

function route(input){const w=worldOf(input.world),method=String(input.method||'GET').toUpperCase(),path=String(input.path||'');
 if(!['GET','POST','PUT','PATCH','DELETE'].includes(method))return {world:w,...err(405,0,'Method Not Allowed')};
 if(!path.startsWith('/')||path.startsWith('//')||path.includes('://')||path.includes('..')||path.length>2048)return {world:w,...err(400,0,'Invalid simulator route')};
 if(input.fault==='429')return {world:w,status:429,data:{message:'You are being rate limited.',retry_after:1,global:false},headers:{'retry-after':'1','x-ratelimit-remaining':'0'}};
 if(input.fault==='500')return {world:w,...err(500,0,'Simulated internal server error')};
 const token=String(input.authorization||'').replace(/^(Bot|Bearer)\s+/i,'');
 if(!/^(sim_|test_)[A-Za-z0-9._-]{1,180}$/.test(token))return {world:w,...err(401,0,'Unauthorized. Use a simulator-only token beginning with sim_ or test_.')};
 const b=input.body&&typeof input.body==='object'?input.body:{}, m=path.match(/^\/api\/v10\/channels\/([^/]+)\/messages(?:\/([^/]+))?(?:\/reactions\/([^/]+)\/@me)?$/);
 w.requestCount++;
  const callback = path.match(/^\/api\/v10\/interactions\/([^/]+)\/([^/]+)\/callback$/);
  if(callback && method==='POST'){
    const interaction=w.interactions.find(x=>x.id===callback[1]&&x.token===decodeURIComponent(callback[2]));
    if(!interaction)return {world:w,...err(404,10062,'Unknown Interaction')};
    if(interaction.acknowledged)return {world:w,...err(400,40060,'Interaction has already been acknowledged')};
    const type=Number(b.type); if(![1,4,5,6,7,8,9].includes(type))return {world:w,...err(400,50035,'Unsupported interaction callback type')};
    if(type===8&&(!Array.isArray(b.data?.choices)||b.data.choices.length>25))return {world:w,...err(400,50035,'Autocomplete response must contain at most 25 choices')};
    interaction.callback_type=type; interaction.response_data=b.data?clone(b.data):null;
    if(type===4||type===7){const existing=interaction.original_message_id&&w.messages.find(x=>x.id===interaction.original_message_id); if(type===7&&existing){const bad=interactionEditMessage(existing,b.data||{});if(bad)return {world:w,...bad};}else{const made=interactionMakeMessage(w,interaction.channel_id,b.data||{});if(made.error)return {world:w,...made.error};interaction.original_message_id=made.message.id;} interaction.acknowledged=true; return {world:w,status:204,data:null};}
    interaction.acknowledged=true; if(type===5||type===6)interaction.deferred=true; return {world:w,status:204,data:null};
  }
  const originalWebhook=path.match(/^\/api\/v10\/webhooks\/([^/]+)\/([^/]+)\/messages\/@original$/);
  if(originalWebhook&&['GET','PATCH','DELETE'].includes(method)){
    const interaction=w.interactions.find(x=>x.application_id===originalWebhook[1]&&x.token===decodeURIComponent(originalWebhook[2]));
    if(!interaction||!interaction.acknowledged)return {world:w,...err(404,10015,'Unknown Webhook')};
    const ix=w.messages.findIndex(x=>x.id===interaction.original_message_id);
    if(method==='GET')return ix<0?{world:w,...err(404,10008,'Unknown Message')}:{world:w,status:200,data:clone(w.messages[ix])};
    if(method==='DELETE'){if(ix>=0)w.messages.splice(ix,1);interaction.original_message_id=null;return {world:w,status:204,data:null};}
    if(ix<0){if(!interaction.deferred)return {world:w,...err(404,10008,'Unknown Message')};const made=interactionMakeMessage(w,interaction.channel_id,b);if(made.error)return {world:w,...made.error};interaction.original_message_id=made.message.id;interaction.deferred=false;return {world:w,status:200,data:clone(made.message)};}
    const bad=interactionEditMessage(w.messages[ix],b);if(bad)return {world:w,...bad};return {world:w,status:200,data:clone(w.messages[ix])};
  }
  const webhook=path.match(/^\/api\/v10\/webhooks\/([^/]+)\/([^/]+)$/);
  if(webhook&&method==='POST'){
    const interaction=w.interactions.find(x=>x.application_id===webhook[1]&&x.token===decodeURIComponent(webhook[2]));
    if(!interaction||!interaction.acknowledged)return {world:w,...err(404,10015,'Unknown Webhook')};
    const made=interactionMakeMessage(w,interaction.channel_id,b);if(made.error)return {world:w,...made.error};return {world:w,status:200,data:clone(made.message)};
  }
 if(method==='GET'&&path==='/api/v10/users/@me')return {world:w,status:200,data:clone(w.bot)};
 if(method==='GET'&&path==='/api/v10/gateway/bot')return {world:w,status:200,data:{url:'ws://simulator.invalid/gateway',shards:1,session_start_limit:{total:1000,remaining:999,reset_after:86400000,max_concurrency:1}},warning:'Gateway WebSocket is not implemented by this Vercel adapter.'};
 if(method==='GET'&&path==='/api/v10/users/@me/guilds')return {world:w,status:200,data:w.guilds.map(g=>({id:g.id,name:g.name,owner:g.owner_id===w.user.id,permissions:'104324673',features:[]}))};
 let x;
 if((x=path.match(/^\/api\/v10\/guilds\/([^/]+)(\/channels)?$/))&&method==='GET'){const g=w.guilds.find(g=>g.id===x[1]);return g?{world:w,status:200,data:x[2]?clone(g.channels||[]):(({channels,...rest})=>rest)(clone(g))}:{world:w,...err(404,10004,'Unknown Guild')};}
 if((x=path.match(/^\/api\/v10\/channels\/([^/]+)$/))&&method==='GET'){const c=channel(w,x[1]);return c?{world:w,status:200,data:clone(c.c)}:{world:w,...err(404,10003,'Unknown Channel')};}
 if(m&&method==='POST'&&!m[2]&&!m[3]){if(!channel(w,m[1]))return {world:w,...err(404,10003,'Unknown Channel')};if(typeof b.content==='string'&&b.content.length>2000)return {world:w,...err(400,50035,'Invalid Form Body')};if(b.embeds!=null&&(!Array.isArray(b.embeds)||b.embeds.length>10))return {world:w,...err(400,50035,'Invalid Form Body')};if(b.components!=null&&(!Array.isArray(b.components)||b.components.length>5))return {world:w,...err(400,50035,'Invalid Form Body')};for(const e of b.embeds||[])if((e.title||'').length>256||(e.description||'').length>4096||(e.fields||[]).length>25)return {world:w,...err(400,50035,'Invalid Form Body')};const msg={id:id(w),channel_id:m[1],author:clone(w.bot),content:b.content||'',timestamp:new Date().toISOString(),edited_timestamp:null,tts:!!b.tts,mention_everyone:false,mentions:[],attachments:[],embeds:clone(b.embeds||[]),pinned:false,type:0,flags:Number(b.flags)||0,components:clone(b.components||[])};w.messages.push(msg);w.messages=w.messages.slice(-MAX_MESSAGES);return {world:w,status:200,data:clone(msg)};}
 if(m&&method==='GET'&&!m[2]){if(!channel(w,m[1]))return {world:w,...err(404,10003,'Unknown Channel')};return {world:w,status:200,data:w.messages.filter(a=>a.channel_id===m[1]).slice(-100).reverse().map(clone)};}
 if(m&&m[2]&&m[3]&&method==='PUT'){const msg=w.messages.find(a=>a.channel_id===m[1]&&a.id===m[2]);if(!msg)return {world:w,...err(404,10008,'Unknown Message')};const emoji=decodeURIComponent(m[3]);if(!w.reactions.some(a=>a.message_id===msg.id&&a.emoji===emoji))w.reactions.push({message_id:msg.id,channel_id:m[1],emoji,user_id:w.bot.id});return {world:w,status:204,data:null};}
 if(m&&m[2]&&!m[3]&&(method==='PATCH'||method==='DELETE')){const i=w.messages.findIndex(a=>a.channel_id===m[1]&&a.id===m[2]);if(i<0)return {world:w,...err(404,10008,'Unknown Message')};if(method==='DELETE'){w.messages.splice(i,1);return {world:w,status:204,data:null};}if(b.content!==undefined&&(typeof b.content!=='string'||b.content.length>2000))return {world:w,...err(400,50035,'Invalid Form Body')};if(b.content!==undefined)w.messages[i].content=b.content;if(Array.isArray(b.embeds))w.messages[i].embeds=clone(b.embeds.slice(0,10));w.messages[i].edited_timestamp=new Date().toISOString();return {world:w,status:200,data:clone(w.messages[i])};}
 if((x=path.match(/^\/api\/v10\/applications\/([^/]+)\/guilds\/([^/]+)\/commands$/))&&(method==='GET'||method==='PUT')){if(!w.guilds.some(g=>g.id===x[2]))return {world:w,...err(404,10004,'Unknown Guild')};if(method==='GET')return {world:w,status:200,data:clone(w.commands)};if(!Array.isArray(b)||b.length>100)return {world:w,...err(400,50035,'Commands must be an array of at most 100 items')};const names=new Set();for(const c of b){if(!c||typeof c.name!=='string'||!/^[-_\w]{1,32}$/.test(c.name)||typeof c.description!=='string'||c.description.length>100||names.has(c.name))return {world:w,...err(400,50035,'Invalid or duplicate application command')};names.add(c.name);}w.commands=b.map(c=>({...clone(c),id:c.id||id(w),application_id:x[1],guild_id:x[2],version:id(w)}));return {world:w,status:200,data:clone(w.commands)};}
 return {world:w,...err(404,0,'Route is not implemented in this emulator adapter',{route:method+' '+path})};
}

const OFFICIAL_DISCORD_DOMAINS = ['discord.com', 'discordapp.com', 'discord.gg', 'discord.gift', 'discord.gifts', 'discord.media', 'discordcdn.com', 'discordapp.net'];
function isOfficialDiscordHost(hostname) {
  const host = String(hostname || '').toLowerCase().replace(/\.$/, '');
  return OFFICIAL_DISCORD_DOMAINS.some(domain => host === domain || host.endsWith('.' + domain));
}
function parseDiscordTestServerOrigin(raw) {
  if (!raw) throw new Error('DISCORD_TEST_SERVER_URL is not configured.');
  const url = new URL(raw);
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(host);
  if (isOfficialDiscordHost(host)) throw new Error('The upstream cannot point to official Discord domains.');
  if ((!local && url.protocol !== 'https:') || (local && !['http:', 'https:'].includes(url.protocol))) throw new Error('DISCORD_TEST_SERVER_URL must use HTTPS (HTTP is allowed for local development only).');
  if (url.username || url.password || url.search || url.hash || url.pathname !== '/') throw new Error('DISCORD_TEST_SERVER_URL must be a bare origin without credentials, path, query, or fragment.');
  if (process.env.NODE_ENV === 'production' && local) throw new Error('Local upstream hosts are not allowed in production.');
  if (process.env.NODE_ENV === 'production' && /^(10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|0\.)/.test(host)) throw new Error('Private or reserved upstream IP addresses are not allowed in production.');
  return url;
}
function timingSafeSecretMatch(expected, actual) {
  if (typeof expected !== 'string' || typeof actual !== 'string' || !expected.length || expected.length !== actual.length) return false;
  try { return crypto.timingSafeEqual(Buffer.from(expected, 'utf8'), Buffer.from(actual, 'utf8')); } catch (_) { return false; }
}
async function proxyDiscordTestServer(input) {
  const expectedKey = String(process.env.DISCORD_TEST_SERVER_PROXY_KEY || '');
  const suppliedKey = String(input.proxyKey || '');
  if (expectedKey.length < 24) return { ok:false, status:503, data:{message:'Discord test-server upstream is not enabled.',detail:'Configure DISCORD_TEST_SERVER_URL, DISCORD_TEST_SERVER_TOKEN, and a 24+ character DISCORD_TEST_SERVER_PROXY_KEY in server-side environment variables.'}, mode:'discord-test-server-unconfigured', compatibility:{gateway:'connect directly to separately hosted server',realDiscord:false} };
  if (!timingSafeSecretMatch(expectedKey, suppliedKey)) return { ok:false, status:403, data:{message:'Proxy access key rejected.'}, mode:'discord-test-server-forbidden', compatibility:{gateway:'not-proxied',realDiscord:false} };
  let base;
  try { base = parseDiscordTestServerOrigin(process.env.DISCORD_TEST_SERVER_URL); }
  catch(e) { return { ok:false,status:503,data:{message:'Invalid Discord test-server configuration.',detail:String(e&&e.message||e).slice(0,180)},mode:'discord-test-server-config-error',compatibility:{gateway:'not-proxied',realDiscord:false} }; }
  const token = String(process.env.DISCORD_TEST_SERVER_TOKEN || '');
  if (!token || token.length > 512 || /[\r\n]/.test(token)) return { ok:false,status:503,data:{message:'DISCORD_TEST_SERVER_TOKEN is missing or invalid. Use only a fake test-server token, never a real Discord token.'},mode:'discord-test-server-config-error',compatibility:{gateway:'not-proxied',realDiscord:false} };
  const method=String(input.method||'GET').toUpperCase(), path=String(input.path||'');
  if (!METHODS.has(method) || !path.startsWith('/api/v10/') || path.startsWith('//') || path.includes('://') || path.includes('\\') || path.includes('#') || path.length>2048) return { ok:false,status:400,data:{message:'Only safe /api/v10/* routes can be proxied.'},mode:'discord-test-server-proxy',compatibility:{gateway:'not-proxied',realDiscord:false} };
  let target;
  try { target=new URL(path,base.origin); if(target.origin!==base.origin || !target.pathname.startsWith('/api/v10/') || isOfficialDiscordHost(target.hostname)) throw new Error('Target is outside the allowed test-server origin and API prefix.'); }
  catch(e) { return {ok:false,status:400,data:{message:'Invalid upstream REST route.',detail:String(e&&e.message||e).slice(0,160)},mode:'discord-test-server-proxy',compatibility:{gateway:'not-proxied',realDiscord:false}}; }
  try {
    const headers={Accept:'application/json',Authorization:'Bot '+token}; let body;
    if(['POST','PUT','PATCH'].includes(method)){headers['Content-Type']='application/json';body=JSON.stringify(input.body??{});}
    const response=await fetch(target,{method,headers,body,redirect:'manual',signal:AbortSignal.timeout(5000)});
    const raw=await response.text();
    if(Buffer.byteLength(raw)>MAX_BYTES)return {ok:false,status:502,data:{message:'Fake server response exceeded 256 KB.'},mode:'discord-test-server-proxy',compatibility:{gateway:'not-proxied',realDiscord:false}};
    let data=null;if(raw){try{data=JSON.parse(raw);}catch(_){data={raw:raw.slice(0,4000)};}}
    const headersOut={};for(const key of ['x-ratelimit-limit','x-ratelimit-remaining','x-ratelimit-reset','retry-after']){const v=response.headers.get(key);if(v)headersOut[key]=v;}
    return {ok:response.ok,status:response.status,data,headers:headersOut,mode:'discord-test-server-upstream',warning:'Only REST HTTP is proxied. Connect directly to the external fake server for Gateway WebSocket testing.',compatibility:{restApi:'upstream-discord-test-server',gateway:'direct connection required',realDiscord:false}};
  } catch(e) { return {ok:false,status:502,data:{message:'Fake test-server request failed or timed out.',detail:String(e&&e.message||e).slice(0,180)},mode:'discord-test-server-proxy',compatibility:{gateway:'not-proxied',realDiscord:false}}; }
}

module.exports=async function(req,res){res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');if(req.method==='GET'&&String(req.query?.selftest||'')==='1'){const tests=[];const check=(name,fn)=>{try{fn();tests.push({name,ok:true});}catch(e){tests.push({name,ok:false,error:String(e.message||e)});}};check('identity route',()=>{const r=route({method:'GET',path:'/api/v10/users/@me',authorization:'Bot sim_selftest',world:seed()});if(r.status!==200||r.data.username!=='ThukuSim')throw Error('identity mismatch');});check('stateful message create/read',()=>{const a=route({method:'POST',path:'/api/v10/channels/100000000000000020/messages',authorization:'Bot sim_selftest',body:{content:'self test'},world:seed()});const b=route({method:'GET',path:'/api/v10/channels/100000000000000020/messages',authorization:'Bot sim_selftest',world:a.world});if(a.status!==200||b.data.length!==1||b.data[0].content!=='self test')throw Error('message persistence failed');});check('command overwrite',()=>{const a=route({method:'PUT',path:'/api/v10/applications/100000000000000001/guilds/100000000000000010/commands',authorization:'Bot sim_selftest',body:[{name:'ping',description:'Ping'}],world:seed()});if(a.status!==200||a.data.length!==1)throw Error('command registration failed');});check('rejects real-looking token',()=>{const a=route({method:'GET',path:'/api/v10/users/@me',authorization:'Bot real-token-example',world:seed()});if(a.status!==401)throw Error('unsafe token accepted');});check('rate-limit fault injection',()=>{const a=route({method:'GET',path:'/api/v10/users/@me',authorization:'Bot sim_selftest',world:seed(),fault:'429'});if(a.status!==429)throw Error('429 fault failed');});const failed=tests.filter(t=>!t.ok).length;return res.status(200).json({ok:failed===0,mode:'simulated-open-source-compatible-adapter',selfTest:{passed:tests.length-failed,failed,tests},compatibility:{restApi:'partial-v10',gateway:'not-implemented',realDiscord:false}});}if(req.method==='GET'&&String(req.query?.selftest||'')==='2'){const t=await selfTestV2();return res.status(200).json({ok:t.failed===0,mode:'simulated-open-source-compatible-adapter',selfTest:t,discordTestServerConfigured:!!process.env.DISCORD_TEST_SERVER_URL&&!!process.env.DISCORD_TEST_SERVER_TOKEN&&String(process.env.DISCORD_TEST_SERVER_PROXY_KEY||'').length>=24,compatibility:{restApi:'partial-v10',interactions:'partial-lifecycle',gateway:'not-implemented',realDiscord:false}});}if(req.method!=='POST')return res.status(405).json({ok:false,error:'Use POST with a simulator request envelope.'});try{const raw=typeof req.body==='string'?req.body:JSON.stringify(req.body||{});if(Buffer.byteLength(raw)>MAX_BYTES)return res.status(413).json({ok:false,error:'Request exceeds 256 KB.'});const input=typeof req.body==='string'?JSON.parse(req.body):(req.body||{});if(!input||typeof input!=='object'||Array.isArray(input))return res.status(400).json({ok:false,error:'Body must be a JSON object.'});if(input.mode==='discord-test-server'){const p=await proxyDiscordTestServer(input);return res.status(200).json(p);}if(input.mode&&input.mode!=='local')return res.status(400).json({ok:false,error:'Unknown mode.'});const r=route(input);return res.status(200).json({ok:r.status>=200&&r.status<300,status:r.status,data:r.data,world:r.world,headers:r.headers||{'x-ratelimit-limit':'5','x-ratelimit-remaining':String(Math.max(0,5-(r.world.requestCount%5)))},warning:r.warning||null,mode:'local-simulator',compatibility:{restApi:'partial-v10',interactions:'partial-lifecycle',gateway:'not-implemented',realDiscord:false}});}catch(e){return res.status(400).json({ok:false,error:'Invalid simulator request: '+String(e&&e.message||e).slice(0,160)});}};
module.exports.makeDefaultWorld=seed;
module.exports.routeRequest=route;
module.exports.parseDiscordTestServerOrigin=parseDiscordTestServerOrigin;
module.exports.proxyDiscordTestServer=proxyDiscordTestServer;
