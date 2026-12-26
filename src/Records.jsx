import React, {useEffect, useState} from 'react'
import {db, all, when, nice} from './supabase'
import {Icon} from './dashboardParts'
import {PageHero, Avatar, StatusCounts, Skeleton, Empty, tone} from './pageParts'

// field: [column, label, type or list of options]
const patient = ['patient_id','Patient','patients'], doctor = ['doctor_id','Doctor','doctors']
const status = (...o) => ['status','Status',o]
export const pages = {
  Patients:{table:'patients',fields:[['full_name','Name','text'],['date_of_birth','Born','date'],['gender','Gender',['female','male','other']],['phone','Phone','text'],['condition','Condition',['stable','observation','critical']],['assigned_doctor_id','Doctor','doctors']]},
  Doctors:{table:'doctors',fields:[['full_name','Name','text'],['specialty','Specialty','text'],['is_active','Active',['true','false']]]},
  Appointments:{table:'appointments',fields:[patient,doctor,['reason','Reason','text'],['scheduled_at','Time','datetime-local'],status('waiting','confirmed','checked','cancelled')]},
  Treatments:{table:'treatments',fields:[patient,doctor,['treatment','Treatment','text'],['treatment_at','Time','datetime-local'],status('scheduled','in_progress','pending','completed')]},
  Operations:{table:'operations',fields:[patient,['surgeon_id','Surgeon','doctors'],['procedure','Procedure','text'],['scheduled_at','Time','datetime-local'],status('scheduled','in_preparation','in_progress','completed','cancelled')]},
  Care:{table:'care_updates',fields:[['type','Type',['lab_result','medication_review','bed_transfer','discharge']],['details','Details','text'],patient,['is_done','Done',['false','true']]]},
  Staff:{table:'profiles',noAdd:true,fields:[['full_name','Name','readonly'],['role','Role',['pending','admin','doctor','nurse','receptionist']]]}
}
const looks = {
  Patients:['patients','CLINICAL','Everyone in your care, with their current condition.'],
  Doctors:['doctors','CLINICAL','Clinicians on record and whether they are active.'],
  Appointments:['calendar','CARE COORDINATION','Every booked visit and where it stands.'],
  Treatments:['treatment','CARE COORDINATION','Treatments planned, under way and completed.'],
  Operations:['operation','CARE COORDINATION','Theatre schedule from preparation to completion.'],
  Care:['care','CARE COORDINATION','Lab results, reviews, transfers and discharges.'],
  Staff:['staff','ADMINISTRATION','']
}
const editable = ['status','condition','is_done','is_active','role']

// Lists load in this order, newest or alphabetical first.
const order = {appointments:'scheduled_at',treatments:'treatment_at',operations:'scheduled_at',care_updates:'created_at'}
const sorted = table => q => order[table] ? q.order(order[table],{ascending:false}) : q.order('full_name')
const step = 100 // rows drawn at a time; search and totals always cover everything

