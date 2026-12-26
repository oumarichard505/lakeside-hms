import React, {useCallback, useEffect, useRef, useState} from 'react'
import {db, when} from './supabase'

// Unread messages for the signed-in user, grouped by sender, newest first.
export function useUnread(uid,active) {
  const [senders,setSenders] = useState([])
  const [failed,setFailed] = useState(false)
  const names = useRef({}), latest = useRef(0)
  const refresh = useCallback(async()=>{
    if (!uid || !active) return
    const request=++latest.current
    const {data,error}=await db.from('messages').select('id,sender_id,created_at').eq('recipient_id',uid).is('read_at',null).order('created_at',{ascending:false})
    if (request!==latest.current) return // a newer check has started
    setFailed(!!error)
    if (error) return
    const groups=new Map()
    for (const m of data) {
      const g=groups.get(m.sender_id)
      if (g) g.count++; else groups.set(m.sender_id,{id:m.sender_id,count:1,at:m.created_at})
    }
    const unknown=[...groups.keys()].filter(id=>id&&!names.current[id])
    if (unknown.length) {
      const people=await db.from('profiles').select('id,full_name').in('id',unknown)
      for (const p of people.data||[]) names.current[p.id]=p.full_name
      if (request!==latest.current) return
    }
    setSenders([...groups.values()].map(g=>({...g,name:names.current[g.id]||'A colleague'})))
  },[uid,active])
  useEffect(()=>{
    setSenders([]); setFailed(false); refresh()
    const timer=setInterval(()=>{if (!document.hidden) refresh()},10000)
    const onShow=()=>{if (!document.hidden) refresh()}
    document.addEventListener('visibilitychange',onShow)
    return ()=>{latest.current++; clearInterval(timer); document.removeEventListener('visibilitychange',onShow)}
  },[refresh])
  return {senders,failed,refresh,total:senders.reduce((n,s)=>n+s.count,0)}
}

const plural = n => `${n} new message${n===1?'':'s'}`

export function MessageBell({unread,onOpen}) {
  const [open,setOpen] = useState(false)
  const box = useRef(null), button = useRef(null)
  const {senders,total,failed} = unread
  useEffect(()=>{
    if (!open) return
    const onKey=e=>{if (e.key==='Escape') {setOpen(false); button.current?.focus()}}
    const onDown=e=>{if (!box.current?.contains(e.target)) setOpen(false)}
    document.addEventListener('keydown',onKey); document.addEventListener('pointerdown',onDown)
    return ()=>{document.removeEventListener('keydown',onKey); document.removeEventListener('pointerdown',onDown)}
  },[open])
  const go = id => {setOpen(false); onOpen(id)}
  return <div className="notify" ref={box}>
    <button className="bell" ref={button} aria-label={total?`Notifications, ${plural(total)}`:'Notifications'} aria-expanded={open} onClick={()=>setOpen(!open)}>
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/></svg>
      {total>0&&<span className="bell-count" aria-hidden="true">{total>99?'99+':total}</span>}
    </button>
    {open&&<div className="notify-panel">
      <h2>{total?plural(total):'Messages'}</h2>
      {failed&&<p role="alert">Could not check for new messages.</p>}
      {senders.map(s=><button key={s.id} className="notify-item" onClick={()=>go(s.id)}><span><b>{s.name}</b><small>{when(s.at)}</small></span><span className="notify-count">{s.count}</span></button>)}
      {!total&&!failed&&<p>No new messages.</p>}
      <button className="secondary notify-all" onClick={()=>go(null)}>Open Messages</button>
    </div>}
  </div>
}
