import React, {useEffect, useRef, useState} from 'react'
import {db} from './supabase'
import Records from './Records'

const roles = ['doctor','nurse','receptionist','admin']
const empty = {full_name:'',email:'',role:'doctor',doctor_id:'',specialty:'',password:''}

function generatePassword() {
  const chars='ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789'
  const pick=set=>{ // reject values that would favour some characters
    const n=new Uint8Array(1), max=256-256%set.length
    do crypto.getRandomValues(n); while (n[0]>=max)
    return set[n[0]%set.length]
  }
  const block=()=>Array.from({length:4},()=>pick(chars)).join('')
  return `${block()}-${block()}-${block()}-${pick('ABCDEFGHJK')}${pick('abcdefghjk')}${pick('23456789')}`
}

async function callAccounts(body) {
  const {data,error}=await db.functions.invoke('admin-users',{body})
  if (!error) return {data}
  if (error.name==='FunctionsHttpError') {
    const reply=await error.context.json().catch(()=>null)
    if (reply?.error) return {error:reply.error}
    if (error.context.status===404) return {error:'The account service is not deployed to Supabase yet.'}
  }
  return {error:'Could not reach the account service. Check your connection, and that the admin-users function is deployed to Supabase.'}
}

function PasswordField({value,onChange}) {
  return <label>Temporary password<span className="password-field">
    <input required minLength="8" maxLength="72" autoComplete="off" autoCapitalize="none" spellCheck="false" value={value} onChange={e=>onChange(e.target.value)}/>
    <button type="button" className="secondary" onClick={()=>onChange(generatePassword())}>Generate</button>
  </span></label>
}

function AddEmployee({onAdded,version}) {
  const [form,setForm] = useState(empty)
  const [doctors,setDoctors] = useState([])
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState('')
  const [added,setAdded] = useState(null)
  const set = k => e => setForm(f=>({...f,[k]:e.target.value}))
  const loadDoctors = () => db.from('doctors').select('id,full_name,specialty').is('profile_id',null).order('full_name').then(({data,error})=>{
    if (error) setError(error.message); else setDoctors(data||[])
  })
  useEffect(()=>{loadDoctors()},[version])
  async function submit(e) {
    e.preventDefault(); setError(''); setAdded(null); setBusy(true)
    const {data,error}=await callAccounts({action:'create',...form})
    setBusy(false)
    if (error) return setError(error)
    setAdded({...data,password:form.password}); setForm(empty); onAdded()
  }
  return <form className="card staff-form" onSubmit={submit}>
    <h2>Add an employee</h2>
    <label>Full name<input required maxLength="200" autoComplete="off" value={form.full_name} onChange={set('full_name')}/></label>
    <label>Email<input type="email" required autoComplete="off" value={form.email} onChange={set('email')}/></label>
    <label>Role<select value={form.role} onChange={set('role')}>{roles.map(r=><option key={r} value={r}>{r[0].toUpperCase()+r.slice(1)}</option>)}</select></label>
    {form.role==='doctor'&&<label>Clinician record<select value={form.doctor_id} onChange={set('doctor_id')}>
      <option value="">Create a new record</option>{doctors.map(d=><option key={d.id} value={d.id}>{d.full_name}{d.specialty?`, ${d.specialty}`:''}</option>)}
    </select></label>}
    {form.role==='doctor'&&!form.doctor_id&&<label>Specialty<input required maxLength="200" value={form.specialty} onChange={set('specialty')}/></label>}
    <PasswordField value={form.password} onChange={password=>setForm(f=>({...f,password}))}/>
    <button className="staff-submit" disabled={busy}>{busy?'Creating…':'Create account'}</button>
    {error&&<p role="alert">{error}</p>}
    {added&&<div className="staff-done" role="status"><b>Account created for {added.full_name}</b>
      <span>Email: <code>{added.email}</code></span><span>Temporary password: <code>{added.password}</code></span>
      <small>Share these privately. The password will not be shown again.</small></div>}
  </form>
}

function ResetPassword({person,onClose}) {
  const dialog = useRef(null)
  const [password,setPassword] = useState('')
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState('')
  const [done,setDone] = useState(false)
  useEffect(()=>{dialog.current.showModal()},[])
  async function submit(e) {
    e.preventDefault(); setError(''); setBusy(true)
    const {error}=await callAccounts({action:'reset_password',user_id:person.id,password})
    setBusy(false)
    if (error) setError(error); else setDone(true)
  }
  const name=person.full_name||'this employee'
  return <dialog ref={dialog} className="card staff-dialog" aria-labelledby="reset-title" onClose={onClose}>
    <h2 id="reset-title">Reset password for {name}</h2>
    {done ? <div className="staff-done" role="status"><b>Password changed</b><span>New password: <code>{password}</code></span>
      <small>Share it privately. It will not be shown again.</small><button type="button" onClick={()=>dialog.current.close()}>Done</button></div>
    : <form onSubmit={submit}><p>Their current password will stop working.</p>
      <PasswordField value={password} onChange={setPassword}/>
      {error&&<p role="alert">{error}</p>}
      <div className="dialog-actions"><button type="button" className="secondary" onClick={()=>dialog.current.close()}>Cancel</button><button disabled={busy}>{busy?'Saving…':'Reset password'}</button></div>
    </form>}
  </dialog>
}

function DeleteAccount({person,onClose,onDeleted}) {
  const dialog = useRef(null)
  const [typed,setTyped] = useState('')
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState('')
  useEffect(()=>{dialog.current.showModal()},[])
  async function submit(e) {
    e.preventDefault(); setError(''); setBusy(true)
    const {error}=await callAccounts({action:'delete',user_id:person.id})
    setBusy(false)
    if (error) return setError(error)
    onDeleted(); dialog.current.close()
  }
  return <dialog ref={dialog} className="card staff-dialog" aria-labelledby="delete-title" onClose={onClose}>
    <h2 id="delete-title">Delete {person.full_name||'this employee'}’s account?</h2>
    <form onSubmit={submit}>
      <p>They will no longer be able to sign in, and their messages may be deleted too. This cannot be undone.</p>
      {person.role==='doctor'&&<p>Their clinician record, patients and appointments are kept, and the doctor is marked inactive.</p>}
      <label>Type DELETE to confirm<input required autoComplete="off" value={typed} onChange={e=>setTyped(e.target.value)}/></label>
      {error&&<p role="alert">{error}</p>}
      <div className="dialog-actions"><button type="button" className="secondary" onClick={()=>dialog.current.close()}>Cancel</button><button className="danger" disabled={busy||typed.trim().toUpperCase()!=='DELETE'}>{busy?'Deleting…':'Delete account'}</button></div>
    </form>
  </dialog>
}

export default function StaffAccounts({me}) {
  const [version,setVersion] = useState(0)
  const [person,setPerson] = useState(null)
  const [removing,setRemoving] = useState(null)
  const reload = () => setVersion(v=>v+1)
  return <>
    <h1>Staff</h1>
    <AddEmployee onAdded={reload} version={version}/>
    <Records key={version} name="Staff" me={me} title={false} rowAction={r=><div className="row-actions">
      <button className="secondary row-action" onClick={()=>setPerson(r)}>Reset password</button>
      {r.id!==me.id&&<button className="secondary row-action delete-action" onClick={()=>setRemoving(r)}>Delete</button>}
    </div>}/>
    {person&&<ResetPassword person={person} onClose={()=>setPerson(null)}/>}
    {removing&&<DeleteAccount person={removing} onClose={()=>setRemoving(null)} onDeleted={reload}/>}
  </>
}
