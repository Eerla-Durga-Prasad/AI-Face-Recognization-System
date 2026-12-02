-- ============================================================
-- FACETRACK AI — NON-DESTRUCTIVE ENHANCEMENT MIGRATION 001
-- Preserves all existing tables and records.
-- Run this in Supabase Dashboard -> SQL Editor.
-- ============================================================

BEGIN;

-- 1. Extend students table with standalone metadata & biometric consent
ALTER TABLE public.students
    ADD COLUMN IF NOT EXISTS full_name TEXT,
    ADD COLUMN IF NOT EXISTS registration_number TEXT,
    ADD COLUMN IF NOT EXISTS email TEXT,
    ADD COLUMN IF NOT EXISTS phone TEXT,
    ADD COLUMN IF NOT EXISTS branch TEXT,
    ADD COLUMN IF NOT EXISTS photo_url TEXT,
    ADD COLUMN IF NOT EXISTS biometric_consent BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS biometric_consent_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS enrollment_status TEXT NOT NULL DEFAULT 'active';

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'students_registration_number_key'
    ) THEN
        ALTER TABLE public.students
            ADD CONSTRAINT students_registration_number_key UNIQUE (registration_number);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'students_enrollment_status_check'
    ) THEN
        ALTER TABLE public.students
            ADD CONSTRAINT students_enrollment_status_check
            CHECK (enrollment_status IN ('active', 'inactive', 'graduated'));
    END IF;
END $$;

-- 2. Create attendance_sessions table for session-based attendance tracking
CREATE TABLE IF NOT EXISTS public.attendance_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title TEXT NOT NULL,
    subject_id UUID REFERENCES public.subjects(id) ON DELETE SET NULL,
    class_id UUID REFERENCES public.classes(id) ON DELETE SET NULL,
    department_id UUID REFERENCES public.departments(id) ON DELETE SET NULL,
    teacher_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    session_date DATE NOT NULL DEFAULT CURRENT_DATE,
    start_time TIME NOT NULL DEFAULT CURRENT_TIME,
    end_time TIME,
    status TEXT NOT NULL DEFAULT 'active'
        CHECK (status IN ('scheduled', 'active', 'completed', 'cancelled')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.attendance_sessions ENABLE ROW LEVEL SECURITY;

DROP TRIGGER IF EXISTS update_attendance_sessions_updated_at ON public.attendance_sessions;
CREATE TRIGGER update_attendance_sessions_updated_at
    BEFORE UPDATE ON public.attendance_sessions
    FOR EACH ROW
    EXECUTE FUNCTION public.update_updated_at_column();

-- 3. Extend attendance table with session_id, recognition_method, and notes
ALTER TABLE public.attendance
    ADD COLUMN IF NOT EXISTS session_id UUID REFERENCES public.attendance_sessions(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS recognition_method TEXT NOT NULL DEFAULT 'face_recognition',
    ADD COLUMN IF NOT EXISTS notes TEXT,
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'attendance_recognition_method_check'
    ) THEN
        ALTER TABLE public.attendance
            ADD CONSTRAINT attendance_recognition_method_check
            CHECK (recognition_method IN ('face_recognition', 'manual', 'correction'));
    END IF;
END $$;

-- Unique constraint per session to prevent duplicate session attendance atomically
CREATE UNIQUE INDEX IF NOT EXISTS idx_attendance_student_session_unique
    ON public.attendance(student_id, session_id)
    WHERE session_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_attendance_session_id
    ON public.attendance(session_id);

CREATE INDEX IF NOT EXISTS idx_attendance_sessions_date
    ON public.attendance_sessions(session_date);

CREATE INDEX IF NOT EXISTS idx_students_registration_number
    ON public.students(registration_number);

DROP TRIGGER IF EXISTS update_attendance_updated_at ON public.attendance;
CREATE TRIGGER update_attendance_updated_at
    BEFORE UPDATE ON public.attendance
    FOR EACH ROW
    EXECUTE FUNCTION public.update_updated_at_column();

-- 4. Security trigger: Prevent non-admins from escalating their own profile.role
CREATE OR REPLACE FUNCTION public.prevent_non_admin_role_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF NEW.role IS DISTINCT FROM OLD.role THEN
        IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
            RAISE EXCEPTION 'Only administrators can change user roles';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS enforce_profile_role_protection ON public.profiles;
CREATE TRIGGER enforce_profile_role_protection
    BEFORE UPDATE ON public.profiles
    FOR EACH ROW
    EXECUTE FUNCTION public.prevent_non_admin_role_change();

DROP POLICY IF EXISTS "Users can insert own student profile" ON public.profiles;
CREATE POLICY "Users can insert own student profile"
    ON public.profiles
    FOR INSERT
    TO authenticated
    WITH CHECK (
        auth.uid() = id
        AND role = 'student'::public.user_role
    );

-- 5. Updated RLS Policies for attendance_sessions, attendance updates, classes, and face_samples
DROP POLICY IF EXISTS "Authenticated users can view attendance sessions" ON public.attendance_sessions;
CREATE POLICY "Authenticated users can view attendance sessions"
    ON public.attendance_sessions
    FOR SELECT
    TO authenticated
    USING (true);

DROP POLICY IF EXISTS "Admins and teachers can manage attendance sessions" ON public.attendance_sessions;
CREATE POLICY "Admins and teachers can manage attendance sessions"
    ON public.attendance_sessions
    FOR ALL
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = auth.uid()
              AND p.role IN ('admin'::public.user_role, 'teacher'::public.user_role)
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = auth.uid()
              AND p.role IN ('admin'::public.user_role, 'teacher'::public.user_role)
        )
    );

