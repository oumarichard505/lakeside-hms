import test from 'node:test'
import assert from 'node:assert/strict'
import {createClient} from '@supabase/supabase-js'
import {createAll} from '../src/all.js'

// A table behind Supabase's per-request row limit.
function setup(size,limit,{failAt}={}) {
  const table=Array.from({length:size},(_,id)=>({id})), requests=[]
  const fetch=async input=>{
    const p=new URL(input.url||input).searchParams, from=+(p.get('offset')||0), want=+p.get('limit')
    requests.push({from,want,order:p.get('order')})
    if (requests.length===failAt) return Response.json({message:'broken'},{status:400})
    const rows=table.slice(from,from+Math.min(want,limit))
    return Response.json(rows,{headers:{'content-range':`${from}-${from+rows.length-1}/${size}`}})
  }
  return {requests,all:createAll(createClient('http://fake.test','key',{auth:{persistSession:false},global:{fetch}}))}
}
test('loads every row, whatever limit the server applies',async()=>{
  for (const [size,limit,calls] of [[0,1000,1],[5,1000,1],[1000,1000,1],[1001,1000,2],[2500,1000,3],[2500,400,7]]) {
    const {all,requests}=setup(size,limit), r=await all('patients','id',q=>q.order('full_name'))
    assert.equal(r.error,null); assert.equal(r.data.length,size); assert.equal(r.total,size); assert.equal(requests.length,calls)
    assert.equal(requests[0].order,'full_name.asc,id.asc') // a stable order, so pages never overlap
  }
})
test('stops at the requested maximum but still reports the full total',async()=>{
  const {all}=setup(2500,1000), r=await all('messages','*',undefined,1200)
  assert.equal(r.data.length,1200); assert.equal(r.total,2500)
})
test('reports a failure instead of returning part of a list',async()=>{
  const r=await setup(2500,1000,{failAt:2}).all('patients','id')
  assert.equal(r.data,null); assert.equal(r.error.message,'broken')
})
