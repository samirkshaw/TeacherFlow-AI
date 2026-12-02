require('dotenv').config();
const { GoogleGenerativeAI } = require('@google/generative-ai');
const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const app = express();
const PORT = process.env.PORT || 3001;
const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
const genAI = process.env.GEMINI_API_KEY ? new GoogleGenerativeAI(process.env.GEMINI_API_KEY) : null;

const DATA_DIR = path.join(__dirname, 'data');
const SUBJECT_MAP = {
    Mathematics: 'Math',
    Math: 'Math',
    Chemistry: 'Chemistry',
    Physics: 'Physics'
};

app.use(cors({ origin: process.env.FRONTEND_ORIGIN || false, allowedHeaders: ['Content-Type', 'Authorization'] }));
app.use(express.json({ limit: '32kb' }));

const AUTH_SECRET = process.env.AUTH_SECRET;
const AUTH_USERS = (() => {
    try { return JSON.parse(process.env.TEACHERFLOW_USERS_JSON || '{}'); }
    catch { throw new Error('TEACHERFLOW_USERS_JSON must be valid JSON'); }
})();
function verifyCredential(password, encoded) {
    if (typeof encoded !== 'string' || !encoded.includes(':')) return false;
    const [salt, expected] = encoded.split(':');
    const actual = crypto.scryptSync(password, salt, 64).toString('hex');
    const a = Buffer.from(actual, 'hex'), b = Buffer.from(expected, 'hex');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
}
function issueToken(user) {
    if (!AUTH_SECRET || AUTH_SECRET.length < 32) throw new Error('AUTH_SECRET must be configured with at least 32 characters');
    const payload = Buffer.from(JSON.stringify({ sub: user.id, role: user.role, email: user.email, rollNo: user.rollNo, classes: user.classes || [], exp: Math.floor(Date.now()/1000)+8*3600 })).toString('base64url');
    const sig = crypto.createHmac('sha256', AUTH_SECRET).update(payload).digest('base64url');
    return payload + '.' + sig;
}
function requireAuth(req, res, next) {
    const token = (req.headers.authorization || '').replace(/^Bearer\\s+/i, '');
    if (!token || !AUTH_SECRET || AUTH_SECRET.length < 32) return res.status(401).json({ error: 'Authentication required' });
    const [payload, signature] = token.split('.');
    const expected = crypto.createHmac('sha256', AUTH_SECRET).update(payload || '').digest();
    let supplied;
    try { supplied = Buffer.from(signature || '', 'base64url'); } catch { supplied = Buffer.alloc(0); }
    if (supplied.length !== expected.length || !crypto.timingSafeEqual(supplied, expected)) return res.status(401).json({ error: 'Invalid session' });
    try {
        const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
        if (!claims.sub || claims.exp < Math.floor(Date.now()/1000)) return res.status(401).json({ error: 'Session expired' });
        req.auth = claims;
        next();
    } catch { return res.status(401).json({ error: 'Invalid session' }); }
}
function requireTeacher(req, res, next) {
    if (req.auth?.role !== 'teacher') return res.status(403).json({ error: 'Teacher access required' });
    next();
}


async function readJsonData(filename) {
    const dataPath = path.join(DATA_DIR, filename);
    const raw = await fs.promises.readFile(dataPath, 'utf8');
    return JSON.parse(raw);
}

function normalizeSubject(subject) {
    return SUBJECT_MAP[subject] || subject;
}

/**
 * Transform raw student JSON record into the API shape consumed by both dashboards.
 * Never includes credentials/passwords.
 */
