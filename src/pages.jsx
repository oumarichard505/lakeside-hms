import React, {useEffect, useRef, useState} from 'react'
import {db, when, nice} from './supabase'
import ReportNotes from './ReportNotes'

function useQuery(build) {
  const [data,setData] = useState([])
  const [error,setError] = useState('')
  const [loaded,setLoaded] = useState(false)
  // On failure keep the last good data; `loaded` stays false until a load has succeeded.
  const load = () => build().then(r=>{
    if (r.error) return setError(r.error.message||'Could not load data.')
    setData(r.data||[]); setError(''); setLoaded(true)
  })
  useEffect(()=>{load()},[])
  return [data,load,error,loaded]
}
const startOfDay = (offset=0) => {const d=new Date(); d.setHours(0,0,0,0); d.setDate(d.getDate()+offset); return d.toISOString()}
const today = () => startOfDay()
const tomorrow = () => startOfDay(1)
function LoadError({errors}) {
  const messages=[...new Set(errors.filter(Boolean))]
  return messages.length ? <p role="alert">Some data could not be loaded, so what you see may be missing or out of date. {messages.join(' ')}</p> : null
}
const saveShift = (doctorId,activeShift) => activeShift
  ? db.from('shift_attendance').update({clock_out_at:new Date().toISOString()}).eq('id',activeShift.id).is('clock_out_at',null).select('id')
  : db.from('shift_attendance').insert({doctor_id:doctorId}).select('id')

function useDoctorIdentity(me) {
  const [doctor,setDoctor] = useState(null)
  const [error,setError] = useState('')
  const [unlinked,setUnlinked] = useState(false)
  useEffect(()=>{
    let active=true, timer
    setDoctor(null); setError(''); setUnlinked(false)
    if (me.role!=='doctor') return ()=>{active=false}
    const check=()=>db.from('doctors').select('id,full_name').eq('profile_id',me.id).maybeSingle().then(({data,error})=>{
      if (!active) return
      setUnlinked(!error&&!data)
      if (data) {setDoctor(data); return setError('')}
      setError(error?error.message:'Your account is not linked to a clinician record. Ask an administrator to link it.')
      timer=setTimeout(check,10000) // unlock by itself once an administrator links it
    })
    check()
    return ()=>{active=false; clearTimeout(timer)}
  },[me.id,me.role])
  return {doctor,error,unlinked}
}

function List({title,items,render,loaded=true}) {
  return <section className="card"><h2>{title}</h2>{items.map(i=><div className="row" key={i.id}>{render(i)}</div>)}{!items.length && <p>{loaded?'Nothing to show yet.':'Not loaded.'}</p>}</section>
}
const line = (a,b,tag) => <><div><b>{a}</b><small>{b}</small></div><span className={'pill '+tag}>{nice(tag)}</span></>

function PatientAcuity({patients,loaded}) {
  const levels = [
    {key:'stable',label:'Stable',color:'#17968e'},
    {key:'observation',label:'Observation',color:'#e4a53a'},
    {key:'critical',label:'Critical',color:'#df6d68'}
  ]
  if (!loaded) return <section className="card acuity-card"><h2>Patient acuity</h2><p>Not loaded.</p></section>
  return <section className="card acuity-card">
    <div className="section-heading"><div><span className="eyebrow">CLINICAL SNAPSHOT</span><h2>Patient acuity</h2></div><span className="subtle">{patients.length} patients</span></div>
    <div className="acuity-chart" role="img" aria-label={`Patient acuity across ${patients.length} patients`}>
      {levels.map(level=>{
        const count=patients.filter(p=>p.condition===level.key).length
        const share=patients.length?Math.round(count/patients.length*100):0
        return <div className="acuity-row" key={level.key}>
          <div className="acuity-label"><i style={{'--level-color':level.color}}/><span>{level.label}</span><strong>{count}</strong></div>
          <div className="acuity-track"><span style={{'--level-color':level.color,'--bar-width':`${share}%`}}/></div>
          <small>{share}%</small>
        </div>
      })}
    </div>
    <div className="acuity-footnote"><span className="pulse-dot"/>Updated from current patient records</div>
  </section>
}

