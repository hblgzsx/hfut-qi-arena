import {isSpeechActive} from './speech-playback';
export type DrawMusicStyle='arena'|'bright'|'ceremony';
export type DrawMusicPreferences={enabled:boolean;volume:number;style:DrawMusicStyle};
const KEY='qi-draw-music-v1';
export const DRAW_MUSIC_STYLES={arena:'热烈竞技',bright:'轻快律动',ceremony:'庄重揭晓'};
export function readDrawMusic():DrawMusicPreferences{try{const p=JSON.parse(localStorage.getItem(KEY)||'{}');return {enabled:false,volume:Number.isFinite(p.volume)?Math.max(0,Math.min(100,p.volume)):25,style:Object.hasOwn(DRAW_MUSIC_STYLES,p.style)?p.style:'arena'};}catch{return {enabled:false,volume:25,style:'arena'};}}
export function saveDrawMusic(p:DrawMusicPreferences){try{localStorage.setItem(KEY,JSON.stringify({volume:p.volume,style:p.style}));}catch{/* Playback also works without persistent storage. */}}

// Original instrumental patterns generated locally; no network, microphone, or music files.
export class DrawMusic{
 private ctx:AudioContext;private gain:GainNode;private destination:MediaStreamAudioDestinationNode;
 private timer:ReturnType<typeof setInterval>|undefined;private nodes=new Set<AudioScheduledSourceNode>();
 private running=false;private beat=0;private next=0;private prefs:DrawMusicPreferences;private noise:AudioBuffer;
 constructor(prefs:DrawMusicPreferences){
  this.prefs=prefs;this.ctx=new AudioContext();this.gain=this.ctx.createGain();this.gain.gain.value=0;
  this.destination=this.ctx.createMediaStreamDestination();this.gain.connect(this.ctx.destination);this.gain.connect(this.destination);
  this.noise=this.ctx.createBuffer(1,this.ctx.sampleRate*.16,this.ctx.sampleRate);const samples=this.noise.getChannelData(0);for(let i=0;i<samples.length;i++)samples[i]=Math.random()*2-1;
 }
 get audioTrack(){return this.destination.stream.getAudioTracks()[0];}
 async unlock(){if(this.ctx.state==='suspended')await this.ctx.resume();if(this.ctx.state!=='running')throw new Error('浏览器未允许音乐播放，请再次点击开始。');}
 configure(p:DrawMusicPreferences){const changed=p.style!==this.prefs.style;this.prefs=p;if(changed||!p.enabled)this.clear();this.updateVolume();}
 setPlaying(playing:boolean){if(playing===this.running)return;this.running=playing;if(playing){this.next=this.ctx.currentTime+.05;this.updateVolume();this.tick();this.timer=setInterval(()=>this.tick(),60);}else{clearInterval(this.timer);this.timer=undefined;this.clear();this.updateVolume();}}
 private clear(){for(const node of this.nodes){try{node.stop();}catch{/* Already ended. */}}this.nodes.clear();this.next=this.ctx.currentTime+.05;}
 private updateVolume(){const duck=isSpeechActive()||('speechSynthesis' in window&&speechSynthesis.speaking);const level=this.prefs.enabled?this.prefs.volume/100*.55*(duck?.12:1):0;this.gain.gain.setTargetAtTime(level,this.ctx.currentTime,.06);}
 private source<T extends AudioScheduledSourceNode>(node:T,end:number){this.nodes.add(node);node.onended=()=>{this.nodes.delete(node);node.disconnect();};node.stop(end);}
 private tone(midi:number,time:number,length:number,level:number,type:OscillatorType='sine'){
  const osc=this.ctx.createOscillator(),env=this.ctx.createGain();osc.type=type;osc.frequency.value=440*2**((midi-69)/12);env.gain.setValueAtTime(0,time);env.gain.linearRampToValueAtTime(level,time+.012);env.gain.exponentialRampToValueAtTime(.0001,time+length);osc.connect(env);env.connect(this.gain);osc.start(time);this.source(osc,time+length+.02);osc.onended=()=>{this.nodes.delete(osc);osc.disconnect();env.disconnect();};
 }
 private drum(time:number,kick:boolean){
  const env=this.ctx.createGain();env.connect(this.gain);env.gain.setValueAtTime(kick?.65:.08,time);env.gain.exponentialRampToValueAtTime(.0001,time+(kick?.22:.09));
  if(kick){const osc=this.ctx.createOscillator();osc.frequency.setValueAtTime(135,time);osc.frequency.exponentialRampToValueAtTime(42,time+.16);osc.connect(env);osc.start(time);this.source(osc,time+.24);osc.onended=()=>{this.nodes.delete(osc);osc.disconnect();env.disconnect();};}
  else{const noise=this.ctx.createBufferSource(),filter=this.ctx.createBiquadFilter();noise.buffer=this.noise;filter.type='highpass';filter.frequency.value=5500;noise.connect(filter);filter.connect(env);noise.start(time);this.source(noise,time+.11);noise.onended=()=>{this.nodes.delete(noise);noise.disconnect();filter.disconnect();env.disconnect();};}
 }
 private tick(){
  this.updateVolume();if(!this.running||this.ctx.state!=='running'||!this.prefs.enabled)return;
  const style=this.prefs.style,bpm=style==='arena'?118:style==='bright'?106:86,interval=60/bpm/2;
  // A backgrounded tab resumes at the current beat instead of playing an overdue burst.
  if(this.next<this.ctx.currentTime)this.next=this.ctx.currentTime+.03;
  while(this.next<this.ctx.currentTime+.16){const s=this.beat%32,root=[45,41,48,43][Math.floor(s/8)],time=this.next;
   if(s%4===0){[0,7,12].forEach(n=>this.tone(root+12+n,time,interval*3.5,.055,'triangle'));this.tone(root,time,interval*1.6,.25,'sine');}
   if(style!=='ceremony'){if(s%4===0)this.drum(time,true);if(s%2)this.drum(time,false);}
   const melody=style==='bright'?[12,19,16,19,24,19,16,7]:[12,7,15,19,12,22,19,15];if(style!=='ceremony'||s%2===0)this.tone(root+12+melody[s%8],time,interval*.85,style==='arena'?.085:.07,'sine');
   this.beat++;this.next+=interval;
  }
 }
 reveal(complete=false){if(!this.prefs.enabled||this.ctx.state!=='running')return;this.updateVolume();const now=this.ctx.currentTime;const notes=complete?[72,76,79,84]:[79,84];notes.forEach((n,i)=>this.tone(n,now+i*.07,complete?.65:.25,.12));}
 dispose(){this.running=false;clearInterval(this.timer);this.clear();this.destination.stream.getTracks().forEach(t=>t.stop());this.gain.disconnect();void this.ctx.close().catch(()=>{});}
}
