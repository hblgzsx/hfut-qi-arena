import {configureRules} from '../src/engine.ts';
import type {Player} from '../src/engine.ts';
import {validateRules} from '../src/tournament-rules.ts';
import {replaceRegistration} from '../src/schedule-actions.ts';
import Fastify from 'fastify';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import {SignJWT,jwtVerify} from 'jose';
import {hash as passwordHash,compare} from 'bcryptjs';
import {randomUUID,randomBytes} from 'node:crypto';
import {z} from 'zod';
import {Store} from './store.ts';
import {AudioQueue} from './audio.ts';
import {emergencyPackage} from '../src/emergency-v2.ts';
import type {Queryable,Database} from './database.ts';
import {allocate,manualAssign,submitScore,publicSnapshot,assertReadyToStart,defaultRuntime} from '../src/runtime-v2.ts';
import type {Actor,RuntimeSettings} from '../src/runtime-v2.ts';
import {buildBracket,validateState} from '../src/engine.ts';
import {validateTableBindings,occupied,tableKey,prepareDraw} from '../src/scheduling.ts';
import {validateRestMinutes,defaultEvent} from '../src/event-settings.ts';
const admin=(a:Actor)=>{if(a.role==='referee')throw new Error('仅管理员可操作');};
const eid=z.string().regex(/^[a-z0-9-]{1,64}$/),uuid=z.string().uuid(),sp=z.enum(['gomoku','junqi']);
const settingsSchema=z.object({heldTables:z.array(z.string()).max(60),heldMatches:z.array(z.string()).max(512),resultsEnabled:z.boolean(),callsEnabled:z.boolean(),callGapSeconds:z.number().int().min(5).max(300),resultGapSeconds:z.number().int().min(0).max(300),repeatCalls:z.number().int().min(1).max(3)}).strict();
export async function buildServer(db:Database,secret:string,opts:{origin?:string;logger?:boolean;logFile?:string;localSetup?:boolean;hostInfo?:()=>Promise<unknown>;instanceId?:string}={}){
 if(secret.length<32)throw new Error('JWT_SECRET 至少32字符');const key=new TextEncoder().encode(secret),app=Fastify({forceCloseConnections:true,logger:opts.logger?{...(opts.logFile?{file:opts.logFile}:{}),redact:['req.headers.authorization','req.headers.cookie','req.headers.x-event-grant','password','command.password']}:false,bodyLimit:12*1024*1024,requestTimeout:15000});
 await app.register(cors,{origin:opts.origin??false});await app.register(rateLimit,{max:6000,timeWindow:'1 minute'});
 async function checkJudges(bindings:Record<string,string[]>,q:Queryable=db){for(const [judge,keys] of Object.entries(bindings)){if(!keys.length)continue;if(!(await q.query("select id from ops_accounts where id=$1 and role='referee' and disabled=false for share",[judge])).rows[0])throw new Error('请先建立裁判账号并核对绑定');}}
 const listeners=new Map<string,Set<(version:number)=>void>>(),store=new Store(db,(id,v)=>{for(const fn of listeners.get(id)??[])fn(v);}),audio=new AudioQueue(store);
 app.decorateRequest('actor',null);app.addHook('preHandler',async(req,reply)=>{
  if(opts.localSetup&&req.url.split('?')[0]==='/api/setup')return;
  if(!req.url.startsWith('/api/')||req.url.startsWith('/api/public/')||req.url.split('?')[0]==='/api/login'||req.url==='/api/health')return;
  let payload:any;
  try{const token=(req.headers.authorization??'').replace(/^Bearer /,'');payload=(await jwtVerify(token,key,{issuer:'qi-arena-v2',audience:'operations'})).payload;}catch{return reply.code(401).send({error:'登录已过期，请重新登录'});}
  let row:any;try{row=(await db.query('select id,name,role,version from ops_accounts where id=$1 and disabled=false',[payload.sub])).rows[0];}catch{return reply.code(503).send({error:'数据库暂时无法连接，登录状态保留，请稍后重试或进入离线接管'});}
  if(!row||row.version!==payload.version)return reply.code(401).send({error:'账号已停用或登录已过期，请重新登录'});
  (req as any).actor={id:row.id,name:row.name,role:row.role};
 });
 app.setErrorHandler((error,req,reply)=>{req.log.error({err:error},'request failed');const status=error instanceof z.ZodError?400:(error as any).code==='23505'?409:(error as any).code==='55P03'?503:((error as any).statusCode===429?429:400);reply.code(status).send({error:error instanceof z.ZodError?'参数格式不正确':(error as Error).message});});
 const actor=(r:any):Actor=>r.actor;const param=(r:any)=>eid.parse(r.params.id);
 const grant=async(r:any,adminOnly=false)=>{const a=actor(r);if(adminOnly)admin(a);else if(a.role==='referee'){const auth=(r.headers['x-event-grant']??'') as string;const {payload}=await jwtVerify(auth,key,{issuer:'qi-arena-v2',audience:'event:'+param(r)});if(payload.sub!==a.id)throw new Error('请验证当前赛事密码');const row=(await db.query('select base from ops_events where id=$1',[param(r)])).rows[0];if(!row?.base.schedule?.bindings?.[a.id]?.length)throw new Error('你未被分配到此赛事的棋盘');}return a;};
 app.get('/api/health',async()=>{await db.query('select 1');return {ok:true,...(opts.instanceId?{instance:opts.instanceId}:{})};});
 app.post('/api/login',{config:{rateLimit:{max:15,timeWindow:'1 minute',hook:'preHandler',keyGenerator:r=>r.ip+':'+String((r.body as any)?.email??'').trim().toLowerCase()}}},async(req,reply)=>{const {email,password}=z.object({email:z.string().email(),password:z.string().min(8).max(200)}).parse(req.body);const a=(await db.query('select * from ops_accounts where lower(email)=lower($1) and disabled=false',[email.trim()])).rows[0];const valid=await compare(password,a?.password_hash??'$2b$10$7EqJtq98hPqEX7fNZaFWoO5aCY4cH5ccyE5fLClmUq/bxbzTGMhe.');if(!a||!valid)return reply.code(401).send({error:'邮箱或密码不匹配'});const token=await new SignJWT({role:a.role,version:a.version}).setProtectedHeader({alg:'HS256'}).setSubject(a.id).setIssuer('qi-arena-v2').setAudience('operations').setIssuedAt().setExpirationTime('12h').sign(key);return {token,actor:{id:a.id,name:a.name,role:a.role}};});

 if(opts.localSetup){
  const local=(r:any)=>{const ip=r.raw.socket.remoteAddress??'',host=String(r.headers.host??'').split(':')[0],origin=r.headers.origin;if(!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(ip)||!['127.0.0.1','localhost','['].includes(host))return false;try{return !origin||['127.0.0.1','localhost','[::1]'].includes(new URL(origin).hostname);}catch{return false;}};
  app.get('/api/setup',async r=>({required:local(r)&&(await db.query('select count(*)::int as n from ops_accounts')).rows[0].n===0}));
  app.post('/api/setup',async(r,reply)=>{if(!local(r))return reply.code(403).send({error:'首次设置仅允许在主机本机地址完成'});const b=z.object({email:z.string().email(),name:z.string().trim().min(1).max(40),password:z.string().min(12).max(100),confirm:z.string()}).parse(r.body);if(b.password!==b.confirm||Buffer.byteLength(b.password,'utf8')>72)throw new Error('两次密码必须一致，密码须12位以上且不超过72字节');const hash=await passwordHash(b.password,12);await db.transaction(async q=>{await q.query('lock table ops_accounts in exclusive mode');if((await q.query('select count(*)::int as n from ops_accounts')).rows[0].n)throw new Error('系统已完成初始化，请直接登录');await q.query("insert into ops_accounts(id,email,name,role,password_hash) values($1,$2,$3,'superadmin',$4)",[randomUUID(),b.email.toLowerCase(),b.name,hash]);});return {ok:true};});
 }
 if(opts.hostInfo)app.get('/api/host-info',async r=>{admin(actor(r));return opts.hostInfo!();});
 app.get('/api/me',async r=>({actor:actor(r)}));
 app.get('/api/accounts',async r=>{admin(actor(r));return (await db.query('select id,email,name,role,disabled from ops_accounts order by name')).rows;});
 app.post('/api/accounts',async r=>{admin(actor(r));const b=z.object({id:z.string().max(100).optional(),email:z.string().email(),name:z.string().min(1).max(40),role:z.enum(['superadmin','admin','referee']),password:z.string().min(12).max(100)}).parse(r.body);if(b.role!=='referee'&&actor(r).role!=='superadmin')throw new Error('仅超级管理员可创建管理员');const id=b.id??randomUUID();await db.query('insert into ops_accounts(id,email,name,role,password_hash) values($1,$2,$3,$4,$5)',[id,b.email.toLowerCase(),b.name,b.role,await passwordHash(b.password,12)]);return {id};});
 const deleteAccount=async (r:any)=>{if(actor(r).role!=='superadmin')throw new Error('仅超级管理员可删除');const id=(r.params as any).account;if(id===actor(r).id)throw new Error('不能删除自己');await db.transaction(async q=>{const account=(await q.query('select id,role from ops_accounts where id=$1 for update',[id])).rows[0];if(!account||account.role!=='referee')throw new Error('仅允许删除裁判账号');const events=(await q.query('select id,base from ops_events')).rows;if(events.some(e=>e.base.schedule?.bindings?.[id]?.length))throw new Error('该裁判仍绑定比赛，请先解除全部绑定');await q.query("update ops_accounts set disabled=true,version=version+1 where id=$1",[id]);});return {ok:true};};app.delete('/api/accounts/:account',deleteAccount);app.post('/api/accounts/:account/delete',deleteAccount);
 app.post('/api/accounts/:account/reset',async r=>{admin(actor(r));const id=(r.params as any).account;const row=(await db.query("select id,email,name from ops_accounts where id=$1 and role='referee' and disabled=false",[id])).rows[0];if(!row)throw new Error('只能重置有效裁判账号');const password=randomBytes(18).toString('base64url');await db.query('update ops_accounts set password_hash=$2,version=version+1 where id=$1',[id,await passwordHash(password,12)]);return {...row,password};});
 app.get('/api/events',async r=> (await db.query("select id,base->'event' as event,version,updated_at from ops_events where ($1=false or jsonb_array_length(coalesce(base#>'{schedule,bindings}'->$2,'[]'::jsonb))>0) order by updated_at desc",[actor(r).role==='referee',actor(r).id])).rows);
 app.post('/api/events',async r=>{admin(actor(r));const b=z.object({id:eid,state:z.unknown(),password:z.string().min(8).max(100)}).parse(r.body);const s=validateState(b.state);if(!s.schedule)throw new Error('请配置棋盘和裁判');validateTableBindings(s.schedule);for(const judge of Object.keys(s.schedule.bindings)){if(!s.schedule.bindings[judge].length)continue;const a=(await db.query("select id from ops_accounts where id=$1 and role='referee' and disabled=false",[judge])).rows[0];if(!a)throw new Error('请先建立全部裁判账号并核对绑定');}s.schedule.running=false;await store.create(b.id,s,await passwordHash(b.password,12));return {id:b.id};});
 app.post('/api/events/:id/unlock',async r=>{const b=z.object({password:z.string().max(100)}).parse(r.body),row=(await db.query('select password_hash from ops_events where id=$1',[param(r)])).rows[0];if(!row||!await compare(b.password,row.password_hash))throw new Error('赛事密码不正确');return {grant:await new SignJWT({}).setProtectedHeader({alg:'HS256'}).setSubject(actor(r).id).setIssuer('qi-arena-v2').setAudience('event:'+param(r)).setIssuedAt().setExpirationTime('12h').sign(key)};});
 app.get('/api/events/:id',async r=>{const a=await grant(r),s=await store.load(param(r));if(a.role==='referee'){s.state.audit=[];s.state.prizes={gomoku:s.state.prizes.gomoku.map(p=>({...p,name:'',description:'',image:''})),junqi:s.state.prizes.junqi.map(p=>({...p,name:'',description:'',image:''}))};}return s;});
 app.get('/api/public/:id',async r=>{const s=await store.load(param(r));return {state:publicSnapshot(s.state),version:s.version};});
 app.post('/api/events/:id/commands',async r=>{
  const a=await grant(r),id=param(r),body=z.object({requestId:uuid,command:z.record(z.string(),z.unknown())}).parse(r.body),c=body.command;
  if(c.type!=='score'&&c.type!=='begin')admin(a);
  if(a.role!=='referee'){const password=String(c.password??'');const event=(await db.query('select password_hash from ops_events where id=$1',[id])).rows[0];if(!event||!await compare(password,event.password_hash))throw new Error('请输入当前赛事密码');}
  const out=await store.mutate(id,a,body.requestId,c,async (s,q)=>{
   let state=s.state,settings=s.settings;const sch=state.schedule;if(!sch)throw new Error('未设置调度');
   if(c.type==='score')state=submitScore(state,a,{sport:sp.parse(c.sport),match:z.string().parse(c.match),signature:z.string().parse(c.signature),result:c.result as any});
   else if(c.type==='assign')state=manualAssign(state,settings,sp.parse(c.sport),z.string().parse(c.match),z.number().int().parse(c.table));
   else if(c.type==='begin'){const assignment=sch.assignments.find(x=>x.id===c.assignment);if(!assignment||assignment.status!=='called')throw new Error('对局不是等待到桌状态');if(a.role==='referee'&&!sch.bindings[a.id]?.includes(tableKey(assignment.sport,assignment.table)))throw new Error('不能操作其他裁判棋盘');assignment.status='playing';}
   else if(c.type==='start'){assertReadyToStart(state);sch.running=true;}
   else if(c.type==='pause')sch.running=false;
   else if(c.type==='cancel'){const assignment=sch.assignments.find(x=>x.id===c.assignment);if(!assignment||assignment.status!=='called'||state.tournaments[assignment.sport].results[assignment.match])throw new Error('仅能取消未开赛且无比分的叫号');assignment.status='cancelled';settings.heldMatches=[...new Set([...settings.heldMatches,assignment.sport+':'+assignment.match])];}
   else if(c.type==='settings'){const proposed=settingsSchema.parse(c.settings);settings={...proposed,autoResultAfter:!settings.resultsEnabled&&proposed.resultsEnabled?Date.now():settings.autoResultAfter};}
   else if(c.type==='rest'){state.event={...(state.event??defaultEvent()),restMinutes:validateRestMinutes(c.minutes)};}
   else if(c.type==='event'){state.event={...(state.event??defaultEvent()),...z.object({name:z.string(),startsAt:z.string(),endsAt:z.string(),venue:z.string(),autoBackup:z.object({enabled:z.boolean(),intervalMinutes:z.number().int().min(1).max(120)}).optional()}).parse(c.event)};}
   else if(c.type==='prizes'){state.prizes[sp.parse(c.sport)]=c.prizes as any;}
   else if(c.type==='roster'){
    if(Object.values(state.tournaments).some(t=>t.seeds.length))throw new Error('抽签已锁定，不能替换参赛名单');
    const players=z.object({gomoku:z.array(z.unknown()).max(256),junqi:z.array(z.unknown()).max(256)}).parse(c.players);
    state=replaceRegistration(state,{
     gomoku:{...state.tournaments.gomoku,players:players.gomoku as Player[]},
     junqi:{...state.tournaments.junqi,players:players.junqi as Player[]},
    });
   }
   else if(c.type==='rules'){
    const sport=sp.parse(c.sport);
    if(state.schedule?.assignments.some(x=>x.sport===sport&&occupied(x)))throw new Error('有棋盘正在使用，待比赛结束后调整赛制');
    state.tournaments[sport]=configureRules(state.tournaments[sport],validateRules(c.rules));
    if(state.schedule)state.schedule.queues[sport]=state.schedule.queues[sport].filter(id=>id!=='BRONZE'||state.tournaments[sport].rules?.bronzeCount===1);
   }
   else if(c.type==='mode'){
    if(c.sport!=='junqi')throw new Error('仅军棋支持切换玩法');
    if(state.tournaments.junqi.seeds.length)throw new Error('抽签后玩法已锁定');
    state.tournaments.junqi.mode=z.enum(['flip','layout']).parse(c.mode);
   }
   else if(c.type==='draw'){const sport=sp.parse(c.sport);state=prepareDraw(state,sport,[],z.array(z.string()).parse(c.priority??[]),randomUUID());}
   else if(c.type==='configure'){const counts=z.object({gomoku:z.number().int().min(1).max(30),junqi:z.number().int().min(1).max(30)}).parse(c.counts);if(sch.assignments.some(x=>occupied(x)&&x.table>counts[x.sport]))throw new Error('不能删除占用棋盘');sch.counts=counts;sch.bindings=Object.fromEntries(Object.entries(z.record(z.string(),z.array(z.string())).parse(c.bindings)).map(([id,keys])=>[id,keys.filter(key=>['gomoku','junqi'].some(sport=>key.startsWith(sport+':')&&Number(key.split(':')[1])<=(counts as any)[sport]))]));validateTableBindings(sch);await checkJudges(sch.bindings,q);}
   else throw new Error('不支持的操作');
   if(a.role!=='referee'){const reason=z.string().min(2).max(200).parse(c.reason);state.audit=[{id:randomUUID(),sport:c.sport==='junqi'?'junqi' as const:'gomoku' as const,time:new Date().toISOString(),message:a.name+' · '+c.type+' · '+reason},...state.audit].slice(0,200);}
   return {...s,state:allocate(state,settings),settings};
  });return out;
 });
 app.get('/api/events/:id/audio',async r=>{await grant(r,true);return (await db.query('select id,kind,body,status,error,owner,started_at,ended_at from ops_audio where event_id=$1 order by created_at desc limit 500',[param(r)])).rows;});
 app.post('/api/events/:id/audio/claim',async r=>{await grant(r,true);const b=z.object({owner:uuid,manualId:z.string().max(3000).optional()}).parse(r.body);return audio.claim(param(r),b.owner,b.manualId);});
 app.post('/api/events/:id/audio/action',async r=>{await grant(r,true);const b=z.object({owner:uuid,id:z.string().max(3000),token:uuid,action:z.enum(['heartbeat','complete','fail']),error:z.string().max(200).optional()}).parse(r.body);return audio.action(param(r),b.owner,b.id,b.token,b.action,b.error);});
 app.get('/api/events/:id/backup',async r=>{await grant(r,true);const id=param(r),s=await store.backup(id);return emergencyPackage({eventId:id,version:s.version,state:s.state,settings:s.settings,lastSyncedAt:new Date().toISOString(),offlineCommands:[]});});
 app.get('/api/events/:id/backups',async r=>{await grant(r,true);return (await db.query('select id,version,created_at,file_written_at from ops_backups where event_id=$1 order by created_at desc limit 200',[param(r)])).rows;});
 app.get('/api/events/:id/backups/:backup',async r=>{await grant(r,true);const row=(await db.query('select body,created_at from ops_backups where event_id=$1 and id=$2',[param(r),(r.params as any).backup])).rows[0];if(!row)throw new Error('备份不存在');return emergencyPackage({eventId:param(r),version:row.body.version,state:row.body.state,settings:row.body.settings,lastSyncedAt:new Date(row.created_at).toISOString(),offlineCommands:[]});});
 // SSE carries only committed revision numbers. No polling can mutate state.
 app.get('/api/events/:id/stream',async(r,reply)=>{await grant(r);const id=param(r);reply.hijack();reply.raw.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache','Connection':'keep-alive','X-Accel-Buffering':'no'});const fn=(v:number)=>reply.raw.write('data: '+v+'\n\n');const set=listeners.get(id)??new Set();listeners.set(id,set);set.add(fn);reply.raw.write(': connected\n\n');const beat=setInterval(()=>reply.raw.write(': heartbeat\n\n'),15000);r.raw.on('close',()=>{clearInterval(beat);set.delete(fn);});});
 return {app,store,audio};
}
