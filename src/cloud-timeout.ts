export async function withCloudTimeout<T>(work:PromiseLike<T>,ms=20000):Promise<T>{
 let timer:ReturnType<typeof setTimeout>|undefined;
 try{return await Promise.race([Promise.resolve(work),new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(new Error('云端连接超时，请检查网络或切换手机热点，系统将自动重试。')),ms);})]);}finally{clearTimeout(timer);}
}
export const cloudFetch:typeof fetch=async(input,init)=>{
 const controller=new AbortController(),signal=init?.signal??(input instanceof Request?input.signal:undefined),abort=()=>controller.abort();
 let timedOut=false;signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)abort();const timer=setTimeout(()=>{timedOut=true;abort();},15000);
 try{return await fetch(input,{...init,signal:controller.signal});}catch(e){if(timedOut)throw new Error('云端连接超时，请检查网络或切换手机热点，系统将自动重试。');throw e;}finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);}
};
