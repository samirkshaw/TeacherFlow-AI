# CLAUDE.md — TeacherFlow AI

Persistent context for Claude Code sessions on this project. Read this fully before editing anything.

## What this project is

TeacherFlow AI is a hackathon project (built for Devwrap 2.0) — a teacher/student dashboard app that
surfaces struggling students via score/attendance/assignment analytics, plus a Gemini-powered
"AI insight" per student. Built in a single hackathon sprint, now being polished post-competition.

Goal of this repo going forward: turn a working hackathon demo into a codebase that is actually
maintainable, secure enough to not embarrass us, and a solid portfolio piece under the "HQ Dopamine"
build-in-public brand — not a full rewrite, not new frameworks, incremental polish.

## Stack

- Frontend: plain HTML + CSS + vanilla JS, no build step, no framework. Chart.js via CDN.
- Backend: Node.js + Express 4, single `server.js`. Data lives in flat JSON files
  (`data/students.json`, `data/teachers.json`) — there is no real database.
- AI: Google Gemini (`gemini-1.5-flash`) called server-side only, via `/ai-insight`.
- Deploy: two separate Vercel projects — frontend (static) and backend (serverless function
  via `vercel.json`, entry point `server.js`).

## ⚠️ CRITICAL: read this before touching any CSS or JS

**This project currently has duplicated, diverged code.** Each HTML page
(`index.html`, `teacher-dashboard.html`, `student-dashboard.html`) contains its OWN full inline
`<style>` and `<script>` block. The separate files in `src/css/` (`styles.css`, `dashboard.css`)
and `src/js/` (`main.js`, `teacher.js`) are **NOT loaded by any HTML file** — none of the pages
have a `<link>` or `<script src>` pointing at them. They are stale copies from earlier in
development and have already drifted out of sync with what's actually live in the HTML.

**The inline code inside each HTML file is the only code that runs in the browser. Full stop.**

Until this is resolved (see "Known issues" below), the rule is:

- **Always edit the inline `<style>`/`<script>` blocks inside the HTML files** — that's the live code.
- **Never edit `src/css/*.css` or `src/js/*.js` assuming it affects the live site** — it doesn't,
  unless we've since fixed the wiring (check for a `<link rel="stylesheet" href="...">` or
  `<script src="...">` referencing that exact file before trusting it).
- If asked to "fix a bug in the teacher dashboard styling," the styling to fix is inside
  `teacher-dashboard.html`'s `<style>` tag, not `dashboard.css`.
- Do not delete the `src/` files without asking first — some of that logic may still need to be
  ported over before deletion is safe (e.g. as part of the dedup task below).

## Known issues (in priority order — see conversation history for full detail)

1. **Duplication/dead code**: `src/css/*`, `src/js/main.js`, `src/js/teacher.js` are unused fossils
   that don't match the live inline code. `teacher.js` in particular still contains an old,
   insecure client-side Gemini call with a placeholder API key — this pattern must never be
   reintroduced; the correct pattern is the server-side `/ai-insight` proxy in `server.js`.
2. **`API_BASE` (backend URL) is hardcoded in 4 separate places** (`index.html`,
   `teacher-dashboard.html`, `student-dashboard.html`, and the orphaned `main.js`). Should be a
   single source of truth.
3. **No real auth.** Login just sets `localStorage.userRole = 'teacher'` client-side with no
   token/session. Anyone can bypass login via devtools. Needs a real (even minimal) server-issued
   token check before any dashboard route trusts the client.
4. **Plaintext passwords** in `students.json` / `teachers.json`. Fine for demo data, but flag before
   this ever touches real student data.
5. **Subject name mapping** (`"Mathematics"` → `"Math"`) is duplicated with slightly different
   shapes between `server.js` and the inlined teacher dashboard script. Should live in one place.
6. Minor: `students.json` uses CRLF line endings while JS/CSS use LF — will cause noisy diffs the
   first time it's edited in a normal editor/git.

## Conventions

- No TypeScript, no bundler, no framework migration unless explicitly asked — this is intentionally
  a no-build-step project. Don't suggest introducing React/webpack/etc. unprompted.
- Keep the gold (`#d4af37`) / deep-slate (`#0f172a`) glassmorphism visual identity — it's
  intentional branding, not a placeholder theme.
- Backend: keep using flat JSON files as the data layer unless a task explicitly calls for adding
  a real database — don't introduce one speculatively.
- Server-side only for any AI/API-key calls. Never put a Gemini (or any) API key in
  client-side JS, even as a "temporary" placeholder — this project has already made and fixed that
  mistake once (see `teacher.js`).
- Commit messages: short, insight-based (what changed and why), not just "fix bug."
- When fixing a bug or refactoring, always explain briefly which copy of the code you changed
  (inline HTML vs. `src/` file) so drift doesn't silently reappear.

## Test credentials (demo data only)

| Role | Email | Password |
|---|---|---|
| Teacher (Math) | raj.kumar@teacherflow.edu | raj123 |
| Teacher (Chemistry) | priya.nair@teacherflow.edu | priya123 |
| Teacher (Physics) | arun.mehta@teacherflow.edu | arun123 |
| Student | aarav.sharma@gmail.com | aarav.123 |

## API routes (server.js)

| Method | Route | Notes |
|---|---|---|
| POST | /login | Student auth |
| POST | /teacher-login | Teacher auth |
| GET | /students | All students, transformed |
| GET | /student/:rollNo | Single student |
| GET | /students-by-class/:className | e.g. 10-A |
| GET | /students-by-subject/:subject | Math / Chemistry / Physics |
| POST | /ai-insight | Gemini analysis, server-side key |

## Security note

A live Gemini API key was found in this project's `.env` during review — it has been flagged for
rotation. Never hardcode or commit real API keys; `.env` must stay out of git (check `.gitignore`
actually excludes it, and that it was never committed historically).
