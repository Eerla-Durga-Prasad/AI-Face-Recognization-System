export const database = {
  tables: {
    profiles: "profiles",
    students: "students",
    faceSamples: "face_samples",
    departments: "departments",
    subjects: "subjects",
    classes: "classes",
    attendance: "attendance",
    attendanceSessions: "attendance_sessions",
    attendanceLogs: "attendance_logs",
    notifications: "notifications",
    settings: "settings",
  },
  storage: {
    avatars: "avatars",
    faceEncodings: "face-encodings",
  },
};

export const DEFAULT_RECOGNITION_DISTANCE_THRESHOLD = 0.52;
export const DEFAULT_CONFIDENCE_THRESHOLD = 70;
