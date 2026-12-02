
-- ============================================================
-- FACETRACK AI - MIGRATION 002
-- SECURITY HARDENING AND RLS POLICY CORRECTIONS
-- PostgreSQL / Supabase
--
-- NON-DESTRUCTIVE
-- Does not drop tables, delete records or reset database.
-- ============================================================

BEGIN;

-- ------------------------------------------------------------
-- 1. VERIFY REQUIRED DATABASE STRUCTURE
-- ------------------------------------------------------------

DO $$
BEGIN
    IF to_regclass('public.profiles') IS NULL
       OR to_regclass('public.students') IS NULL
       OR to_regclass('public.classes') IS NULL
       OR to_regclass('public.attendance') IS NULL
       OR to_regclass('public.attendance_sessions') IS NULL
       OR to_regclass('public.face_samples') IS NULL
    THEN
        RAISE EXCEPTION 'Required FaceTrack AI tables are missing.';
    END IF;
END $$;

-- ------------------------------------------------------------
-- 2. STUDENTS: ADMIN AND ASSIGNED TEACHER ACCESS
-- ------------------------------------------------------------

DROP POLICY IF EXISTS
"Admins and teachers can manage students"
ON public.students;

DROP POLICY IF EXISTS
"Admins and teachers can view students"
ON public.students;

DROP POLICY IF EXISTS
"FT Admin manages students"
ON public.students;

DROP POLICY IF EXISTS
"FT Teachers view assigned students"
ON public.students;

DROP POLICY IF EXISTS
"FT Teachers insert assigned students"
ON public.students;

DROP POLICY IF EXISTS
"FT Teachers update assigned students"
ON public.students;

DROP POLICY IF EXISTS
"FT Teachers delete assigned students"
ON public.students;

CREATE POLICY "FT Admin manages students"
ON public.students
FOR ALL TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

CREATE POLICY "FT Teachers view assigned students"
ON public.students
FOR SELECT TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.classes c
        WHERE c.id = students.class_id
          AND c.teacher_id = auth.uid()
    )
);

CREATE POLICY "FT Teachers insert assigned students"
ON public.students
FOR INSERT TO authenticated
WITH CHECK (
    EXISTS (
        SELECT 1
        FROM public.classes c
        WHERE c.id = students.class_id
          AND c.teacher_id = auth.uid()
    )
);

CREATE POLICY "FT Teachers update assigned students"
ON public.students
FOR UPDATE TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.classes c
        WHERE c.id = students.class_id
          AND c.teacher_id = auth.uid()
    )
)
WITH CHECK (
    EXISTS (
        SELECT 1
        FROM public.classes c
        WHERE c.id = students.class_id
          AND c.teacher_id = auth.uid()
    )
);

CREATE POLICY "FT Teachers delete assigned students"
ON public.students
FOR DELETE TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.classes c
        WHERE c.id = students.class_id
          AND c.teacher_id = auth.uid()
    )
);

-- Preserve existing student own-record SELECT policy.


-- ------------------------------------------------------------
-- 3. FACE SAMPLES: PROTECT BIOMETRIC DATA
-- ------------------------------------------------------------

DROP POLICY IF EXISTS
"Admins and teachers can manage face samples"
ON public.face_samples;

DROP POLICY IF EXISTS
"Admins and teachers can view face samples"
ON public.face_samples;

DROP POLICY IF EXISTS
"Students can view own face sample metadata"
ON public.face_samples;

DROP POLICY IF EXISTS
"FT Admin manages face samples"
ON public.face_samples;

DROP POLICY IF EXISTS
"FT Teachers view assigned face samples"
ON public.face_samples;

DROP POLICY IF EXISTS
"FT Teachers insert assigned face samples"
ON public.face_samples;

DROP POLICY IF EXISTS
"FT Teachers update assigned face samples"
ON public.face_samples;

DROP POLICY IF EXISTS
"FT Teachers delete assigned face samples"
ON public.face_samples;

CREATE POLICY "FT Admin manages face samples"
ON public.face_samples
FOR ALL TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

CREATE POLICY "FT Teachers view assigned face samples"
ON public.face_samples
FOR SELECT TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.students s
        JOIN public.classes c ON c.id = s.class_id
        WHERE s.id = face_samples.student_id
          AND c.teacher_id = auth.uid()
    )
);

