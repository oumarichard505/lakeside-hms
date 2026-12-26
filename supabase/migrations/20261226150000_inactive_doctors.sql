-- Marking a doctor inactive now removes their access. Requires 20261225190000_doctor_workflows.sql.
-- Every staff rule checks current_staff_role(), so reporting 'inactive' here blocks all of them at once.
-- Setting the doctor back to active restores access.
CREATE OR REPLACE FUNCTION public.current_staff_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT CASE
    WHEN p.role::text = 'doctor' AND EXISTS (
      SELECT 1 FROM public.doctors AS d
      WHERE d.profile_id = p.id AND d.is_active::text = 'false'
    ) THEN 'inactive'
    ELSE p.role::text
  END
  FROM public.profiles AS p
  WHERE p.id = (SELECT auth.uid())
  LIMIT 1
$$;

CREATE OR REPLACE FUNCTION public.current_doctor_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT d.id
  FROM public.doctors AS d
  WHERE d.profile_id = (SELECT auth.uid())
    AND d.is_active::text IS DISTINCT FROM 'false'
  LIMIT 1
$$;

-- Messages have their own rules; this only narrows them to active, approved staff.
DROP POLICY IF EXISTS active_staff_only_messages ON public.messages;
CREATE POLICY active_staff_only_messages
  ON public.messages AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.current_staff_role()) IN ('admin','doctor','nurse','receptionist'))
  WITH CHECK ((SELECT public.current_staff_role()) IN ('admin','doctor','nurse','receptionist'));

NOTIFY pgrst, 'reload schema';
