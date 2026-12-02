export type UserRole = "admin" | "teacher" | "student";

export type AttendanceStatus = "present" | "absent" | "late" | "excused";

export type RecognitionMethod = "face_recognition" | "manual" | "correction";

export interface Profile {
  id: string;
  role: UserRole;
  full_name: string;
  email: string;
  phone?: string | null;
  avatar_url?: string | null;
  created_at: string;
  updated_at: string;
}

export interface Department {
  id: string;
  name: string;
  code: string;
  head_of_department?: string | null;
  created_at: string;
}

export interface Subject {
  id: string;
  name: string;
  code: string;
  department_id: string | null;
  credits: number;
  created_at: string;
  departments?: Department | null;
}

export interface ClassGroup {
  id: string;
  name: string;
  section: string;
  year: number;
  semester: number;
  department_id: string | null;
  teacher_id?: string | null;
  created_at: string;
  departments?: Department | null;
}

export type Class = ClassGroup;

export interface Student {
  id: string;
  user_id: string | null;
  roll_number: string;
  registration_number?: string | null;
  full_name?: string | null;
  email?: string | null;
  phone?: string | null;
  branch?: string | null;
  photo_url?: string | null;
  department_id: string | null;
  class_id: string | null;
  year: number;
  semester: number;
  section: string;
  face_registered: boolean;
  biometric_consent?: boolean;
  biometric_consent_at?: string | null;
  enrollment_status?: "active" | "inactive" | "graduated";
  face_embedding?: number[] | string | null;
  face_embedding_updated_at?: string | null;
  created_at: string;
  updated_at: string;
  profiles?: Partial<Profile> | null;
  departments?: Department | null;
  classes?: ClassGroup | null;
}

export interface AttendanceSession {
  id: string;
  title: string;
  subject_id?: string | null;
  class_id?: string | null;
  department_id?: string | null;
  teacher_id?: string | null;
  session_date: string;
  start_time: string;
  end_time?: string | null;
  status: "scheduled" | "active" | "completed" | "cancelled";
  created_at: string;
  updated_at: string;
  subjects?: Subject | null;
  classes?: ClassGroup | null;
  departments?: Department | null;
}

export interface AttendanceRecord {
  id: string;
  student_id: string;
  subject_id: string;
  teacher_id: string;
  class_id: string;
  session_id?: string | null;
  date: string;
  time: string;
  status: AttendanceStatus;
  confidence_score: number | null;
  recognition_method?: RecognitionMethod;
  notes?: string | null;
  marked_by: string | null;
  device_info?: string | null;
  browser_info?: string | null;
  created_at: string;
  students?: Student | null;
  subjects?: Subject | null;
  classes?: ClassGroup | null;
  attendance_sessions?: AttendanceSession | null;
}

export interface Notification {
  id: string;
  user_id: string;
  title: string;
  message: string;
  type: "info" | "success" | "warning" | "error";
  read: boolean;
  created_at: string;
}

export interface DashboardStats {
  totalStudents: number;
  enrolledFaces: number;
  todayAttendance: number;
  present: number;
  absent: number;
  late: number;
  excused: number;
  attendancePercentage: number;
  activeSessions: number;
}

export interface WeeklyAttendance {
  date: string;
  label?: string;
  present: number;
  absent: number;
  late: number;
}

export interface DepartmentStats {
  department: string;
  code: string;
  total: number;
  present: number;
  percentage: number;
}
