# FaceTrack AI

AI-Powered Student Attendance Management System built with Next.js 15, React 19, TypeScript, Tailwind CSS, Supabase (Auth, Postgres, RLS, Realtime), Recharts, and in-browser `face-api.js` + TensorFlow.js.

## Features

- **Real-time Face Recognition**: Client-side `face-api.js` (`TinyFaceDetector`, `FaceLandmark68Net`, `FaceRecognitionNet`) loaded from local `/models` assets with configurable Euclidean distance threshold.
- **Secure Face Registration**: Multi-sample 128-d face descriptor enrollment with explicit biometric consent and server-side validation.
- **Session-Based Attendance Tracking**: Atomic duplicate prevention via database constraints, manual entry, and authorized correction workflows.
- **Analytics & Reports**: Real-time Recharts analytics and formatted PDF, Excel (`.xlsx`), and CSV exports.
- **Role-Based Access Control (RBAC)**: Server-verified role enforcement and Supabase Row-Level Security (RLS) for Admin, Teacher, and Student roles.
- **Responsive Dark UI**: Accessible mobile, tablet, and desktop layouts (`320px` to `1920px`).

## Tech Stack

- Next.js 15 (App Router) & React 19 & TypeScript
- Tailwind CSS v4
- Supabase (Auth + Postgres + RLS + Realtime)
- `face-api.js` + `@tensorflow/tfjs`
- Recharts, Framer Motion, Lucide React
- `jspdf`, `jspdf-autotable`, `exceljs`

## Setup

1. Install dependencies:
```bash
npm install
```

2. Configure `.env.local`:
```bash
NEXT_PUBLIC_SUPABASE_URL=your-supabase-url
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-supabase-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key-here
```

3. Run database setup in Supabase SQL Editor:
- Initial setup: `supabase/schema.sql`
- Existing database upgrade (adds standalone student fields, `attendance_sessions`, role protection trigger, and public aggregate stats RPC):
  `supabase/migrations/001_enhancements.sql`

4. Start the development server:
```bash
npm run dev
```

## Verification

```bash
npm run typecheck
npm run lint
npm test
npm run build
```
