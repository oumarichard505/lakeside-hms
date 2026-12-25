import React, {useEffect, useState} from 'react'
import {createRoot} from 'react-dom/client'
import {db} from './supabase'
import {Dashboard, DoctorDashboard, Analytics, Messages, Attendance, LeaveRequests, Reports, DoctorAccess} from './pages'
import Records from './Records'
import './styles.css'

function Login() {
  const [f,setF] = useState({name:'',email:'',password:''})
  const [signup,setSignup] = useState(false)
  const [note,setNote] = useState('')
  const set = k => e => setF({...f,[k]:e.target.value})
  async function submit(e) {
    e.preventDefault(); setNote('')
    const {data,error} = signup
      ? await db.auth.signUp({email:f.email,password:f.password,options:{data:{full_name:f.name},emailRedirectTo:location.origin}})
      : await db.auth.signInWithPassword({email:f.email,password:f.password})
    if (error) setNote(error.message)
    else if (signup && !data.session) setNote('Check your email to confirm your account, then sign in.')
  }
  return <form className="card login" onSubmit={submit}>
    <h1 className="sidebar-brand login-brand"><span className="brand-mark">✚</span><span>Lakeside<small>HEALTHCARE</small></span></h1>
    {signup && <input placeholder="Full name" required value={f.name} onChange={set('name')}/>}
    <input type="email" placeholder="Email" required value={f.email} onChange={set('email')}/>
    <input type="password" placeholder="Password" minLength="8" required value={f.password} onChange={set('password')}/>
    <button>{signup?'Create account':'Sign in'}</button>
    <button type="button" className="link" onClick={()=>setSignup(!signup)}>{signup?'I already have an account':'Create a staff account'}</button>
    {note && <p role="alert">{note}</p>}
  </form>
}

function App() {
  const [session,setSession] = useState()
  const [me,setMe] = useState()
  const [page,setPage] = useState('Dashboard')
  const [sidebarCollapsed,setSidebarCollapsed] = useState(false)
  useEffect(()=>{
    db.auth.getSession().then(({data})=>setSession(data.session))
    const {data} = db.auth.onAuthStateChange((_,s)=>setSession(s))
    return ()=>data.subscription.unsubscribe()
  },[])
  const uid = session?.user.id
  useEffect(()=>{ setMe(); if (uid) db.from('profiles').select().eq('id',uid).single().then(({data,error})=>setMe(data || {error:error.message})) },[uid])
  if (session === undefined) return null
  if (!session) return <Login/>
  if (!me) return <p className="login">Loading…</p>
  const out = <button className="link" aria-label="Sign out" title="Sign out" onClick={()=>db.auth.signOut()}>Sign out</button>
  if (me.error || me.role==='pending') return <div className="card login"><h2>{me.error?'Could not load your account':'Waiting for approval'}</h2><p>{me.error || 'An administrator needs to approve your account before you can see hospital records.'}</p>{out}</div>
  const sections = me.role==='doctor' ? [
    {label:'My workspace',pages:['Dashboard','Patients','Appointments']},
    {label:'My work',pages:['Attendance','Leave','Reports']},
    {label:'Workspace',pages:['Messages']}
  ] : [
    {label:'Overview',pages:['Dashboard','Analytics']},
    {label:'Clinical',pages:['Patients','Doctors']},
    {label:'Care coordination',pages:['Appointments','Treatments','Operations','Care']},
    {label:'Staff operations',pages:me.role==='admin'?['Attendance','Leave','Reports','Doctor access']:[]},
    {label:'Workspace',pages:['Messages',...(me.role==='admin'?['Staff']:[])]}
  ].filter(section=>section.pages.length)
  const icons = {Dashboard:'▦',Analytics:'◔',Patients:'♡',Doctors:'✚',Appointments:'◷',Treatments:'✚',Operations:'⌘',Care:'☑',Messages:'✉',Staff:'♙',Attendance:'◷',Leave:'▤',Reports:'▥','Doctor access':'♙'}
  const initials = (me.full_name||'Staff').split(/\s+/).slice(0,2).map(n=>n[0]).join('').toUpperCase()
  return <>
    <div className={`app-shell${sidebarCollapsed?' sidebar-collapsed':''}`}>
      <aside className="sidebar">
        <div className="sidebar-head">
          <div className="sidebar-brand"><span className="brand-mark">✚</span><span className="brand-copy">Lakeside<small>HEALTHCARE</small></span></div>
          <button className="sidebar-toggle" aria-label={sidebarCollapsed?'Expand navigation':'Collapse navigation'} title={sidebarCollapsed?'Expand navigation':'Collapse navigation'} aria-expanded={!sidebarCollapsed} onClick={()=>setSidebarCollapsed(!sidebarCollapsed)}>{sidebarCollapsed?'›':'‹'}</button>
        </div>
        <div className="sidebar-caption">WORKSPACE</div>
        <nav className="sidebar-nav" aria-label="Main navigation">
          {sections.map(section=><div className="nav-section" key={section.label}>
            <span className="nav-section-label">{section.label}</span>
            {section.pages.map(n=><button key={n} className={n===page?'nav-item active':''} aria-label={n} title={sidebarCollapsed?n:undefined} aria-current={n===page?'page':undefined} onClick={()=>setPage(n)}>
              <span className="nav-icon" aria-hidden="true">{icons[n]}</span><span>{n}</span>{n===page&&<span className="nav-indicator"/>}
            </button>)}
          </div>)}
        </nav>
        <div className="sidebar-footer">
          <div className="profile-avatar">{initials}</div>
          <div className="profile-info"><strong>{me.full_name||'Staff member'}</strong><small>{me.role}</small></div>
          {out}
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar"><div><span className="eyebrow">LAKESIDE HEALTHCARE</span><strong>{page}</strong></div><span className="live-status"><i/>Workspace live</span></header>
        <main>
          {page==='Dashboard' ? me.role==='doctor' ? <DoctorDashboard me={me} onNavigate={setPage}/> : <Dashboard me={me}/>
            : page==='Analytics' ? <Analytics/>
            : page==='Messages' ? <Messages me={me}/>
            : page==='Attendance' ? <Attendance me={me}/>
            : page==='Leave' ? <LeaveRequests me={me}/>
            : page==='Reports' ? <Reports me={me}/>
            : page==='Doctor access' ? <DoctorAccess/>
            : <Records key={page} name={page} me={me}/>}
        </main>
      </div>
    </div>
  </>
}
createRoot(document.getElementById('root')).render(<App/>)