function transformStudentData(rawStudent) {
    const attendanceList = Array.isArray(rawStudent.attendance) ? rawStudent.attendance : [];
    const scoresList = Array.isArray(rawStudent.scores) ? rawStudent.scores : [];
    const assignmentsList = Array.isArray(rawStudent.assignments) ? rawStudent.assignments : [];

    const presentCount = attendanceList.filter(a => a.status === 'present').length;
    const totalCount = attendanceList.length || 1;
    const attendancePct = Math.round((presentCount / totalCount) * 100);

    const completedAssig = assignmentsList.filter(a => a.completed).length;
    const totalAssig = assignmentsList.length || 1;
    const assigRatio = completedAssig / totalAssig;
    const effortLevel = assigRatio >= 0.8 ? 'high' : (assigRatio >= 0.5 ? 'medium' : 'low');

    const topicsMap = {};
    let totalScore = 0;
    scoresList.forEach(s => {
        if (!topicsMap[s.topic]) {
            topicsMap[s.topic] = { name: s.topic, subject: s.subject, score: s.marks, maxScore: 100, count: 1 };
        } else {
            topicsMap[s.topic].score += s.marks;
            topicsMap[s.topic].count += 1;
        }
        totalScore += s.marks;
    });

    const topics = Object.values(topicsMap).map(t => ({
        name: t.name,
        subject: t.subject,
        score: Math.round(t.score / t.count),
        maxScore: 100
    }));

    const overallScore = scoresList.length ? Math.round(totalScore / scoresList.length) : 0;
    const understandingLevel = overallScore > 70 ? 'good' : (overallScore > 50 ? 'average' : 'poor');
    const needHelpTopics = topics.filter(t => t.score < 60).map(t => t.name);
    const subjects = [...new Set(scoresList.map(s => s.subject).filter(Boolean))];

    return {
        id: rawStudent.id,
        name: rawStudent.name,
        email: rawStudent.email,
        rollNo: rawStudent.rollNo,
        class: rawStudent.class || '10-A',
        subject: subjects.length > 1 ? 'All Subjects' : (subjects[0] || 'Science'),
        subjects,
        attendance: attendancePct,
        rawAttendance: attendanceList,
        overallScore,
        effortLevel,
        understandingLevel,
        assignments: { completed: completedAssig, total: assignmentsList.length },
        needHelpTopics,
        topics,
        scores: scoresList,
        tests: [
            { name: 'Recent Assessment', score: overallScore, topicsWeak: needHelpTopics }
        ]
    };
}

function buildFallbackInsight(student) {
    const topics = Array.isArray(student?.topics) ? student.topics : [];
    const weakTopics = topics
        .filter((t) => (t.score ?? t.s ?? 0) < 60)
        .map((t) => t.name || t.n);
    const overall = student?.overallScore ?? student?.avgScore ?? 0;
    const attendance = student?.attendance ?? 0;

    return {
        weakAreas: weakTopics.length ? weakTopics.join(', ') : 'No major weak topics detected',
        rootCause: attendance < 70
            ? 'Frequent absences may be disrupting continuity across lessons.'
            : overall < 60
                ? 'Foundational conceptual gaps and incomplete practice across core topics.'
                : 'Minor inconsistency on advanced problem-solving questions.',
        actionPlan: weakTopics.length
            ? `Review ${weakTopics.slice(0, 3).join(', ')} with targeted daily 30-minute practice sets.`
            : 'Maintain momentum with mixed-topic timed practice and peer review.',
        teacherNote: overall < 50
            ? 'Schedule an immediate 1-on-1 remedial check-in and share a structured revision plan.'
            : overall < 70
                ? 'Assign focused practice worksheets on weaker topics and monitor next quiz.'
                : 'Encourage deeper challenge problems and peer mentoring.'
    };
}

app.get(['/', '/health'], (_req, res) => {
    res.json({ status: 'ok', service: 'teacherflow-backend' });
});


app.post('/login', (req, res) => authenticate(req, res, 'student'));
app.post('/teacher-login', (req, res) => authenticate(req, res, 'teacher'));

function authenticate(req, res, role) {
    const { email, password } = req.body || {};
    if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) {
        return res.status(400).json({ success: false, message: 'Email and password are required.' });
    }
    if (!AUTH_SECRET || AUTH_SECRET.length < 32) {
        return res.status(503).json({ success: false, message: 'Authentication is not configured on this deployment.' });
    }
    const normalizedEmail = email.trim().toLowerCase();
    const account = AUTH_USERS[normalizedEmail];
    if (!account || account.role !== role || !verifyCredential(password, account.passwordHash)) {
        return res.status(401).json({ success: false, message: 'Invalid email or password.' });
    }
    const token = issueToken({ ...account, email: normalizedEmail });
    if (role === 'teacher') {
        return res.json({ success: true, token, teacher: { id: account.id, name: account.name, email: normalizedEmail, subject: account.subject, classes: account.classes || [] } });
    }
    return res.json({ success: true, token, student: { id: account.id, rollNo: account.rollNo } });
}

