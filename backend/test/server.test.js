const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

// Ensure tests run against deterministic fallback mode for /ai-insight
const originalKey = process.env.GEMINI_API_KEY;
process.env.GEMINI_API_KEY = '';

const app = require('../server');

let server;
let baseUrl;

test.before(async () => {
    await new Promise((resolve) => {
        server = http.createServer(app);
        server.listen(0, '127.0.0.1', () => {
            const addr = server.address();
            baseUrl = `http://127.0.0.1:${addr.port}`;
            resolve();
        });
    });
});

test.after(async () => {
    if (originalKey !== undefined) {
        process.env.GEMINI_API_KEY = originalKey;
    } else {
        delete process.env.GEMINI_API_KEY;
    }
    await new Promise((resolve) => server.close(resolve));
});

test('GET /health returns service status ok', async () => {
    const res = await fetch(`${baseUrl}/health`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.status, 'ok');
    assert.equal(body.service, 'teacherflow-backend');
});

test('POST /login succeeds for valid student and omits password', async () => {
    const res = await fetch(`${baseUrl}/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'Aarav.Sharma@gmail.com', password: 'aarav.123' })
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.success, true);
    assert.equal(body.student.rollNo, 'CSE101');
    assert.equal(body.student.password, undefined);
    assert.ok(Array.isArray(body.student.scores));
    assert.ok(Array.isArray(body.student.rawAttendance));
    assert.ok(body.student.topics.every((t) => typeof t.subject === 'string'));
});

test('POST /login returns 401 on wrong password and 400 on missing fields', async () => {
    const badRes = await fetch(`${baseUrl}/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'aarav.sharma@gmail.com', password: 'wrong' })
    });
    assert.equal(badRes.status, 401);
    const badBody = await badRes.json();
    assert.equal(badBody.success, false);

    const missingRes = await fetch(`${baseUrl}/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'aarav.sharma@gmail.com' })
    });
    assert.equal(missingRes.status, 400);
});

test('POST /teacher-login authenticates teacher and omits password', async () => {
    const res = await fetch(`${baseUrl}/teacher-login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'raj.kumar@teacherflow.edu', password: 'raj123' })
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.success, true);
    assert.equal(body.teacher.subject, 'Math');
    assert.deepEqual(body.teacher.classes, ['10-A', '10-B']);
    assert.equal(body.teacher.password, undefined);
});

test('GET /students and /student/:rollNo return transformed student records', async () => {
    const allRes = await fetch(`${baseUrl}/students`);
    assert.equal(allRes.status, 200);
    const all = await allRes.json();
    assert.equal(all.length, 30);

    const singleRes = await fetch(`${baseUrl}/student/cse101`);
    assert.equal(singleRes.status, 200);
    const single = await singleRes.json();
    assert.equal(single.name, 'Aarav Sharma');

    const missingRes = await fetch(`${baseUrl}/student/UNKNOWN999`);
    assert.equal(missingRes.status, 404);
});

test('GET /students-by-class/:className and /students-by-subject/:subject filter accurately', async () => {
    const classRes = await fetch(`${baseUrl}/students-by-class/10-A`);
    assert.equal(classRes.status, 200);
    const classStudents = await classRes.json();
    assert.equal(classStudents.length, 10);
    assert.ok(classStudents.every((s) => s.class === '10-A'));

    const subjRes = await fetch(`${baseUrl}/students-by-subject/Mathematics`);
    assert.equal(subjRes.status, 200);
    const subjStudents = await subjRes.json();
    assert.equal(subjStudents.length, 30);
});

test('POST /ai-insight validates payload and returns structured fallback without API key', async () => {
    const missingRes = await fetch(`${baseUrl}/ai-insight`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({})
    });
    assert.equal(missingRes.status, 400);

    const res = await fetch(`${baseUrl}/ai-insight`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            student: {
                name: 'Test Student',
                attendance: 65,
                overallScore: 48,
                topics: [{ name: 'Calculus', score: 42 }]
            }
        })
    });
    assert.equal(res.status, 200);
    const insight = await res.json();
    assert.equal(insight.source, 'fallback');
    assert.ok(insight.weakAreas.includes('Calculus'));
    assert.ok(typeof insight.rootCause === 'string' && insight.rootCause.length > 0);
    assert.ok(typeof insight.actionPlan === 'string' && insight.actionPlan.length > 0);
    assert.ok(typeof insight.teacherNote === 'string' && insight.teacherNote.length > 0);
});
