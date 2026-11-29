import {readFile,writeFile,appendFile,mkdir,open,unlink,rename,access} from 'node:fs/promises';
import {dirname,join,resolve,delimiter} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createServer as netServer} from 'node:net';
import {createServer} from 'node:http';
import {networkInterfaces} from 'node:os';
import {spawn,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {randomBytes,randomUUID,timingSafeEqual} from 'node:crypto';
import {Client} from 'pg';
import QRCode from 'qrcode';
import {initdb,pg_ctl} from '@embedded-postgres/windows-x64';
import {startRuntime} from './server.mjs';
const run=promisify(execFile),root=dirname(fileURLToPath(import.meta.url)),data=resolve(process.env.QI_DATA_DIR??join(root,'Data')),logs=join(data,'logs'),lockFile=join(data,'host.lock');
const opts={windowsHide:true,timeout:60000,maxBuffer:2*1024*1024,encoding:'utf8',env:{...process.env,PATH:join(root,'runtime')+delimiter+process.env.PATH}};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function exists(path){try{await access(path);return true;}catch{return false;}}
async function readJson(path){try{return JSON.parse(await readFile(path,'utf8'));}catch(e){if(e.code==='ENOENT')return null;throw e;}}
async function json(path,value){await writeFile(path+'.tmp',JSON.stringify(value,null,2),{mode:0o600});await rename(path+'.tmp',path);}
async function asciiDrive(folder){for(const letter of 'ZYXWVUTSRQPONMLKJIHGFE'){const drive=letter+':';if(await exists(drive+'\\'))continue;try{await run('subst.exe',[drive,folder],{windowsHide:true,timeout:5000});if(await exists(drive+'\\'))return {path:drive+'\\',release:()=>run('subst.exe',[drive,'/D'],{windowsHide:true,timeout:5000}).catch(()=>{})};}catch{}}throw new Error('无法创建本机数据库路径映射，请保留数据并查看日志');}
function openBrowser(url){if(process.env.QI_NO_OPEN==='1')return;const p=spawn('rundll32.exe',['url.dll,FileProtocolHandler',url],{windowsHide:true,detached:true,stdio:'ignore'});p.unref();}
async function free(port,host='127.0.0.1'){return new Promise(resolve=>{const s=netServer();s.once('error',()=>resolve(false));s.listen(port,host,()=>s.close(()=>resolve(true)));});}
async function choose(start,host){for(let i=0;i<60;i++)if(await free(start+i,host))return start+i;throw new Error('没有可用的本机端口');}
async function ready(config){try{const r=await fetch('http://127.0.0.1:'+config.appPort+'/api/health',{signal:AbortSignal.timeout(1500)});return r.ok&&(await r.json()).instance===config.instance;}catch{return false;}}
function lanUrls(port){return Object.entries(networkInterfaces()).filter(([n])=>!/vEthernet|vmware|virtualbox|WSL|docker|bluetooth|tailscale|zerotier/i.test(n)).sort(([a],[b])=>Number(/wi-fi|wlan|无线/i.test(b))-Number(/wi-fi|wlan|无线/i.test(a))).flatMap(([,list])=>(list??[]).filter(v=>!v.internal&&v.family==='IPv4'&&/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(v.address)).map(v=>'http://'+v.address+':'+port)).filter((v,i,a)=>a.indexOf(v)===i);}
export async function stopHost(){
 const config=await readJson(join(data,'config.json')),session=await readJson(join(data,'session.json'));if(!config||!session||!await exists(lockFile)){console.log('系统未运行。');return;}
 const r=await fetch('http://127.0.0.1:'+session.controlPort+'/stop',{method:'POST',headers:{'x-qi-token':config.controlToken},signal:AbortSignal.timeout(5000)});if(!r.ok)throw new Error('无法确认停止请求，请查看主机日志');console.log('正在保存退出备份并安全停止，请稍候。');
 for(let i=0;i<900;i++){if(!await exists(lockFile)){console.log('系统已安全停止，数据和备份已保留。');return;}await sleep(100);}throw new Error('关闭耗时较长，请查看 Data/logs；不要删除数据库文件。');
}
export async function startHost(){
 if(process.platform!=='win32')throw new Error('此启动包适用于Windows 10/11 64位');
 await mkdir(logs,{recursive:true});let config=await readJson(join(data,'config.json'));
 if(config&&await ready(config)){openBrowser('http://127.0.0.1:'+config.appPort);console.log('系统已在运行');return;}
 let lock;try{lock=await open(lockFile,'wx');}catch(error){if(error.code!=='EEXIST')throw error;let previous;for(let i=0;i<10;i++){try{previous=await readJson(lockFile);if(previous)break;}catch{}await sleep(100);}let alive=false;if(Number.isInteger(previous?.pid)&&previous.pid>0)try{process.kill(previous.pid,0);alive=true;}catch{}if(alive){for(let i=0;i<360;i++){const running=await readJson(join(data,'config.json'));if(running&&await ready(running)){openBrowser('http://127.0.0.1:'+running.appPort);return;}await sleep(500);}throw new Error('系统正在启动或尚未完成关闭，请查看 Data/logs。');}await unlink(lockFile);lock=await open(lockFile,'wx');}
 await lock.writeFile(JSON.stringify({pid:process.pid}));await lock.close();
 config=await readJson(join(data,'config.json'));
 if(!config){config={version:1,instance:randomUUID(),appPort:await choose(8088,'0.0.0.0'),pgPort:await choose(15432,'127.0.0.1'),dbPassword:randomBytes(32).toString('hex'),jwtSecret:randomBytes(32).toString('hex'),controlToken:randomBytes(32).toString('hex')};await json(join(data,'config.json'),config);}
 if(config.version!==1||!config.instance||!Number.isInteger(config.appPort)||!Number.isInteger(config.pgPort)||config.dbPassword?.length!==64||config.jwtSecret?.length!==64)throw new Error('本机配置不完整，请保留 Data 文件夹并查看日志；不会重置现有数据库。');
 const progress=join(data,'starting.html');await writeFile(progress,'<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="3"><title>赛事系统正在启动</title><style>body{font:20px Microsoft YaHei;background:#0a1324;color:#c6dfeb;padding:60px;line-height:2}</style><h1>正在启动现场赛事系统</h1><p>首次运行正在建立本机数据库，可能需要一至两分钟，请稍候。<br>此页面将自动进入系统，不需要重复点击启动。现有比赛数据会保留。</p>');openBrowser(pathToFileURL(progress).href);

 let runtime,control,stopping,programDrive,dataDrive;let pgDir=join(data,'database'),controlBinary=pg_ctl;let databaseStarted=false;
 async function shutdown(){return stopping??=(async()=>{try{await runtime?.close();}finally{if(databaseStarted)await run(controlBinary,['stop','-D',pgDir,'-m','fast','-w','-t','60'],opts).catch(async e=>{await appendFile(join(logs,'launcher.log'),'数据库停止：'+String(e.message)+'\n');throw e;});if(control)await new Promise(r=>control.close(r));await dataDrive?.release();await programDrive?.release();const current=await readJson(lockFile);if(current?.pid===process.pid)await unlink(lockFile);}})();}
 try{
  programDrive=await asciiDrive(root);dataDrive=await asciiDrive(data);pgDir=join(dataDrive.path,'database');controlBinary=join(programDrive.path,'node_modules/@embedded-postgres/windows-x64/native/bin/pg_ctl.exe');const initBinary=join(programDrive.path,'node_modules/@embedded-postgres/windows-x64/native/bin/initdb.exe');
  if(!await exists(join(pgDir,'PG_VERSION'))){const passwordFile=join(dataDrive.path,'init-password.tmp');await writeFile(passwordFile,config.dbPassword+'\n',{mode:0o600});try{const result=await run(initBinary,['-D',pgDir,'-U','arena_owner','--pwfile='+passwordFile,'--encoding=UTF8','--locale=C','-A','scram-sha-256'],opts);await appendFile(join(logs,'database-init.log'),result.stdout+result.stderr);}finally{await unlink(passwordFile).catch(()=>{});}await appendFile(join(pgDir,'postgresql.conf'),"\nlisten_addresses='127.0.0.1'\nport="+config.pgPort+"\nmax_connections=40\nshared_buffers='64MB'\nsynchronous_commit=on\nfsync=on\nfull_page_writes=on\ntimezone='UTC'\n");}
  const status=await run(controlBinary,['status','-D',pgDir],opts).then(()=>true).catch(()=>false);
  if(!status){
   // Keep the existing cluster when another program occupies its previous port.
   if(!await free(config.pgPort)){
    config.pgPort=await choose(15432,'127.0.0.1');
    await json(join(data,'config.json'),config);
   }
   await run(controlBinary,['start','-D',pgDir,'-l',join(dataDrive.path,'logs/postgres.log'),'-o','-p '+config.pgPort,'-w','-t','60'],opts);
  }
  databaseStarted=true;
  const client=new Client({host:'127.0.0.1',port:config.pgPort,user:'arena_owner',password:config.dbPassword,database:'postgres',connectionTimeoutMillis:5000});await client.connect();try{if(!(await client.query("select 1 from pg_database where datname='arena'")).rows.length)await client.query('create database arena');}finally{await client.end();}
  if(!await free(config.appPort,'0.0.0.0')){config.appPort=await choose(config.appPort+1,'0.0.0.0');await json(join(data,'config.json'),config);}
  runtime=await startRuntime({connectionString:'postgresql://arena_owner:'+config.dbPassword+'@127.0.0.1:'+config.pgPort+'/arena',secret:config.jwtSecret,host:'0.0.0.0',port:config.appPort,root:join(root,'dist'),backupDir:join(data,'backups'),localSetup:true,instanceId:config.instance,logFile:join(logs,'application.log'),hostInfo:async()=>{const urls=lanUrls(config.appPort);return {urls,backupFolder:join(data,'backups'),qr:urls[0]?'data:image/svg+xml;base64,'+Buffer.from(await QRCode.toString(urls[0],{type:'svg',margin:2})).toString('base64'):null};}});
  control=createServer((req,res)=>{const supplied=Buffer.from(String(req.headers['x-qi-token']??'')),expected=Buffer.from(config.controlToken);if(req.method!=='POST'||req.url!=='/stop'||supplied.length!==expected.length||!timingSafeEqual(supplied,expected)){res.writeHead(403);res.end();return;}res.writeHead(200,{'Content-Type':'application/json'});res.end('{"stopping":true}');setTimeout(()=>void shutdown().then(()=>process.exit(0)).catch(e=>{console.error(e);process.exitCode=1;}),50);});
  await new Promise((resolve,reject)=>{control.once('error',reject);control.listen(0,'127.0.0.1',resolve);});await json(join(data,'session.json'),{pid:process.pid,controlPort:control.address().port,appPort:config.appPort,instance:config.instance});
  for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>void shutdown().then(()=>process.exit(0)).catch(e=>{console.error(e);process.exit(1);}));
  await writeFile(progress,'<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=http://127.0.0.1:'+config.appPort+'"><a href="http://127.0.0.1:'+config.appPort+'">系统已就绪，点击进入</a>');console.log('READY '+JSON.stringify({url:'http://127.0.0.1:'+config.appPort,urls:lanUrls(config.appPort),data}));
 }catch(error){await shutdown().catch(()=>{});throw error;}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)startHost().catch(async error=>{let text=String(error.stack??error);const cfg=await readJson(join(data,'config.json')).catch(()=>null);for(const secret of [cfg?.dbPassword,cfg?.jwtSecret,cfg?.controlToken])if(secret)text=text.replaceAll(secret,'[hidden]');await mkdir(logs,{recursive:true}).catch(()=>{});await appendFile(join(logs,'launcher.log'),new Date().toISOString()+'\n'+text+'\n').catch(()=>{});const html='<!doctype html><meta charset="utf-8"><title>启动未完成</title><h1>启动未完成</h1><p>现有比赛数据未被重置。请查看 Data/logs 中的日志。</p><pre style="white-space:pre-wrap">'+text.replaceAll('&','&amp;').replaceAll('<','&lt;')+'</pre>';await writeFile(join(data,'startup-error.html'),html).catch(()=>{});openBrowser(pathToFileURL(join(data,'startup-error.html')).href);console.error(text);process.exitCode=1;});
