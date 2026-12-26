// Admin-only account management: create and delete employee accounts, and reset passwords.
// `admin` is a Supabase client that bypasses RLS, so every request must pass the role check below.
const roles = ['admin','doctor','nurse','receptionist']
const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const cors = {
  'Access-Control-Allow-Origin':'*',
  'Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods':'POST, OPTIONS'
}

class Refused extends Error {
  status: number
  constructor(status: number, message: string) {super(message); this.status=status}
}
const text = (v: unknown) => typeof v==='string' ? v.trim() : ''

function checkPassword(v: unknown): string {
  if (typeof v!=='string' || v.length<8) throw new Refused(400,'The password must be at least 8 characters.')
  if (new TextEncoder().encode(v).length>72) throw new Refused(400,'The password is too long.')
  return v
}

async function requireAdmin(admin: any, req: Request): Promise<string> {
  const token = (req.headers.get('Authorization')||'').replace(/^Bearer\s+/i,'')
  if (!token) throw new Refused(401,'Sign in first.')
  const {data,error} = await admin.auth.getUser(token)
  if (error || !data?.user) throw new Refused(401,'Your session has expired. Sign in again.')
  const {data:profile,error:profileError} = await admin.from('profiles').select('role').eq('id',data.user.id).maybeSingle()
  if (profileError) throw profileError
  if (profile?.role!=='admin') throw new Refused(403,'Only an administrator can manage staff accounts.')
  return data.user.id
}

async function saveRecords(admin: any, id: string, full_name: string, role: string, specialty: string, doctorId: string) {
  // The sign-up trigger normally creates the profile; add it here if it did not.
  const updated = await admin.from('profiles').update({full_name,role}).eq('id',id).select('id')
  if (updated.error) throw updated.error
  if (!updated.data.length) {
    const {error} = await admin.from('profiles').insert({id,full_name,role})
    if (error) throw error
  }
  if (role!=='doctor') return
  if (doctorId) {
    const linked = await admin.from('doctors').update({profile_id:id,is_active:true}).eq('id',doctorId).is('profile_id',null).select('id')
    if (linked.error) throw linked.error
    if (!linked.data.length) throw new Refused(409,'That clinician record is already linked to another account.')
  } else {
    const {error} = await admin.from('doctors').insert({full_name,specialty,is_active:true,profile_id:id})
    if (error) throw error
  }
}

async function createEmployee(admin: any, body: any) {
  const email = text(body.email).toLowerCase(), full_name = text(body.full_name), role = text(body.role)
  const specialty = text(body.specialty), doctorId = text(body.doctor_id)
  if (!full_name || full_name.length>200) throw new Refused(400,'Enter the employee’s full name.')
  if (!/^\S+@\S+\.\S+$/.test(email)) throw new Refused(400,'Enter a valid email address.')
  if (!roles.includes(role)) throw new Refused(400,'Choose a valid role.')
  if (role==='doctor' && doctorId && !uuid.test(doctorId)) throw new Refused(400,'Choose a valid clinician record.')
  if (role==='doctor' && !doctorId && !specialty) throw new Refused(400,'Enter the doctor’s specialty.')
  const password = checkPassword(body.password)

  const {data,error} = await admin.auth.admin.createUser({email,password,email_confirm:true,user_metadata:{full_name,must_change_password:true}})
  if (error) throw new Refused(error.code==='email_exists'?409:400, error.code==='email_exists'?'An account with this email already exists.':error.message)
  const id = data.user.id
  try {
    await saveRecords(admin,id,full_name,role,specialty,doctorId)
  } catch (cause: any) {
    // Never leave a login behind without its staff records.
    const undo = await admin.auth.admin.deleteUser(id)
    const reason = cause?.message||'The staff records could not be saved.'
    throw new Refused(cause instanceof Refused?cause.status:500, undo.error
      ? `${reason} The login for ${email} was created but could not be removed. Delete it in Supabase before trying again.`
      : `${reason} No account was created.`)
  }
  return {id,email,full_name,role}
}

async function resetPassword(admin: any, body: any, actor: string) {
  const id = text(body.user_id)
  if (!uuid.test(id)) throw new Refused(400,'Choose an employee.')
  const password = checkPassword(body.password)
  const {data:profile,error:profileError} = await admin.from('profiles').select('id,full_name').eq('id',id).maybeSingle()
  if (profileError) throw profileError
  if (!profile) throw new Refused(404,'That employee no longer exists.')
  const {error} = await admin.auth.admin.updateUserById(id,
    id===actor ? {password} : {password,user_metadata:{must_change_password:true}}) // they choose their own at the next sign-in
  if (error) throw new Refused(400,error.message)
  return {id,full_name:profile.full_name}
}

async function deleteEmployee(admin: any, body: any, actor: string) {
  const id = text(body.user_id)
  if (!uuid.test(id)) throw new Refused(400,'Choose an employee.')
  // The caller is an admin, so blocking self-deletion also keeps at least one admin.
  if (id===actor) throw new Refused(400,'You cannot delete your own account.')
  const {data:profile,error:profileError} = await admin.from('profiles').select('id,full_name').eq('id',id).maybeSingle()
  if (profileError) throw profileError
  if (!profile) throw new Refused(404,'That employee no longer exists.')
  const {data:doctor,error:doctorError} = await admin.from('doctors').select('id').eq('profile_id',id).maybeSingle()
  if (doctorError) throw doctorError

  const {error} = await admin.auth.admin.deleteUser(id)
  if (error) {
    console.error(error.message)
    throw new Refused(409,'This account could not be deleted. Other records, such as messages, may still depend on it. Nothing was changed.')
  }
  // Patients and appointments refer to the clinician record, so keep it but mark it inactive.
  const cleanup = [await admin.from('profiles').delete().eq('id',id)]
  if (doctor) cleanup.push(await admin.from('doctors').update({profile_id:null,is_active:false}).eq('id',doctor.id))
  const failed = cleanup.find(r=>r.error)
  if (failed) {
    console.error(failed.error.message)
    throw new Refused(500,'The login was deleted, but some staff details could not be updated. Check the Staff and Doctors pages.')
  }
  return {id,full_name:profile.full_name,doctor_kept:!!doctor}
}

export function createHandler(admin: any) {
  return async (req: Request): Promise<Response> => {
    const reply = (status: number, body: unknown) => Response.json(body,{status,headers:cors})
    if (req.method==='OPTIONS') return new Response('ok',{headers:cors})
    if (req.method!=='POST') return reply(405,{error:'Method not allowed.'})
    try {
      const actor = await requireAdmin(admin,req)
      const body = await req.json().catch(()=>null)
      if (!body || typeof body!=='object') throw new Refused(400,'The request was not valid.')
      let result
      if (body.action==='create') result = await createEmployee(admin,body)
      else if (body.action==='reset_password') result = await resetPassword(admin,body,actor)
      else if (body.action==='delete') result = await deleteEmployee(admin,body,actor)
      else throw new Refused(400,'Unknown action.')
      console.log(JSON.stringify({action:body.action,actor,target:result.id})) // kept in the function logs; never includes passwords
      return reply(200,result)
    } catch (e: any) {
      if (e instanceof Refused) return reply(e.status,{error:e.message})
      console.error(e?.message||e)
      return reply(500,{error:'Something went wrong. Please try again.'})
    }
  }
}
