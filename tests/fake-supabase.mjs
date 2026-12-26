// Small in-memory stand-in for Supabase Auth and its REST API, passed to supabase-js as `fetch`.
import {randomUUID} from 'node:crypto'
const json = (status,body) => new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json','x-supabase-api-version':'2024-01-01'}})

export function fakeSupabase({trigger=true}={}) {
  const db = {users:[],profiles:[],doctors:[],fail:{}}
  db.addUser = (role,full_name='Someone') => {
    const id=randomUUID(); db.users.push({id,email:`${id}@example.test`,password:'original-pass'}); db.profiles.push({id,full_name,role}); return id
  }
  db.fetch = async (input,init={}) => {
    const url=new URL(input.url||input), method=init.method||'GET', headers=new Headers(init.headers), path=url.pathname
    const body=init.body?JSON.parse(init.body):null
    if (path==='/auth/v1/user') { // test tokens look like "token-<user id>"
      const user=db.users.find(u=>headers.get('authorization')===`Bearer token-${u.id}`)
      return user?json(200,{id:user.id,email:user.email}):json(401,{code:'bad_jwt',message:'invalid JWT'})
    }
    if (path==='/auth/v1/admin/users' && method==='POST') {
      if (db.users.some(u=>u.email===body.email)) return json(422,{code:'email_exists',message:'exists'})
      const user={id:randomUUID(),...body}; db.users.push(user)
      if (trigger) db.profiles.push({id:user.id,full_name:body.user_metadata.full_name,role:'pending'})
      return json(200,{id:user.id,email:user.email})
    }
    if (path.startsWith('/auth/v1/admin/users/')) {
      const id=path.split('/').pop(), user=db.users.find(u=>u.id===id)
      if (!user) return json(404,{message:'User not found'})
      if (method==='GET') return json(200,{id,email:user.email})
      if (method==='PUT') {Object.assign(user,body); return json(200,{id})}
      if (method==='DELETE') {
        if (db.fail.deleteUser) return json(500,{message:'delete failed'})
        db.users=db.users.filter(u=>u.id!==id); if (!db.fail.cascade) db.profiles=db.profiles.filter(p=>p.id!==id)
        db.doctors.forEach(d=>{if (d.profile_id===id) d.profile_id=null}); return json(200,{})
      }
    }
    if (path.startsWith('/rest/v1/')) {
      const table=path.slice(9)
      if (db.fail[`${method} ${table}`]) return json(400,{message:db.fail[`${method} ${table}`]})
      const filters=[...url.searchParams].filter(([k])=>!['select','order','limit','columns'].includes(k))
      const match=row=>filters.every(([k,v])=>v.startsWith('eq.')?String(row[k])===v.slice(3):v==='is.null'?row[k]==null:v.startsWith('in.(')?v.slice(4,-1).split(',').includes(String(row[k])):v.startsWith('neq.')?String(row[k])!==v.slice(4):true)
      if (method==='POST') {const row={id:randomUUID(),...body}; (db[table]??=[]).push(row); return json(201,[row])}
      const rows=(db[table]||[]).filter(match)
      if (method==='PATCH') rows.forEach(r=>Object.assign(r,body))
      if (method==='DELETE') db[table]=(db[table]||[]).filter(r=>!match(r))
      if (headers.get('accept')?.includes('pgrst.object')) return rows.length===1?json(200,rows[0]):json(406,{code:'PGRST116',details:`The result contains ${rows.length} rows`,message:'not one row'})
      return json(200,rows)
    }
    return json(404,{message:`unexpected ${method} ${path}`})
  }
  return db
}
