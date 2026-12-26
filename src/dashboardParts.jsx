import React, {useEffect, useRef, useState} from 'react'
import {when, nice} from './supabase'
import './dashboard.css'

// Colours checked for colour-blind separation; always shown with a label and count.
const levels = [
  {key:'stable',label:'Stable',color:'#0a8f85'},
  {key:'observation',label:'Observation',color:'#e0a030'},
  {key:'critical',label:'Critical',color:'#c93a4b'}
]
const byLevel = patients => levels.map(l=>({...l,count:patients.filter(p=>p.condition===l.key).length}))
const clock = v => new Date(v).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})
const isToday = v => new Date(v).toDateString()===new Date().toDateString()
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches

export function useNow(every) {
  const [now,setNow] = useState(()=>new Date())
  useEffect(()=>{const t=setInterval(()=>setNow(new Date()),every); return ()=>clearInterval(t)},[every])
  return now
}

const paths = {
  patients:<><path d="M20.8 5.6a5.4 5.4 0 0 0-7.7 0L12 6.7l-1.1-1.1a5.4 5.4 0 1 0-7.7 7.7L12 22l8.8-8.7a5.4 5.4 0 0 0 0-7.7Z"/><path d="M4 12h4l2-3 3 6 2-3h5"/></>,
  doctors:<><path d="M5 3v6a5 5 0 0 0 10 0V3"/><path d="M10 14v2a5 5 0 0 0 10 0v-2"/><circle cx="20" cy="11.5" r="2"/></>,
  calendar:<><rect x="3" y="4.5" width="18" height="16.5" rx="3"/><path d="M3 10h18M8 2.5v4M16 2.5v4"/></>,
  leave:<><path d="M6 2.5h8l5 5V21a.5.5 0 0 1-.5.5h-12A.5.5 0 0 1 6 21Z"/><path d="M14 2.5V8h5M9.5 13h6M9.5 17h4"/></>,
  operation:<><path d="m14 4 6 6L9 21H3v-6Z"/><path d="m11 7 6 6"/></>,
  care:<><rect x="5" y="4" width="14" height="17.5" rx="2.5"/><path d="M9 4a3 3 0 0 1 6 0M9 13l2 2 4-4"/></>,
  addPatient:<><circle cx="9.5" cy="8" r="4"/><path d="M2.5 21a7 7 0 0 1 14 0M19 8v6M16 11h6"/></>,
  treatment:<><rect x="2" y="8" width="20" height="8" rx="4" transform="rotate(-45 12 12)"/><path d="m9.2 9.2 5.6 5.6"/></>,
  staff:<><circle cx="9" cy="8" r="3.8"/><path d="M2 20.5a7 7 0 0 1 14 0M16 4.6a3.8 3.8 0 0 1 0 6.8M18.5 14.5a7 7 0 0 1 3.5 6"/></>,
  clock:<><circle cx="12" cy="12" r="9.5"/><path d="M12 6.5V12l3.5 2"/></>,
  key:<><circle cx="7.5" cy="15.5" r="4.5"/><path d="m10.7 12.3 9.3-9.3M16 7l3 3"/></>,
  message:<path d="M21 11.5a8.5 8.5 0 0 1-12.4 7.6L3 21l1.9-5.6A8.5 8.5 0 1 1 21 11.5Z"/>,
  chart:<><path d="M12 2.5a9.5 9.5 0 1 0 9.5 9.5H12Z"/><path d="M16 2.9A9.5 9.5 0 0 1 21.1 8H16Z"/></>,
  note:<><path d="M4 3h16v11l-7 7H4Z"/><path d="M20 14h-7v7M8 8h8M8 12h4"/></>,
  report:<path d="M4 20.5h16M7 17v-5M12 17V6M17 17v-8"/>
}
export const Icon = ({name}) => <svg className="d-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>

export function CountUp({value}) {
  const [shown,setShown] = useState(value), from = useRef(0)
  useEffect(()=>{
    const start=from.current; from.current=value
    if (start===value || calm() || document.hidden) {setShown(value); return}
    let frame; const began=performance.now()
    const step=t=>{const k=Math.min(1,(t-began)/700); setShown(Math.round(start+(value-start)*(1-(1-k)**3))); if (k<1) frame=requestAnimationFrame(step)}
    frame=requestAnimationFrame(step)
    const settle=setTimeout(()=>setShown(value),900) // the real number always wins, even if animation is paused
    return ()=>{cancelAnimationFrame(frame); clearTimeout(settle)}
  },[value])
  return <>{shown}</>
}