export function Analytics() {
  const [p,,error,loaded] = useQuery(()=>db.from('patients').select('condition'))
  const keys = ['stable','observation','critical'], colors = ['#08716c','#4cbcb6','#5d8d88']
  const counts = keys.map(k=>p.filter(x=>x.condition===k).length)
  if (!loaded) return <section className="card"><h2>Current patient analytics</h2>{error?<LoadError errors={[error]}/>:<p>Loading…</p>}</section>
  let at = 0
  const stops = counts.map((c,i)=>{const from=at; at+=c/(p.length||1)*100; return `${colors[i]} ${from}% ${at}%`})
  return <section className="card"><h2>Current patient analytics</h2><div className="chart">
    <div className="donut" style={{background:p.length?`conic-gradient(${stops})`:'#d5eeeb'}}><div><b>{p.length}</b>patients</div></div>
    <ul>{keys.map((k,i)=><li key={k}><i style={{background:colors[i]}}/>{counts[i]} {k} ({p.length?Math.round(counts[i]/p.length*100):0}%)</li>)}</ul>
  </div></section>
}

export function Dashboard({me}) {
  const [doctors,loadDoctors,doctorsError,doctorsLoaded] = useQuery(()=>db.from('doctors').select('id,is_active'))
  const [patients,loadPatients,patientsError,patientsLoaded] = useQuery(()=>db.from('patients').select('id,condition'))
  const [appts,loadAppts,apptsError,apptsLoaded] = useQuery(()=>db.from('appointments').select('*,patients(full_name)').gte('scheduled_at',today()).lt('scheduled_at',tomorrow()).order('scheduled_at'))
  const [treat,loadTreat,treatError,treatLoaded] = useQuery(()=>db.from('treatments').select('*,patients(full_name),doctors(full_name)').order('treatment_at',{ascending:false}).limit(5))
  const [ops,loadOps,opsError,opsLoaded] = useQuery(()=>db.from('operations').select('*,patients(full_name),doctors(full_name)').gte('scheduled_at',today()).order('scheduled_at').limit(4))
  const [care,loadCare,careError,careLoaded] = useQuery(()=>db.from('care_updates').select().eq('is_done',false).order('created_at',{ascending:false}).limit(5))
  const [refreshing,setRefreshing] = useState(false)
  async function refresh() {
    setRefreshing(true)
    try {
      await Promise.all([loadDoctors(),loadPatients(),loadAppts(),loadTreat(),loadOps(),loadCare()])
    } finally {
      setRefreshing(false)
    }
  }
  useEffect(()=>{const timer=setInterval(refresh,60000); return ()=>clearInterval(timer)},[])
  const hour=new Date().getHours()
  const greeting=hour<12?'Good morning':hour<18?'Good afternoon':'Good evening'
  const dateLabel=new Intl.DateTimeFormat(undefined,{weekday:'long',month:'long',day:'numeric'}).format(new Date())
  return <>
    <div className="dashboard">
      <section className="welcome-banner">
        <div><span className="eyebrow">CLINICAL OVERVIEW · {dateLabel}</span><h1>{greeting}, {me.full_name?.split(' ')[0]||'there'}</h1><p>Here’s what’s happening across your care team today.</p></div>
        <button className="refresh-button" onClick={refresh} disabled={refreshing}><span className={refreshing?'spin':''}>↻</span>{refreshing?'Refreshing':'Refresh data'}</button>
      </section>
      <LoadError errors={[doctorsError,patientsError,apptsError,treatError,opsError,careError]}/>
      <div className="stats">
        {[
          {label:'Registered patients',value:patientsLoaded?patients.length:'—',note:'Across all care',icon:'♡',tone:'teal'},
          {label:'Active doctors',value:doctorsLoaded?doctors.filter(d=>d.is_active).length:'—',note:'Available clinicians',icon:'✚',tone:'blue'},
          {label:'Today’s appointments',value:apptsLoaded?appts.length:'—',note:'Scheduled today',icon:'◷',tone:'amber'}
        ].map((item,index)=><div className={`stat-card ${item.tone}`} key={item.label} style={{'--card-order':index}}>
          <div className="stat-top"><span>{item.label}</span><i>{item.icon}</i></div><strong className="stat-value">{item.value}</strong><small>{item.note}</small>
        </div>)}
      </div>
      <div className="dashboard-grid">
        <PatientAcuity patients={patients} loaded={patientsLoaded}/>
        <List title="Today’s appointments" items={appts.slice(0,5)} loaded={apptsLoaded} render={a=>line(a.patients?.full_name,`${a.reason}, ${when(a.scheduled_at)}`,a.status)}/>
        <List title="Operation schedule" items={ops} loaded={opsLoaded} render={o=>line(o.patients?.full_name,`${o.procedure}, ${o.doctors?.full_name||'unassigned'}, ${when(o.scheduled_at)}`,o.status)}/>
        <List title="Care updates" items={care} loaded={careLoaded} render={c=>line(nice(c.type),c.details,'')}/>
        <List title="Recent treatments" items={treat} loaded={treatLoaded} render={t=>line(t.patients?.full_name,`${t.treatment}, ${t.doctors?.full_name||'unassigned'}, ${when(t.treatment_at)}`,t.status)}/>
      </div>
    </div>
  </>
}

