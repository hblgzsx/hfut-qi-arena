import {buildBracket,standings,SPORT_NAMES,tournamentRules,defaultPrizes} from './engine.ts';
import type {State,Sport} from './engine.ts';
import {defaultEvent} from './event-settings.ts';
import type {EventReport} from './event-reports.ts';
export function prizeReceipt(state:State,sport:Sport):EventReport{
 const t=state.tournaments[sport],matches=buildBracket(t).flat();
 if(!t.seeds.length||matches.some(m=>!m.resolved&&!(!m.ready&&m.a.settled&&m.b.settled)))throw new Error('请等待本项目全部对局（含季军争夺赛）结束、名次确定后导出。');
 const rank=standings(t),ids=[[rank.champion],[rank.runnerUp],rank.bronze],labels=['一等奖（冠军）','二等奖（亚军）','三等奖（季军）'],rows:string[][]=[],notes:string[]=[];
 for(let i=0;i<3;i++){
  if(i===2&&tournamentRules(t).bronzeCount===0)continue;
  const winners=ids[i].filter((id):id is string=>!!id);
  if(!winners.length){notes.push(labels[i]+'未产生符合当前赛果的获奖人，本表不生成领取签字行。');continue;}
  const prize=state.prizes[sport][i];if(!prize?.name.trim()||prize.name.trim()===defaultPrizes()[i].name)throw new Error('请先在'+['冠军','亚军','季军'][i]+'奖品卡中填写并保存具体奖品名称（建议包含规格和数量），不要使用默认占位名称。');
  const description=prize.description.trim(),detail=prize.name.trim()+(description&&description!==defaultPrizes()[i].description?'\n'+description:'');
  for(const id of winners){const p=t.players.find(p=>p.id===id);if(!p?.name.trim()||!p.studentId.trim())throw new Error('获奖人姓名或学号缺失，请先核对报名资料。');rows.push([labels[i],detail,p.studentId,p.name,'']);}
 }
 if(!rows.length)throw new Error('本项目没有已确认的获奖人，暂不能生成领取签字表。');
 if(new Set(rows.map(r=>r[2])).size!==rows.length)throw new Error('获奖名单中学号重复，请先核对名次。');
 return {title:SPORT_NAMES[sport]+'奖品领取签字表',event:state.event??defaultEvent(),revision:state.revision,generatedAt:new Date().toISOString(),draft:false,summary:SPORT_NAMES[sport]+' · 实际获奖 '+rows.length+' 人 · 奖品发放与报销归档',sections:[{title:'获奖选手奖品领取登记',columns:['奖项等级','奖品','获奖人学号','获奖人姓名','签字'],widths:[.16,.29,.20,.15,.20],rows,minRowHeight:76,centered:true}],notes:[...notes,'领取人请核对奖品后，在本人对应行亲笔签字。签字栏为空白，不代表已经领取。','奖品栏按已保存的名称及补充说明生成；并列季军分别签字，同等奖品按每位获奖人填写。','发放人：________________    复核人：________________','发放日期：________年____月____日','本表记录导出时已确认的赛果与奖品；如有更正请重新导出，领取签字后与相关票据一并归档。']};
}
