import React from 'react'
import {nice} from './supabase'
import {Icon, CountUp, initials} from './dashboardParts'
import './premium.css'

export function PageHero({icon,eyebrow,title,text,children}) {
  return <section className="welcome-banner hero page-hero">
    <span className="page-hero-mark"><Icon name={icon}/></span>
    <div className="hero-copy"><span className="eyebrow">{eyebrow}</span><h1>{title}</h1>{text&&<p>{text}</p>}</div>
    {children&&<div className="page-hero-side">{children}</div>}
  </section>
}

export function Avatar({name}) {
  const shade=[...(name||'')].reduce((n,c)=>n+c.charCodeAt(0),0)%4
  return <span className={'feed-avatar shade-'+shade} aria-hidden="true">{initials(name)}</span>
}
export const Person = ({name,children}) => <div className="person"><Avatar name={name}/><div><b>{name}</b>{children}</div></div>

const tones = {
  good:['stable','confirmed','checked','completed','approved'],
  warn:['observation','waiting','pending','in_preparation'],
  info:['scheduled','in_progress'],
  bad:['critical','rejected'],
  quiet:['cancelled']
}
// Colour for a value; an inactive doctor keeps its own red style.
export function tone(value,column) {
  const v=String(value)
  if (column==='is_active') return v==='true'?' tone-good':''
  if (column==='is_done') return v==='true'?' tone-good':' tone-warn'
  const found=Object.keys(tones).find(k=>tones[k].includes(v))
  return found?' tone-'+found:''
}

const words = {is_active:{true:'Active',false:'Inactive'},is_done:{true:'Done',false:'To do'}}
export function StatusCounts({rows,field:[column,,options]}) {
  const counts=options.map(o=>[o,rows.filter(r=>String(r[column])===o).length]).filter(([,n])=>n)
  return <ul className="status-counts" aria-label="Totals">{counts.map(([o,n])=>
    <li key={o} className={column==='is_active'&&o==='false'?'tone-bad':tone(o,column).trim()}><i/>{words[column]?.[o]||nice(o)}<b>{n}</b></li>)}</ul>
}

export const Skeleton = () => <div className="skeleton" aria-hidden="true"><span/><span/><span/><span/></div>
export const Empty = ({icon,children}) => <div className="d-empty"><Icon name={icon}/><p>{children}</p></div>

const levelColors = {stable:'#0a8f85',observation:'#e0a030',critical:'#c93a4b'}
export function ReportCard({title,icon,total,note,lines}) {
  return <section className="card report-card"><div className="feed-head"><i><Icon name={icon}/></i><h2>{title}</h2></div>
    <strong className="report-total"><CountUp value={total}/></strong><small>{note}</small>
    {lines.map(([label,count])=><div className="report-line" key={label}><span>{nice(label)}</span><b>{count}</b>
      <i className="report-bar" aria-hidden="true"><span style={{'--bar-width':`${total?count/total*100:0}%`,background:levelColors[label]}}/></i></div>)}
  </section>
}