function Clock() {
  const now=useNow(1000)
  return <time className="hero-clock">{now.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})}</time>
}

export function nextAppointment(items,now) {
  return items.find(a=>a.status!=='cancelled'&&new Date(a.scheduled_at)>=now)
}
function inTime(at,now) {
  const m=Math.round((new Date(at)-now)/60000)
  return m<1?'now':m<60?`in ${m} min`:`in ${Math.floor(m/60)} h${m%60?` ${m%60} min`:''}`
}

export function Hero({eyebrow,title,text,appointments,loaded,now,children}) {
  const next=loaded&&nextAppointment(appointments,now)
  const beat='h34 l5 -7 l6 7 h10 l5 5 l8 -34 l9 46 l6 -17 h12 l7 -9 l8 9 h30'
  return <section className="welcome-banner hero">
    <svg className="hero-pulse" viewBox="0 0 560 80" preserveAspectRatio="none" aria-hidden="true"><path pathLength="100" d={`M0 45 ${beat} ${beat} ${beat} ${beat}`}/></svg>
    <div className="hero-copy"><span className="eyebrow">{eyebrow}</span><h1>{title}</h1><p>{text}</p>
      {loaded&&<p className="hero-next"><span className="pulse-dot"/>{next?<span><b>Next, {clock(next.scheduled_at)}</b> {next.patients?.full_name||'Patient'} <em>{inTime(next.scheduled_at,now)}</em></span>:'No more appointments today'}</p>}
    </div>
    <div className="hero-side"><Clock/>{children}</div>
  </section>
}

export function StatCard({label,value,loaded,note,icon,tone,order,meter,split}) {
  const total=split?.reduce((n,s)=>n+s.count,0)
  return <div className={`stat-card ${tone}`} style={{'--card-order':order}}>
    <div className="stat-top"><span>{label}</span><i><Icon name={icon}/></i></div>
    <strong className="stat-value">{loaded?<CountUp value={value}/>:'—'}</strong>
    <small>{note}</small>
    {loaded&&total>0&&<div className="stat-split" aria-hidden="true">{split.filter(s=>s.count).map(s=><span key={s.key} style={{flexGrow:s.count,background:s.color}}/>)}</div>}
    {loaded&&meter&&meter.of>0&&<div className="stat-meter" aria-hidden="true"><span style={{'--bar-width':`${Math.min(100,meter.done/meter.of*100)}%`}}/></div>}
  </div>
}
export const acuitySplit = byLevel
export const acuityNote = patients => {const c=byLevel(patients)[2].count; return c?`${c} in critical condition`:'None in critical condition'}
export const visitMeter = (items,now) => ({done:items.filter(a=>new Date(a.scheduled_at)<now).length,of:items.length})
export const visitNote = (items,now) => {const {done,of}=visitMeter(items,now); return of?`${of-done} still to come`:'Nothing booked today'}

export function DaySchedule({items,loaded,now}) {
  const hours=items.map(a=>new Date(a.scheduled_at).getHours())
  const first=Math.min(8,...hours), last=Math.max(17,...hours)
  const slots=Array.from({length:last-first+1},(_,i)=>({hour:first+i,count:hours.filter(h=>h===first+i).length}))
  const peak=Math.max(...slots.map(s=>s.count)), busiest=slots.find(s=>s.count===peak)
  const clearPeak=peak>1&&slots.filter(s=>s.count===peak).length===1, scale=Math.max(3,peak)
  const label=h=>new Date(2000,0,1,h).toLocaleTimeString([],{hour:'numeric'})
  const at=(now.getHours()+now.getMinutes()/60-first)/slots.length*100
  const every=slots.length>14?4:slots.length>8?3:2
  return <section className="card day-card">
    <div className="section-heading"><div><span className="eyebrow">TODAY</span><h2>Appointments by hour</h2></div>{loaded&&clearPeak&&<span className="subtle">Busiest at {label(busiest.hour)}</span>}</div>
    {!loaded?<p>Not loaded.</p>:!items.length?<div className="d-empty"><Icon name="calendar"/><p>No appointments booked for today.</p></div>
    :<div className="day-chart" role="img" aria-label={`Appointments by hour: ${slots.filter(s=>s.count).map(s=>`${label(s.hour)}, ${s.count}`).join('; ')}`}>
      <div className="day-plot">
        {slots.map((s,i)=><div className="day-slot" key={s.hour} data-tip={`${label(s.hour)}: ${s.count} appointment${s.count===1?'':'s'}`}>
          {s.count>0&&<span className="day-bar" style={{height:`${s.count/scale*100}%`,'--card-order':i}}>{s===busiest&&<b>{s.count}</b>}</span>}</div>)}
        {at>=0&&at<=100&&<span className="day-now" style={{left:`${at}%`}}><i>Now</i></span>}
      </div>
      <div className="day-axis">{slots.map((s,i)=><span key={s.hour}>{i%every===0?label(s.hour):''}</span>)}</div>
    </div>}
  </section>
}

