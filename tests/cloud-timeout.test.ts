import {test} from 'node:test';
import assert from 'node:assert/strict';
import {withCloudTimeout,cloudFetch} from '../src/cloud-timeout.ts';
test('云端慢请求可完成，超时明确失败，底层迟到回包不替换超时结果',async()=>{
 assert.equal(await withCloudTimeout(new Promise(resolve=>setTimeout(()=>resolve('慢连接成功'),15)),100),'慢连接成功');
 await assert.rejects(withCloudTimeout(new Promise(resolve=>setTimeout(()=>resolve('迟到'),40)),5),/云端连接超时/);
});
test('云端传输保持请求并传播调用方中止信号',async()=>{
 const original=globalThis.fetch;let target:unknown;globalThis.fetch=async(input,init)=>{target=input;return new Promise((_,reject)=>{const signal=init!.signal!;signal.addEventListener('abort',()=>reject(new Error('aborted')),{once:true});if(signal.aborted)reject(new Error('aborted'));});};
 try{const controller=new AbortController(),request=cloudFetch('https://example.invalid',{signal:controller.signal,method:'POST'});controller.abort();await assert.rejects(request,/aborted/);assert.equal(target,'https://example.invalid');}finally{globalThis.fetch=original;}
});
