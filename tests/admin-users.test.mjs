import test from 'node:test'
import assert from 'node:assert/strict'
import {createClient} from '@supabase/supabase-js'
import {createHandler} from '../supabase/functions/admin-users/handler.ts'
import {fakeSupabase} from './fake-supabase.mjs'

console.log = console.error = () => {}
function setup(options) {
  const db=fakeSupabase(options)
  const client=createClient('http://fake.test','service-key',{auth:{persistSession:false,autoRefreshToken:false},global:{fetch:db.fetch}})
  const handler=createHandler(client), adminId=db.addUser('admin')
  const call=async(body,as=adminId)=>{
    const res=await handler(new Request('http://fake.test/fn',{method:'POST',headers:as?{Authorization:`Bearer token-${as}`}:{},body:JSON.stringify(body)}))
    return {status:res.status,...await res.json()}
  }
  return {db,handler,adminId,call}
}
const nurse={action:'create',email:' New.Nurse@Example.test ',full_name:'New Nurse',role:'nurse',password:'temporary-1'}
const doctor={...nurse,role:'doctor',specialty:'Cardiology'}

test('only a signed-in admin can create accounts or reset passwords',async()=>{
  const {db,call}=setup(), target=db.addUser('nurse'), before=db.users.length
  for (const role of ['doctor','nurse','receptionist','pending']) {
    const id=db.addUser(role)
    assert.equal((await call(nurse,id)).status,403)
    assert.equal((await call({action:'reset_password',user_id:target,password:'hacked-pass'},id)).status,403)
    assert.equal((await call({action:'delete',user_id:target},id)).status,403)
  }
  assert.equal((await call(nurse,null)).status,401)
  assert.equal((await call(nurse,'not-a-user')).status,401)
  assert.equal(db.users.length,before+4)
  assert.equal(db.users.find(u=>u.id===target).password,'original-pass')
})
test('creates a confirmed login and an approved profile',async()=>{
  for (const trigger of [true,false]) {
    const {db,call}=setup({trigger}), r=await call(nurse)
    assert.equal(r.status,200); assert.equal(r.email,'new.nurse@example.test'); assert.equal(r.password,undefined)
    assert.equal(db.users.at(-1).email_confirm,true); assert.equal(db.users.at(-1).user_metadata.must_change_password,true)
    assert.deepEqual(db.profiles.filter(p=>p.id===r.id),[{id:r.id,full_name:'New Nurse',role:'nurse'}])
    assert.equal(db.doctors.length,0)
  }
})
test('a doctor gets a new linked clinician record',async()=>{
  const {db,call}=setup(), r=await call(doctor)
  assert.equal(r.status,200)
  assert.equal(db.doctors.length,1); assert.equal(db.doctors[0].profile_id,r.id); assert.equal(db.doctors[0].specialty,'Cardiology')
})
test('a doctor can use an existing unlinked record, but never one already linked',async()=>{
  const {db,call}=setup(), id='11111111-1111-4111-8111-111111111111'
  db.doctors.push({id,full_name:'Dr Old',profile_id:null})
  const r=await call({...doctor,doctor_id:id})
  assert.equal(r.status,200); assert.equal(db.doctors.length,1); assert.equal(db.doctors[0].profile_id,r.id)
  const users=db.users.length, again=await call({...doctor,email:'b@example.test',doctor_id:id})
  assert.equal(again.status,409); assert.equal(db.users.length,users); assert.equal(db.doctors[0].profile_id,r.id)
})
test('removes the login when the staff records cannot be saved',async()=>{
  const {db,call}=setup(), users=db.users.length
  db.fail['POST doctors']='doctors failed'
  const r=await call(doctor)
  assert.equal(r.status,500); assert.match(r.error,/No account was created/); assert.equal(db.users.length,users)
  db.fail.deleteUser=true
  assert.match((await call(doctor)).error,/could not be removed/)
})
test('rejects bad input and duplicate emails',async()=>{
  const {db,call}=setup(), users=db.users.length
  for (const bad of [{email:'nope'},{full_name:' '},{role:'pending'},{role:'owner'},{password:'short'},{password:'x'.repeat(73)},{role:'doctor',specialty:''},{role:'doctor',doctor_id:'x'}])
    assert.equal((await call({...nurse,...bad})).status,400,JSON.stringify(bad))
  assert.equal((await call({action:'other'})).status,400); assert.equal((await call(null)).status,400)
  assert.equal(db.users.length,users)
  await call(nurse)
  const again=await call(nurse); assert.equal(again.status,409); assert.match(again.error,/already exists/)
})
test('resets only the chosen employee’s password',async()=>{
  const {db,adminId,call}=setup(), id=db.addUser('doctor','Dr Who')
  const r=await call({action:'reset_password',user_id:id,password:'brand-new-1'})
  assert.deepEqual(r,{status:200,id,full_name:'Dr Who'})
  assert.equal(db.users.find(u=>u.id===id).password,'brand-new-1'); assert.equal(db.users.find(u=>u.id===adminId).password,'original-pass')
  assert.equal(db.users.find(u=>u.id===id).user_metadata.must_change_password,true)
  await call({action:'reset_password',user_id:adminId,password:'my-own-pass'})
  assert.equal(db.users.find(u=>u.id===adminId).user_metadata,undefined)
  assert.equal((await call({action:'reset_password',user_id:id,password:'short'})).status,400)
  assert.equal((await call({action:'reset_password',user_id:'11111111-1111-4111-8111-111111111111',password:'brand-new-1'})).status,404)
})
test('deletes the login and profile but keeps the doctor’s record as inactive',async()=>{
  for (const noCascade of [false,true]) {
    const {db,call}=setup(), other=db.addUser('nurse'), {id}=await call(doctor)
    db.fail.cascade=noCascade
    const r=await call({action:'delete',user_id:id})
    assert.equal(r.status,200); assert.equal(r.doctor_kept,true)
    assert.ok(!db.users.some(u=>u.id===id)); assert.ok(!db.profiles.some(p=>p.id===id)); assert.ok(db.users.some(u=>u.id===other))
    assert.equal(db.doctors.length,1); assert.equal(db.doctors[0].is_active,false); assert.equal(db.doctors[0].profile_id,null)
    assert.equal((await call({action:'delete',user_id:id})).status,404)
    const back=await call({...doctor,doctor_id:db.doctors[0].id}) // returning doctor
    assert.equal(back.status,200); assert.equal(db.doctors[0].is_active,true)
  }
})
test('an admin cannot delete their own account, and a blocked delete changes nothing',async()=>{
  const {db,adminId,call}=setup(), {id}=await call(doctor), users=db.users.length
  assert.equal((await call({action:'delete',user_id:adminId})).status,400)
  assert.equal((await call({action:'delete',user_id:'x'})).status,400)
  db.fail.deleteUser=true
  assert.equal((await call({action:'delete',user_id:id})).status,409)
  assert.equal(db.users.length,users); assert.equal(db.doctors[0].profile_id,id); assert.equal(db.doctors[0].is_active,true)
})
test('answers the browser preflight request',async()=>{
  const res=await setup().handler(new Request('http://fake.test/fn',{method:'OPTIONS'}))
  assert.equal(res.status,200); assert.match(res.headers.get('Access-Control-Allow-Headers'),/authorization/)
})
