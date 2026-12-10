const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

// Isolate test database & Razorpay test keys before requiring server
const TEST_DB_PATH = path.join(__dirname, '..', 'data', 'test_nxtias.sqlite3');
const ADMIN_TEST_PASSWORD = crypto.randomBytes(32).toString('hex');
const STUDENT_TEST_PASSWORD = crypto.randomBytes(32).toString('hex');
const FACULTY_TEST_PASSWORD = crypto.randomBytes(32).toString('hex');
const REGISTRATION_TEST_PASSWORD = crypto.randomBytes(32).toString('hex');
const ADMIN_LOGIN_TEST_PATH = `/test_admin_${crypto.randomBytes(6).toString('hex')}`;
for (const suffix of ['', '-wal', '-shm']) {
  try {
    if (fs.existsSync(TEST_DB_PATH + suffix)) fs.unlinkSync(TEST_DB_PATH + suffix);
  } catch (_) {}
}

process.env.SQLITE_PATH = TEST_DB_PATH;
process.env.RAZORPAY_KEY_ID = 'rzp_test_123456';
process.env.RAZORPAY_KEY_SECRET = 'rzp_test_secret_abcdef';
process.env.RAZORPAY_WEBHOOK_SECRET = 'whsec_test_123';
process.env.NODE_ENV = 'test';
process.env.ADMIN_ID = 'admin';
process.env.ADMIN_EMAIL = 'admin@nxtias.in';
process.env.ADMIN_INITIAL_PASSWORD = ADMIN_TEST_PASSWORD;
process.env.ADMIN_LOGIN_PATH = ADMIN_LOGIN_TEST_PATH;

const app = require('../server');
const { db } = require('../src/db');
const { bootstrapAdmin } = require('../src/seed');
const { hashPassword, verifyPassword } = require('../src/auth');
const { cacheDel } = require('../src/security');

db.prepare('UPDATE users SET password_hash = ? WHERE username = ?').run(hashPassword(STUDENT_TEST_PASSWORD), 'aarav_ias');
db.prepare('UPDATE users SET password_hash = ? WHERE username = ?').run(hashPassword(FACULTY_TEST_PASSWORD), 'faculty_ramanathan');

let server;
let baseUrl;

class Client {
  constructor() {
    this.cookies = new Map();
    const ipParts = crypto.randomBytes(2);
    this.ipAddress = `198.51.${ipParts[0]}.${ipParts[1]}`;
  }
  updateCookies(res) {
    const setCookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
    for (const raw of setCookies) {
      const part = raw.split(';')[0];
      const eq = part.indexOf('=');
      if (eq > 0) {
        const k = part.slice(0, eq).trim();
        const v = part.slice(eq + 1).trim();
        if (v === '' || raw.toLowerCase().includes('max-age=0')) {
          this.cookies.delete(k);
        } else {
          this.cookies.set(k, v);
        }
      }
    }
  }
  cookieHeader() {
    return Array.from(this.cookies.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join('; ');
  }
  async request(urlPath, opts = {}) {
    const headers = { 'x-forwarded-for': this.ipAddress, ...(opts.headers || {}) };
    const ch = this.cookieHeader();
    if (ch) headers.cookie = ch;
    const res = await fetch(`${baseUrl}${urlPath}`, {
      redirect: opts.redirect || 'manual',
      ...opts,
      headers,
    });
    this.updateCookies(res);
    return res;
  }
  async getText(urlPath) {
    const res = await this.request(urlPath);
    const text = await res.text();
    return { res, text };
  }
  async getCsrfToken(urlPath = '/login') {
    const { text } = await this.getText(urlPath);
    const m = text.match(/name="csrfmiddlewaretoken"\s+value="([^"]+)"/);
    return m ? m[1] : this.cookies.get('csrftoken') || '';
  }
  async login(username, password, loginPath = '/login') {
    const csrf = await this.getCsrfToken(loginPath);
    const payload = { csrfmiddlewaretoken: csrf, username, password };
    return this.request(loginPath, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(payload).toString(),
    });
  }
}

let mockGoogleProfile = {
  sub: 'google_sub_teacher_1',
  email: 'ramanathan@nxtias.in',
  email_verified: true,
  name: 'Dr. V. K. Ramanathan',
};

