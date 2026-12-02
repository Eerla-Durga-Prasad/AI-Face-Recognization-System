-- ============================================================
-- FACETRACK AI — NON-DESTRUCTIVE MIGRATION 003
-- ATTENDANCE AUDIT LOGGING & BIOMETRIC INDEXES
-- Preserves all existing tables and records.
-- ============================================================

BEGIN;

-- 1. Extend attendance_logs with action, changed_by, and notes for full audit trail
ALTER TABLE public.attendance_logs
    ADD COLUMN IF NOT EXISTS action TEXT NOT NULL DEFAULT 'INSERT',
    ADD COLUMN IF NOT EXISTS changed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS notes TEXT;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'attendance_logs_action_check'
    ) THEN
        ALTER TABLE public.attendance_logs
            ADD CONSTRAINT attendance_logs_action_check
            CHECK (action IN ('INSERT', 'UPDATE', 'DELETE'));
    END IF;
END $$;

-- 2. Trigger function auditing INSERT, UPDATE, and DELETE on attendance
CREATE OR REPLACE FUNCTION public.audit_attendance_changes()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        INSERT INTO public.attendance_logs (
            student_id, date, time, status, confidence_score,
            device_info, browser_info, action, changed_by, notes
        ) VALUES (
            NEW.student_id, NEW.date, NEW.time, NEW.status, NEW.confidence_score,
            NEW.device_info, NEW.browser_info, 'INSERT', COALESCE(NEW.marked_by, auth.uid()), NEW.notes
        );
        RETURN NEW;
    ELSIF TG_OP = 'UPDATE' THEN
        INSERT INTO public.attendance_logs (
            student_id, date, time, status, confidence_score,
            device_info, browser_info, action, changed_by, notes
        ) VALUES (
            NEW.student_id, NEW.date, NEW.time, NEW.status, NEW.confidence_score,
            NEW.device_info, NEW.browser_info, 'UPDATE', auth.uid(), NEW.notes
        );
        RETURN NEW;
    ELSIF TG_OP = 'DELETE' THEN
        INSERT INTO public.attendance_logs (
            student_id, date, time, status, confidence_score,
            device_info, browser_info, action, changed_by, notes
        ) VALUES (
            OLD.student_id, OLD.date, OLD.time, OLD.status, OLD.confidence_score,
            OLD.device_info, OLD.browser_info, 'DELETE', auth.uid(), OLD.notes
        );
        RETURN OLD;
    END IF;
    RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS attendance_log_trigger ON public.attendance;
DROP TRIGGER IF EXISTS attendance_audit_trigger ON public.attendance;

CREATE TRIGGER attendance_audit_trigger
    AFTER INSERT OR UPDATE OR DELETE ON public.attendance
    FOR EACH ROW
    EXECUTE FUNCTION public.audit_attendance_changes();

-- 3. Helpful non-destructive indexes for consented enrollment & email auto-linking
CREATE INDEX IF NOT EXISTS idx_students_biometric_consent
    ON public.students(face_registered, biometric_consent);

CREATE INDEX IF NOT EXISTS idx_students_email_lower
    ON public.students(LOWER(email))
    WHERE email IS NOT NULL;

COMMIT;