export function AcuityRing({title='Patient acuity',patients,loaded}) {
  if (!loaded) return <section className="card ring-card"><h2>{title}</h2><p>Not loaded.</p></section>
  const groups=byLevel(patients), total=groups.reduce((n,g)=>n+g.count,0)
  const shown=groups.filter(g=>g.count), r=52, round=2*Math.PI*r, gap=shown.length>1?3:0
  let at=0
  return <section className="card ring-card">
    <div className="section-heading"><div><span className="eyebrow">CLINICAL SNAPSHOT</span><h2>{title}</h2></div></div>
    <div className="ring-body">
      <div className="ring">
        <svg viewBox="0 0 124 124" role="img" aria-label={groups.map(g=>`${g.label} ${g.count}`).join(', ')}>
          <circle className="ring-base" cx="62" cy="62" r={r}/>
          {shown.map(g=>{const len=g.count/total*round, start=at; at+=len
            return <circle key={g.key} cx="62" cy="62" r={r} stroke={g.color} strokeDasharray={`${Math.max(1,len-gap)} ${round}`} strokeDashoffset={-start}><title>{`${g.label}: ${g.count}`}</title></circle>})}
        </svg>
        <div><strong><CountUp value={patients.length}/></strong><small>{patients.length===1?'patient':'patients'}</small></div>
      </div>
      <ul className="ring-legend">{groups.map(g=><li key={g.key}><i style={{background:g.color}}/><span>{g.label}</span><strong>{g.count}</strong><small>{total?Math.round(g.count/total*100):0}%</small></li>)}</ul>
    </div>
  </section>
}

export const initials = v => (v||'').replace(/^dr\.?\s+/i,'').split(/\s+/).filter(Boolean).slice(0,2).map(n=>n[0]).join('').toUpperCase()||'?'

// entry(item) returns {name, detail, at, tag, icon}
export function Feed({title,icon,items,loaded,entry,nextId}) {
  return <section className="card feed"><div className="feed-head"><i><Icon name={icon}/></i><h2>{title}</h2></div>
    {items.map((item,i)=>{const e=entry(item), next=item.id===nextId
      return <div className={'row feed-row'+(next?' is-next':'')} key={item.id} style={{'--card-order':i}}>
        <span className="feed-avatar" aria-hidden="true">{e.icon?<Icon name={e.icon}/>:initials(e.name)}</span>
        <div className="feed-main"><b>{e.name}{next&&<em>Next</em>}</b>{e.detail&&<small>{e.detail}</small>}</div>
        <div className="feed-side">{e.at&&<time>{isToday(e.at)?clock(e.at):when(e.at)}</time>}{e.tag&&<span className={'pill '+e.tag}>{nice(e.tag)}</span>}</div>
      </div>})}
    {!items.length&&(loaded?<div className="d-empty"><Icon name={icon}/><p>Nothing to show yet.</p></div>:<p>Not loaded.</p>)}
  </section>
}

export function ShiftTimer({since}) {
  const now=useNow(1000), s=Math.max(0,Math.floor((now-new Date(since))/1000)), two=n=>String(n).padStart(2,'0')
  return <span className="shift-timer" role="timer" aria-label="Time on shift">{Math.floor(s/3600)}:{two(Math.floor(s/60)%60)}:{two(s%60)}</span>
}