export default function Records({name,me,title=true,rowAction,onChanged}) {
  const {table,fields,noAdd} = pages[name]
  const [rows,setRows] = useState(null)
  const [refs,setRefs] = useState({})
  const [form,setForm] = useState({})
  const [q,setQ] = useState('')
  const [shown,setShown] = useState(step)
  const [error,setError] = useState('')
  const [doctorId,setDoctorId] = useState('')
  const [identityError,setIdentityError] = useState('')
  const isDoctor=me?.role==='doctor'
  const canAdd=!noAdd&&(!isDoctor||table==='patients'||table==='appointments')
  const addFields=fields.filter(([key])=>!isDoctor||!['assigned_doctor_id','doctor_id'].includes(key))
  async function load() {
    const {data,error} = await all(table,'*',sorted(table))
    if (error) setError(error.message); else setRows(data)
  }
  useEffect(()=>{
    load()
    for (const t of ['patients','doctors']) all(t,'id,full_name',sorted(t)).then(({data})=>setRefs(r=>({...r,[t]:data||[]})))
    if (me?.role==='doctor') db.from('doctors').select('id').eq('profile_id',me.id).maybeSingle().then(({data,error})=>{
      if (error) setIdentityError(error.message)
      else if (!data) setIdentityError('Your login is not linked to a clinician record. Ask an administrator to link it.')
      else setDoctorId(data.id)
    })
  },[me?.id])
  const show = (row,[k,,type]) => typeof type==='string' && refs[type] ? refs[type].find(x=>x.id===row[k])?.full_name
    : type==='datetime-local' ? when(row[k]) : nice(row[k])
  async function add(e) {
    e.preventDefault(); setError('')
    if (isDoctor&&!doctorId) return setError(identityError||'Your clinician account is still loading.')
    const v = Object.fromEntries(Object.entries(form).filter(([,x])=>x!==''))
    for (const [k,,t] of fields) {
      if (Array.isArray(t) && !v[k]) v[k]=t[0]
      if (t==='datetime-local' && v[k]) v[k]=new Date(v[k]).toISOString()
    }
    if (isDoctor&&table==='patients') v.assigned_doctor_id=doctorId
    if (isDoctor&&table==='appointments') v.doctor_id=doctorId
    const {error} = await db.from(table).insert(v)
    if (error) return setError(error.message)
    setForm({}); e.target.reset(); load()
  }
  async function change(id,k,value) {
    setError('')
    const {data,error} = await db.from(table).update({[k]:value}).eq('id',id).select()
    if (error || !data.length) setError(error?.message || 'Your role cannot change this record.')
    else onChanged?.(data[0],k)
    load()
  }
  const input = ([k,label,type]) => {
    const props = {key:k,'aria-label':label,required:!['date_of_birth','gender','phone','assigned_doctor_id'].includes(k) && !(table==='care_updates'&&k==='patient_id'),onChange:e=>setForm(f=>({...f,[k]:e.target.value}))}
    if (Array.isArray(type)) return <select {...props} required={false}>{type.map(o=><option key={o} value={o}>{label}: {nice(o)}</option>)}</select>
    if (type==='patients'||type==='doctors') return <select {...props}><option value="">{label}…</option>{refs[type]?.map(o=><option key={o.id} value={o.id}>{o.full_name}</option>)}</select>
    return <label key={k}>{label}<input {...props} key={undefined} type={type}/></label>
  }
  const list = rows?.filter(r=>fields.map(f=>show(r,f)).join(' ').toLowerCase().includes(q.toLowerCase()))
  const [icon,eyebrow,blurb] = looks[name]
  const named = ['full_name','patient_id'].includes(fields[0][0])
  const person = text => <span className="cell-person"><Avatar name={text}/>{text}</span>
  return <>
    {title&&<PageHero icon={icon} eyebrow={eyebrow} title={name} text={blurb}>{rows&&<span className="hero-count"><b>{rows.length}</b>{rows.length===1?'record':'records'}</span>}</PageHero>}
    {canAdd && <form className="card add" onSubmit={add}><h2 className="form-title"><i><Icon name={icon}/></i>New record</h2>{addFields.map(input)}<button disabled={isDoctor&&!doctorId}>Add record</button></form>}
    {identityError&&isDoctor&&canAdd&&<p role="alert">{identityError}</p>}
    {error && <p role="alert">{error}</p>}
    <section className="card scroll">
      <div className="table-tools"><input placeholder={'Search '+name.toLowerCase()} value={q} onChange={e=>{setQ(e.target.value); setShown(step)}}/>
        {rows?.length>0&&<StatusCounts rows={rows} field={fields.find(f=>editable.includes(f[0]))}/>}</div>
      <table><thead><tr>{fields.map(f=><th key={f[0]}>{f[1]}</th>)}{rowAction&&<th>Account</th>}</tr></thead>
      <tbody>{list?.slice(0,shown).map(r=><tr key={r.id}>{fields.map(f=><td key={f[0]} data-label={f[1]}>{editable.includes(f[0])
        ? <select className={'pill'+(f[0]==='is_active'&&String(r.is_active)==='false'?' inactive':tone(r[f[0]],f[0]))} value={String(r[f[0]])} onChange={e=>change(r.id,f[0],e.target.value)}>{f[2].map(o=><option key={o} value={o}>{nice(o)}</option>)}</select>
        : named&&f===fields[0]&&show(r,f) ? person(show(r,f)) : show(r,f)}</td>)}{rowAction&&<td data-label="Account">{rowAction(r)}</td>}</tr>)}</tbody></table>
      {list?.length>shown&&<div className="show-more"><span>Showing {shown} of {list.length}</span><button type="button" className="secondary" onClick={()=>setShown(shown+step)}>Show more</button></div>}
      {!list ? <><p>Loading…</p>{!error&&<Skeleton/>}</> : !list.length && <Empty icon={icon}>No records found.</Empty>}
    </section>
  </>
}
