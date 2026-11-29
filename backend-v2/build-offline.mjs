import {build} from 'esbuild';
import {writeFile} from 'node:fs/promises';
const result=await build({entryPoints:['src/OfflineWorkbench.tsx'],bundle:true,write:false,outfile:'offline.js',platform:'browser',format:'iife',minify:true,define:{'process.env.NODE_ENV':'"production"'}});
const js=result.outputFiles.find(f=>f.path.endsWith('.js')).text.replaceAll('</script','<\\/script'),css=result.outputFiles.find(f=>f.path.endsWith('.css'))?.text??'';
await writeFile('dist/emergency-workbench.html','<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>赛事离线应急工作台</title><style>'+css+'</style></head><body><div id="root"></div><script>'+js+'</script></body></html>');
console.log('Standalone emergency workbench: embedded JavaScript, CSS and PDF generator.');
