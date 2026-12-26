// Supabase returns a limited number of rows per request (1,000 by default) without warning.
// This keeps asking until every matching row, or `max` rows, has arrived.
export const createAll = db => async (table,columns,refine=q=>q,max=Infinity) => {
  const rows=[]
  let total
  do {
    const query=db.from(table).select(columns,total===undefined?{count:'exact'}:undefined)
    const {data,error,count}=await refine(query).order('id').range(rows.length,Math.min(rows.length+1000,max)-1)
    if (error) return {data:null,error}
    total??=count??data.length
    if (!data.length) break
    rows.push(...data)
  } while (rows.length<Math.min(total,max))
  // A record added while loading can shift the pages, so drop repeats.
  const seen=new Set()
  return {data:rows.filter(r=>r.id===undefined||!seen.has(r.id)&&seen.add(r.id)),error:null,total}
}