export function DoctorDashboard({me,onNavigate}) {
  const {doctor,error:identityError,unlinked} = useDoctorIdentity(me)
  const [patients,setPatients] = useState([])
  const [appointments,setAppointments] = useState([])
  const [shifts,setShifts] = useState([])
  const [leaves,setLeaves] = useState([])
  const [error,setError] = useState('')
  const [loading,setLoading] = useState(false)
  const [loaded,setLoaded] = useState(false)
  const [busy,setBusy] = useState(false)
  async function load() {
    setLoading(true); setError('')
    const results=await Promise.all([
      db.from('patients').select('id,full_name,condition').order('full_name').limit(100),
      db.from('appointments').select('id,reason,status,scheduled_at,patients(full_name)').gte('scheduled_at',today()).lt('scheduled_at',tomorrow()).order('scheduled_at'),
      db.from('shift_attendance').select('id,clock_in_at,clock_out_at').order('clock_in_at',{ascending:false}).limit(1),
      db.from('leave_requests').select('id,status,starts_on,ends_on').order('created_at',{ascending:false}).limit(5)
    ])
    const failed=results.find(r=>r.error)
    if (failed) setError(failed.error.message)
    else {
      setPatients(results[0].data||[])
      setAppointments(results[1].data||[])
      setShifts(results[2].data||[])
      setLeaves(results[3].data||[])
      setLoaded(true)
    }
    setLoading(false)
  }
  useEffect(()=>{if(doctor) load()},[doctor?.id])
  const activeShift=shifts.find(s=>!s.clock_out_at)
  async function toggleShift() {
    if (!doctor) return
    setBusy(true); setError('')
    const result=await saveShift(doctor.id,activeShift)
    if (result.error) setError(result.error.message)
    else if (!result.data?.length) setError('Your shift status changed. Refresh and try again.')
    else await load()
    setBusy(false)
  }
  if (unlinked) return <section className="card setup-card"><h2>Your account is almost ready</h2>
    <p>An administrator still needs to set up your clinician record. Until then you can’t add patients or appointments, clock in, or request leave.</p>
    <p>You can use Messages now. This page will open by itself when your record is ready.</p>
    <button onClick={()=>onNavigate('Messages')}>Message an administrator</button></section>
  if (identityError) return <section className="card"><h2>Clinician account setup</h2><p role="alert">{identityError}</p></section>
  return <div className="dashboard">
    <section className="welcome-banner">
      <div><span className="eyebrow">CLINICAL WORKSPACE</span><h1>Welcome, {me.full_name?.split(' ')[0]||'Doctor'}</h1><p>Your patients, appointments, and shift at a glance.</p></div>
      <button className="refresh-button" onClick={load} disabled={!doctor||loading}><span className={loading?'spin':''}>↻</span>{loading?'Refreshing':'Refresh data'}</button>
    </section>
    {error&&<p role="alert">{error}</p>}
    <div className="stats">
      {[['My patients',patients.length,'Assigned to you','♡'],['Today’s appointments',appointments.length,'Scheduled today','◷'],['Leave requests',leaves.filter(l=>l.status==='pending').length,'Awaiting review','▤']].map(([label,value,note,icon],index)=><div className="stat-card" key={label} style={{'--card-order':index}}><div className="stat-top"><span>{label}</span><i>{icon}</i></div><strong className="stat-value">{loaded?value:'—'}</strong><small>{note}</small></div>)}
    </div>
    <section className="card shift-banner">
      <div><span className="eyebrow">SHIFT STATUS</span><h2>{!loaded?'Shift status not loaded':activeShift?'You are checked in':'You are off shift'}</h2>{activeShift&&<small>Started {when(activeShift.clock_in_at)}</small>}</div>
      <button onClick={toggleShift} disabled={!doctor||!loaded||busy||loading}>{busy?'Updating…':activeShift?'Clock out':'Clock in'}</button>
    </section>
    <div className="doctor-actions">
      <button onClick={()=>onNavigate('Patients')}>＋ Add patient</button>
      <button onClick={()=>onNavigate('Appointments')}>＋ Create appointment</button>
      <button className="secondary-action" onClick={()=>onNavigate('Leave')}>Request leave</button>
      <button className="secondary-action" onClick={()=>onNavigate('Reports')}>View reports</button>
    </div>
    <div className="dashboard-grid">
      <List title="Today’s appointments" items={appointments.slice(0,6)} loaded={loaded} render={a=>line(a.patients?.full_name,`${a.reason}, ${when(a.scheduled_at)}`,a.status)}/>
      <List title="My patients" items={patients.slice(0,6)} loaded={loaded} render={p=>line(p.full_name,nice(p.condition),p.condition)}/>
    </div>
  </div>
}

