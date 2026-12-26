import React, {useEffect, useRef, useState} from 'react'
import {createRoot} from 'react-dom/client'
import {db} from './supabase'
import {Dashboard, DoctorDashboard, Analytics, Messages, Attendance, LeaveRequests, Reports, DoctorAccess} from './pages'
import Records from './Records'
import StaffAccounts from './StaffAccounts'
import {useUnread, MessageBell} from './Notifications'
import {Logo, LogoMark} from './Logo'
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
    <h1 className="sidebar-brand login-brand"><Logo/></h1>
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
  const [menuOpen,setMenuOpen] = useState(false) // slide-in menu on phones and tablets
  const menuButton = useRef(null), closeButton = useRef(null)
  const closeMenu = () => {setMenuOpen(false); menuButton.current?.focus()}
  useEffect(()=>{
    if (!menuOpen) return
    closeButton.current?.focus()
    const onKey = e => {if (e.key==='Escape') closeMenu()}
    addEventListener('keydown',onKey)
    return ()=>removeEventListener('keydown',onKey)
  },[menuOpen])
  useEffect(()=>{
    db.auth.getSession().then(({data})=>setSession(data.session))
    const {data} = db.auth.onAuthStateChange((_,s)=>setSession(s))
    return ()=>data.subscription.unsubscribe()
  },[])
  const uid = session?.user.id
  useEffect(()=>{ setMe(); if (uid) db.from('profiles').select().eq('id',uid).single().then(({data,error})=>setMe(data || {error:error.message})) },[uid])
  const [chatWith,setChatWith] = useState(null) // conversation picked from the bell
  const unread = useUnread(uid,!!me?.role && me.role!=='pending')
  if (session === undefined) return null
  if (!session) return <Login/>
  if (!me) return <div className="login loading-brand"><LogoMark/><p>Loading…</p></div>
  const out = <button className="link" aria-label="Sign out" title="Sign out" onClick={()=>db.auth.signOut()}>Sign out</button>
  if (me.error || me.role==='pending') return <div className="card login"><div className="sidebar-brand login-brand"><Logo/></div><h2>{me.error?'Could not load your account':'Waiting for approval'}</h2><p>{me.error || 'An administrator needs to approve your account before you can see hospital records.'}</p>{out}</div>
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
  const icons = {Dashboard:'▦',Analytics:'◔',Patients:'♡',Doctors:'✚',Appointments:'◷',Treatments:'⚕\uFE0E',Operations:'⌘',Care:'☑',Messages:'✉',Staff:'♙',Attendance:'⏱\uFE0E',Leave:'▤',Reports:'▥','Doctor access':'⚿'}
  const initials = (me.full_name||'Staff').split(/\s+/).slice(0,2).map(n=>n[0]).join('').toUpperCase()
  return <>
    <div className={`app-shell${sidebarCollapsed?' sidebar-collapsed':''}${menuOpen?' menu-open':''}`}>
      <div className="sidebar-backdrop" onClick={closeMenu}/>
      <aside className="sidebar" id="app-sidebar">
        <div className="sidebar-head">
          <div className="sidebar-brand"><Logo onDark/></div>
          <button className="sidebar-toggle" aria-label={sidebarCollapsed?'Expand navigation':'Collapse navigation'} title={sidebarCollapsed?'Expand navigation':'Collapse navigation'} aria-expanded={!sidebarCollapsed} onClick={()=>setSidebarCollapsed(!sidebarCollapsed)}>{sidebarCollapsed?'›':'‹'}</button>
          <button className="sidebar-toggle sidebar-close" ref={closeButton} aria-label="Close menu" onClick={closeMenu}>×</button>
        </div>
        <div className="sidebar-caption">WORKSPACE</div>
        <nav className="sidebar-nav" aria-label="Main navigation">
          {sections.map(section=><div className="nav-section" key={section.label}>
            <span className="nav-section-label">{section.label}</span>
            {section.pages.map(n=><button key={n} className={n===page?'nav-item active':'nav-item'} aria-label={n} title={sidebarCollapsed?n:undefined} aria-current={n===page?'page':undefined} onClick={()=>{setPage(n); setChatWith(null); if (menuOpen) closeMenu()}}>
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
        <header className="topbar"><button className="menu-button" ref={menuButton} aria-label="Open menu" aria-expanded={menuOpen} aria-controls="app-sidebar" onClick={()=>setMenuOpen(true)}>☰</button><LogoMark/><div><span className="eyebrow">LAKESIDE HEALTHCARE</span><strong>{page}</strong></div><div className="topbar-end"><span className="live-status"><i/>Workspace live</span><MessageBell unread={unread} onOpen={id=>{setChatWith(id?{id}:null); setPage('Messages')}}/></div></header>
        <div className="sidebar-brand print-brand"><Logo/></div>
        <main>
          {page==='Dashboard' ? me.role==='doctor' ? <DoctorDashboard me={me} onNavigate={setPage}/> : <Dashboard me={me}/>
            : <div className="page-view" key={page}>{page==='Analytics' ? <Analytics/>
            : page==='Messages' ? <Messages me={me} chatWith={chatWith} onRead={unread.refresh}/>
            : page==='Attendance' ? <Attendance me={me}/>
            : page==='Leave' ? <LeaveRequests me={me}/>
            : page==='Reports' ? <Reports me={me}/>
            : page==='Doctor access' ? <DoctorAccess/>
            : page==='Staff' && me.role==='admin' ? <StaffAccounts me={me}/>
            : <Records key={page} name={page} me={me}/>}</div>}
        </main>
      </div>
    </div>
  </>
}
createRoot(document.getElementById('root')).render(<App/>)