CREATE POLICY "FT Teachers insert assigned face samples"
ON public.face_samples
FOR INSERT TO authenticated
WITH CHECK (
    EXISTS (
        SELECT 1
        FROM public.students s
        JOIN public.classes c ON c.id = s.class_id
        WHERE s.id = face_samples.student_id
          AND c.teacher_id = auth.uid()
    )
);

CREATE POLICY "FT Teachers update assigned face samples"
ON public.face_samples
FOR UPDATE TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.students s
        JOIN public.classes c ON c.id = s.class_id
        WHERE s.id = face_samples.student_id
          AND c.teacher_id = auth.uid()
    )
)
WITH CHECK (
    EXISTS (
        SELECT 1
        FROM public.students s
        JOIN public.classes c ON c.id = s.class_id
        WHERE s.id = face_samples.student_id
          AND c.teacher_id = auth.uid()
    )
);

CREATE POLICY "FT Teachers delete assigned face samples"
ON public.face_samples
FOR DELETE TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.students s
        JOIN public.classes c ON c.id = s.class_id
        WHERE s.id = face_samples.student_id
          AND c.teacher_id = auth.uid()
    )
);

-- Students cannot directly read raw biometric embeddings.
-- Face recognition must use authorized teacher access or
-- a secure server-side recognition endpoint.


-- ------------------------------------------------------------
-- 4. ATTENDANCE SESSIONS: RESTRICT ACCESS
-- ------------------------------------------------------------

DROP POLICY IF EXISTS
"Admins and teachers can manage attendance sessions"
ON public.attendance_sessions;

DROP POLICY IF EXISTS
"Authenticated users can view attendance sessions"
ON public.attendance_sessions;

DROP POLICY IF EXISTS
"FT Admin manages attendance sessions"
ON public.attendance_sessions;

DROP POLICY IF EXISTS
"FT Authorized users view sessions"
ON public.attendance_sessions;

DROP POLICY IF EXISTS
"FT Teachers insert assigned sessions"
ON public.attendance_sessions;

DROP POLICY IF EXISTS
"FT Teachers update assigned sessions"
ON public.attendance_sessions;

DROP POLICY IF EXISTS
"FT Teachers delete assigned sessions"
ON public.attendance_sessions;

CREATE POLICY "FT Admin manages attendance sessions"
ON public.attendance_sessions
FOR ALL TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

CREATE POLICY "FT Authorized users view sessions"
ON public.attendance_sessions
FOR SELECT TO authenticated
USING (
    teacher_id = auth.uid()
    OR EXISTS (
        SELECT 1
        FROM public.classes c
        WHERE c.id = attendance_sessions.class_id
          AND c.teacher_id = auth.uid()
    )
    OR EXISTS (
        SELECT 1
        FROM public.students s
        WHERE s.class_id = attendance_sessions.class_id
          AND s.user_id = auth.uid()
    )
);

CREATE POLICY "FT Teachers insert assigned sessions"
ON public.attendance_sessions
FOR INSERT TO authenticated
WITH CHECK (
    teacher_id = auth.uid()
    AND EXISTS (
        SELECT 1
        FROM public.classes c
        WHERE c.id = attendance_sessions.class_id
          AND c.teacher_id = auth.uid()
    )
);

CREATE POLICY "FT Teachers update assigned sessions"
ON public.attendance_sessions
FOR UPDATE TO authenticated
USING (
    teacher_id = auth.uid()
    AND EXISTS (
        SELECT 1
        FROM public.classes c
        WHERE c.id = attendance_sessions.class_id
          AND c.teacher_id = auth.uid()
    )
)
WITH CHECK (
    teacher_id = auth.uid()
    AND EXISTS (
        SELECT 1
        FROM public.classes c
        WHERE c.id = attendance_sessions.class_id
          AND c.teacher_id = auth.uid()
    )
);

CREATE POLICY "FT Teachers delete assigned sessions"
ON public.attendance_sessions
FOR DELETE TO authenticated
USING (
    teacher_id = auth.uid()
    AND EXISTS (
        SELECT 1
        FROM public.classes c
        WHERE c.id = attendance_sessions.class_id
          AND c.teacher_id = auth.uid()
    )
);


-- ------------------------------------------------------------
-- 5. ATTENDANCE: RESTRICT INSERT, SELECT AND UPDATE
-- ------------------------------------------------------------

DROP POLICY IF EXISTS
"Authenticated users can view attendance"
ON public.attendance;

DROP POLICY IF EXISTS
"Teachers and admins can mark attendance"
ON public.attendance;

DROP POLICY IF EXISTS
"Admins can update attendance"
ON public.attendance;

