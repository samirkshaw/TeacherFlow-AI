const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const crypto = require('node:crypto');

const hash = (password, salt) => salt + ':' + crypto.scryptSync(password, salt, 64).toString('hex');
process.env.GEMINI_API_KEY = '';
process.env.AUTH_SECRET = 'test-only-auth-secret-at-least-32-characters';
process.env.TEACHERFLOW_USERS_JSON = JSON.stringify({
  'teacher@example.com': { id: 't1', name: 'Teacher', role: 'teacher', subject: 'Math', classes: ['10-A'], passwordHash: hash('teacher-test-password', 'teacher-salt') },
  'student@example.com': { id: 's1', name: 'Student', role: 'student', rollNo: 'CSE101', passwordHash: hash('student-test-password', 'student-salt') }
});

const app = require('../server');
let server, baseUrl, teacherToken, studentToken;

async function request(path, options = {}) {
  return fetch(baseUrl + path, options);
}
async function login(path, email, password) {
  const res = await request(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
  return { res, body: await res.json() };
}

test.before(async () => {
  await new Promise(resolve => {
    server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => { baseUrl = 'http://127.0.0.1:' + server.address().port; resolve(); });
  });
  teacherToken = (await login('/teacher-login', 'teacher@example.com', 'teacher-test-password')).body.token;
  studentToken = (await login('/login', 'student@example.com', 'student-test-password')).body.token;
});
test.after(async () => new Promise(resolve => server.close(resolve)));

test('health endpoint remains public', async () => {
  const res = await request('/health');
  assert.equal(res.status, 200);
  assert.equal((await res.json()).status, 'ok');
});

test('login issues signed tokens and rejects invalid credentials', async () => {
  assert.ok(teacherToken);
  assert.ok(studentToken);
  const bad = await login('/login', 'student@example.com', 'wrong-password');
  assert.equal(bad.res.status, 401);
  assert.equal((await login('/teacher-login', 'student@example.com', 'student-test-password')).res.status, 401);
});

test('student data endpoints require authentication', async () => {
  assert.equal((await request('/students')).status, 401);
  assert.equal((await request('/student/CSE101')).status, 401);
  assert.equal((await request('/students-by-class/10-A')).status, 401);
});

test('student can access only their own record', async () => {
  const own = await request('/student/CSE101', { headers: { Authorization: 'Bearer ' + studentToken } });
  assert.equal(own.status, 200);
  assert.equal((await own.json()).rollNo, 'CSE101');
  const other = await request('/student/CSE102', { headers: { Authorization: 'Bearer ' + studentToken } });
  assert.equal(other.status, 403);
});

test('teacher can access assigned class but not unassigned class', async () => {
  const allowed = await request('/students-by-class/10-A', { headers: { Authorization: 'Bearer ' + teacherToken } });
  assert.equal(allowed.status, 200);
  const denied = await request('/students-by-class/10-B', { headers: { Authorization: 'Bearer ' + teacherToken } });
  assert.equal(denied.status, 403);
});

test('AI insight is authenticated and student-scoped', async () => {
  const noAuth = await request('/ai-insight', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ student: { rollNo: 'CSE101' } }) });
  assert.equal(noAuth.status, 401);
  const own = await request('/ai-insight', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + studentToken }, body: JSON.stringify({ student: { rollNo: 'CSE101', attendance: 70, overallScore: 65, topics: [] } }) });
  assert.equal(own.status, 200);
  const other = await request('/ai-insight', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + studentToken }, body: JSON.stringify({ student: { rollNo: 'CSE102' } }) });
  assert.equal(other.status, 403);
});