export function Attendance({me}) {
  const {doctor,error:identityError} = useDoctorIdentity(me)
  const [rows,setRows] = useState([])
  const [error,setError] = useState('')
  const [busy,setBusy] = useState(false)
  async function load() {
    const {data,error}=await db.from('shift_attendance').select('id,doctor_id,clock_in_at,clock_out_at,doctors(full_name)').order('clock_in_at',{ascending:false}).limit(50)
    if (error) setError(error.message)
    else {setRows(data||[]);setError('')}
  }
  useEffect(()=>{load()},[])
  const active=rows.find(r=>!r.clock_out_at)
  async function toggleShift() {
    if (!doctor) return
    setBusy(true); setError('')
    const result=await saveShift(doctor.id,active)
    if (result.error) setError(result.error.message)
    else if (!result.data?.length) setError('Your shift status changed. Refresh and try again.')
    else await load()
    setBusy(false)
  }
  return <>
    <div className="page-heading"><div><span className="eyebrow">STAFF OPERATIONS</span><h1>Shift attendance</h1></div><button className="refresh-button" onClick={load}>Refresh</button></div>
    {me.role==='doctor'&&<section className="card shift-banner"><div><span className="eyebrow">YOUR SHIFT</span><h2>{active?'You are checked in':'You are off shift'}</h2>{active&&<small>Started {when(active.clock_in_at)}</small>}</div><button onClick={toggleShift} disabled={!doctor||busy||!!identityError}>{busy?'Updating…':active?'Clock out':'Clock in'}</button></section>}
    {identityError&&<p role="alert">{identityError}</p>}{error&&<p role="alert">{error}</p>}
    <section className="card"><h2>{me.role==='admin'?'Recent staff shifts':'Your recent shifts'}</h2>
      <div className="record-list">{rows.map(r=><div className="row" key={r.id}><div><b>{r.doctors?.full_name||'Clinician'}</b><small>In {when(r.clock_in_at)}{r.clock_out_at?` · Out ${when(r.clock_out_at)}`:' · On shift'}</small></div><span className={'pill '+(r.clock_out_at?'':'in_preparation')}>{r.clock_out_at?'Complete':'Active'}</span></div>)}
      {!rows.length&&<p>No shift records yet.</p>}</div>
    </section>
  </>
}

export function LeaveRequests({me}) {
  const {doctor,error:identityError} = useDoctorIdentity(me)
  const [rows,setRows] = useState([])
  const [form,setForm] = useState({starts_on:'',ends_on:'',reason:''})
  const [error,setError] = useState('')
  const [busy,setBusy] = useState(false)
  async function load() {
    const {data,error}=await db.from('leave_requests').select('id,doctor_id,starts_on,ends_on,reason,status,created_at,reviewed_at,doctors(full_name)').order('created_at',{ascending:false})
    if (error) setError(error.message)
    else {setRows(data||[]);setError('')}
  }
  useEffect(()=>{load()},[])
  async function submit(e) {
    e.preventDefault();setError('')
    if (!doctor) return setError(identityError||'Your clinician account is still loading.')
    setBusy(true)
    const {error}=await db.from('leave_requests').insert({...form,doctor_id:doctor.id})
    if (error) setError(error.message)
    else {setForm({starts_on:'',ends_on:'',reason:''});await load()}
    setBusy(false)
  }
  async function review(id,status) {
    setError('')
    const {error}=await db.from('leave_requests').update({status,reviewed_by:me.id,reviewed_at:new Date().toISOString()}).eq('id',id).eq('status','pending')
    if (error) setError(error.message)
    else await load()
  }
  return <>
    <div className="page-heading"><div><span className="eyebrow">STAFF OPERATIONS</span><h1>Leave requests</h1></div><button className="refresh-button" onClick={load}>Refresh</button></div>
    {me.role==='doctor'&&<form className="card leave-form" onSubmit={submit}>
      <h2>Request time off</h2>
      <label>Start date<input type="date" required value={form.starts_on} onChange={e=>setForm({...form,starts_on:e.target.value})}/></label>
      <label>End date<input type="date" required min={form.starts_on||undefined} value={form.ends_on} onChange={e=>setForm({...form,ends_on:e.target.value})}/></label>
      <label className="leave-reason">Reason<textarea required maxLength="2000" value={form.reason} onChange={e=>setForm({...form,reason:e.target.value})}/></label>
      <button disabled={busy||!doctor}>{busy?'Submitting…':'Submit request'}</button>
    </form>}
    {identityError&&me.role==='doctor'&&<p role="alert">{identityError}</p>}{error&&<p role="alert">{error}</p>}
    <section className="card"><h2>{me.role==='admin'?'Staff requests':'Your requests'}</h2>
      {rows.map(r=><div className="leave-row" key={r.id}><div><b>{r.doctors?.full_name||'Clinician'}</b><small>{r.starts_on} to {r.ends_on} · {r.reason}</small></div>
        <span className={'pill '+(r.status==='pending'?'pending':'')}>{r.status}</span>
        {me.role==='admin'&&r.status==='pending'&&<div className="review-actions"><button onClick={()=>review(r.id,'approved')}>Approve</button><button className="reject-button" onClick={()=>review(r.id,'rejected')}>Decline</button></div>}
      </div>)}
      {!rows.length&&<p>No leave requests yet.</p>}
    </section>
  </>
}

