# CLAUDE.md — TeacherFlow AI

Persistent context for AI/developer sessions on this project.

## What this project is

TeacherFlow AI is a hackathon project (built for Devwrap 2.0) — a teacher/student dashboard app that
surfaces struggling students via score/attendance/assignment analytics, plus a Gemini-powered
"AI insight" per student.

## Stack

- **Frontend:** Plain HTML + CSS + vanilla JS (`index.html`, `teacher-dashboard.html`, `student-dashboard.html`), no build step, no framework. Chart.js via CDN. Shared API config lives in `src/js/config.js` (`API_BASE` automatically resolves to `http://localhost:3001` locally and the Vercel backend in production).
- **Backend:** Node.js + Express 4 (`backend/server.js`), with automated `node:test` coverage in `backend/test/server.test.js`. Data lives in flat JSON files (`backend/data/students.json`, `backend/data/teachers.json`).
- **AI:** Google Gemini (`gemini-2.5-flash` by default, configurable via `GEMINI_MODEL`) called server-side only via `POST /ai-insight`, with deterministic fallback if `GEMINI_API_KEY` is unset or unavailable.
- **Deploy:** Two separate Vercel projects — frontend (static) and backend (serverless function via `backend/vercel.json`, entry point `backend/server.js`).

## Architecture notes

- Each HTML page (`index.html`, `teacher-dashboard.html`, `student-dashboard.html`) intentionally keeps its own inline `<style>` and `<script>` block (no build step) and loads `src/js/config.js` for `API_BASE`.
- `src/images/` holds the landing carousel slides and role avatars used by `index.html`.
- Keep the gold (`#d4af37`) / deep-slate (`#0f172a`) glassmorphism visual identity.
- Never put a Gemini (or any) API key in client-side JS or commit `.env` files. Only `backend/.env.example` belongs in git.

## Demo credentials (demo data only)

| Role | Email | Password |
|---|---|---|
| Teacher (Math) | raj.kumar@teacherflow.edu | raj123 |
| Teacher (Chemistry) | priya.nair@teacherflow.edu | priya123 |
| Teacher (Physics) | arun.mehta@teacherflow.edu | arun123 |
| Student | aarav.sharma@gmail.com | aarav.123 |

## API routes (`backend/server.js`)

| Method | Route | Notes |
|---|---|---|
| GET | `/health` | Health check |
| POST | `/login` | Student auth |
| POST | `/teacher-login` | Teacher auth |
| GET | `/students` | All students, transformed (includes `scores`, `rawAttendance`, topic `subject`) |
| GET | `/student/:rollNo` | Single student |
| GET | `/students-by-class/:className` | e.g. `10-A` |
| GET | `/students-by-subject/:subject` | `Math` / `Chemistry` / `Physics` |
| POST | `/ai-insight` | Gemini analysis with structured fallback |
