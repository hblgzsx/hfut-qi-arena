// Isolated rehearsal only, never production data.
import {hash} from 'bcryptjs';
import {resolve} from 'node:path';
import staticPlugin from '@fastify/static';
import {testDatabase} from './test-db.ts';
import {buildServer} from './app.ts';
import {fixture} from './fixture.ts';
const db=await testDatabase(),{app,store}=await buildServer(db,'isolated-demo-secret-'.repeat(3));
await db.query("insert into ops_accounts(id,email,name,role,password_hash) values('admin','admin@example.test','演练管理员','superadmin',$1)",[await hash('demo-password-2026',4)]);
const state=fixture();state.event!.name='虚拟演练赛事（非正式数据）';await store.create('rehearsal',state,await hash('demo-event-2026',4));
for(const [id] of Object.entries(state.schedule!.bindings))await db.query("insert into ops_accounts(id,email,name,role,password_hash) values($1,$2,$1,'referee',$3)",[id,id+'@example.test',await hash('demo-judge-2026',4)]);
await app.register(staticPlugin,{root:resolve('dist')});app.get('/',(_,r)=>r.sendFile('v2.html'));
await app.listen({host:'127.0.0.1',port:Number(process.env.DEMO_PORT??8081)});console.log('Isolated rehearsal: http://127.0.0.1:8081');
for(const signal of ['SIGTERM','SIGINT'] as const)process.once(signal,async()=>{await app.close();await db.close();});
