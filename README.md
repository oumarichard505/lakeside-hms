# Lakeside Healthcare
React + Vite + Supabase.

    cp .env.example .env
    npm install
    npm run dev      # http://localhost:3000

New accounts are `pending` until an admin approves them on the Staff page.

Apply the SQL files in `supabase/migrations` to your Supabase project before using doctor attendance, leave requests, and role-based patient access. After approving a doctor account on the Staff page, an admin must link it to its clinician record from **Doctor access**.