DROP POLICY IF EXISTS "Teachers can update own class attendance" ON public.attendance;
CREATE POLICY "Teachers can update own class attendance"
    ON public.attendance
    FOR UPDATE
    TO authenticated
    USING (
        auth.uid() = teacher_id
        OR auth.uid() = marked_by
        OR public.is_admin()
    )
    WITH CHECK (
        auth.uid() = teacher_id
        OR auth.uid() = marked_by
        OR public.is_admin()
    );

-- Allow teachers to view attendance for their classes or marked records
DROP POLICY IF EXISTS "Authenticated users can view attendance" ON public.attendance;
CREATE POLICY "Authenticated users can view attendance"
    ON public.attendance
    FOR SELECT
    TO authenticated
    USING (
        auth.uid() = teacher_id
        OR auth.uid() = marked_by
        OR public.is_admin()
        OR EXISTS (
            SELECT 1 FROM public.classes c
            WHERE c.id = attendance.class_id
              AND c.teacher_id = auth.uid()
        )
        OR EXISTS (
            SELECT 1 FROM public.students s
            WHERE s.id = attendance.student_id
              AND s.user_id = auth.uid()
        )
    );

-- Allow students to check if their own face sample exists (metadata via API; never expose others' samples)
DROP POLICY IF EXISTS "Students can view own face sample metadata" ON public.face_samples;
CREATE POLICY "Students can view own face sample metadata"
    ON public.face_samples
    FOR SELECT
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.students s
            WHERE s.id = face_samples.student_id
              AND s.user_id = auth.uid()
        )
    );

-- 6. Safe public aggregate stats RPC (returns counts only, zero PII)
CREATE OR REPLACE FUNCTION public.get_public_system_stats()
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT jsonb_build_object(
        'students_count', (SELECT COUNT(*) FROM public.students),
        'enrolled_faces_count', (SELECT COUNT(*) FROM public.students WHERE face_registered = TRUE),
        'departments_count', (SELECT COUNT(*) FROM public.departments),
        'attendance_count', (SELECT COUNT(*) FROM public.attendance),
        'sessions_count', (SELECT COUNT(*) FROM public.attendance_sessions)
    );
$$;

GRANT EXECUTE ON FUNCTION public.get_public_system_stats() TO anon, authenticated;

-- 7. Additional default settings keys
INSERT INTO public.settings (key, value)
VALUES
    ('recognition_distance_threshold', '{"value": 0.55}'::jsonb),
    ('allow_late_mark', '{"value": true}'::jsonb),
    ('late_threshold_minutes', '{"value": 15}'::jsonb),
    ('camera_preferences', '{"facingMode": "user", "resolution": "640x480"}'::jsonb),
    ('session_defaults', '{"autoEndMinutes": 60, "requireSessionSelection": true}'::jsonb),
    ('notifications_enabled', '{"value": true}'::jsonb)
ON CONFLICT (key) DO NOTHING;

COMMIT;
