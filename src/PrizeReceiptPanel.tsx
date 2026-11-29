import type {State,Sport} from './engine';
import {SPORT_NAMES} from './engine';
import {prizeReceipt} from './prize-receipt';
import {ReportActions} from './ReportActions';
import './prize-receipt.css';
export function PrizeReceiptPanel({state,sport,editing}:{state:State;sport:Sport;editing:boolean}){
 let message='';try{prizeReceipt(state,sport);}catch(e){message=(e as Error).message;}
 const reason=editing?'有奖品正在编辑，请先保存或取消编辑，再生成领取签字表。':message;
 return <section className="panel prize-receipt-panel" aria-label="奖品领取签字表" style={{padding:24,marginTop:24}}><h3>{SPORT_NAMES[sport]} · 奖品领取签字表</h3><p>按已保存的具体奖品和实际获奖人生成，包含奖项等级、奖品、学号、姓名及空白签字栏，可打印签收后留档。</p><p className="composer-hint">一等奖对应冠军，二等奖对应亚军，三等奖对应季军；并列季军各占一行。请把规格、数量写入奖品名称或说明，按每人领取内容填写。</p>{reason&&<p role="status">{reason}</p>}<ReportActions key={sport+':'+state.revision+':'+editing} label="奖品领取签字表" build={()=>prizeReceipt(state,sport)} disabled={!!reason} showCopy={false}/><small>本表含获奖人学号，用于领取登记和报销留档，请交给负责发奖和归档的工作人员。</small></section>;
}
