# TeacherFlow AI

> AI-powered classroom intelligence — detect learning gaps early and act before students fall behind.

TeacherFlow AI gives teachers real-time visibility into student performance across subjects and topics, flags at-risk learners, visualizes topic-level weaknesses, and generates Gemini-powered insights. Students get a personal portal with subject filters, score trends, an attendance calendar, assignment completion tracking, and AI-assisted study recommendations.

---

## Live Demo

- **Frontend:** https://hq-dopamine-ps-04-43c3.vercel.app
- **Backend API:** https://hq-dopamine-ps-04-undt.vercel.app

---

## Features

### Role-Based Entry (`index.html`)
- Split-screen glassmorphism landing & login portal with interactive particle canvas and feature carousel
- Role selection for **Teacher** and **Student** portals
- Quick Demo Login chips for instant testing without manual credential lookup

### Teacher Dashboard (`teacher-dashboard.html`)
- Class-by-class sidebar navigation across assigned sections (`10-A`, `10-B`, `10-C`)
- Subject-filtered analytics for **Math**, **Chemistry**, and **Physics**
- Average performance by topic (bar chart) and weekly class score trend (line chart) via Chart.js
- **Students Needing Attention** (< 50% average) and **Weakness Detection** heatmap & gap severity table
- **Class Schedule & Topic Log** (`Classes` view) to record past, today's, and upcoming lessons
- **Alerts** center with persistent alert dismissal (`localStorage`)
- **Student Detail Modal** with topic breakdown and on-demand **Gemini AI Insights** (`POST /ai-insight`)

### Student Dashboard (`student-dashboard.html`)
- Personal overview with overall score, attendance rate, assignment completion ring, and risk indicator
- Topic-wise progress bars and weekly score trend line chart
- April attendance calendar aligned to real dates with present/absent legend
- Filterable **Subjects** grid (`All`, `Math`, `Physics`, `Chemistry`) with per-topic detail view
- On-demand **Gemini AI Study Plan** (`POST /ai-insight`) with automatic local fallback

---

## Authentication & Environment Setup

The repository contains synthetic dashboard data only. Passwords are not stored in tracked JSON files. Authentication requires privately provisioned accounts and secrets in `backend/.env`.

1. Generate a random `AUTH_SECRET` (at least 32 characters).
2. Generate a unique scrypt password hash for each account using the command in `backend/.env.example`.
3. Add account metadata and the generated hash to `TEACHERFLOW_USERS_JSON`. Teacher accounts must list only their assigned classes; student accounts must have their own `rollNo`.
4. Set `FRONTEND_ORIGIN` to the exact deployed frontend origin.
5. Never commit `.env` or share the generated credentials publicly.

Existing demo passwords from earlier versions should be considered compromised and rotated. Existing deployed Vercel environment variables must be updated before login works. The server returns 503 when authentication secrets are not configured.

---|---|---|
| Teacher (Math) | `raj.kumar@teacherflow.edu` | `raj123` |
| Teacher (Chemistry) | `priya.nair@teacherflow.edu` | `priya123` |
| Teacher (Physics) | `arun.mehta@teacherflow.edu` | `arun123` |
| Student (`CSE101`) | `aarav.sharma@gmail.com` | `aarav.123` |
| Student (`CSE104`) | `sneha.kapoor@gmail.com` | `sneha.123` |
| Student (`CSE102`) | `priya.verma@gmail.com` | `priya.123` |

---

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | HTML5, CSS3, Vanilla JavaScript, Chart.js (CDN) |
| Backend | Node.js, Express 4, CORS, dotenv |
| AI | Google Gemini (`@google/generative-ai`, `gemini-2.5-flash`) |
| Data | Flat JSON (`backend/data/students.json`, `backend/data/teachers.json`) |
| Deployment | Vercel (static frontend + serverless Express backend) |

---

## Project Structure

```text
TeacherFlow-AI/
├── index.html                    # Role selection & login portal
├── teacher-dashboard.html        # Teacher analytics, weakness detection, alerts & classes
├── student-dashboard.html        # Student performance, trends, subjects & AI study plan
├── src/
│   ├── images/                   # Carousel slides and role avatars
│   └── js/
│       └── config.js             # Environment-aware API_BASE configuration
├── backend/
│   ├── server.js                 # Express API & /ai-insight Gemini proxy
│   ├── package.json              # Backend dependencies & test script
│   ├── vercel.json               # Vercel serverless routing
│   ├── .env.example              # Environment variable template
│   ├── data/
│   │   ├── students.json         # 30 demo students across 10-A, 10-B, 10-C
│   │   └── teachers.json         # 3 demo teachers with subject & class assignments
│   └── test/
│       └── server.test.js        # Automated API test suite (node:test)
├── .gitignore
├── CLAUDE.md
├── LICENSE
└── README.md
```

---

## API Routes

| Method | Route | Description |
|---|---|---|
| `GET` | `/health` | Service health check |
| `POST` | `/login` | Student authentication |
| `POST` | `/teacher-login` | Teacher authentication |
| `GET` | `/students` | All 30 transformed student records |
| `GET` | `/student/:rollNo` | Single student by roll number (e.g. `CSE101`) |
| `GET` | `/students-by-class/:className` | Filter students by class (`10-A`, `10-B`, `10-C`) |
| `GET` | `/students-by-subject/:subject` | Filter students by subject (`Math`, `Chemistry`, `Physics`) |
| `POST` | `/ai-insight` | Generate Gemini AI insight (falls back gracefully if no API key) |

---

## Local Setup & Testing

### 1. Clone the repository

```bash
git clone https://github.com/DEVWRAP2/HQ-DOPAMINE_-PS04.git
cd HQ-DOPAMINE_-PS04
```

### 2. Configure & run the backend

```bash
cd backend
npm install
cp .env.example .env
# Edit backend/.env and add your GEMINI_API_KEY (optional — local fallback works without it)
npm start
```

The backend runs at `http://localhost:3001`.

### 3. Run the frontend

Open `index.html` using a local static server (for example VS Code **Live Server** or `npx serve .` from the project root).  
`src/js/config.js` automatically points to `http://localhost:3001` when served from `localhost`, `127.0.0.1`, or `file://`, and uses the deployed Vercel API in production.

### 4. Run backend tests

```bash
cd backend
npm test
```

---

## Team

Built for **DevWrap 2.0 — Open Innovation Track** by **Team HQ Dopamine (SC ECE @ AOT)**:

1. Samir Kumar Shaw
2. Samiksha Singh
3. Monomoy Dikshit
4. Mamun Aktar

## License

This project is licensed under the [MIT License](LICENSE).
