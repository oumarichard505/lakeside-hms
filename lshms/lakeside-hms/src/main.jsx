import React, {useEffect, useState} from 'react'
import {createRoot} from 'react-dom/client'
import {db} from './supabase'
import {Dashboard, Analytics, Messages} from './pages'
import Records, {pages} from './Records'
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
    <h1>Lakeside Healthcare</h1>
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
  const out = <button className="link" onClick={()=>db.auth.signOut()}>Sign out</button>
  if (me.error || me.role==='pending') return <div className="card login"><h2>{me.error?'Could not load your account':'Waiting for approval'}</h2><p>{me.error || 'An administrator needs to approve your account before you can see hospital records.'}</p>{out}</div>
  const nav = ['Dashboard',...Object.keys(pages).filter(p=>p!=='Staff'||me.role==='admin'),'Analytics','Messages']
  return <>
    <header><strong className="logo">✚ Lakeside</strong>
      <nav>{nav.map(n=><button key={n} className={n===page?'on':''} onClick={()=>setPage(n)}>{n}</button>)}</nav>
      <span>{me.full_name} {out}</span></header>
    <main>{page==='Dashboard' ? <Dashboard me={me}/> : page==='Analytics' ? <Analytics/> : page==='Messages' ? <Messages me={me}/> : <Records key={page} name={page}/>}</main>
  </>
}
createRoot(document.getElementById('root')).render(<App/>)