export function Reports({me}) {
  const [report,setReport] = useState(null)
  const [error,setError] = useState('')
  async function load() {
    setError('')
    const results=await Promise.all([
      db.from('patients').select('condition'),
      db.from('appointments').select('status'),
      db.from('shift_attendance').select('clock_in_at,clock_out_at'),
      db.from('leave_requests').select('status')
    ])
    const failed=results.find(r=>r.error)
    if (failed) setError(failed.error.message)
    else setReport({patients:results[0].data||[],appointments:results[1].data||[],shifts:results[2].data||[],leaves:results[3].data||[]})
  }
  useEffect(()=>{load()},[])
  const counts=(items,key)=>items.reduce((all,item)=>({...all,[item[key]]:(all[item[key]]||0)+1}),{})
  const hours=report?.shifts.reduce((total,shift)=>total+(shift.clock_out_at?Math.max(0,new Date(shift.clock_out_at)-new Date(shift.clock_in_at))/3600000:0),0)||0
  return <>
    <div className="page-heading"><div><span className="eyebrow">REPORTING</span><h1>Clinical & staffing reports</h1><p>Live summary based on records available to your account.</p></div><div className="report-actions"><button className="refresh-button" onClick={load}>Refresh</button><button onClick={()=>window.print()}>Print report</button></div></div>
    {error&&<p role="alert">{error}</p>}
    {report&&<div className="report-grid">
      <section className="card"><h2>Patient summary</h2><strong className="report-total">{report.patients.length}</strong><small>Accessible patient records</small>{Object.entries(counts(report.patients,'condition')).map(([status,count])=><div className="report-line" key={status}><span>{nice(status)}</span><b>{count}</b></div>)}</section>
      <section className="card"><h2>Appointments</h2><strong className="report-total">{report.appointments.length}</strong><small>Accessible appointments</small>{Object.entries(counts(report.appointments,'status')).map(([status,count])=><div className="report-line" key={status}><span>{nice(status)}</span><b>{count}</b></div>)}</section>
      <section className="card"><h2>Shift attendance</h2><strong className="report-total">{report.shifts.length}</strong><small>{hours.toFixed(1)} recorded hours</small><div className="report-line"><span>Open shifts</span><b>{report.shifts.filter(s=>!s.clock_out_at).length}</b></div></section>
      <section className="card"><h2>Leave requests</h2><strong className="report-total">{report.leaves.length}</strong><small>Accessible requests</small>{Object.entries(counts(report.leaves,'status')).map(([status,count])=><div className="report-line" key={status}><span>{nice(status)}</span><b>{count}</b></div>)}</section>
    </div>}
    <ReportNotes me={me}/>
  </>
}

