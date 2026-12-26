# Lakeside Healthcare
React + Vite + Supabase.

    cp .env.example .env
    npm install
    npm run dev      # http://localhost:3000

New accounts are `pending` until an admin approves them on the Staff page.

Admins can also create and delete employee accounts and reset passwords on the Staff page. Deleting a doctor’s account keeps their clinician record and marks it inactive. This uses the `admin-users` Edge Function, which must be deployed once (and again after changing it):

    npx supabase login
    npx supabase functions deploy admin-users --use-api --project-ref YOUR_PROJECT_REF

New and reset passwords are temporary: the employee chooses their own at the next sign-in. For “Forgot password?” emails, add your site’s address under Authentication → URL Configuration in Supabase.

Test the function and data loading with `node --test tests/`.

Apply the SQL files in `supabase/migrations`, in order, to your Supabase project before using doctor attendance, leave requests, role-based patient access, saved report notes, and blocking inactive doctors. After approving a doctor account on the Staff page, the Staff page asks the admin to create or link their clinician record. Links can be changed later from **Doctor access**.
