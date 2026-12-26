import React, {useEffect, useState} from 'react'
import {db, when} from './supabase'
import {Icon} from './dashboardParts'

const explain = e => ['PGRST205','42P01'].includes(e.code) ? 'Saved notes are not set up in the database yet.' : e.message
const isToday = v => new Date(v).toDateString()===new Date().toDateString()

// Staff add notes and see their own; admins see everyone's. Access is enforced by the database.
export default function ReportNotes({me}) {
  const isAdmin = me.role==='admin'
  const [notes,setNotes] = useState(null)
  const [draft,setDraft] = useState('')
  const [busy,setBusy] = useState(false)
  const [saved,setSaved] = useState(false)
  const [error,setError] = useState('')
  async function load() {
    const {data,error}=await db.from('report_notes').select('id,body,created_at,author_id,profiles(full_name)').order('created_at',{ascending:false}).limit(50)
    if (error) setError(explain(error)); else {setNotes(data); setError('')}
  }
  useEffect(()=>{load()},[])
  async function save(e) {
    e.preventDefault(); setBusy(true); setError(''); setSaved(false)
    const {error}=await db.from('report_notes').insert({body:draft.trim()})
    if (error) setError(`Your note was not saved. ${explain(error)}`)
    else {setDraft(''); setSaved(true); await load()}
    setBusy(false)
  }
  const prints = !!draft.trim() || (notes||[]).some(n=>isToday(n.created_at))
  return <section className={'card report-notes'+(prints?'':' empty')}>
    {isAdmin ? <h2 className="form-title"><i><Icon name="note"/></i>Staff notes</h2> : <form onSubmit={save}>
      <h2 className="form-title"><i><Icon name="note"/></i><label htmlFor="report-notes">Additional notes<span className="notes-hint"> (optional)</span></label></h2>
      <textarea id="report-notes" maxLength="2000" placeholder="Add anything you want to include in this report" value={draft} onChange={e=>{setDraft(e.target.value); setSaved(false)}}/>
      <p className="notes-print">{draft}</p>
      <div className="notes-actions"><button disabled={busy||!draft.trim()}>{busy?'Saving…':'Save note'}</button><small>Administrators can read saved notes. They can’t be edited afterwards.</small></div>
      {saved&&<p className="notes-hint" role="status">Note saved.</p>}
    </form>}
    {error&&<p role="alert" className="notes-hint">{error}</p>}
    {notes?.length>0&&!isAdmin&&<h3>Your saved notes</h3>}
    {notes?.map(n=><article key={n.id} className={'saved-note'+(isToday(n.created_at)?'':' older')}>
      <small>{isAdmin&&<b>{n.author_id?n.profiles?.full_name||'Unnamed employee':'Former employee'} · </b>}{when(n.created_at)}</small><p>{n.body}</p></article>)}
    {isAdmin&&notes&&!notes.length&&<p>No notes from staff yet.</p>}
    {notes?.length>0&&<small className="notes-hint">Today’s notes are included when you print the report.{notes.length===50?' Showing the latest 50.':''}</small>}
  </section>
}
