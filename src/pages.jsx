import React, {useEffect, useRef, useState} from 'react'
import {db, all, when, nice} from './supabase'
import ReportNotes from './ReportNotes'
import {useNow, nextAppointment, Icon, Hero, StatCard, DaySchedule, AcuityRing, Feed, ShiftTimer, acuitySplit, acuityNote, visitMeter, visitNote} from './dashboardParts'
import {PageHero, Person, Avatar, Empty, ReportCard, tone} from './pageParts'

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

const visit = a => ({name:a.patients?.full_name||'Patient',detail:a.reason,at:a.scheduled_at,tag:a.status})

export function Analytics() {
  const [p,,error,loaded] = useQuery(()=>all('patients','condition'))
  return <><PageHero icon="chart" eyebrow="OVERVIEW" title="Analytics" text="How your patients are doing right now."/>
    {loaded ? <div className="analytics"><AcuityRing title="Current patient analytics" patients={p} loaded/></div>
      : <section className="card"><h2>Current patient analytics</h2>{error?<LoadError errors={[error]}/>:<p>Loading…</p>}</section>}</>
}

export function Dashboard({me}) {
  const [doctors,loadDoctors,doctorsError,doctorsLoaded] = useQuery(()=>all('doctors','id,is_active'))
  const [patients,loadPatients,patientsError,patientsLoaded] = useQuery(()=>all('patients','id,condition'))
  const [appts,loadAppts,apptsError,apptsLoaded] = useQuery(()=>all('appointments','*,patients(full_name)',q=>q.gte('scheduled_at',today()).lt('scheduled_at',tomorrow()).order('scheduled_at')))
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
  const now=useNow(30000), hour=now.getHours()
  const greeting=hour<12?'Good morning':hour<18?'Good afternoon':'Good evening'
  const dateLabel=new Intl.DateTimeFormat(undefined,{weekday:'long',month:'long',day:'numeric'}).format(now)
  const activeDoctors=doctors.filter(d=>d.is_active).length
  return <>
    <div className="dashboard">
      <Hero eyebrow={`CLINICAL OVERVIEW · ${dateLabel}`} title={`${greeting}, ${me.full_name?.split(' ')[0]||'there'}`} text="Here’s what’s happening across your care team today." appointments={appts} loaded={apptsLoaded} now={now}>
        <button className="refresh-button" onClick={refresh} disabled={refreshing}><span className={refreshing?'spin':''}>↻</span>{refreshing?'Refreshing':'Refresh data'}</button>
      </Hero>
      <LoadError errors={[doctorsError,patientsError,apptsError,treatError,opsError,careError]}/>
      <div className="stats">
        <StatCard order={0} tone="teal" icon="patients" label="Registered patients" value={patients.length} loaded={patientsLoaded} note={patientsLoaded?acuityNote(patients):'Across all care'} split={acuitySplit(patients)}/>
        <StatCard order={1} tone="blue" icon="doctors" label="Active doctors" value={activeDoctors} loaded={doctorsLoaded} note={doctorsLoaded?`Of ${doctors.length} on record`:'Available clinicians'} meter={{done:activeDoctors,of:doctors.length}}/>
        <StatCard order={2} tone="amber" icon="calendar" label="Today’s appointments" value={appts.length} loaded={apptsLoaded} note={apptsLoaded?visitNote(appts,now):'Scheduled today'} meter={visitMeter(appts,now)}/>
      </div>
      <div className="dash-main">
        <DaySchedule items={appts} loaded={apptsLoaded} now={now}/>
        <AcuityRing patients={patients} loaded={patientsLoaded}/>
      </div>
      <div className="dashboard-grid">
        <Feed title="Today’s appointments" icon="calendar" items={appts.slice(0,5)} loaded={apptsLoaded} entry={visit} nextId={nextAppointment(appts,now)?.id}/>
        <Feed title="Operation schedule" icon="operation" items={ops} loaded={opsLoaded} entry={o=>({name:o.patients?.full_name||'Patient',detail:`${o.procedure}, ${o.doctors?.full_name||'unassigned'}`,at:o.scheduled_at,tag:o.status})}/>
        <Feed title="Care updates" icon="care" items={care} loaded={careLoaded} entry={c=>({name:nice(c.type),detail:c.details,icon:'care'})}/>
        <Feed title="Recent treatments" icon="patients" items={treat} loaded={treatLoaded} entry={t=>({name:t.patients?.full_name||'Patient',detail:`${t.treatment}, ${t.doctors?.full_name||'unassigned'}`,at:t.treatment_at,tag:t.status})}/>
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
  const now = useNow(30000)
  async function load() {
    setLoading(true); setError('')
    const results=await Promise.all([
      all('patients','id,full_name,condition',q=>q.order('full_name')),
      all('appointments','id,reason,status,scheduled_at,patients(full_name)',q=>q.gte('scheduled_at',today()).lt('scheduled_at',tomorrow()).order('scheduled_at')),
      db.from('shift_attendance').select('id,clock_in_at,clock_out_at').order('clock_in_at',{ascending:false}).limit(1),
      all('leave_requests','id,status')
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
    <Hero eyebrow="CLINICAL WORKSPACE" title={`Welcome, ${me.full_name?.split(' ')[0]||'Doctor'}`} text="Your patients, appointments, and shift at a glance." appointments={appointments} loaded={loaded} now={now}>
      <button className="refresh-button" onClick={load} disabled={!doctor||loading}><span className={loading?'spin':''}>↻</span>{loading?'Refreshing':'Refresh data'}</button>
    </Hero>
    {error&&<p role="alert">{error}</p>}
    <div className="stats">
      <StatCard order={0} tone="teal" icon="patients" label="My patients" value={patients.length} loaded={loaded} note={loaded?acuityNote(patients):'Assigned to you'} split={acuitySplit(patients)}/>
      <StatCard order={1} tone="amber" icon="calendar" label="Today’s appointments" value={appointments.length} loaded={loaded} note={loaded?visitNote(appointments,now):'Scheduled today'} meter={visitMeter(appointments,now)}/>
      <StatCard order={2} tone="blue" icon="leave" label="Leave requests" value={leaves.filter(l=>l.status==='pending').length} loaded={loaded} note="Awaiting review"/>
    </div>
    <section className={'card shift-banner'+(activeShift?' on-shift':'')}>
      <div className="shift-state">{activeShift&&<span className="pulse-dot"/>}<div><span className="eyebrow">SHIFT STATUS</span><h2>{!loaded?'Shift status not loaded':activeShift?'You are checked in':'You are off shift'}</h2>{activeShift&&<small>Started {when(activeShift.clock_in_at)}</small>}</div></div>
      {activeShift&&<ShiftTimer since={activeShift.clock_in_at}/>}
      <button onClick={toggleShift} disabled={!doctor||!loaded||busy||loading}>{busy?'Updating…':activeShift?'Clock out':'Clock in'}</button>
    </section>
    <div className="doctor-actions">
      <button onClick={()=>onNavigate('Patients')}><Icon name="addPatient"/>Add patient</button>
      <button onClick={()=>onNavigate('Appointments')}><Icon name="calendar"/>Create appointment</button>
      <button className="secondary-action" onClick={()=>onNavigate('Leave')}><Icon name="leave"/>Request leave</button>
      <button className="secondary-action" onClick={()=>onNavigate('Reports')}><Icon name="report"/>View reports</button>
    </div>
    <div className="dash-main">
      <DaySchedule items={appointments} loaded={loaded} now={now}/>
      <AcuityRing title="My patients’ acuity" patients={patients} loaded={loaded}/>
    </div>
    <div className="dashboard-grid">
      <Feed title="Today’s appointments" icon="calendar" items={appointments.slice(0,6)} loaded={loaded} entry={visit} nextId={nextAppointment(appointments,now)?.id}/>
      <Feed title="My patients" icon="patients" items={patients.slice(0,6)} loaded={loaded} entry={p=>({name:p.full_name,tag:p.condition})}/>
    </div>
  </div>
}

const worked = r => {const m=Math.max(0,Math.round((new Date(r.clock_out_at)-new Date(r.clock_in_at))/60000)); return `${Math.floor(m/60)} h ${m%60} min`}
const daysOff = r => {const n=Math.round((new Date(r.ends_on)-new Date(r.starts_on))/864e5)+1; return n>0?`${n} day${n===1?'':'s'}`:''}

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
    <PageHero icon="clock" eyebrow="STAFF OPERATIONS" title="Shift attendance" text="Who is on shift, and the hours already worked."><button className="refresh-button" onClick={load}>Refresh</button></PageHero>
    {me.role==='doctor'&&<section className={'card shift-banner'+(active?' on-shift':'')}><div className="shift-state">{active&&<span className="pulse-dot"/>}<div><span className="eyebrow">YOUR SHIFT</span><h2>{active?'You are checked in':'You are off shift'}</h2>{active&&<small>Started {when(active.clock_in_at)}</small>}</div></div>{active&&<ShiftTimer since={active.clock_in_at}/>}<button onClick={toggleShift} disabled={!doctor||busy||!!identityError}>{busy?'Updating…':active?'Clock out':'Clock in'}</button></section>}
    {identityError&&<p role="alert">{identityError}</p>}{error&&<p role="alert">{error}</p>}
    <section className="card"><div className="feed-head"><i><Icon name="clock"/></i><h2>{me.role==='admin'?'Recent staff shifts':'Your recent shifts'}</h2></div>
      <div className="record-list">{rows.map(r=><div className="row" key={r.id}><Person name={r.doctors?.full_name||'Clinician'}><small>In {when(r.clock_in_at)}{r.clock_out_at?` · Out ${when(r.clock_out_at)}`:' · On shift'}</small></Person><div className="row-end">{r.clock_out_at&&<span>{worked(r)}</span>}<span className={'pill '+(r.clock_out_at?'':'in_preparation')}>{r.clock_out_at?'Complete':'Active'}</span></div></div>)}
      {!rows.length&&<Empty icon="clock">No shift records yet.</Empty>}</div>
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
    const {data,error}=await all('leave_requests','id,doctor_id,starts_on,ends_on,reason,status,created_at,reviewed_at,doctors(full_name)',q=>q.order('created_at',{ascending:false}))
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
    <PageHero icon="leave" eyebrow="STAFF OPERATIONS" title="Leave requests" text="Time off requested, approved and declined."><button className="refresh-button" onClick={load}>Refresh</button></PageHero>
    {me.role==='doctor'&&<form className="card leave-form" onSubmit={submit}>
      <h2 className="form-title"><i><Icon name="leave"/></i>Request time off</h2>
      <label>Start date<input type="date" required value={form.starts_on} onChange={e=>setForm({...form,starts_on:e.target.value})}/></label>
      <label>End date<input type="date" required min={form.starts_on||undefined} value={form.ends_on} onChange={e=>setForm({...form,ends_on:e.target.value})}/></label>
      <label className="leave-reason">Reason<textarea required maxLength="2000" value={form.reason} onChange={e=>setForm({...form,reason:e.target.value})}/></label>
      <button disabled={busy||!doctor}>{busy?'Submitting…':'Submit request'}</button>
    </form>}
    {identityError&&me.role==='doctor'&&<p role="alert">{identityError}</p>}{error&&<p role="alert">{error}</p>}
    <section className="card"><div className="feed-head"><i><Icon name="calendar"/></i><h2>{me.role==='admin'?'Staff requests':'Your requests'}</h2></div>
      {rows.map(r=><div className="leave-row" key={r.id}><Person name={r.doctors?.full_name||'Clinician'}><small>{r.starts_on} to {r.ends_on}{daysOff(r)&&` (${daysOff(r)})`} · {r.reason}</small></Person>
        <span className={'pill'+tone(r.status)}>{r.status}</span>
        {me.role==='admin'&&r.status==='pending'&&<div className="review-actions"><button onClick={()=>review(r.id,'approved')}>Approve</button><button className="reject-button" onClick={()=>review(r.id,'rejected')}>Decline</button></div>}
      </div>)}
      {!rows.length&&<Empty icon="leave">No leave requests yet.</Empty>}
    </section>
  </>
}

export function Reports({me}) {
  const [report,setReport] = useState(null)
  const [error,setError] = useState('')
  async function load() {
    setError('')
    const results=await Promise.all([
      all('patients','condition'),
      all('appointments','status'),
      all('shift_attendance','clock_in_at,clock_out_at'),
      all('leave_requests','status')
    ])
    const failed=results.find(r=>r.error)
    if (failed) setError(failed.error.message)
    else setReport({patients:results[0].data||[],appointments:results[1].data||[],shifts:results[2].data||[],leaves:results[3].data||[]})
  }
  useEffect(()=>{load()},[])
  const counts=(items,key)=>items.reduce((all,item)=>({...all,[item[key]]:(all[item[key]]||0)+1}),{})
  const hours=report?.shifts.reduce((total,shift)=>total+(shift.clock_out_at?Math.max(0,new Date(shift.clock_out_at)-new Date(shift.clock_in_at))/3600000:0),0)||0
  return <>
    <PageHero icon="report" eyebrow="REPORTING" title="Clinical & staffing reports" text="Live summary based on records available to your account."><div className="report-actions"><button className="refresh-button" onClick={load}>Refresh</button><button onClick={()=>window.print()}>Print report</button></div></PageHero>
    {error&&<p role="alert">{error}</p>}
    {report&&<div className="report-grid">
      <ReportCard title="Patient summary" icon="patients" total={report.patients.length} note="Accessible patient records" lines={Object.entries(counts(report.patients,'condition'))}/>
      <ReportCard title="Appointments" icon="calendar" total={report.appointments.length} note="Accessible appointments" lines={Object.entries(counts(report.appointments,'status'))}/>
      <ReportCard title="Shift attendance" icon="clock" total={report.shifts.length} note={`${hours.toFixed(1)} recorded hours`} lines={[['Open shifts',report.shifts.filter(s=>!s.clock_out_at).length]]}/>
      <ReportCard title="Leave requests" icon="leave" total={report.leaves.length} note="Accessible requests" lines={Object.entries(counts(report.leaves,'status'))}/>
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
      all('doctors','id,full_name,specialty,profile_id',q=>q.order('full_name')),
      all('profiles','id,full_name',q=>q.eq('role','doctor').order('full_name'))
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
    <PageHero icon="key" eyebrow="ADMINISTRATION" title="Doctor account access" text="Link each approved doctor login to their clinician record.">{doctors.length>0&&<span className="hero-count"><b>{linked.length}</b>of {doctors.length} linked</span>}<button className="refresh-button" onClick={load}>Refresh</button></PageHero>
    {error&&<p role="alert">{error}</p>}
    <section className="card"><div className="feed-head"><i><Icon name="doctors"/></i><h2>Clinician accounts</h2></div>
      {doctors.map(d=><div className="doctor-link-row" key={d.id}><Person name={d.full_name}><small>{d.specialty||'Clinician'} · {d.profile_id?'Linked':'Not linked'}</small></Person>
        <select aria-label={`Login account for ${d.full_name}`} value={d.profile_id||''} disabled={busy===d.id} onChange={e=>assign(d.id,e.target.value)}>
          <option value="">No account linked</option>{profiles.filter(p=>!linked.includes(p.id)||p.id===d.profile_id).map(p=><option key={p.id} value={p.id}>{p.full_name||p.id}</option>)}
        </select>
      </div>)}
      {!doctors.length&&<Empty icon="doctors">No clinician records found.</Empty>}
    </section>
  </>
}

export function Messages({me,chatWith,onRead}) {
  const [people,,peopleError,peopleLoaded] = useQuery(()=>all('profiles','id,full_name,role',q=>q.neq('role','pending').neq('id',me.id).order('full_name')))
  const [unread,loadUnread,unreadError] = useQuery(()=>all('messages','id,sender_id',q=>q.eq('recipient_id',me.id).is('read_at',null)))
  const [to,setTo] = useState('')
  const [body,setBody] = useState('')
  const [error,setError] = useState('')
  // Only the open conversation is loaded, newest messages first in line; older ones on request.
  const [chat,setChat] = useState({with:'',items:[],total:0})
  const [threadError,setThreadError] = useState('')
  const [size,setSize] = useState(100)
  const latest = useRef(0)
  async function loadThread() {
    const request=++latest.current
    if (!to) return
    const {data,error,total}=await all('messages','*',q=>q.or(`and(sender_id.eq.${to},recipient_id.eq.${me.id}),and(sender_id.eq.${me.id},recipient_id.eq.${to})`).order('created_at',{ascending:false}),size)
    if (request!==latest.current) return // a newer load has started
    setThreadError(error?.message||'')
    if (!error) setChat({with:to,items:data.reverse(),total})
  }
  const load = () => {loadThread(); loadUnread()}
  const open = id => {if (id!==to) {setTo(id); setSize(100)}}
  useEffect(()=>{loadThread(); const t=setInterval(load,5000); return ()=>{latest.current++; clearInterval(t)}},[to,size])
  const thread = chat.with===to?chat.items:[]
  const partner = people.find(p=>p.id===to)
  useEffect(()=>{if (chatWith) open(chatWith.id)},[chatWith])
  // Mark the open conversation as read, including messages that arrive while it is open.
  const marked = useRef(new Set())
  useEffect(()=>{
    const fresh=thread.filter(m=>m.sender_id===to&&m.recipient_id===me.id&&!m.read_at&&!marked.current.has(m.id)).map(m=>m.id)
    if (!to || !fresh.length || document.hidden) return
    fresh.forEach(id=>marked.current.add(id)) // try each message once
    db.from('messages').update({read_at:new Date().toISOString()}).eq('sender_id',to).eq('recipient_id',me.id).is('read_at',null).then(({error})=>{
      if (error) fresh.forEach(id=>marked.current.delete(id))
      else {load(); onRead?.()}
    })
  },[chat,to])
  async function send(e) {
    e.preventDefault()
    const {error} = await db.from('messages').insert({recipient_id:to,body})
    setError(error?.message||''); if (!error) {setBody(''); load()}
  }
  return <><PageHero icon="message" eyebrow="WORKSPACE" title="Messages" text="Private conversations with your colleagues."/><LoadError errors={[peopleError,unreadError,threadError]}/><div className="chat">
    <section className="card">{people.map(p=>{const n=unread.filter(m=>m.sender_id===p.id).length
      return <button key={p.id} className={'contact'+(to===p.id?' on':'')} onClick={()=>open(p.id)}><Avatar name={p.full_name||p.role}/><span>{p.full_name||p.role}<small>{p.role}</small></span>{n>0&&<span className="contact-new">{n} new</span>}</button>})}
      {peopleLoaded && !people.length && <p>No other approved staff yet.</p>}</section>
    <section className="card">{to ? <>{partner&&<div className="chat-with"><Person name={partner.full_name||partner.role}><small>{partner.role}</small></Person></div>}{thread.length>0&&chat.total>thread.length&&<div className="show-more"><button type="button" className="secondary" onClick={()=>setSize(size+100)}>Show earlier messages</button></div>}{thread.map(m=><p key={m.id} className={'msg '+(m.sender_id===me.id?'mine':'')}>{m.body}<small>{when(m.created_at)}</small></p>)}
      <form onSubmit={send}><input aria-label="Message" placeholder="Write a message" required maxLength="4000" value={body} onChange={e=>setBody(e.target.value)}/><button>Send</button></form></> : <Empty icon="message">Choose a colleague to start.</Empty>}
      {error && <p role="alert">{error}</p>}</section>
  </div></>
}
