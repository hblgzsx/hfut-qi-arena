import {readFile,mkdir,writeFile,rename} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {gzipSync} from 'node:zlib';
import {emergencyPackage} from '../src/emergency-v2.ts';
import {postgres} from './database.ts';
import {buildServer} from './app.ts';
import {backupSettings} from '../src/event-settings.ts';
import staticPlugin from '@fastify/static';
export interface RuntimeOptions{connectionString:string;secret:string;host?:string;port?:number;root?:string;backupDir?:string;localSetup?:boolean;hostInfo?:()=>Promise<unknown>;instanceId?:string;logFile?:string}
export async function startRuntime(options:RuntimeOptions){
 const db=postgres(options.connectionString);let runtime:Awaited<ReturnType<typeof buildServer>>|undefined,tick:ReturnType<typeof setInterval>|undefined,backup:ReturnType<typeof setInterval>|undefined;
 let ticking=false,backing=false,closing:Promise<void>|undefined;
 try{
  await db.query(await readFile(new URL('./schema.sql',import.meta.url),'utf8'));
  runtime=await buildServer(db,options.secret,{logger:true,localSetup:options.localSetup,hostInfo:options.hostInfo,instanceId:options.instanceId,logFile:options.logFile,origin:process.env.CORS_ORIGIN});
  const {app,store}=runtime;
  await app.register(staticPlugin,{root:resolve(options.root??'dist')});app.get('/',(_,reply)=>reply.sendFile('v2.html'));
  async function saveFile(id:string){const snap=await store.backup(id),folder=resolve(options.backupDir??'var/backups',id);await mkdir(folder,{recursive:true});const name=join(folder,new Date().toISOString().replace(/[:.]/g,'-')+'.json.gz'),body=await emergencyPackage({eventId:id,version:snap.version,state:snap.state,settings:snap.settings,lastSyncedAt:new Date().toISOString(),offlineCommands:[]});await writeFile(name+'.tmp',gzipSync(JSON.stringify(body)));await rename(name+'.tmp',name);await db.query('update ops_backups set file_written_at=now() where event_id=$1 and version=$2',[id,snap.version]);}
  tick=setInterval(async()=>{if(ticking||closing)return;ticking=true;try{for(const r of (await db.query("select id from ops_events where base#>>'{schedule,running}'='true'")).rows)try{await store.tick(r.id);}catch(e){app.log.error(e,'scheduler failed');}}catch(e){app.log.error(e);}finally{ticking=false;}},1000);
  backup=setInterval(async()=>{if(backing||closing)return;backing=true;try{const events=(await db.query("select e.id,e.base,(select max(file_written_at) from ops_backups b where b.event_id=e.id) as last_at from ops_events e")).rows;for(const e of events){const settings=backupSettings(e.base.event);if(!settings.enabled||Date.now()-new Date(e.last_at??0).getTime()<settings.intervalMinutes*60000)continue;try{await saveFile(e.id);}catch(error){app.log.error(error,'backup failed');}}}catch(error){app.log.error(error);}finally{backing=false;}},30000);
  await app.listen({port:options.port??8080,host:options.host??'127.0.0.1'});
  const close=()=>closing??=(async()=>{clearInterval(tick);clearInterval(backup);await app.close();for(let i=0;(ticking||backing)&&i<300;i++)await new Promise(r=>setTimeout(r,50));if(options.localSetup){for(const row of (await db.query('select id from ops_events')).rows)try{await saveFile(row.id);}catch(error){app.log.error(error,'final backup failed');}}await db.close();})();
  return {...runtime,db,close};
 }catch(error){clearInterval(tick);clearInterval(backup);await runtime?.app.close().catch(()=>{});await db.close();throw error;}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const connectionString=process.env.DATABASE_URL,secret=process.env.JWT_SECRET;if(!connectionString||!secret||secret.length<32)throw new Error('必须设置 DATABASE_URL 和至少32字符的 JWT_SECRET');
 const runtime=await startRuntime({connectionString,secret,host:process.env.HOST,port:Number(process.env.PORT??8080),backupDir:process.env.BACKUP_DIR});
 for(const signal of ['SIGINT','SIGTERM'] as const)process.once(signal,()=>void runtime.close().then(()=>process.exit(0)));
}
