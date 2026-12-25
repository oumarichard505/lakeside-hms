ALTER TABLE public.doctors
  ADD COLUMN IF NOT EXISTS profile_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL;

CREATE UNIQUE INDEX IF NOT EXISTS doctors_profile_id_unique
  ON public.doctors(profile_id)
  WHERE profile_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.current_staff_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT p.role::text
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
  LIMIT 1
$$;

CREATE OR REPLACE FUNCTION public.is_patient_assigned_to_current_doctor(patient_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.patients AS p
    WHERE p.id = patient_id
      AND p.assigned_doctor_id = public.current_doctor_id()
  )
$$;

REVOKE ALL ON FUNCTION public.current_staff_role() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.current_doctor_id() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_patient_assigned_to_current_doctor(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.current_staff_role() TO authenticated;
GRANT EXECUTE ON FUNCTION public.current_doctor_id() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_patient_assigned_to_current_doctor(uuid) TO authenticated;

CREATE TABLE IF NOT EXISTS public.shift_attendance (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  doctor_id uuid NOT NULL REFERENCES public.doctors(id) ON DELETE RESTRICT,
  clock_in_at timestamptz NOT NULL DEFAULT now(),
  clock_out_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT shift_attendance_clock_order CHECK (
    clock_out_at IS NULL OR clock_out_at >= clock_in_at
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS shift_attendance_one_open_shift
  ON public.shift_attendance(doctor_id)
  WHERE clock_out_at IS NULL;

CREATE INDEX IF NOT EXISTS shift_attendance_clock_in_idx
  ON public.shift_attendance(clock_in_at DESC);

CREATE TABLE IF NOT EXISTS public.leave_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  doctor_id uuid NOT NULL REFERENCES public.doctors(id) ON DELETE RESTRICT,
  starts_on date NOT NULL,
  ends_on date NOT NULL,
  reason text NOT NULL CHECK (length(trim(reason)) > 0),
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','approved','rejected')),
  reviewed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT leave_requests_date_order CHECK (ends_on >= starts_on)
);

CREATE INDEX IF NOT EXISTS leave_requests_status_created_idx
  ON public.leave_requests(status, created_at DESC);

CREATE INDEX IF NOT EXISTS leave_requests_doctor_created_idx
  ON public.leave_requests(doctor_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.protect_shift_attendance_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  IF public.current_staff_role() = 'admin' THEN
    RETURN NEW;
  END IF;

  IF NEW.id IS DISTINCT FROM OLD.id
    OR NEW.doctor_id IS DISTINCT FROM OLD.doctor_id
    OR NEW.clock_in_at IS DISTINCT FROM OLD.clock_in_at
    OR NEW.created_at IS DISTINCT FROM OLD.created_at
    OR OLD.clock_out_at IS NOT NULL
    OR NEW.clock_out_at IS NULL THEN
    RAISE EXCEPTION 'A shift can only be clocked out once by its owner';
  END IF;

  NEW.clock_out_at := now();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.protect_shift_attendance_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  IF public.current_staff_role() = 'doctor' THEN
    IF NEW.doctor_id IS DISTINCT FROM public.current_doctor_id() THEN
      RAISE EXCEPTION 'Doctors can only start their own shift';
    END IF;
    NEW.clock_in_at := now();
    NEW.clock_out_at := NULL;
    NEW.created_at := now();
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.protect_leave_request_review()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  IF public.current_staff_role() <> 'admin'
    OR OLD.status <> 'pending'
    OR NEW.status NOT IN ('approved','rejected')
    OR NEW.id IS DISTINCT FROM OLD.id
    OR NEW.doctor_id IS DISTINCT FROM OLD.doctor_id
    OR NEW.starts_on IS DISTINCT FROM OLD.starts_on
    OR NEW.ends_on IS DISTINCT FROM OLD.ends_on
    OR NEW.reason IS DISTINCT FROM OLD.reason
    OR NEW.created_at IS DISTINCT FROM OLD.created_at
    OR NEW.reviewed_by IS DISTINCT FROM (SELECT auth.uid())
    OR NEW.reviewed_at IS NULL THEN
    RAISE EXCEPTION 'Only an admin can review a pending leave request';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS protect_shift_attendance_update ON public.shift_attendance;
CREATE TRIGGER protect_shift_attendance_update
  BEFORE UPDATE ON public.shift_attendance
  FOR EACH ROW EXECUTE FUNCTION public.protect_shift_attendance_update();

DROP TRIGGER IF EXISTS protect_shift_attendance_insert ON public.shift_attendance;
CREATE TRIGGER protect_shift_attendance_insert
  BEFORE INSERT ON public.shift_attendance
  FOR EACH ROW EXECUTE FUNCTION public.protect_shift_attendance_insert();

DROP TRIGGER IF EXISTS protect_leave_request_review ON public.leave_requests;
CREATE TRIGGER protect_leave_request_review
  BEFORE UPDATE ON public.leave_requests
  FOR EACH ROW EXECUTE FUNCTION public.protect_leave_request_review();

ALTER TABLE public.shift_attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leave_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.doctors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.patients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.appointments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.treatments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.operations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.care_updates ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE ON public.shift_attendance TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.leave_requests TO authenticated;

DROP POLICY IF EXISTS staff_read_approved_profiles ON public.profiles;
CREATE POLICY staff_read_approved_profiles
  ON public.profiles FOR SELECT TO authenticated
  USING (public.current_staff_role() IN ('admin','doctor','nurse','receptionist'));

DROP POLICY IF EXISTS authenticated_read_own_profile_for_app ON public.profiles;
CREATE POLICY authenticated_read_own_profile_for_app
  ON public.profiles FOR SELECT TO authenticated
  USING (id = (SELECT auth.uid()));

DROP POLICY IF EXISTS approved_staff_profile_scope ON public.profiles;
CREATE POLICY approved_staff_profile_scope
  ON public.profiles AS RESTRICTIVE FOR SELECT TO authenticated
  USING (
    id = (SELECT auth.uid())
    OR public.current_staff_role() IN ('admin','doctor','nurse','receptionist')
  );

DROP POLICY IF EXISTS admins_manage_doctors ON public.doctors;
CREATE POLICY admins_manage_doctors
  ON public.doctors FOR ALL TO authenticated
  USING (public.current_staff_role() = 'admin')
  WITH CHECK (public.current_staff_role() = 'admin');

DROP POLICY IF EXISTS clinical_staff_manage_doctors ON public.doctors;
CREATE POLICY clinical_staff_manage_doctors
  ON public.doctors FOR ALL TO authenticated
  USING (public.current_staff_role() IN ('nurse','receptionist'))
  WITH CHECK (public.current_staff_role() IN ('nurse','receptionist'));

DROP POLICY IF EXISTS doctors_read_linked_record ON public.doctors;
CREATE POLICY doctors_read_linked_record
  ON public.doctors FOR SELECT TO authenticated
  USING (
    public.current_staff_role() = 'doctor'
    AND profile_id = (SELECT auth.uid())
  );

DROP POLICY IF EXISTS approved_staff_doctor_scope_select ON public.doctors;
CREATE POLICY approved_staff_doctor_scope_select
  ON public.doctors AS RESTRICTIVE FOR SELECT TO authenticated
  USING (
    public.current_staff_role() IN ('admin','nurse','receptionist')
    OR (
      public.current_staff_role() = 'doctor'
      AND profile_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS doctors_cannot_change_doctor_records ON public.doctors;
CREATE POLICY doctors_cannot_change_doctor_records
  ON public.doctors AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (public.current_staff_role() IN ('admin','nurse','receptionist'))
  WITH CHECK (public.current_staff_role() IN ('admin','nurse','receptionist'));

DROP POLICY IF EXISTS doctors_cannot_insert_doctor_records ON public.doctors;
CREATE POLICY doctors_cannot_insert_doctor_records
  ON public.doctors AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (public.current_staff_role() IN ('admin','nurse','receptionist'));

DROP POLICY IF EXISTS doctors_cannot_delete_doctor_records ON public.doctors;
CREATE POLICY doctors_cannot_delete_doctor_records
  ON public.doctors AS RESTRICTIVE FOR DELETE TO authenticated
  USING (public.current_staff_role() IN ('admin','nurse','receptionist'));

DROP POLICY IF EXISTS doctors_cannot_insert_profiles ON public.profiles;
CREATE POLICY doctors_cannot_insert_profiles
  ON public.profiles AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (public.current_staff_role() = 'admin');

DROP POLICY IF EXISTS doctors_cannot_update_profiles ON public.profiles;
CREATE POLICY doctors_cannot_update_profiles
  ON public.profiles AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (public.current_staff_role() = 'admin')
  WITH CHECK (public.current_staff_role() = 'admin');

DROP POLICY IF EXISTS doctors_cannot_delete_profiles ON public.profiles;
CREATE POLICY doctors_cannot_delete_profiles
  ON public.profiles AS RESTRICTIVE FOR DELETE TO authenticated
  USING (public.current_staff_role() = 'admin');

DROP POLICY IF EXISTS admins_manage_patients ON public.patients;
CREATE POLICY admins_manage_patients
  ON public.patients FOR ALL TO authenticated
  USING (public.current_staff_role() = 'admin')
  WITH CHECK (public.current_staff_role() = 'admin');

DROP POLICY IF EXISTS clinical_staff_manage_patients ON public.patients;
CREATE POLICY clinical_staff_manage_patients
  ON public.patients FOR ALL TO authenticated
  USING (public.current_staff_role() IN ('nurse','receptionist'))
  WITH CHECK (public.current_staff_role() IN ('nurse','receptionist'));

DROP POLICY IF EXISTS doctors_read_assigned_patients ON public.patients;
CREATE POLICY doctors_read_assigned_patients
  ON public.patients FOR SELECT TO authenticated
  USING (
    public.current_staff_role() = 'doctor'
    AND assigned_doctor_id = public.current_doctor_id()
  );

DROP POLICY IF EXISTS doctors_add_assigned_patients ON public.patients;
CREATE POLICY doctors_add_assigned_patients
  ON public.patients FOR INSERT TO authenticated
  WITH CHECK (
    public.current_staff_role() = 'doctor'
    AND assigned_doctor_id = public.current_doctor_id()
  );

DROP POLICY IF EXISTS doctors_update_assigned_patients ON public.patients;
CREATE POLICY doctors_update_assigned_patients
  ON public.patients FOR UPDATE TO authenticated
  USING (
    public.current_staff_role() = 'doctor'
    AND assigned_doctor_id = public.current_doctor_id()
  )
  WITH CHECK (
    public.current_staff_role() = 'doctor'
    AND assigned_doctor_id = public.current_doctor_id()
  );

DROP POLICY IF EXISTS doctors_patient_scope_select ON public.patients;
CREATE POLICY doctors_patient_scope_select
  ON public.patients AS RESTRICTIVE FOR SELECT TO authenticated
  USING (
    public.current_staff_role() IN ('admin','nurse','receptionist')
    OR (
      public.current_staff_role() = 'doctor'
      AND assigned_doctor_id = public.current_doctor_id()
    )
  );

DROP POLICY IF EXISTS doctors_patient_scope_insert ON public.patients;
CREATE POLICY doctors_patient_scope_insert
  ON public.patients AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (
    public.current_staff_role() IN ('admin','nurse','receptionist')
    OR (
      public.current_staff_role() = 'doctor'
      AND assigned_doctor_id = public.current_doctor_id()
    )
  );

DROP POLICY IF EXISTS doctors_patient_scope_update ON public.patients;
CREATE POLICY doctors_patient_scope_update
  ON public.patients AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (
    public.current_staff_role() IN ('admin','nurse','receptionist')
    OR (
      public.current_staff_role() = 'doctor'
      AND assigned_doctor_id = public.current_doctor_id()
    )
  )
  WITH CHECK (
    public.current_staff_role() IN ('admin','nurse','receptionist')
    OR (
      public.current_staff_role() = 'doctor'
      AND assigned_doctor_id = public.current_doctor_id()
    )
  );

DROP POLICY IF EXISTS doctors_patient_scope_delete ON public.patients;
CREATE POLICY doctors_patient_scope_delete
  ON public.patients AS RESTRICTIVE FOR DELETE TO authenticated
  USING (public.current_staff_role() IN ('admin','nurse','receptionist'));

DROP POLICY IF EXISTS admins_manage_appointments ON public.appointments;
CREATE POLICY admins_manage_appointments
  ON public.appointments FOR ALL TO authenticated
  USING (public.current_staff_role() = 'admin')
  WITH CHECK (public.current_staff_role() = 'admin');

DROP POLICY IF EXISTS clinical_staff_manage_appointments ON public.appointments;
CREATE POLICY clinical_staff_manage_appointments
  ON public.appointments FOR ALL TO authenticated
  USING (public.current_staff_role() IN ('nurse','receptionist'))
  WITH CHECK (public.current_staff_role() IN ('nurse','receptionist'));

DROP POLICY IF EXISTS doctors_read_own_appointments ON public.appointments;
CREATE POLICY doctors_read_own_appointments
  ON public.appointments FOR SELECT TO authenticated
  USING (
    public.current_staff_role() = 'doctor'
    AND doctor_id = public.current_doctor_id()
  );

DROP POLICY IF EXISTS doctors_create_own_appointments ON public.appointments;
CREATE POLICY doctors_create_own_appointments
  ON public.appointments FOR INSERT TO authenticated
  WITH CHECK (
    public.current_staff_role() = 'doctor'
    AND doctor_id = public.current_doctor_id()
    AND public.is_patient_assigned_to_current_doctor(patient_id)
  );

DROP POLICY IF EXISTS doctors_update_own_appointments ON public.appointments;
CREATE POLICY doctors_update_own_appointments
  ON public.appointments FOR UPDATE TO authenticated
  USING (
    public.current_staff_role() = 'doctor'
    AND doctor_id = public.current_doctor_id()
  )
  WITH CHECK (
    public.current_staff_role() = 'doctor'
    AND doctor_id = public.current_doctor_id()
    AND public.is_patient_assigned_to_current_doctor(patient_id)
  );

DROP POLICY IF EXISTS doctors_appointment_scope_select ON public.appointments;
CREATE POLICY doctors_appointment_scope_select
  ON public.appointments AS RESTRICTIVE FOR SELECT TO authenticated
  USING (
    public.current_staff_role() IN ('admin','nurse','receptionist')
    OR (
      public.current_staff_role() = 'doctor'
      AND doctor_id = public.current_doctor_id()
    )
  );

DROP POLICY IF EXISTS doctors_appointment_scope_insert ON public.appointments;
CREATE POLICY doctors_appointment_scope_insert
  ON public.appointments AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (
    public.current_staff_role() IN ('admin','nurse','receptionist')
    OR (
      public.current_staff_role() = 'doctor'
      AND
      doctor_id = public.current_doctor_id()
      AND public.is_patient_assigned_to_current_doctor(patient_id)
    )
  );

DROP POLICY IF EXISTS doctors_appointment_scope_update ON public.appointments;
CREATE POLICY doctors_appointment_scope_update
  ON public.appointments AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (
    public.current_staff_role() IN ('admin','nurse','receptionist')
    OR (
      public.current_staff_role() = 'doctor'
      AND doctor_id = public.current_doctor_id()
    )
  )
  WITH CHECK (
    public.current_staff_role() IN ('admin','nurse','receptionist')
    OR (
      public.current_staff_role() = 'doctor'
      AND
      doctor_id = public.current_doctor_id()
      AND public.is_patient_assigned_to_current_doctor(patient_id)
    )
  );

DROP POLICY IF EXISTS doctors_appointment_scope_delete ON public.appointments;
CREATE POLICY doctors_appointment_scope_delete
  ON public.appointments AS RESTRICTIVE FOR DELETE TO authenticated
  USING (public.current_staff_role() IN ('admin','nurse','receptionist'));

DO $$
DECLARE
  table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['treatments','operations','care_updates']
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS admins_manage_%s ON public.%I', table_name, table_name);
    EXECUTE format(
      'CREATE POLICY admins_manage_%s ON public.%I FOR ALL TO authenticated USING (public.current_staff_role() = ''admin'') WITH CHECK (public.current_staff_role() = ''admin'')',
      table_name, table_name
    );
    EXECUTE format('DROP POLICY IF EXISTS clinical_staff_manage_%s ON public.%I', table_name, table_name);
    EXECUTE format(
      'CREATE POLICY clinical_staff_manage_%s ON public.%I FOR ALL TO authenticated USING (public.current_staff_role() IN (''nurse'',''receptionist'')) WITH CHECK (public.current_staff_role() IN (''nurse'',''receptionist''))',
      table_name, table_name
    );
    EXECUTE format('DROP POLICY IF EXISTS doctors_read_assigned_%s ON public.%I', table_name, table_name);
    EXECUTE format(
      'CREATE POLICY doctors_read_assigned_%s ON public.%I FOR SELECT TO authenticated USING (public.current_staff_role() = ''doctor'' AND public.is_patient_assigned_to_current_doctor(patient_id))',
      table_name, table_name
    );
    EXECUTE format('DROP POLICY IF EXISTS doctors_scope_%s ON public.%I', table_name, table_name);
    EXECUTE format(
      'CREATE POLICY doctors_scope_%s ON public.%I AS RESTRICTIVE FOR SELECT TO authenticated USING (public.current_staff_role() IN (''admin'',''nurse'',''receptionist'') OR (public.current_staff_role() = ''doctor'' AND public.is_patient_assigned_to_current_doctor(patient_id)))',
      table_name, table_name
    );
    EXECUTE format('DROP POLICY IF EXISTS doctors_no_insert_%s ON public.%I', table_name, table_name);
    EXECUTE format(
      'CREATE POLICY doctors_no_insert_%s ON public.%I AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (public.current_staff_role() IN (''admin'',''nurse'',''receptionist''))',
      table_name, table_name
    );
    EXECUTE format('DROP POLICY IF EXISTS doctors_no_update_%s ON public.%I', table_name, table_name);
    EXECUTE format(
      'CREATE POLICY doctors_no_update_%s ON public.%I AS RESTRICTIVE FOR UPDATE TO authenticated USING (public.current_staff_role() IN (''admin'',''nurse'',''receptionist'')) WITH CHECK (public.current_staff_role() IN (''admin'',''nurse'',''receptionist''))',
      table_name, table_name
    );
    EXECUTE format('DROP POLICY IF EXISTS doctors_no_delete_%s ON public.%I', table_name, table_name);
    EXECUTE format(
      'CREATE POLICY doctors_no_delete_%s ON public.%I AS RESTRICTIVE FOR DELETE TO authenticated USING (public.current_staff_role() IN (''admin'',''nurse'',''receptionist''))',
      table_name, table_name
    );
  END LOOP;
END;
$$;

DROP POLICY IF EXISTS admins_manage_attendance ON public.shift_attendance;
CREATE POLICY admins_manage_attendance
  ON public.shift_attendance FOR ALL TO authenticated
  USING (public.current_staff_role() = 'admin')
  WITH CHECK (public.current_staff_role() = 'admin');

DROP POLICY IF EXISTS doctors_read_own_attendance ON public.shift_attendance;
CREATE POLICY doctors_read_own_attendance
  ON public.shift_attendance FOR SELECT TO authenticated
  USING (
    public.current_staff_role() = 'doctor'
    AND doctor_id = public.current_doctor_id()
  );

DROP POLICY IF EXISTS doctors_start_own_shift ON public.shift_attendance;
CREATE POLICY doctors_start_own_shift
  ON public.shift_attendance FOR INSERT TO authenticated
  WITH CHECK (
    public.current_staff_role() = 'doctor'
    AND doctor_id = public.current_doctor_id()
    AND clock_out_at IS NULL
  );

DROP POLICY IF EXISTS doctors_end_own_shift ON public.shift_attendance;
CREATE POLICY doctors_end_own_shift
  ON public.shift_attendance FOR UPDATE TO authenticated
  USING (
    public.current_staff_role() = 'doctor'
    AND doctor_id = public.current_doctor_id()
    AND clock_out_at IS NULL
  )
  WITH CHECK (
    public.current_staff_role() = 'doctor'
    AND doctor_id = public.current_doctor_id()
    AND clock_out_at IS NOT NULL
  );

DROP POLICY IF EXISTS admins_manage_leave_requests ON public.leave_requests;
CREATE POLICY admins_manage_leave_requests
  ON public.leave_requests FOR ALL TO authenticated
  USING (public.current_staff_role() = 'admin')
  WITH CHECK (public.current_staff_role() = 'admin');

DROP POLICY IF EXISTS doctors_read_own_leave_requests ON public.leave_requests;
CREATE POLICY doctors_read_own_leave_requests
  ON public.leave_requests FOR SELECT TO authenticated
  USING (
    public.current_staff_role() = 'doctor'
    AND doctor_id = public.current_doctor_id()
  );

DROP POLICY IF EXISTS doctors_submit_own_leave_requests ON public.leave_requests;
CREATE POLICY doctors_submit_own_leave_requests
  ON public.leave_requests FOR INSERT TO authenticated
  WITH CHECK (
    public.current_staff_role() = 'doctor'
    AND doctor_id = public.current_doctor_id()
    AND status = 'pending'
    AND starts_on >= CURRENT_DATE
    AND reviewed_by IS NULL
    AND reviewed_at IS NULL
  );