app.get('/students', requireAuth, requireTeacher, async (_req, res) => {
    try { const rows = await readJsonData('students.json'); return res.json(rows.filter(s => req.auth.classes?.includes(s.class)).map(transformStudentData)); }
    catch (err) { console.error('Error loading students:', err); return res.status(500).json({ error: 'Internal server error' }); }
});
app.get('/student/:rollNo', requireAuth, async (req, res) => {
    if (req.auth.role === 'student' && req.auth.rollNo !== String(req.params.rollNo).toUpperCase()) return res.status(403).json({ error: 'You may only access your own student record.' });
    try {
        const students = await readJsonData('students.json');
        const student = students.find(s => s.rollNo.toUpperCase() === String(req.params.rollNo).trim().toUpperCase());
        if (!student) return res.status(404).json({ error: 'Not found' });
        if (req.auth.role === 'teacher' && !req.auth.classes?.includes(student.class)) return res.status(403).json({ error: 'Student is outside your assigned classes.' });
        return res.json(transformStudentData(student));
    } catch (err) { console.error('Error loading student:', err); return res.status(500).json({ error: 'Internal server error' }); }
});
app.get('/students-by-class/:className', requireAuth, requireTeacher, async (req, res) => {
    if (!req.auth.classes?.includes(req.params.className)) return res.status(403).json({ error: 'Class is not assigned to this teacher.' });
    try {
        const students = await readJsonData('students.json');
        return res.json(students.filter(s => s.class === req.params.className).map(transformStudentData));
    } catch (err) { console.error('Error loading class students:', err); return res.status(500).json({ error: 'Internal server error' }); }
});
app.get('/students-by-subject/:subject', requireAuth, requireTeacher, async (req, res) => {
    try {
        const mappedSubject = normalizeSubject(req.params.subject);
        const students = await readJsonData('students.json');
        return res.json(students.filter(s => req.auth.classes?.includes(s.class) && Array.isArray(s.scores) && s.scores.some(score => score.subject === mappedSubject)).map(transformStudentData));
    } catch (err) { console.error('Error loading subject students:', err); return res.status(500).json({ error: 'Internal server error' }); }
});

app.post('/ai-insight', requireAuth, async (req, res) => {
    const requestedRoll = req.body?.student?.rollNo;
    if (req.auth.role !== 'teacher' && !(req.auth.role === 'student' && req.auth.rollNo === requestedRoll)) {
        return res.status(403).json({ error: 'You may only request insights for your own record.' });
    }
    const { student } = req.body || {};
    if (!student || typeof student !== 'object') {
        return res.status(400).json({ error: 'Request body must include a student object.' });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || !genAI) {
        return res.json({ ...buildFallbackInsight(student), source: 'fallback' });
    }

    try {
        const prompt = `
            You are an AI education assistant for TeacherFlow.
            Analyze this student's performance data and respond
            in pure JSON only, no extra text, no markdown:
            ${JSON.stringify(student)}
            Return EXACTLY this JSON structure:
            {
                "weakAreas": "list the weak topics here",
                "rootCause": "explain why student struggles",
                "actionPlan": "what student should do next",
                "teacherNote": "what teacher should do"
            }
        `;
        const model = genAI.getGenerativeModel({ model: GEMINI_MODEL });
        const result = await model.generateContent(prompt);
        const text = result.response.text();
        const jsonMatch = text.match(/\{[\s\S]*\}/);
        if (!jsonMatch) {
            throw new Error('Invalid JSON returned by Gemini');
        }
        const parsed = JSON.parse(jsonMatch[0]);
        return res.json({
            weakAreas: parsed.weakAreas || 'None identified',
            rootCause: parsed.rootCause || 'Insufficient data',
            actionPlan: parsed.actionPlan || 'Continue regular practice',
            teacherNote: parsed.teacherNote || 'Monitor progress on next assessment',
            source: 'gemini'
        });
    } catch (err) {
        console.error('Gemini error:', err.message || err);
        return res.json({ ...buildFallbackInsight(student), source: 'fallback' });
    }
});

module.exports = app;
module.exports.transformStudentData = transformStudentData;
module.exports.normalizeSubject = normalizeSubject;

if (require.main === module) {
    app.listen(PORT, () => {
        console.log(`Server running on http://localhost:${PORT}`);
    });
}