DROP POLICY IF EXISTS
"Teachers can update own class attendance"
ON public.attendance;

DROP POLICY IF EXISTS
"FT Admin views attendance"
ON public.attendance;

DROP POLICY IF EXISTS
"FT Students view own attendance"
ON public.attendance;

DROP POLICY IF EXISTS
"FT Teachers view assigned attendance"
ON public.attendance;

DROP POLICY IF EXISTS
"FT Admin inserts attendance"
ON public.attendance;

DROP POLICY IF EXISTS
"FT Teachers insert assigned attendance"
ON public.attendance;

DROP POLICY IF EXISTS
"FT Admin updates attendance"
ON public.attendance;

DROP POLICY IF EXISTS
"FT Teachers update assigned attendance"
ON public.attendance;

-- Admin can view all attendance
CREATE POLICY "FT Admin views attendance"
ON public.attendance
FOR SELECT TO authenticated
USING (public.is_admin());

-- Students can view their own records
CREATE POLICY "FT Students view own attendance"
ON public.attendance
FOR SELECT TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.students s
        WHERE s.id = attendance.student_id
          AND s.user_id = auth.uid()
    )
);

-- Teachers can view assigned class attendance
CREATE POLICY "FT Teachers view assigned attendance"
ON public.attendance
FOR SELECT TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.classes c
        WHERE c.id = attendance.class_id
          AND c.teacher_id = auth.uid()
    )
);

-- Admin can insert attendance
CREATE POLICY "FT Admin inserts attendance"
ON public.attendance
FOR INSERT TO authenticated
WITH CHECK (public.is_admin());

-- Teachers can insert attendance only for assigned classes
CREATE POLICY "FT Teachers insert assigned attendance"
ON public.attendance
FOR INSERT TO authenticated
WITH CHECK (
    EXISTS (
        SELECT 1
        FROM public.classes c
        JOIN public.students s
          ON s.class_id = c.id
        WHERE c.id = attendance.class_id
          AND c.teacher_id = auth.uid()
          AND s.id = attendance.student_id
    )
    AND (
        session_id IS NULL
        OR EXISTS (
            SELECT 1
            FROM public.attendance_sessions a
            WHERE a.id = attendance.session_id
              AND a.class_id = attendance.class_id
              AND a.teacher_id = auth.uid()
        )
    )
);

-- Admin can update attendance
CREATE POLICY "FT Admin updates attendance"
ON public.attendance
FOR UPDATE TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

-- Teachers can update attendance only in assigned classes
CREATE POLICY "FT Teachers update assigned attendance"
ON public.attendance
FOR UPDATE TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.classes c
        WHERE c.id = attendance.class_id
          AND c.teacher_id = auth.uid()
    )
)
WITH CHECK (
    EXISTS (
        SELECT 1
        FROM public.classes c
        WHERE c.id = attendance.class_id
          AND c.teacher_id = auth.uid()
    )
);

-- Existing admin-only DELETE policy is preserved.


-- ------------------------------------------------------------
-- 6. PROTECT USER ROLE CHANGES
-- ------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.prevent_non_admin_role_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF NEW.role IS DISTINCT FROM OLD.role THEN
        IF auth.uid() IS NOT NULL
           AND NOT public.is_admin() THEN
            RAISE EXCEPTION
                'Only administrators can change user roles';
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS
enforce_profile_role_protection
ON public.profiles;

CREATE TRIGGER enforce_profile_role_protection
BEFORE UPDATE ON public.profiles
FOR EACH ROW
EXECUTE FUNCTION public.prevent_non_admin_role_change();


-- ------------------------------------------------------------
-- 7. ENSURE RLS IS ENABLED
-- ------------------------------------------------------------

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.face_samples ENABLE ROW LEVEL SECURITY;


-- ------------------------------------------------------------
-- 8. VERIFY REQUIRED POLICIES
-- ------------------------------------------------------------

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename = 'students'
          AND policyname = 'FT Admin manages students'
    ) THEN
        RAISE EXCEPTION 'Student admin policy missing';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename = 'attendance'
          AND policyname = 'FT Teachers insert assigned attendance'
    ) THEN
        RAISE EXCEPTION 'Attendance insert policy missing';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename = 'face_samples'
          AND policyname = 'FT Admin manages face samples'
    ) THEN
        RAISE EXCEPTION 'Face sample security policy missing';
    END IF;

    RAISE NOTICE
        'FaceTrack AI migration 002 completed successfully.';
END $$;

COMMIT;
