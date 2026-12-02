require('dotenv').config();
const { GoogleGenerativeAI } = require('@google/generative-ai');
const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');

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

app.use(cors());
app.use(express.json());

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

app.post('/login', async (req, res) => {
    const { email, password } = req.body || {};
    if (!email || !password) {
        return res.status(400).json({ success: false, message: 'Email and password are required.' });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    try {
        const students = await readJsonData('students.json');
        const student = students.find(
            s => s.email.toLowerCase() === normalizedEmail && s.password === password
        );

        if (!student) {
            return res.status(401).json({ success: false, message: 'Invalid email or password' });
        }

        return res.json({ success: true, student: transformStudentData(student) });
    } catch (err) {
        console.error('Student login error:', err);
        return res.status(500).json({ success: false, message: 'Internal server error' });
    }
});

app.post('/teacher-login', async (req, res) => {
    const { email, password } = req.body || {};
    if (!email || !password) {
        return res.status(400).json({ success: false, message: 'Email and password are required.' });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    try {
        const teachers = await readJsonData('teachers.json');
        const teacher = teachers.find(
            t => t.email.toLowerCase() === normalizedEmail && t.password === password
        );

        if (!teacher) {
            return res.status(401).json({ success: false, message: 'Invalid teacher credentials' });
        }

        return res.json({
            success: true,
            teacher: {
                id: teacher.id,
                name: teacher.name,
                email: teacher.email,
                subject: teacher.subject,
                classes: teacher.classes
            }
        });
    } catch (err) {
        console.error('Teacher login error:', err);
        return res.status(500).json({ success: false, message: 'Internal server error' });
    }
});

app.get('/students', async (_req, res) => {
    try {
        const students = await readJsonData('students.json');
        return res.json(students.map(transformStudentData));
    } catch (err) {
        console.error('Error loading students:', err);
        return res.status(500).json({ error: 'Internal server error' });
    }
});

app.get('/student/:rollNo', async (req, res) => {
    try {
        const students = await readJsonData('students.json');
        const roll = String(req.params.rollNo).trim().toUpperCase();
        const student = students.find(s => s.rollNo.toUpperCase() === roll);

        if (!student) {
            return res.status(404).json({ error: 'Not found' });
        }
        return res.json(transformStudentData(student));
    } catch (err) {
        console.error('Error loading student:', err);
        return res.status(500).json({ error: 'Internal server error' });
    }
});

app.get('/students-by-class/:className', async (req, res) => {
    try {
        const students = await readJsonData('students.json');
        const filtered = students.filter(s => s.class === req.params.className);
        return res.json(filtered.map(transformStudentData));
    } catch (err) {
        console.error('Error loading class students:', err);
        return res.status(500).json({ error: 'Internal server error' });
    }
});

app.get('/students-by-subject/:subject', async (req, res) => {
    try {
        const mappedSubject = normalizeSubject(req.params.subject);
        const students = await readJsonData('students.json');
        const filtered = students.filter(
            s => Array.isArray(s.scores) && s.scores.some(score => score.subject === mappedSubject)
        );
        return res.json(filtered.map(transformStudentData));
    } catch (err) {
        console.error('Error loading subject students:', err);
        return res.status(500).json({ error: 'Internal server error' });
    }
});

app.post('/ai-insight', async (req, res) => {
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