const origFetch = globalThis.fetch;
globalThis.fetch = async (url, opts) => {
  const u = String(url);
  if (u.startsWith('https://api.razorpay.com/v1/orders')) {
    return new Response(JSON.stringify({ id: 'order_rzp_test_' + Date.now(), currency: 'INR', status: 'created' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }
  if (u.startsWith('https://oauth2.googleapis.com/token')) {
    return new Response(JSON.stringify({ access_token: 'goog_oauth_access_123', token_type: 'Bearer' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }
  if (u.startsWith('https://openidconnect.googleapis.com/v1/userinfo')) {
    return new Response(JSON.stringify(mockGoogleProfile), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }
  return origFetch(url, opts);
};

before(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  try {
    db.close();
  } catch (_) {}
  for (const suffix of ['', '-wal', '-shm']) {
    try {
      if (fs.existsSync(TEST_DB_PATH + suffix)) fs.unlinkSync(TEST_DB_PATH + suffix);
    } catch (_) {}
  }
});

describe('NXT IAS Node.js Full-Stack Suite', () => {
  it('creates the first Admin from env configuration, hashes the password, and rejects demo bypasses', async () => {
    const adminRow = db.prepare("SELECT password_hash FROM users WHERE username = 'admin'").get();
    assert.ok(adminRow);
    assert.match(adminRow.password_hash, /^\$2[aby]\$10\$/);
    assert.equal(verifyPassword(ADMIN_TEST_PASSWORD, adminRow.password_hash), true);
    assert.equal(process.env.ADMIN_INITIAL_PASSWORD, undefined);

    process.env.ADMIN_INITIAL_PASSWORD = crypto.randomBytes(32).toString('hex');
    assert.equal(bootstrapAdmin(), false);
    assert.equal(process.env.ADMIN_INITIAL_PASSWORD, undefined);
    assert.equal(db.prepare("SELECT password_hash FROM users WHERE username = 'admin'").get().password_hash, adminRow.password_hash);

    const client = new Client();
    const csrf = await client.getCsrfToken('/login');
    const bypassRes = await client.request('/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ csrfmiddlewaretoken: csrf, action: 'demo_admin' }).toString(),
    });
    assert.equal(bypassRes.status, 200);
    assert.equal(client.cookies.has('nxtias_access_token'), false);

    const adminPage = await new Client().getText(ADMIN_LOGIN_TEST_PATH);
    assert.equal(adminPage.res.status, 200);
    assert.equal(adminPage.res.headers.get('x-robots-tag'), 'noindex, nofollow');
    assert.doesNotMatch(adminPage.text, /New Aspirant\?|Continue with Google/);

    const studentAtAdminPath = new Client();
    const studentAttempt = await studentAtAdminPath.login('aarav_ias', STUDENT_TEST_PASSWORD, ADMIN_LOGIN_TEST_PATH);
    assert.equal(studentAttempt.status, 200);
    assert.equal(studentAtAdminPath.cookies.has('nxtias_access_token'), false);
    cacheDel('rl:login_u:aarav_ias');

    const adminAtPublicPath = new Client();
    const publicAdminAttempt = await adminAtPublicPath.login('admin', ADMIN_TEST_PASSWORD);
    assert.equal(publicAdminAttempt.status, 200);
    assert.equal(adminAtPublicPath.cookies.has('nxtias_access_token'), false);

    const adminAtPrivatePath = new Client();
    const adminAttempt = await adminAtPrivatePath.login('admin', ADMIN_TEST_PASSWORD, ADMIN_LOGIN_TEST_PATH);
    assert.equal(adminAttempt.status, 302);
    assert.equal(adminAttempt.headers.get('location'), '/manage/dashboard');
  });

  it('serves healthz and public pages with Royal Dark branding & +18% GST', async () => {
    const { res: hRes, text: hText } = await new Client().getText('/healthz');
    assert.equal(hRes.status, 200);
    assert.match(hText, /"status":"ok"/);

    for (const route of ['/', '/courses', '/classes', '/current-affairs', '/ai-pilot', '/contact', '/login']) {
      const { res, text } = await new Client().getText(route);
      assert.equal(res.status, 200, `Expected 200 for ${route}`);
      assert.ok(text.includes('NXT IAS'), `Expected NXT IAS on ${route}`);
    }
    const { text: loginText } = await new Client().getText('/login');
    assert.doesNotMatch(loginText, /Quick Dev Demo Logins|demo_(student|teacher|admin)|Student Deck|Teacher Deck|Admin Deck/);
    assert.ok(!loginText.includes(ADMIN_LOGIN_TEST_PATH));
    assert.ok(!loginText.includes(ADMIN_LOGIN_TEST_PATH));

    const { text: homeText } = await new Client().getText('/');
    assert.ok(homeText.includes('+ 18% GST') || homeText.includes('18% GST'));
    assert.ok(!/Book Free/i.test(homeText), 'Should not say Book Free');
    assert.ok(!/Free Resources/i.test(homeText), 'Should not say Free Resources');

    const { text: contactText } = await new Client().getText('/contact');
    assert.ok(contactText.includes('Patna') || contactText.includes('Ranchi'));
  });

  it('enforces strict RBAC isolation across anonymous, student, teacher, and admin', async () => {
    const anon = new Client();
    for (const p of ['/student/dashboard', '/teacher/dashboard', '/manage/dashboard']) {
      const res = await anon.request(p);
      assert.equal(res.status, 302, `Anon ${p} should redirect`);
      assert.ok(res.headers.get('location').includes('/login'));
    }

    const student = new Client();
    const sCsrf = await student.getCsrfToken('/login');
    const sLogin = await student.request('/login?next=/manage/dashboard', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ csrfmiddlewaretoken: sCsrf, username: 'aarav_ias', password: STUDENT_TEST_PASSWORD }).toString(),
    });
    assert.equal(sLogin.status, 302);
    assert.equal(sLogin.headers.get('location'), '/student/dashboard');
    assert.ok(student.cookies.get('nxtias_session_key'));
    assert.ok(student.cookies.get('nxtias_access_token'));
    assert.ok(student.cookies.get('nxtias_refresh_token'));
    assert.equal((await student.request('/deck')).headers.get('location'), '/student/dashboard');
    assert.equal((await student.request('/login')).headers.get('location'), '/student/dashboard');
    for (const p of ['/student/dashboard', '/student/tests', '/student/mistakes', '/student/mains', '/student/doubts', '/student/invoices', '/student/profile']) {
      assert.equal((await student.request(p)).status, 200, `Expected 200 for student ${p}`);
    }
    assert.equal((await student.request('/teacher/dashboard')).status, 403);
    assert.equal((await student.request('/manage/dashboard')).status, 403);

    const teacher = new Client();
    const tCsrf = await teacher.getCsrfToken('/login');
    const tLogin = await teacher.request('/login?next=/student/dashboard', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ csrfmiddlewaretoken: tCsrf, username: 'faculty_ramanathan', password: FACULTY_TEST_PASSWORD }).toString(),
    });
    assert.equal(tLogin.status, 302);
    assert.equal(tLogin.headers.get('location'), '/teacher/dashboard');
    assert.ok(teacher.cookies.get('nxtias_session_key'));
    assert.equal((await teacher.request('/deck')).headers.get('location'), '/teacher/dashboard');
    for (const p of ['/teacher/dashboard', '/teacher/go-live', '/teacher/recordings', '/teacher/notes', '/teacher/attendance', '/teacher/mains-review', '/teacher/doubts', '/teacher/test-builder', '/teacher/current-affairs']) {
      assert.equal((await teacher.request(p)).status, 200, `Expected 200 for teacher ${p}`);
    }
    assert.equal((await teacher.request('/manage/dashboard')).status, 403);
    assert.equal((await teacher.request('/student/dashboard')).status, 403);

    const admin = new Client();
    const aCsrf = await admin.getCsrfToken(ADMIN_LOGIN_TEST_PATH);
    const aLogin = await admin.request(`${ADMIN_LOGIN_TEST_PATH}?next=/teacher/dashboard`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ csrfmiddlewaretoken: aCsrf, username: 'admin', password: ADMIN_TEST_PASSWORD }).toString(),
    });
    assert.equal(aLogin.status, 302);
    assert.equal(aLogin.headers.get('location'), '/manage/dashboard');
    assert.ok(admin.cookies.get('nxtias_session_key'));
    assert.equal((await admin.request('/deck')).headers.get('location'), '/manage/dashboard');
    for (const p of ['/manage/dashboard', '/manage/courses/create', '/manage/batches/create', '/manage/sessions/create', '/manage/coupons/create', '/manage/demo-bookings', '/manage/testimonials', '/manage/articles/publish', '/manage/roles/update', '/manage/refunds/process', '/manage/audit-logs']) {
      assert.equal((await admin.request(p)).status, 200, `Expected 200 for admin ${p}`);
    }
    assert.equal((await admin.request('/teacher/dashboard')).status, 403);
    assert.equal((await admin.request('/student/dashboard')).status, 403);

    const adminHash = db.prepare("SELECT password_hash FROM users WHERE username = 'admin'").get().password_hash;
    const rolesPage = await admin.getText('/manage/roles/update');
    assert.equal(rolesPage.res.status, 200);
    assert.ok(!rolesPage.text.includes(adminHash));
    const meRes = await admin.request('/api/auth/me');
    const meText = await meRes.text();
    assert.equal(meRes.status, 200);
    assert.ok(!meText.includes(adminHash));
  });

  it('computes +18% GST checkout, verifies Razorpay HMAC, and generates PDFKit GST invoice', async () => {
    const student = new Client();
    await student.login('aarav_ias', STUDENT_TEST_PASSWORD);
    const csrf = await student.getCsrfToken('/courses');

    const batch = db.prepare(
      "SELECT b.id, b.course_id FROM batches b WHERE NOT EXISTS (SELECT 1 FROM enrollments e WHERE e.batch_id = b.id AND e.status = 'Active') LIMIT 1"
    ).get();
    const course = db.prepare('SELECT slug, fee FROM courses WHERE id = ?').get(batch.course_id);

    const orderRes = await student.request(`/courses/${course.slug}/enroll/create-order`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'x-csrftoken': csrf,
      },
      body: new URLSearchParams({
        csrfmiddlewaretoken: csrf,
        batch_id: String(batch.id),
        coupon_code: 'IAS2026',
        referral_code: 'REFTOPPER',
      }).toString(),
    });
    assert.equal(orderRes.status, 200);
    const orderData = await orderRes.json();
    assert.ok(orderData.order_id);
    assert.ok(orderData.amount > 0);

    // Unpaid ('Created') payment must NOT allow GST tax invoice PDF download
    const unpaidInvRes = await student.request(`/student/payments/${orderData.payment_id}/invoice`);
    assert.equal(unpaidInvRes.status, 400);

    const rzpPayId = 'pay_test_' + Date.now();
    const sig = crypto
      .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
      .update(`${orderData.order_id}|${rzpPayId}`)
      .digest('hex');

    const verifyRes = await student.request(`/courses/${course.slug}/enroll/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-csrftoken': csrf,
      },
      body: JSON.stringify({
        razorpay_order_id: orderData.order_id,
        razorpay_payment_id: rzpPayId,
        razorpay_signature: sig,
      }),
    });
    assert.equal(verifyRes.status, 200);
    const verifyData = await verifyRes.json();
    assert.equal(verifyData.success, true);

    const { res: invListRes, text: invListHtml } = await student.getText('/student/invoices');
    assert.equal(invListRes.status, 200);
    assert.ok(invListHtml.includes('NXTIAS-'));

    const payRow = db.prepare('SELECT id FROM payments WHERE razorpay_payment_id = ?').get(rzpPayId);
    const pdfRes = await student.request(`/student/payments/${payRow.id}/invoice`);
    assert.equal(pdfRes.status, 200);
    assert.ok(pdfRes.headers.get('content-type').includes('application/pdf'));
    const pdfBuf = Buffer.from(await pdfRes.arrayBuffer());
    assert.equal(pdfBuf.subarray(0, 4).toString('utf8'), '%PDF');
  });

  it('syncs student video progress, scores CBT with rank, and toggles Mistake Bank', async () => {
    const student = new Client();
    await student.login('aarav_ias', STUDENT_TEST_PASSWORD);
    const csrf = await student.getCsrfToken('/student/dashboard');

    const rec = db.prepare('SELECT id FROM recordings LIMIT 1').get();
    const progRes = await student.request(`/student/recordings/${rec.id}/progress`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-csrftoken': csrf,
      },
      body: JSON.stringify({ watched_seconds: 120, completed: false }),
    });
    assert.equal(progRes.status, 200);
    const progJson = await progRes.json();
    assert.equal(progJson.success, true);
    const progDb = db.prepare('SELECT watched_seconds FROM recording_progress WHERE recording_id = ?').get(rec.id);
    assert.equal(progDb.watched_seconds, 120);

    const testRow = db.prepare('SELECT id FROM tests LIMIT 1').get();
    const tqRows = db.prepare(
      'SELECT q.id, q.correct_answer FROM test_questions tq JOIN prelims_questions q ON q.id = tq.question_id WHERE tq.test_id = ?'
    ).all(testRow.id);
    assert.ok(tqRows.length >= 1);

    const wrongOpt = tqRows[0].correct_answer === 'A' ? 'B' : 'A';
    const form = new URLSearchParams({ csrfmiddlewaretoken: csrf });
    tqRows.forEach((q, idx) => {
      form.set(`q_${q.id}`, idx === 0 ? wrongOpt : q.correct_answer);
    });

    const submitRes = await student.request(`/student/tests/${testRow.id}/take`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
    });
    assert.equal(submitRes.status, 302);
    const resultLoc = submitRes.headers.get('location');
    const { res: resPage, text: resHtml } = await student.getText(resultLoc);
    assert.equal(resPage.status, 200);
    assert.ok(resHtml.includes('Rank') || resHtml.includes('Topper'));

    const { res: mRes, text: mHtml } = await student.getText('/student/mistakes');
    assert.equal(mRes.status, 200);
    assert.ok(mHtml.includes('Pending'));

    const ansRow = db.prepare('SELECT id, question_id FROM test_answers WHERE is_correct = 0 ORDER BY id DESC LIMIT 1').get();
    assert.ok(ansRow);

    const toggleRes = await student.request('/student/mistakes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        csrfmiddlewaretoken: csrf,
        question_id: String(ansRow.question_id),
      }).toString(),
    });
    assert.equal(toggleRes.status, 302);
    const updatedAns = db.prepare('SELECT revised FROM test_answers WHERE id = ?').get(ansRow.id);
    assert.equal(updatedAns.revised, 1);
  });

  it('supports Teacher bulk attendance & Mains checked PDF upload/download', async () => {
    const teacher = new Client();
    await teacher.login('faculty_ramanathan', FACULTY_TEST_PASSWORD);
    const csrf = await teacher.getCsrfToken('/teacher/attendance');

    const sessionRow = db.prepare('SELECT id FROM class_sessions LIMIT 1').get();

    const attRes = await teacher.request('/teacher/attendance', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        csrfmiddlewaretoken: csrf,
        session_id: String(sessionRow.id),
        action: 'mark_all_present',
      }).toString(),
    });
    assert.equal(attRes.status, 302);

    const student = new Client();
    await student.login('aarav_ias', STUDENT_TEST_PASSWORD);
    const sCsrf = await student.getCsrfToken('/student/mains');
    const sEssayRes = await student.request('/student/mains', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'x-csrftoken': sCsrf,
      },
      body: new URLSearchParams({
        csrfmiddlewaretoken: sCsrf,
        topic: 'Federalism in India',
        paper_type: 'GS-2',
        essay_text: 'Cooperative federalism strengthens centre-state fiscal relations.',
      }).toString(),
    });
    assert.equal(sEssayRes.status, 302);

    const essay = db.prepare('SELECT id FROM essay_submissions ORDER BY id DESC LIMIT 1').get();
    const pdfMagic = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF');
    const fd = new FormData();
    fd.append('csrfmiddlewaretoken', csrf);
    fd.append('submission_id', String(essay.id));
    fd.append('mentor_score', '112.5');
    fd.append('mentor_notes', 'Well structured introduction.');
    fd.append('checked_pdf', new Blob([pdfMagic], { type: 'application/pdf' }), 'checked.pdf');

    // Browser-realistic multipart POST WITHOUT x-csrftoken header (body csrfmiddlewaretoken only)
    const badFd = new FormData();
    badFd.append('submission_id', String(essay.id));
    badFd.append('mentor_notes', 'Missing CSRF');
    const badRevRes = await teacher.request('/teacher/mains-review', { method: 'POST', body: badFd });
    assert.equal(badRevRes.status, 403);

    const revRes = await teacher.request('/teacher/mains-review', {
      method: 'POST',
      body: fd,
    });
    assert.equal(revRes.status, 302);

    const dlRes = await student.request(`/student/mains/${essay.id}/checked-pdf`);
    assert.equal(dlRes.status, 200);
    assert.ok(dlRes.headers.get('content-type').includes('application/pdf'));
  });

  it('supports Admin demo WhatsApp leads, referral dashboard, course edit, and refunds', async () => {
    const pub = new Client();
    const pCsrf = await pub.getCsrfToken('/contact');
    const bookRes = await pub.request('/contact', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        csrfmiddlewaretoken: pCsrf,
        full_name: 'Riya Sharma',
        email: 'riya@example.com',
        phone: '9876543210',
        preferred_mode: 'Online',
      }).toString(),
    });
    assert.equal(bookRes.status, 302);

    const admin = new Client();
    await admin.login('admin', ADMIN_TEST_PASSWORD, ADMIN_LOGIN_TEST_PATH);
    const aCsrf = await admin.getCsrfToken('/manage/dashboard');

    const { res: dashRes, text: dashHtml } = await admin.getText('/manage/dashboard');
    assert.equal(dashRes.status, 200);
    assert.ok(dashHtml.includes('<title>Admin Executive Deck • NXT IAS</title>'));
    assert.ok(dashHtml.includes('IAS2026'));

    const { res: leadRes, text: leadHtml } = await admin.getText('/manage/demo-bookings');
    assert.equal(leadRes.status, 200);
    assert.ok(leadHtml.includes('https://wa.me/919876543210'));

    const course = db.prepare('SELECT id, fee FROM courses LIMIT 1').get();
    const fd = new FormData();
    fd.append('csrfmiddlewaretoken', aCsrf);
    fd.append('action', 'edit_course');
    fd.append('course_id', String(course.id));
    fd.append('title', 'GS Foundation 2027 (Updated)');
    fd.append('fee', String(course.fee));
    fd.append('stage', 'Foundation');
    const editRes = await admin.request('/manage/courses/create', {
      method: 'POST',
      body: fd,
    });
    assert.equal(editRes.status, 302);
    const updatedCourse = db.prepare('SELECT title FROM courses WHERE id = ?').get(course.id);
    assert.equal(updatedCourse.title, 'GS Foundation 2027 (Updated)');
  });

  it('supports JWT auth endpoints and signed email verification', async () => {
    const { createEmailVerifyToken } = require('../src/auth');
    const api = new Client();
    const uname = 'jwt_user_' + Date.now();
    const regRes = await api.request('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: uname,
        email: `${uname}@example.com`,
        password: REGISTRATION_TEST_PASSWORD,
        dpdpa_consent: true,
      }),
    });
    assert.equal(regRes.status, 201);
    const regJson = await regRes.json();
    assert.ok(regJson.access_token && regJson.refresh_token);
    const registeredHash = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(regJson.user.id).password_hash;
    assert.ok(registeredHash.startsWith('$2'));
    assert.ok(!JSON.stringify(regJson).includes(registeredHash));
    assert.ok(!JSON.stringify(regJson).includes(REGISTRATION_TEST_PASSWORD));

    // Force email_verified = 0 (as when SMTP_HOST is active) and verify via signed /verify-email link
    db.prepare('UPDATE users SET email_verified = 0 WHERE id = ?').run(regJson.user.id);
    const uRow = db.prepare('SELECT * FROM users WHERE id = ?').get(regJson.user.id);
    const verifyTok = createEmailVerifyToken(uRow);
    const verRes = await api.request(`/verify-email?token=${encodeURIComponent(verifyTok)}`);
    assert.equal(verRes.status, 302);
    assert.equal(db.prepare('SELECT email_verified FROM users WHERE id = ?').get(regJson.user.id).email_verified, 1);

    const meRes = await api.request('/api/auth/me', {
      headers: { Authorization: `Bearer ${regJson.access_token}` },
    });
    assert.equal(meRes.status, 200);
    const meJson = await meRes.json();
    assert.equal(meJson.user.username, uname);

    const statsDenied = await api.request('/api/auth/admin-stats', {
      headers: { Authorization: `Bearer ${regJson.access_token}` },
    });
    assert.equal(statsDenied.status, 403);

    const adminLoginRes = await api.request('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'admin', password: ADMIN_TEST_PASSWORD }),
    });
    assert.equal(adminLoginRes.status, 200);
    const adminLoginText = await adminLoginRes.text();
    const adminHash = db.prepare("SELECT password_hash FROM users WHERE username = 'admin'").get().password_hash;
    assert.ok(!adminLoginText.includes(adminHash));
    assert.ok(!adminLoginText.includes(ADMIN_TEST_PASSWORD));
    const adminTokens = JSON.parse(adminLoginText);
    const statsOk = await api.request('/api/auth/admin-stats', {
      headers: { Authorization: `Bearer ${adminTokens.access_token}` },
    });
    assert.equal(statsOk.status, 200);
  });

  it('enforces OAuth 2.0 /oauth/token, Google OAuth 2.0 callback, Session Key binding, and revocation across all 3 decks', async () => {
    process.env.GOOGLE_CLIENT_ID = 'goog_test_client_id';
    process.env.GOOGLE_CLIENT_SECRET = 'goog_test_client_secret';

    // 1. Google OAuth 2.0 Authorization Code + CSRF state flow for Teacher, Admin, and new Student
    for (const expected of [
      { sub: 'goog_t1', email: 'ramanathan@nxtias.in', role: 'teacher', deck: '/teacher/dashboard', denied: '/manage/dashboard' },
      { sub: 'goog_a1', email: 'admin@nxtias.in', role: 'admin', deck: '/manage/dashboard', denied: '/student/dashboard' },
      { sub: 'goog_s1', email: 'oauth_aspirant@nxtias.in', role: 'student', deck: '/student/dashboard', denied: '/teacher/dashboard' },
    ]) {
      mockGoogleProfile = { sub: expected.sub, email: expected.email, email_verified: true, name: 'OAuth User' };
      const c = new Client();
      const startRes = await c.request('/auth/oauth/google?next=/manage/dashboard');
      assert.equal(startRes.status, 302);
      const authUrl = new URL(startRes.headers.get('location'));
      const state = authUrl.searchParams.get('state');
      assert.ok(state);

      // Tampered state must fail with 403
      const badClient = new Client();
      await badClient.request('/auth/oauth/google');
      const badCb = await badClient.request('/auth/oauth/google/callback?code=abc&state=tampered');
      assert.equal(badCb.status, 403);

      // Valid callback issues Session Key + OAuth tokens and routes exclusively to role's deck
      const cbRes = await c.request(`/auth/oauth/google/callback?code=valid_code&state=${encodeURIComponent(state)}`);
      assert.equal(cbRes.status, 302);
      assert.equal(cbRes.headers.get('location'), expected.deck);
      const sk = c.cookies.get('nxtias_session_key');
      assert.ok(sk && c.cookies.get('nxtias_access_token') && c.cookies.get('nxtias_refresh_token'));

      const sessRow = db.prepare('SELECT role, auth_method, revoked FROM auth_sessions WHERE session_key = ?').get(sk);
      assert.equal(sessRow.role, expected.role);
      assert.equal(sessRow.auth_method, 'oauth_google');
      assert.equal(sessRow.revoked, 0);

      assert.equal((await c.request(expected.deck)).status, 200);
      assert.equal((await c.request(expected.denied)).status, 403);
    }

    // 2. RFC 6749 /oauth/token password & refresh_token grants + /api/deck/* RBAC + Session Key header check + revocation
    const oauthClient = new Client();
    const tokRes = await oauthClient.request('/oauth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'password',
        username: 'faculty_ramanathan',
        password: FACULTY_TEST_PASSWORD,
      }).toString(),
    });
    assert.equal(tokRes.status, 200);
    const tok = await tokRes.json();
    assert.equal(tok.role, 'teacher');
    assert.equal(tok.scope, 'deck:teacher');
    assert.equal(tok.deck_url, '/teacher/dashboard');
    assert.ok(tok.session_key && tok.access_token && tok.refresh_token);

    // Teacher token succeeds on /api/deck/teacher, rejected on student & admin deck APIs
    assert.equal(
      (await oauthClient.request('/api/deck/teacher', {
        headers: { Authorization: `Bearer ${tok.access_token}`, 'X-Session-Key': tok.session_key },
      })).status,
      200
    );
    assert.equal(
      (await oauthClient.request('/api/deck/student', {
        headers: { Authorization: `Bearer ${tok.access_token}`, 'X-Session-Key': tok.session_key },
      })).status,
      403
    );
    assert.equal(
      (await oauthClient.request('/api/deck/admin', {
        headers: { Authorization: `Bearer ${tok.access_token}`, 'X-Session-Key': tok.session_key },
      })).status,
      403
    );

    // Mismatched X-Session-Key must be rejected with 401
    assert.equal(
      (await oauthClient.request('/api/deck/teacher', {
        headers: { Authorization: `Bearer ${tok.access_token}`, 'X-Session-Key': 'wrong_session_key' },
      })).status,
      401
    );

    // Refresh token grant rotates access & refresh tokens and invalidates old access token
    const refRes = await oauthClient.request('/oauth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ grant_type: 'refresh_token', refresh_token: tok.refresh_token }),
    });
    assert.equal(refRes.status, 200);
    const rotated = await refRes.json();
    assert.equal(rotated.session_key, tok.session_key);
    assert.notEqual(rotated.access_token, tok.access_token);

    // Old access token JTI no longer matches active session -> 401
    assert.equal(
      (await oauthClient.request('/api/deck/teacher', {
        headers: { Authorization: `Bearer ${tok.access_token}` },
      })).status,
      401
    );
    // New access token works -> 200
    assert.equal(
      (await oauthClient.request('/api/deck/teacher', {
        headers: { Authorization: `Bearer ${rotated.access_token}` },
      })).status,
      200
    );

    // Revoking session via /api/auth/logout invalidates the rotated token immediately
    const outRes = await oauthClient.request('/api/auth/logout', {
      method: 'POST',
      headers: { Authorization: `Bearer ${rotated.access_token}` },
    });
    assert.equal(outRes.status, 200);
    assert.equal(
      (await oauthClient.request('/api/deck/teacher', {
        headers: { Authorization: `Bearer ${rotated.access_token}` },
      })).status,
      401
    );
  });

  it('enforces cross-deck 403 + own-deck redirect, /auth/refresh role & Session Key re-verification, and immediate deck logout on revocation', async () => {
    const cases = [
      { username: 'aarav_ias', password: STUDENT_TEST_PASSWORD, role: 'student', scope: 'deck:student', ownDeck: '/student/dashboard', otherDecks: ['/teacher/dashboard', '/manage/dashboard'], otherApi: '/api/deck/teacher' },
      { username: 'faculty_ramanathan', password: FACULTY_TEST_PASSWORD, role: 'teacher', scope: 'deck:teacher', ownDeck: '/teacher/dashboard', otherDecks: ['/student/dashboard', '/manage/dashboard'], otherApi: '/api/deck/admin' },
      { username: 'admin', password: ADMIN_TEST_PASSWORD, loginPath: ADMIN_LOGIN_TEST_PATH, role: 'admin', scope: 'deck:admin', ownDeck: '/manage/dashboard', otherDecks: ['/student/dashboard', '/teacher/dashboard'], otherApi: '/api/deck/student' },
    ];

    for (const tc of cases) {
      const client = new Client();
      await client.login(tc.username, tc.password, tc.loginPath || '/login');
      const origSessionKey = client.cookies.get('nxtias_session_key');
      assert.ok(origSessionKey);

      // 1. Cross-deck UI route returns 403 Forbidden + X-Redirect-Deck + Refresh header + frontend data-deck-redirect
      for (const forbiddenRoute of tc.otherDecks) {
        const { res, text } = await client.getText(forbiddenRoute);
        assert.equal(res.status, 403);
        assert.equal(res.headers.get('x-redirect-deck'), tc.ownDeck);
        assert.equal(res.headers.get('refresh'), `0; url=${tc.ownDeck}`);
        assert.ok(text.includes(`data-deck-redirect="${tc.ownDeck}"`));
      }

      // 2. Cross-deck API endpoint returns 403 Forbidden + redirect_to own deck
      const apiDenied = await client.request(tc.otherApi, { headers: { Accept: 'application/json' } });
      assert.equal(apiDenied.status, 403);
      assert.equal(apiDenied.headers.get('x-redirect-deck'), tc.ownDeck);
      const apiDeniedJson = await apiDenied.json();
      assert.equal(apiDeniedJson.redirect_to, tc.ownDeck);

      // 3. /auth/refresh preserves and re-verifies role and active Session Key, rejecting mismatched session_key
      const badRefresh = await client.request('/auth/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Session-Key': 'mismatched_session_key' },
        body: JSON.stringify({ refresh_token: client.cookies.get('nxtias_refresh_token') }),
      });
      assert.equal(badRefresh.status, 401);

      const okRefresh = await client.request('/auth/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Session-Key': origSessionKey },
        body: JSON.stringify({ refresh_token: client.cookies.get('nxtias_refresh_token'), session_key: origSessionKey }),
      });
      assert.equal(okRefresh.status, 200);
      const refJson = await okRefresh.json();
      assert.equal(refJson.session_key, origSessionKey);
      assert.equal(refJson.role, tc.role);
      assert.equal(refJson.scope, tc.scope);
      assert.equal(refJson.deck_url, tc.ownDeck);

      // Own deck continues working with refreshed session/tokens
      assert.equal((await client.request(tc.ownDeck)).status, 200);

      // 4. Revoking the session immediately logs the user out of their respective deck AND blocks /auth/refresh
      db.prepare('UPDATE auth_sessions SET revoked = 1 WHERE session_key = ?').run(origSessionKey);
      const afterRevokeDeck = await client.request(tc.ownDeck);
      assert.equal(afterRevokeDeck.status, 302);
      assert.ok(afterRevokeDeck.headers.get('location').startsWith('/login'));

      const afterRevokeRefresh = await client.request('/auth/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: refJson.refresh_token, session_key: origSessionKey }),
      });
      assert.equal(afterRevokeRefresh.status, 401);
    }
  });
});
