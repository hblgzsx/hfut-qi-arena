import {build} from 'esbuild';
import {resolve,join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {mkdir,readFile,writeFile,copyFile,cp,readdir,access} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..'),out=resolve(process.env.QI_PACKAGE_DIR??join(root,'output/desktop/QiArena-Windows'));
if(!out.startsWith(root+'\\'))throw new Error('Package output must remain inside workspace');
const nodeDir=resolve(process.env.QI_NODE_RUNTIME??dirname(process.execPath)),node=join(nodeDir,'node.exe'),nodeVersion=execFileSync(node,['--version'],{encoding:'utf8',windowsHide:true}).trim();
await access(join(root,'dist/v2.html'));await mkdir(join(out,'runtime'),{recursive:true});await mkdir(join(root,'desktop-host/licenses'),{recursive:true});
const license=join(root,'desktop-host/licenses/node-'+nodeVersion+'.txt');try{await access(license);}catch{const r=await fetch('https://raw.githubusercontent.com/nodejs/node/'+nodeVersion+'/LICENSE',{signal:AbortSignal.timeout(30000)});if(!r.ok)throw new Error('Cannot obtain runtime license: '+r.status);await writeFile(license,await r.text());}
for(const f of await readdir(nodeDir))if(f==='node.exe'||f.toLowerCase().endsWith('.dll'))await copyFile(join(nodeDir,f),join(out,'runtime',f));
function tree(from,to){try{execFileSync('robocopy.exe',[from,to,'/E','/R:0','/W:0','/NFL','/NDL','/NJH','/NJS','/NP','/MT:8'],{windowsHide:true,stdio:'ignore'});}catch(error){if(error.status>7)throw error;}}
await copyFile(license,join(out,'runtime/LICENSE.txt'));await mkdir(join(out,'licenses'),{recursive:true});for(const f of await readdir(join(root,'desktop-host/licenses')))await copyFile(join(root,'desktop-host/licenses',f),join(out,'licenses',f));console.log('Copying portable database and dependencies...');tree(join(root,'desktop-host/node_modules'),join(out,'node_modules'));tree(join(root,'dist'),join(out,'dist'));await copyFile(join(root,'backend-v2/schema.sql'),join(out,'schema.sql'));
await build({entryPoints:[join(root,'backend-v2/main.ts')],bundle:true,platform:'node',format:'esm',target:'node24',packages:'external',outfile:join(out,'server.mjs')});
for(const f of ['launcher.mjs','stop.mjs','package.json','允许裁判连接.cmd','允许裁判连接.ps1'])await copyFile(join(root,'desktop-host',f),join(out,f));
const start='@echo off\r\nchcp 65001 >nul\r\nset "QI_APP_DIR=%~dp0"\r\npowershell.exe -NoLogo -NoProfile -WindowStyle Hidden -Command "Start-Process -FilePath (Join-Path $env:QI_APP_DIR \'runtime\\node.exe\') -ArgumentList ([string][char]34 + (Join-Path $env:QI_APP_DIR \'launcher.mjs\') + [char]34) -WorkingDirectory $env:QI_APP_DIR -WindowStyle Hidden"\r\n';
const stop='@echo off\r\nchcp 65001 >nul\r\ncd /d "%~dp0"\r\n"runtime\\node.exe" "stop.mjs"\r\nif errorlevel 1 pause\r\n';
await writeFile(join(out,'启动系统.cmd'),start);await writeFile(join(out,'停止系统.cmd'),stop);
await writeFile(join(out,'manifest.json'),JSON.stringify({product:'弈境赛事现场电脑版',version:'2.1.0',node:nodeVersion,postgres:'17.12',builtAt:new Date().toISOString(),data:'Data (created on first run, never replaced by this builder)'},null,2));
await copyFile(join(root,'desktop-host/使用说明.txt'),join(out,'使用说明.txt'));
await writeFile(join(out,'THIRD-PARTY-NOTICES.txt'),'Node.js '+nodeVersion+': see runtime/LICENSE.txt. PostgreSQL 17.12 / embedded-postgres: see node_modules/@embedded-postgres/windows-x64/LICENSE.md and native distribution notices. Other package licenses are retained in node_modules.\n');
console.log('PORTABLE_PACKAGE '+out);
