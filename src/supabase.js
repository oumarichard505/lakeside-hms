import {createClient} from '@supabase/supabase-js'
import {createAll} from './all'
// Read before createClient, which clears the address after using an emailed link.
const link = new URLSearchParams(location.hash.slice(1))
export const cameToReset = link.get('type')==='recovery', linkError = link.get('error_description')
export const db = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_KEY)
export const all = createAll(db)
export const when = v => v ? new Date(v).toLocaleString([], {month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'}) : ''
export const nice = v => String(v ?? '').replaceAll('_',' ')
