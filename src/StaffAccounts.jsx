import React, {useEffect, useRef, useState} from 'react'
import {db, all} from './supabase'
import Records from './Records'
import {Icon} from './dashboardParts'
import {PageHero, Person} from './pageParts'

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

function RecordPicker({records,value,onChange}) {
  return <label>Clinician record<select value={value} onChange={onChange}>
    <option value="">Create a new record</option>{records.map(d=><option key={d.id} value={d.id}>{d.full_name}{d.specialty?`, ${d.specialty}`:''}</option>)}
  </select></label>
}

function AddEmployee({onAdded,records}) {
  const [form,setForm] = useState(empty)
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState('')
  const [added,setAdded] = useState(null)
  const set = k => e => setForm(f=>({...f,[k]:e.target.value}))
  async function submit(e) {
    e.preventDefault(); setError(''); setAdded(null); setBusy(true)
    const {data,error}=await callAccounts({action:'create',...form})
    setBusy(false)
    if (error) return setError(error)
    setAdded({...data,password:form.password}); setForm(empty); onAdded()
  }
  return <form className="card staff-form" onSubmit={submit}>
    <h2 className="form-title"><i><Icon name="addPatient"/></i>Add an employee</h2>
    <label>Full name<input required maxLength="200" autoComplete="off" value={form.full_name} onChange={set('full_name')}/></label>
    <label>Email<input type="email" required autoComplete="off" value={form.email} onChange={set('email')}/></label>
    <label>Role<select value={form.role} onChange={set('role')}>{roles.map(r=><option key={r} value={r}>{r[0].toUpperCase()+r.slice(1)}</option>)}</select></label>
    {form.role==='doctor'&&<RecordPicker records={records} value={form.doctor_id} onChange={set('doctor_id')}/>}
    {form.role==='doctor'&&!form.doctor_id&&<label>Specialty<input required maxLength="200" value={form.specialty} onChange={set('specialty')}/></label>}
    <PasswordField value={form.password} onChange={password=>setForm(f=>({...f,password}))}/>
    <button className="staff-submit" disabled={busy}>{busy?'Creating…':'Create account'}</button>
    {error&&<p role="alert">{error}</p>}
    {added&&<div className="staff-done" role="status"><b>Account created for {added.full_name}</b>
      <span>Email: <code>{added.email}</code></span><span>Temporary password: <code>{added.password}</code></span>
      <small>Share these privately. The password will not be shown again. They will choose their own when they first sign in.</small></div>}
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
      <small>Share it privately. It will not be shown again. They will choose their own when they next sign in.</small><button type="button" onClick={()=>dialog.current.close()}>Done</button></div>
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

const plainName = v => (v||'').toLowerCase().replace(/^dr\.?\s+/,'').trim()

// Gives a doctor's login the clinician record it needs for patients, shifts and leave.
function ClinicianSetup({person,records,onClose,onDone}) {
  const dialog = useRef(null)
  const [recordId,setRecordId] = useState(()=>{
    const same=records.filter(d=>plainName(d.full_name)===plainName(person.full_name))
    return same.length===1?same[0].id:''
  })
  const [specialty,setSpecialty] = useState('')
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState('')
  useEffect(()=>{dialog.current.showModal()},[])
  async function submit(e) {
    e.preventDefault(); setError(''); setBusy(true)
    const {data,error}=await (recordId
      ? db.from('doctors').update({profile_id:person.id,is_active:true}).eq('id',recordId).is('profile_id',null).select('id')
      : db.from('doctors').insert({full_name:person.full_name||'Doctor',specialty:specialty.trim(),is_active:true,profile_id:person.id}).select('id'))
    setBusy(false)
    if (error) return setError(error.code==='23505'?'This doctor already has a clinician record. Close this and refresh the page.':error.message)
    if (!data.length) return setError('That record was just linked to someone else. Choose another.')
    onDone(); dialog.current.close()
  }
  return <dialog ref={dialog} className="card staff-dialog" aria-labelledby="setup-title" onClose={onClose}>
    <h2 id="setup-title">Set up {person.full_name||'this doctor'}</h2>
    <form className="dialog-form" onSubmit={submit}>
      <p>Doctors need a clinician record to see patients, book appointments, clock in and request leave.</p>
      <RecordPicker records={records} value={recordId} onChange={e=>setRecordId(e.target.value)}/>
      {recordId?<p>They will get access to the patients and appointments on this record.</p>
        :<label>Specialty<input required maxLength="200" autoComplete="off" value={specialty} onChange={e=>setSpecialty(e.target.value)}/></label>}
      {error&&<p role="alert">{error}</p>}
      <div className="dialog-actions"><button type="button" className="secondary" onClick={()=>dialog.current.close()}>Later</button><button disabled={busy}>{busy?'Saving…':'Finish setup'}</button></div>
    </form>
  </dialog>
}

export default function StaffAccounts({me}) {
  const [version,setVersion] = useState(0)
  const [person,setPerson] = useState(null)
  const [removing,setRemoving] = useState(null)
  const [settingUp,setSettingUp] = useState(null)
  const [records,setRecords] = useState(null)
  const [doctors,setDoctors] = useState([])
  const [error,setError] = useState('')
  async function loadLinks() {
    const [r,p]=await Promise.all([
      all('doctors','id,full_name,specialty,profile_id',q=>q.order('full_name')),
      all('profiles','id,full_name,role',q=>q.eq('role','doctor').order('full_name'))
    ])
    if (r.error||p.error) {setError((r.error||p.error).message); return null}
    setError(''); setRecords(r.data); setDoctors(p.data)
    return r.data
  }
  useEffect(()=>{loadLinks()},[])
  const reload = () => {setVersion(v=>v+1); loadLinks()}
  const linked = (list,id) => list.some(d=>d.profile_id===id)
  const unlinkedRecords = (records||[]).filter(d=>!d.profile_id)
  const waiting = records?doctors.filter(p=>!linked(records,p.id)):[]
  async function roleChanged(row,field) {
    if (field!=='role') return
    const fresh=await loadLinks()
    if (row.role==='doctor'&&fresh&&!linked(fresh,row.id)) setSettingUp(row)
  }
  return <>
    <PageHero icon="staff" eyebrow="ADMINISTRATION" title="Staff" text="Accounts, roles and passwords for everyone on your team."/>
    {error&&<p role="alert">{error}</p>}
    {waiting.length>0&&<section className="card setup-card"><h2>{waiting.length===1?'1 doctor needs':`${waiting.length} doctors need`} a clinician record</h2>
      <p>They can sign in, but can’t see patients, clock in or request leave until this is done.</p>
      {waiting.map(p=><div className="row" key={p.id}><Person name={p.full_name||'Unnamed doctor'}/><button className="row-action" onClick={()=>setSettingUp(p)}>Set up</button></div>)}</section>}
    <AddEmployee onAdded={reload} records={unlinkedRecords}/>
    <Records key={version} name="Staff" me={me} title={false} onChanged={roleChanged} rowAction={r=><div className="row-actions">
      <button className="secondary row-action" onClick={()=>setPerson(r)}>Reset password</button>
      {r.id!==me.id&&<button className="secondary row-action delete-action" onClick={()=>setRemoving(r)}>Delete</button>}
    </div>}/>
    {person&&<ResetPassword person={person} onClose={()=>setPerson(null)}/>}
    {settingUp&&<ClinicianSetup key={settingUp.id} person={settingUp} records={unlinkedRecords} onClose={()=>setSettingUp(null)} onDone={loadLinks}/>}
    {removing&&<DeleteAccount person={removing} onClose={()=>setRemoving(null)} onDeleted={reload}/>}
  </>
}