export function DoctorAccess() {
  const [doctors,setDoctors] = useState([])
  const [profiles,setProfiles] = useState([])
  const [error,setError] = useState('')
  const [busy,setBusy] = useState('')
  async function load() {
    setError('')
    const [doctorResult,profileResult]=await Promise.all([
      db.from('doctors').select('id,full_name,specialty,profile_id').order('full_name'),
      db.from('profiles').select('id,full_name').eq('role','doctor').order('full_name')
    ])
    if (doctorResult.error||profileResult.error) setError(doctorResult.error?.message||profileResult.error?.message)
    else {setDoctors(doctorResult.data||[]);setProfiles(profileResult.data||[])}
  }
  useEffect(()=>{load()},[])
  async function assign(doctorId,profileId) {
    setBusy(doctorId);setError('')
    const {error}=await db.from('doctors').update({profile_id:profileId||null}).eq('id',doctorId)
    if (error) setError(error.message)
    else await load()
    setBusy('')
  }
  const linked=doctors.map(d=>d.profile_id).filter(Boolean)
  return <>
    <div className="page-heading"><div><span className="eyebrow">ADMINISTRATION</span><h1>Doctor account access</h1><p>Link each approved doctor login to their clinician record.</p></div><button className="refresh-button" onClick={load}>Refresh</button></div>
    {error&&<p role="alert">{error}</p>}
    <section className="card"><h2>Clinician accounts</h2>
      {doctors.map(d=><div className="doctor-link-row" key={d.id}><div><b>{d.full_name}</b><small>{d.specialty||'Clinician'} · {d.profile_id?'Linked':'Not linked'}</small></div>
        <select aria-label={`Login account for ${d.full_name}`} value={d.profile_id||''} disabled={busy===d.id} onChange={e=>assign(d.id,e.target.value)}>
          <option value="">No account linked</option>{profiles.filter(p=>!linked.includes(p.id)||p.id===d.profile_id).map(p=><option key={p.id} value={p.id}>{p.full_name||p.id}</option>)}
        </select>
      </div>)}
      {!doctors.length&&<p>No clinician records found.</p>}
    </section>
  </>
}

export function Messages({me,chatWith,onRead}) {
  const [people,,peopleError,peopleLoaded] = useQuery(()=>db.from('profiles').select('id,full_name,role').neq('role','pending').neq('id',me.id))
  const [msgs,load,msgsError] = useQuery(()=>db.from('messages').select().order('created_at'))
  const [to,setTo] = useState('')
  const [body,setBody] = useState('')
  const [error,setError] = useState('')
  useEffect(()=>{const t=setInterval(load,5000); return ()=>clearInterval(t)},[])
  const thread = msgs.filter(m=>m.sender_id===to||m.recipient_id===to)
  useEffect(()=>{if (chatWith) setTo(chatWith.id)},[chatWith])
  // Mark the open conversation as read, including messages that arrive while it is open.
  const marked = useRef(new Set())
  useEffect(()=>{
    const fresh=msgs.filter(m=>m.sender_id===to&&m.recipient_id===me.id&&!m.read_at&&!marked.current.has(m.id)).map(m=>m.id)
    if (!to || !fresh.length || document.hidden) return
    fresh.forEach(id=>marked.current.add(id)) // try each message once
    db.from('messages').update({read_at:new Date().toISOString()}).eq('sender_id',to).eq('recipient_id',me.id).is('read_at',null).then(({error})=>{
      if (error) fresh.forEach(id=>marked.current.delete(id))
      else {load(); onRead?.()}
    })
  },[msgs,to])
  async function send(e) {
    e.preventDefault()
    const {error} = await db.from('messages').insert({recipient_id:to,body})
    setError(error?.message||''); if (!error) {setBody(''); load()}
  }
  return <><h1>Messages</h1><LoadError errors={[peopleError,msgsError]}/><div className="chat">
    <section className="card">{people.map(p=>{const n=msgs.filter(m=>m.sender_id===p.id&&m.recipient_id===me.id&&!m.read_at).length
      return <button key={p.id} className={to===p.id?'on':''} onClick={()=>setTo(p.id)}>{p.full_name||p.role}{n>0&&` (${n} new)`}</button>})}
      {peopleLoaded && !people.length && <p>No other approved staff yet.</p>}</section>
    <section className="card">{to ? <>{thread.map(m=><p key={m.id} className={'msg '+(m.sender_id===me.id?'mine':'')}>{m.body}<small>{when(m.created_at)}</small></p>)}
      <form onSubmit={send}><input aria-label="Message" placeholder="Write a message" required maxLength="4000" value={body} onChange={e=>setBody(e.target.value)}/><button>Send</button></form></> : <p>Choose a colleague to start.</p>}
      {error && <p role="alert">{error}</p>}</section>
  </div></>
}
