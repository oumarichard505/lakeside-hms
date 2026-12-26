import React, {useEffect, useRef, useState} from 'react'
import {db} from './supabase'
import {Logo} from './Logo'

function PasswordForm({email,askCurrent,onDone,onCancel,cancelLabel}) {
  const [form,setForm] = useState({current:'',next:'',again:''})
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState('')
  const set = k => e => setForm(f=>({...f,[k]:e.target.value}))
  async function save() {
    if (form.next!==form.again) return 'The new passwords do not match.'
    if (new TextEncoder().encode(form.next).length>72) return 'The new password is too long.'
    if (askCurrent) {
      const {error}=await db.auth.signInWithPassword({email,password:form.current})
      if (error) return error.code==='invalid_credentials'?'Your current password is not correct.':error.message
    }
    const {error}=await db.auth.updateUser({password:form.next,data:{must_change_password:false}})
    if (error) return error.code==='same_password'?'Choose a password you are not already using.':error.message
    await db.auth.signOut({scope:'others'}) // sign out anyone still using the old password
  }
  async function submit(e) {
    e.preventDefault(); setError(''); setBusy(true)
    const problem=await save().catch(()=>'Could not reach the server. Try again.')
    setBusy(false)
    if (problem) setError(problem); else onDone()
  }
  const field=(k,label,auto)=><label>{label}<input type="password" required minLength={k==='current'?undefined:8} autoComplete={auto} value={form[k]} onChange={set(k)}/></label>
  return <form className="dialog-form password-form" onSubmit={submit}>
    <input type="hidden" autoComplete="username" value={email||''} readOnly/>
    {askCurrent&&field('current','Current password','current-password')}
    {field('next','New password (at least 8 characters)','new-password')}
    {field('again','Repeat new password','new-password')}
    {error&&<p role="alert">{error}</p>}
    <div className="dialog-actions"><button type="button" className="secondary" onClick={onCancel}>{cancelLabel}</button><button disabled={busy}>{busy?'Saving…':'Save password'}</button></div>
  </form>
}

export function ChangePassword({email,onClose}) {
  const dialog = useRef(null)
  const [done,setDone] = useState(false)
  useEffect(()=>{dialog.current.showModal()},[])
  const close = () => dialog.current.close()
  return <dialog ref={dialog} className="card staff-dialog" aria-labelledby="password-title" onClose={onClose}>
    <h2 id="password-title">Change your password</h2>
    {done ? <div className="staff-done" role="status"><b>Password changed</b><small>Other devices have been signed out.</small><button type="button" onClick={close}>Done</button></div>
      : <PasswordForm email={email} askCurrent onDone={()=>setDone(true)} onCancel={close} cancelLabel="Cancel"/>}
  </dialog>
}

// Shown after a reset link, or the first sign-in with a temporary password.
export function ChoosePassword({email,temporary,onDone}) {
  return <div className="card login"><div className="sidebar-brand login-brand"><Logo/></div>
    <h2>Choose a new password</h2>
    <p>{temporary?'You signed in with a temporary password. Choose your own to continue.':'Choose a new password for your account.'}</p>
    <PasswordForm email={email} onDone={onDone} onCancel={()=>db.auth.signOut()} cancelLabel="Sign out"/></div>
}
