import {createClient} from 'npm:@supabase/supabase-js@2'
import {createHandler} from './handler.ts'

// Supabase injects these values. The admin key never leaves the server.
const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  ?? JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}').default
const admin = createClient(Deno.env.get('SUPABASE_URL')!, key, {auth:{persistSession:false,autoRefreshToken:false}})

Deno.serve(createHandler(admin))
