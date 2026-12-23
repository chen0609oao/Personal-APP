import {ArrowUpRight,Hourglass} from 'lucide-react';
import {GlassCard} from '../design/components';
import {fieldText,type ToolRecord} from './workspace';

export type DayDisplay={label:string;days:number;date:string;dateLabel:string;secondary?:{label:string;days:number;date?:string};distance:number;today:boolean};
function dayDistance(from:string,to:string){return Math.round((Date.parse(to+'T00:00:00Z')-Date.parse(from+'T00:00:00Z'))/86400000);}
function annualDate(date:string,year:number){
  const suffix=date.slice(4),leap=year%4===0&&(year%100!==0||year%400===0);
  return String(year).padStart(4,'0')+(suffix==='-02-29'&&!leap?'-02-28':suffix);
}
/** Compare date-only values in UTC so daylight-saving time cannot skew a day count. */
export function importantDayDisplay(row:ToolRecord,today:string):DayDisplay|null{
  const original=fieldText(row,'date'),originalDistance=dayDistance(today,original);
  if(!Number.isFinite(originalDistance))return null;
  const annual=Boolean(row.fields.annual),mode=fieldText(row,'displayMode')||'自動';
  let next=original;
  if(annual&&original<=today){
    const year=Number(today.slice(0,4));next=annualDate(original,year);
    if(next<today)next=annualDate(original,year+1);
  }
  const nextDistance=dayDistance(today,next);
  const elapsed=Math.max(0,-originalDistance);
  if(annual&&original<=today&&mode==='已經過多久')return {label:originalDistance===0?'就是今天':'已經過',days:elapsed,date:original,dateLabel:'起始日期',secondary:{label:nextDistance===0?'今年就是今天':'距下次還有',days:Math.max(0,nextDistance),date:next},distance:nextDistance,today:originalDistance===0};
  if(annual&&original<=today)return {label:nextDistance===0?'就是今天':'還有',days:Math.max(0,nextDistance),date:next,dateLabel:'下次紀念日',secondary:originalDistance<0?{label:'自原本日期已過',days:elapsed,date:original}:undefined,distance:nextDistance,today:nextDistance===0};
  if(originalDistance===0)return {label:'就是今天',days:0,date:original,dateLabel:'重要日期',distance:0,today:true};
  if(originalDistance>0)return {label:mode==='已經過多久'?'距開始還有':'還有',days:originalDistance,date:original,dateLabel:'目標日期',distance:originalDistance,today:false};
  return {label:'已經過',days:elapsed,date:original,dateLabel:'起始日期',distance:originalDistance,today:false};
}
const fmt=(days:number)=>days.toLocaleString('zh-TW');
export function ImportantDayReadout({row,today}:{row:ToolRecord;today:string}){
  const display=importantDayDisplay(row,today);if(!display)return <p className="subtle">請重新設定日期。</p>;
  return <div className="important-day-readout" data-today={display.today}>
    <div className="important-day-primary"><span className="important-day-label">{display.label}</span><div className="important-day-number"><strong>{fmt(display.days)}</strong><span>天</span></div></div>
    <div className="important-day-details"><span className="subtle">{display.dateLabel}</span><time dateTime={display.date}>{display.date}</time>{row.fields.annual&&<span className="subtle">每年重複</span>}{display.secondary&&<div className="important-day-secondary"><span className="subtle">{display.secondary.label}</span><strong>{fmt(display.secondary.days)} 天</strong>{display.secondary.date&&<time className="subtle" dateTime={display.secondary.date}>{display.secondary.date}</time>}</div>}</div>
  </div>;
}
/** Each opted-in record receives its own home card, in a stable creation order. */
export function PinnedImportantDays({rows,today,onOpen}:{rows:ToolRecord[];today:string;onOpen:()=>void}){
  if(!rows.length)return null;
  const visible=[...rows].sort((a,b)=>a.createdAt.localeCompare(b.createdAt)||a.id.localeCompare(b.id));
  return <section className="home-important-days" aria-label="首頁重要日子">{visible.map(row=>{const display=importantDayDisplay(row,today);return <GlassCard as="button" type="button" className="home-important-day-card" key={row.id} onClick={onOpen} aria-label={'查看重要日子 '+fieldText(row,'title')+(display?'，'+display.label+' '+fmt(display.days)+' 天':'')}>
    <div className="home-important-day-top"><span className="home-important-day-title"><Hourglass/><strong>{fieldText(row,'title')}</strong></span><ArrowUpRight className="home-important-day-arrow"/></div>
    <ImportantDayReadout row={row} today={today}/>
  </GlassCard>;})}</section>;
}
