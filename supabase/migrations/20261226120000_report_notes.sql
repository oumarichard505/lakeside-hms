-- Optional notes that staff add on the Reports page. Requires 20261225190000_doctor_workflows.sql.
CREATE TABLE IF NOT EXISTS public.report_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id uuid DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE SET NULL,
  body text NOT NULL CHECK (length(trim(body)) > 0 AND length(body) <= 2000),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS report_notes_created_idx
  ON public.report_notes(created_at DESC);
CREATE INDEX IF NOT EXISTS report_notes_author_created_idx
  ON public.report_notes(author_id, created_at DESC);

ALTER TABLE public.report_notes ENABLE ROW LEVEL SECURITY;

-- Staff can only supply the text; the database sets the author and time.
-- There is no UPDATE or DELETE access, so saved notes cannot be altered from the app.
REVOKE ALL ON public.report_notes FROM anon, authenticated;
GRANT SELECT ON public.report_notes TO authenticated;
GRANT INSERT (body) ON public.report_notes TO authenticated;

DROP POLICY IF EXISTS report_notes_read ON public.report_notes;
CREATE POLICY report_notes_read
  ON public.report_notes FOR SELECT TO authenticated
  USING (
    public.current_staff_role() = 'admin'
    OR (
      public.current_staff_role() IN ('doctor','nurse','receptionist')
      AND author_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS report_notes_add ON public.report_notes;
CREATE POLICY report_notes_add
  ON public.report_notes FOR INSERT TO authenticated
  WITH CHECK (
    public.current_staff_role() IN ('doctor','nurse','receptionist')
    AND author_id = (SELECT auth.uid())
  );

NOTIFY pgrst, 'reload schema';
