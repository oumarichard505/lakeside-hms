import React, {useEffect, useState} from 'react'
import {db, when, nice} from './supabase'

function useQuery(build) {
  const [data,setData] = useState([])
  const load = () => build().then(r=>setData(r.data||[]))
  useEffect(()=>{load()},[])
  return [data,load]
}
const today = () => new Date(new Date().setHours(0,0,0,0)).toISOString()

function List({title,items,render}) {
  return <section className="card"><h2>{title}</h2>{items.map(i=><div className="row" key={i.id}>{render(i)}</div>)}{!items.length && <p>Nothing to show yet.</p>}</section>
}
const line = (a,b,tag) => <><div><b>{a}</b><small>{b}</small></div><span className={'pill '+tag}>{nice(tag)}</span></>

export function Analytics() {
  const [p] = useQuery(()=>db.from('patients').select('condition'))
  const keys = ['stable','observation','critical'], colors = ['#08716c','#4cbcb6','#5d8d88']
  const counts = keys.map(k=>p.filter(x=>x.condition===k).length)
  let at = 0
  const stops = counts.map((c,i)=>{const from=at; at+=c/(p.length||1)*100; return `${colors[i]} ${from}% ${at}%`})
  return <section className="card"><h2>Current patient analytics</h2><div className="chart">
    <div className="donut" style={{background:p.length?`conic-gradient(${stops})`:'#d5eeeb'}}><div><b>{p.length}</b>patients</div></div>
    <ul>{keys.map((k,i)=><li key={k}><i style={{background:colors[i]}}/>{counts[i]} {k} ({p.length?Math.round(counts[i]/p.length*100):0}%)</li>)}</ul>
  </div></section>
}

export function Dashboard({me}) {
  const [doctors] = useQuery(()=>db.from('doctors').select('id,is_active'))
  const [patients] = useQuery(()=>db.from('patients').select('id'))
  const [appts] = useQuery(()=>db.from('appointments').select('*,patients(full_name)').gte('scheduled_at',today()).order('scheduled_at').limit(6))
  const [treat] = useQuery(()=>db.from('treatments').select('*,patients(full_name),doctors(full_name)').order('treatment_at',{ascending:false}).limit(5))
  const [ops] = useQuery(()=>db.from('operations').select('*,patients(full_name),doctors(full_name)').gte('scheduled_at',today()).order('scheduled_at').limit(4))
  const [care] = useQuery(()=>db.from('care_updates').select().eq('is_done',false).order('created_at',{ascending:false}).limit(5))
  return <>
    <h1>Hello, {me.full_name || 'there'}</h1>
    <div className="stats">{[['Active doctors',doctors.filter(d=>d.is_active).length],['Patients',patients.length],['Upcoming appointments',appts.length]].map(([l,n])=><div className="card" key={l}>{l}<b>{n}</b></div>)}</div>
    <div className="grid">
      <List title="Treatment history" items={treat} render={t=>line(t.patients?.full_name,`${t.treatment}, ${t.doctors?.full_name||'unassigned'}, ${when(t.treatment_at)}`,t.status)}/>
      <List title="Operation schedule" items={ops} render={o=>line(o.patients?.full_name,`${o.procedure}, ${o.doctors?.full_name||'unassigned'}, ${when(o.scheduled_at)}`,o.status)}/>
      <List title="Appointments" items={appts} render={a=>line(a.patients?.full_name,`${a.reason}, ${when(a.scheduled_at)}`,a.status)}/>
      <List title="Care time updates" items={care} render={c=>line(nice(c.type),c.details,'')}/>
      <Analytics/>
    </div>
  </>
}

export function Messages({me}) {
  const [people] = useQuery(()=>db.from('profiles').select('id,full_name,role').neq('role','pending').neq('id',me.id))
  const [msgs,load] = useQuery(()=>db.from('messages').select().order('created_at'))
  const [to,setTo] = useState('')
  const [body,setBody] = useState('')
  const [error,setError] = useState('')
  useEffect(()=>{const t=setInterval(load,5000); return ()=>clearInterval(t)},[])
  const thread = msgs.filter(m=>m.sender_id===to||m.recipient_id===to)
  async function open(id) {
    setTo(id)
    await db.from('messages').update({read_at:new Date().toISOString()}).eq('sender_id',id).eq('recipient_id',me.id).is('read_at',null)
    load()
  }
  async function send(e) {
    e.preventDefault()
    const {error} = await db.from('messages').insert({recipient_id:to,body})
    setError(error?.message||''); if (!error) {setBody(''); load()}
  }
  return <><h1>Messages</h1><div className="chat">
    <section className="card">{people.map(p=>{const n=msgs.filter(m=>m.sender_id===p.id&&!m.read_at).length
      return <button key={p.id} className={to===p.id?'on':''} onClick={()=>open(p.id)}>{p.full_name||p.role}{n>0&&` (${n} new)`}</button>})}
      {!people.length && <p>No other approved staff yet.</p>}</section>
    <section className="card">{to ? <>{thread.map(m=><p key={m.id} className={'msg '+(m.sender_id===me.id?'mine':'')}>{m.body}<small>{when(m.created_at)}</small></p>)}
      <form onSubmit={send}><input aria-label="Message" placeholder="Write a message" required maxLength="4000" value={body} onChange={e=>setBody(e.target.value)}/><button>Send</button></form></> : <p>Choose a colleague to start.</p>}
      {error && <p role="alert">{error}</p>}</section>
  </div></>
}
