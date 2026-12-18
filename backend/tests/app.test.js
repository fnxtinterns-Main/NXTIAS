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

delete process.env.MYSQL_HOST;
delete process.env.DATABASE_URL;
process.env.SQLITE_PATH = TEST_DB_PATH;
process.env.RAZORPAY_KEY_ID = 'rzp_test_123456';
process.env.RAZORPAY_KEY_SECRET = 'rzp_test_secret_abcdef';
process.env.RAZORPAY_WEBHOOK_SECRET = 'whsec_test_123';
process.env.NODE_ENV = 'test';
process.env.ADMIN_ID = 'admin';
process.env.ADMIN_EMAIL = 'admin@nxtias.in';
process.env.ADMIN_INITIAL_PASSWORD = ADMIN_TEST_PASSWORD;
process.env.ADMIN_LOGIN_PATH = ADMIN_LOGIN_TEST_PATH;
process.env.PASSWORD_PEPPER = 'test_pepper_secret_key_2026';

const app = require('../server');
const { db, translateSqlForMySQL, MYSQL_TABLES } = require('../src/db');
const { bootstrapAdmin } = require('../src/seed');
const { hashPassword, verifyPassword } = require('../src/auth');
const { cacheDel } = require('../src/security');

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
  await app.ready;
  await db.run('UPDATE users SET password_hash = ? WHERE username = ?', hashPassword(STUDENT_TEST_PASSWORD), 'aarav_ias');
  await db.run('UPDATE users SET password_hash = ? WHERE username = ?', hashPassword(FACULTY_TEST_PASSWORD), 'faculty_ramanathan');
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
    await db.close();
  } catch (_) {}
  for (const suffix of ['', '-wal', '-shm']) {
    try {
      if (fs.existsSync(TEST_DB_PATH + suffix)) fs.unlinkSync(TEST_DB_PATH + suffix);
    } catch (_) {}
  }
});

describe('NXT IAS Node.js Full-Stack Suite', () => {
  it('creates the first Admin from env configuration, hashes the password, and rejects demo bypasses', async () => {
    const adminRow = (await db.get("SELECT password_hash FROM users WHERE username = 'admin'"));
    assert.ok(adminRow);
    assert.match(adminRow.password_hash, /^(\$argon2id\$|\$2[aby]\$10\$|\$scrypt\$v1\$)/);
    const { verifyPasswordAsync } = require('../src/auth');
    assert.equal(await verifyPasswordAsync(ADMIN_TEST_PASSWORD, adminRow.password_hash), true);
    assert.equal(process.env.ADMIN_INITIAL_PASSWORD, undefined);

    process.env.ADMIN_INITIAL_PASSWORD = crypto.randomBytes(32).toString('hex');
    assert.equal(await bootstrapAdmin(), false);
    assert.equal(process.env.ADMIN_INITIAL_PASSWORD, undefined);
    assert.equal((await db.get("SELECT password_hash FROM users WHERE username = 'admin'")).password_hash, adminRow.password_hash);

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
    assert.ok(homeText.includes('CBT Attempts Recorded'));
    assert.ok(homeText.includes('Active UPSC Programs'));
    assert.ok(homeText.includes('DPDPA 2023'));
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

    const adminHash = (await db.get("SELECT password_hash FROM users WHERE username = 'admin'")).password_hash;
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

    const batch = (await db.get("SELECT b.id, b.course_id FROM batches b WHERE NOT EXISTS (SELECT 1 FROM enrollments e WHERE e.batch_id = b.id AND e.status = 'Active') LIMIT 1"));
    const course = (await db.get('SELECT slug, fee FROM courses WHERE id = ?', batch.course_id));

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
        dpdpa_consent: 'on',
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

    const payRow = (await db.get('SELECT id FROM payments WHERE razorpay_payment_id = ?', rzpPayId));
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

    const rec = (await db.get('SELECT id FROM recordings LIMIT 1'));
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
    const progDb = (await db.get('SELECT watched_seconds FROM recording_progress WHERE recording_id = ?', rec.id));
    assert.equal(progDb.watched_seconds, 120);

    const testRow = (await db.get('SELECT id FROM tests LIMIT 1'));
    const tqRows = (await db.all('SELECT q.id, q.correct_answer FROM test_questions tq JOIN prelims_questions q ON q.id = tq.question_id WHERE tq.test_id = ?', testRow.id));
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

    const ansRow = (await db.get('SELECT id, question_id FROM test_answers WHERE is_correct = 0 ORDER BY id DESC LIMIT 1'));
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
    const updatedAns = (await db.get('SELECT revised FROM test_answers WHERE id = ?', ansRow.id));
    assert.equal(updatedAns.revised, 1);
  });

  it('supports Teacher bulk attendance & Mains checked PDF upload/download', async () => {
    const teacher = new Client();
    await teacher.login('faculty_ramanathan', FACULTY_TEST_PASSWORD);
    const csrf = await teacher.getCsrfToken('/teacher/attendance');

    const sessionRow = (await db.get('SELECT id FROM class_sessions LIMIT 1'));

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

    const essay = (await db.get('SELECT id FROM essay_submissions ORDER BY id DESC LIMIT 1'));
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

    const course = (await db.get('SELECT id, fee FROM courses LIMIT 1'));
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
    const updatedCourse = (await db.get('SELECT title FROM courses WHERE id = ?', course.id));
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
        full_name: 'JWT Test User',
        password: REGISTRATION_TEST_PASSWORD,
        dpdpa_consent: true,
      }),
    });
    assert.equal(regRes.status, 201);
    const regJson = await regRes.json();
    assert.equal(regJson.verification_required, true);
    assert.equal(regJson.email_verified, false);
    assert.equal(regJson.access_token, undefined);
    assert.equal(regJson.refresh_token, undefined);
    const registeredHash = (await db.get('SELECT password_hash FROM users WHERE id = ?', regJson.user.id)).password_hash;
    assert.match(registeredHash, /^\$argon2id\$/);
    assert.ok(!JSON.stringify(regJson).includes(registeredHash));
    assert.ok(!JSON.stringify(regJson).includes(REGISTRATION_TEST_PASSWORD));

    // Unverified user cannot log in via /api/auth/login
    const unverifiedLoginRes = await api.request('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: uname, password: REGISTRATION_TEST_PASSWORD }),
    });
    assert.equal(unverifiedLoginRes.status, 403);

    // Verify via signed /verify-email link, then log in to obtain JWT tokens
    const uRow = (await db.get('SELECT * FROM users WHERE id = ?', regJson.user.id));
    assert.equal(uRow.email_verified, 0);
    const verifyTok = createEmailVerifyToken(uRow);
    const verRes = await api.request(`/verify-email?token=${encodeURIComponent(verifyTok)}`);
    assert.equal(verRes.status, 302);
    assert.equal((await db.get('SELECT email_verified FROM users WHERE id = ?', regJson.user.id)).email_verified, 1);

    cacheDel(`rl:login_u:${uname}`);
    const loginApiRes = await new Client().request('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: uname, password: REGISTRATION_TEST_PASSWORD }),
    });
    assert.equal(loginApiRes.status, 200);
    const loginJson = await loginApiRes.json();
    assert.ok(loginJson.access_token && loginJson.refresh_token);

    const meRes = await api.request('/api/auth/me', {
      headers: { Authorization: `Bearer ${loginJson.access_token}` },
    });
    assert.equal(meRes.status, 200);
    const meJson = await meRes.json();
    assert.equal(meJson.user.username, uname);

    const statsDenied = await api.request('/api/auth/admin-stats', {
      headers: { Authorization: `Bearer ${loginJson.access_token}` },
    });
    assert.equal(statsDenied.status, 403);

    const adminLoginRes = await api.request('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'admin', password: ADMIN_TEST_PASSWORD }),
    });
    assert.equal(adminLoginRes.status, 401);

    const { issueAuthSession } = require('../src/auth');
    const adminRow = (await db.get("SELECT id, username, role FROM users WHERE username = 'admin'"));
    const adminTokens = await issueAuthSession(
      { headers: { 'user-agent': 'test' }, socket: { remoteAddress: '127.0.0.1' } },
      { cookie: () => {} },
      adminRow,
      'password'
    );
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
      // (Admin Google OAuth is blocked when ADMIN_LOGIN_PATH is configured — VULN-05)
      const cbRes = await c.request(`/auth/oauth/google/callback?code=valid_code&state=${encodeURIComponent(state)}`);
      assert.equal(cbRes.status, 302);
      if (expected.role === 'admin' && ADMIN_LOGIN_TEST_PATH) {
        assert.equal(cbRes.headers.get('location'), '/login');
        assert.equal(c.cookies.get('nxtias_session_key'), undefined);
        const admDb = await db.get("SELECT oauth_provider, oauth_sub FROM users WHERE username = 'admin'");
        assert.equal(admDb.oauth_provider || '', '');
        assert.equal(admDb.oauth_sub || '', '');
        continue;
      }
      assert.equal(cbRes.headers.get('location'), expected.deck);
      const sk = c.cookies.get('nxtias_session_key');
      assert.ok(sk && c.cookies.get('nxtias_access_token') && c.cookies.get('nxtias_refresh_token'));

      const sessRow = (await db.get('SELECT role, auth_method, revoked FROM auth_sessions WHERE session_key = ?', sk));
      assert.equal(sessRow.role, expected.role);
      assert.equal(sessRow.auth_method, 'oauth_google');
      assert.equal(sessRow.revoked, 0);

      assert.equal((await c.request(expected.deck)).status, 200);
      assert.equal((await c.request(expected.denied)).status, 403);
    }

    // 1b. Blocked (Rejected / Unverified) account attempting Google OAuth must not mutate DB fields
    for (const [tag, verified, apprStatus] of [['rejected', 1, 'Rejected'], ['unverified', 0, 'Approved']]) {
      const bUname = `oauth_blk_${tag}_${Date.now()}`;
      const bEmail = `${bUname}@nxtias.in`;
      await db.run(
        "INSERT INTO users (username, email, password_hash, full_name, role, requested_role, approval_status, email_verified, is_active) VALUES (?, ?, ?, 'Blocked OAuth', 'student', 'faculty', ?, ?, 1)",
        bUname,
        bEmail,
        hashPassword('BlockedOAuth!2026'),
        apprStatus,
        verified
      );
      mockGoogleProfile = { sub: `goog_blk_${tag}`, email: bEmail, email_verified: true, name: 'Blocked User' };
      const bc = new Client();
      const sRes = await bc.request('/auth/oauth/google');
      const stateTok = new URL(sRes.headers.get('location')).searchParams.get('state');
      const cbBlk = await bc.request(`/auth/oauth/google/callback?code=valid_code&state=${encodeURIComponent(stateTok)}`);
      assert.equal(cbBlk.status, 302);
      assert.equal(cbBlk.headers.get('location'), '/login');
      assert.equal(bc.cookies.get('nxtias_session_key'), undefined);
      const afterRow = await db.get('SELECT oauth_provider, oauth_sub, email_verified FROM users WHERE username = ?', bUname);
      assert.equal(afterRow.oauth_provider || '', '');
      assert.equal(afterRow.oauth_sub || '', '');
      assert.equal(afterRow.email_verified, verified);
      const loginFlashPage = await bc.getText('/login');
      assert.equal(loginFlashPage.res.status, 200);
      assert.ok(/not approved|verify your email/i.test(loginFlashPage.text));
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
      (await db.run('UPDATE auth_sessions SET revoked = 1 WHERE session_key = ?', origSessionKey));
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

  it('prevents pending Teacher registration from entering Student Deck and routes exclusively to Teacher Deck after Admin approval', async () => {
    const tReg = new Client();
    const regCsrf = await tReg.getCsrfToken('/login');
    const uname = 'new_teacher_' + Date.now();
    const regRes = await tReg.request('/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        csrfmiddlewaretoken: regCsrf,
        action: 'register',
        full_name: 'Prof. Ananya Roy',
        username: uname,
        email: `${uname}@nxtias.in`,
        password: 'TeacherPass!2026',
        requested_role: 'faculty',
        dpdpa_consent: 'on',
      }).toString(),
    });
    assert.equal(regRes.status, 302);
    assert.ok((regRes.headers.get('location') || '').startsWith('/verify-otp?email='));
    assert.equal(tReg.cookies.get('nxtias_session_key'), undefined);

    // Verify teacher email first; then signing in before Admin approval must still return 403
    const { createEmailVerifyToken: makeTeacherVerifyTok } = require('../src/auth');
    const teacherRow = await db.get('SELECT * FROM users WHERE username = ?', uname);
    assert.equal(teacherRow.email_verified, 0);
    await tReg.request(`/verify-email?token=${encodeURIComponent(makeTeacherVerifyTok(teacherRow))}`);

    // Signing in before Admin approval must return 403 and NOT open Student Deck
    const pendingLoginCsrf = await tReg.getCsrfToken('/login');
    const pendingRes = await tReg.request('/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        csrfmiddlewaretoken: pendingLoginCsrf,
        action: 'login',
        username: uname,
        password: 'TeacherPass!2026',
      }).toString(),
    });
    assert.equal(pendingRes.status, 403);
    assert.equal(tReg.cookies.get('nxtias_session_key'), undefined);

    // Admin approves the teacher role request
    cacheDel('rl:login_u:admin');
    const admin = new Client();
    const aLoginRes = await admin.login('admin', ADMIN_TEST_PASSWORD, ADMIN_LOGIN_TEST_PATH);
    assert.equal(aLoginRes.status, 302);
    const aCsrf = await admin.getCsrfToken('/manage/roles/update');
    const uRow = (await db.get('SELECT id FROM users WHERE username = ?', uname));
    const appRes = await admin.request('/manage/roles/update', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        csrfmiddlewaretoken: aCsrf,
        user_id: String(uRow.id),
        action: 'approve_request',
      }).toString(),
    });
    assert.equal(appRes.status, 302);

    // Approved teacher logs in -> routed exclusively to Teacher Deck (/teacher/dashboard), 403 on Student & Admin Decks
    cacheDel('rl:login_ip:127.0.0.1');
    const tLoginCsrf = await tReg.getCsrfToken('/login');
    const tLoginRes = await tReg.request('/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        csrfmiddlewaretoken: tLoginCsrf,
        action: 'login',
        username: uname,
        password: 'TeacherPass!2026',
      }).toString(),
    });
    assert.equal(tLoginRes.status, 302);
    assert.equal(tLoginRes.headers.get('location'), '/teacher/dashboard');
    assert.equal((await tReg.request('/teacher/dashboard')).status, 200);
    assert.equal((await tReg.request('/student/dashboard')).status, 403);
    assert.equal((await tReg.request('/manage/dashboard')).status, 403);

    // Approved teacher downloads Pipe Table sample format and bulk-uploads MCQs into a new CBT test
    const { res: sampleRes, text: sampleTxt } = await tReg.getText('/teacher/test-builder/sample-format');
    assert.equal(sampleRes.status, 200);
    assert.ok(sampleTxt.includes('| Question |'));

    const tbCsrf = await tReg.getCsrfToken('/teacher/test-builder');
    const bulkFd = new FormData();
    bulkFd.append('csrfmiddlewaretoken', tbCsrf);
    bulkFd.append('action', 'bulk_upload');
    bulkFd.append('new_test_title', 'Bulk Pipe Table Mock 01');
    bulkFd.append('q_subject', 'Polity');
    bulkFd.append('is_public', 'on');
    bulkFd.append('bulk_file', new Blob([sampleTxt], { type: 'text/plain' }), 'sample.txt');

    const bulkRes = await tReg.request('/teacher/test-builder', { method: 'POST', body: bulkFd });
    assert.equal(bulkRes.status, 302);
    const createdTest = (await db.get("SELECT id FROM tests WHERE title = 'Bulk Pipe Table Mock 01'"));
    assert.ok(createdTest);
    assert.equal((await db.get('SELECT COUNT(*) AS c FROM test_questions WHERE test_id = ?', createdTest.id)).c, 2);

    // Paste-only Pipe Table bulk upload without trailing '|' publishes directly to existing CBT test
    const pasteFd = new FormData();
    pasteFd.append('csrfmiddlewaretoken', tbCsrf);
    pasteFd.append('action', 'bulk_upload');
    pasteFd.append('test_id', String(createdTest.id));
    pasteFd.append('q_subject', 'Polity');
    pasteFd.append(
      'bulk_text',
      '| Question | Pasted question without trailing pipe?\n| Option | Opt 1 | incorrect\n| Option | Opt 2 | correct\n| Solution | Verified solution'
    );
    const pasteRes = await tReg.request('/teacher/test-builder', { method: 'POST', body: pasteFd });
    assert.equal(pasteRes.status, 302);
    assert.equal((await db.get('SELECT COUNT(*) AS c FROM test_questions WHERE test_id = ?', createdTest.id)).c, 3);
  });

  it('rotates password hash format on every login and supports Forgot/Reset Password & Admin Change Password', async () => {
    const cryptoNode = require('node:crypto');
    // 1. Dynamic hash rotation on login
    cacheDel('rl:login_u:aarav_ias');
    const beforeHash = (await db.get("SELECT password_hash FROM users WHERE username = 'aarav_ias'")).password_hash;
    const waitForHashChange = async (prevHash) => {
      for (let i = 0; i < 80; i++) {
        const h = (await db.get("SELECT password_hash FROM users WHERE username = 'aarav_ias'")).password_hash;
        if (h !== prevHash) return h;
        await new Promise((r) => setTimeout(r, 25));
      }
      return (await db.get("SELECT password_hash FROM users WHERE username = 'aarav_ias'")).password_hash;
    };
    const sClient = new Client();
    const l1 = await sClient.login('aarav_ias', STUDENT_TEST_PASSWORD);
    assert.equal(l1.status, 302);
    const afterLogin1 = await waitForHashChange(beforeHash);
    assert.notEqual(afterLogin1, beforeHash);
    assert.ok(!afterLogin1.includes(STUDENT_TEST_PASSWORD));
    const sClient2 = new Client();
    const l2 = await sClient2.login('aarav_ias', STUDENT_TEST_PASSWORD);
    assert.equal(l2.status, 302);
    const afterLogin2 = await waitForHashChange(afterLogin1);
    assert.notEqual(afterLogin2, afterLogin1);

    // 2. Forgot Password & One-Time Reset Password flow
    const fpClient = new Client();
    const fpCsrf = await fpClient.getCsrfToken('/forgot-password');
    const fpRes = await fpClient.request('/forgot-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ csrfmiddlewaretoken: fpCsrf, email: 'aarav@nxtias.in' }).toString(),
    });
    assert.equal(fpRes.status, 302);

    // Inject known one-time reset token hash to simulate clicking email link
    const rawResetTok = 'reset_tok_' + Date.now();
    const tokHash = cryptoNode.createHash('sha256').update(rawResetTok).digest('hex');
    const stuRow = (await db.get("SELECT id FROM users WHERE username = 'aarav_ias'"));
    (await db.run("INSERT INTO password_resets (user_id, token_hash, expires_at, used) VALUES (?, ?, ?, 0)", stuRow.id,
      tokHash, new Date(Date.now() + 15 * 60 * 1000).toISOString()));

    const rpCsrf = await fpClient.getCsrfToken(`/reset-password?token=${rawResetTok}`);
    const rpRes = await fpClient.request('/reset-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        csrfmiddlewaretoken: rpCsrf,
        token: rawResetTok,
        password: 'NewStudentPass!2026',
        confirm_password: 'NewStudentPass!2026',
      }).toString(),
    });
    assert.equal(rpRes.status, 302);
    // Prior student session was revoked immediately on reset
    assert.equal((await sClient.request('/student/dashboard')).status, 302);

    // Login succeeds with new password
    const newLogin = await fpClient.login('aarav_ias', 'NewStudentPass!2026');
    assert.equal(newLogin.status, 302);
    assert.equal(newLogin.headers.get('location'), '/student/dashboard');

    // 3. Admin Change Password revokes other Admin sessions & keeps current Admin active
    cacheDel('rl:login_u:admin');
    const adm1 = new Client();
    await adm1.login('admin', ADMIN_TEST_PASSWORD, ADMIN_LOGIN_TEST_PATH);
    const adm2 = new Client();
    await adm2.login('admin', ADMIN_TEST_PASSWORD, ADMIN_LOGIN_TEST_PATH);
    assert.equal((await adm1.request('/manage/change-password')).status, 200);

    const cpCsrf = await adm1.getCsrfToken('/manage/change-password');
    const cpRes = await adm1.request('/manage/change-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        csrfmiddlewaretoken: cpCsrf,
        current_password: ADMIN_TEST_PASSWORD,
        new_password: 'NewAdminStrong!2026',
        confirm_password: 'NewAdminStrong!2026',
      }).toString(),
    });
    assert.equal(cpRes.status, 302);
    assert.equal(cpRes.headers.get('location'), '/manage/dashboard');
    assert.equal((await adm1.request('/manage/dashboard')).status, 200);
    // Other Admin session (adm2) was revoked
    assert.equal((await adm2.request('/manage/dashboard')).status, 302);

    // 4. Wrong current_password on /manage/change-password does not change Admin password
    const wrongCpCsrf = await adm1.getCsrfToken('/manage/change-password');
    const wrongCpRes = await adm1.request('/manage/change-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        csrfmiddlewaretoken: wrongCpCsrf,
        current_password: 'WrongPassword!123',
        new_password: 'ShouldNotChange!2026',
        confirm_password: 'ShouldNotChange!2026',
      }).toString(),
    });
    assert.equal(wrongCpRes.status, 302);
    const { verifyPasswordAsync } = require('../src/auth');
    const adminAfterWrongCp = (await db.get("SELECT password_hash FROM users WHERE username = 'admin'")).password_hash;
    assert.ok(adminAfterWrongCp.startsWith('$argon2id$'));
    assert.ok(await verifyPasswordAsync('NewAdminStrong!2026', adminAfterWrongCp));
    assert.ok(!(await verifyPasswordAsync('ShouldNotChange!2026', adminAfterWrongCp)));

    // 5. Expired password_resets token and mismatched confirm_password are rejected
    const expTok = 'expired_tok_' + Date.now();
    const expHash = cryptoNode.createHash('sha256').update(expTok).digest('hex');
    (await db.run("INSERT INTO password_resets (user_id, token_hash, expires_at, used) VALUES (?, ?, datetime('now', '-5 minutes'), 0)", stuRow.id,
      expHash));
    const expPage = await fpClient.request(`/reset-password?token=${expTok}`);
    assert.equal(expPage.status, 200);
    assert.match(await expPage.text(), /expired|invalid/i);

    const mismatchTok = 'mismatch_tok_' + Date.now();
    const mismatchHash = cryptoNode.createHash('sha256').update(mismatchTok).digest('hex');
    (await db.run("INSERT INTO password_resets (user_id, token_hash, expires_at, used) VALUES (?, ?, datetime('now', '+15 minutes'), 0)", stuRow.id,
      mismatchHash));
    const mmCsrf = await fpClient.getCsrfToken(`/reset-password?token=${mismatchTok}`);
    const mmRes = await fpClient.request('/reset-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        csrfmiddlewaretoken: mmCsrf,
        token: mismatchTok,
        password: 'ValidNewPass!2026',
        confirm_password: 'DifferentPass!2026',
      }).toString(),
    });
    assert.equal(mmRes.status, 302);
    const stuAfterMm = (await db.get('SELECT password_hash FROM users WHERE id = ?', stuRow.id)).password_hash;
    assert.equal(verifyPassword('ValidNewPass!2026', stuAfterMm), false);
  });

  it('enforces checkLoginEligibility on API/OAuth, saves explanation to /ai-pilot, and ranks CBT attempts', async () => {
    const { checkLoginEligibility, hashPassword } = require('../src/auth');

    // 1. Pending teacher blocked on /api/auth/login, /oauth/token, and checkLoginEligibility
    const pendName = 'pend_api_t_' + Date.now();
    (await db.run(`INSERT INTO users (username, email, password_hash, full_name, role, requested_role, approval_status, is_active)
       VALUES (?, ?, ?, 'Pending Api Teacher', 'student', 'teacher', 'Pending', 1)`, pendName, `${pendName}@nxtias.in`, hashPassword('PendTeacher!2026')));

    const pendRow = (await db.get('SELECT id, role, requested_role, approval_status, is_active FROM users WHERE username = ?', pendName));
    assert.ok(checkLoginEligibility(pendRow).error);

    const apiPend = await new Client().request('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: pendName, password: 'PendTeacher!2026' }),
    });
    assert.equal(apiPend.status, 403);

    const oauthPend = await new Client().request('/oauth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'password',
        username: pendName,
        password: 'PendTeacher!2026',
      }).toString(),
    });
    assert.equal(oauthPend.status, 403);

    // 2. Admin blocked on /api/auth/login and /oauth/token when ADMIN_LOGIN_PATH is set
    cacheDel('rl:login_u:admin');
    const apiAdm = await new Client().request('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'admin', password: 'NewAdminStrong!2026' }),
    });
    assert.equal(apiAdm.status, 401);

    const oauthAdm = await new Client().request('/oauth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'password',
        username: 'admin',
        password: 'NewAdminStrong!2026',
      }).toString(),
    });
    assert.equal(oauthAdm.status, 401);

    // 3. Teacher add_question explanation appears on /ai-pilot
    const tClient = new Client();
    await tClient.login('faculty_ramanathan', FACULTY_TEST_PASSWORD);
    const tCsrf = await tClient.getCsrfToken('/teacher/test-builder');
    const explText = 'Unique AI Pilot Explanation 9942';
    const addQRes = await tClient.request('/teacher/test-builder', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        csrfmiddlewaretoken: tCsrf,
        action: 'add_question',
        test_id: '1',
        q_subject: 'Polity',
        question: 'Sample AI Pilot Question 9942?',
        option_a: 'Opt A',
        option_b: 'Opt B',
        option_c: 'Opt C',
        option_d: 'Opt D',
        correct_answer: 'A',
        explanation: explText,
        is_public: 'on',
      }).toString(),
    });
    assert.equal(addQRes.status, 302);
    const aiPilotPage = await tClient.request('/ai-pilot');
    assert.equal(aiPilotPage.status, 200);
    assert.ok((await aiPilotPage.text()).includes(explText));

    // 4. Multi-student CBT attempt ranking (Rank 1 / 2 and Rank 2 / 2)
    const rankTestId = (await db.run("INSERT INTO tests (title, subject, duration_minutes, is_published) VALUES ('Rank Test 2026', 'GS', 30, 1)")).lastInsertRowid;
    const stu1 = (await db.get("SELECT id FROM users WHERE username = 'aarav_ias'"));
    const stu2Name = 'rank_stu_' + Date.now();
    const stu2Id = (await db.run(
      "INSERT INTO users (username, email, password_hash, full_name, role, approval_status, email_verified, is_active) VALUES (?, ?, ?, 'Rank Student 2', 'student', 'Approved', 1, 1)",
      stu2Name, `${stu2Name}@nxtias.in`, hashPassword('RankStu!2026')
    )).lastInsertRowid;

    const att1Id = (await db.run(
      "INSERT INTO test_attempts (test_id, user_id, score, correct_count, wrong_count, unattempted_count, submitted_at) VALUES (?, ?, 92, 46, 0, 4, datetime('now'))",
      rankTestId, stu1.id
    )).lastInsertRowid;
    const att2Id = (await db.run(
      "INSERT INTO test_attempts (test_id, user_id, score, correct_count, wrong_count, unattempted_count, submitted_at) VALUES (?, ?, 70, 35, 0, 15, datetime('now'))",
      rankTestId, stu2Id
    )).lastInsertRowid;

    const stu1Client = new Client();
    await stu1Client.login('aarav_ias', 'NewStudentPass!2026');
    const r1Res = await stu1Client.request(`/student/tests/attempt/${att1Id}`);
    assert.equal(r1Res.status, 200);
    assert.ok((await r1Res.text()).includes('1 / 2'));

    const stu2Client = new Client();
    await stu2Client.login(stu2Name, 'RankStu!2026');
    const r2Res = await stu2Client.request(`/student/tests/attempt/${att2Id}`);
    assert.equal(r2Res.status, 200);
    assert.ok((await r2Res.text()).includes('2 / 2'));
  });

  it('locks /classes until batch payment and unlocks only first 2 items on /current-affairs, /ai-pilot, and /student/tests', async () => {
    const { hashPassword } = require('../src/auth');
    // Ensure >= 3 published Current Affairs articles, >= 3 public Prelims questions, and >= 3 published CBT tests
    for (let i = 1; i <= 3; i++) {
      (await db.run(`INSERT INTO current_affairs_articles (title, slug, category, summary, content, published_date, is_published)
         VALUES (?, ?, 'Polity', ?, ?, '2099-12-31', 1)`, `Lock CA Title ${i}`, `lock-ca-${i}-${Date.now()}`, `Summary CA ${i}`, `Secret Full Content CA ${i}`));
      (await db.run(`INSERT INTO prelims_questions (subject, topic, question, options_json, correct_answer, ai_analysis_json, is_public)
         VALUES ('Polity', 'LockTopic', ?, '[{"key":"A","text":"Opt A"},{"key":"B","text":"Opt B"}]', 'A', '{"explanation":"LockExpl"}', 1)`, `Lock MCQ Question ${i}?`));
      (await db.run(`INSERT INTO tests (title, subject, duration_minutes, is_published)
         VALUES (?, 'GS', 30, 1)`, `Lock CBT Test ${i}`));
    }

    // 1. Unpaid student (stu2 from above has no active enrollment)
    const unpaidName = 'unpaid_stu_' + Date.now();
    const unpaidId = (await db.run(
      "INSERT INTO users (username, email, password_hash, full_name, role, approval_status, email_verified, is_active) VALUES (?, ?, ?, 'Unpaid Student', 'student', 'Approved', 1, 1)",
      unpaidName, `${unpaidName}@nxtias.in`, hashPassword('UnpaidStu!2026')
    )).lastInsertRowid;

    const unpaidClient = new Client();
    await unpaidClient.login(unpaidName, 'UnpaidStu!2026');

    const clsUnpaid = await unpaidClient.getText('/classes');
    assert.equal(clsUnpaid.res.status, 200);
    assert.ok(clsUnpaid.text.includes('Classes Locked'));

    const caUnpaid = await unpaidClient.getText('/current-affairs');
    assert.equal(caUnpaid.res.status, 200);
    assert.ok(caUnpaid.text.includes('Lock CA Title 3'));
    assert.ok(caUnpaid.text.includes('Secret Full Content CA 3')); // top 2 newest unlocked
    assert.ok(caUnpaid.text.includes('🔒 Locked'));
    assert.ok(!caUnpaid.text.includes('Secret Full Content CA 1')); // 3rd item redacted & locked

    const aiUnpaid = await unpaidClient.getText('/ai-pilot');
    assert.equal(aiUnpaid.res.status, 200);
    assert.ok(aiUnpaid.text.includes('Prelims Practice Locked'));
    assert.ok(!aiUnpaid.text.includes('Lock MCQ Question 3?'));

    const testsOrdered = (await db.all('SELECT id FROM tests WHERE is_published = 1 ORDER BY id DESC'));
    assert.ok(testsOrdered.length >= 3);
    assert.equal((await unpaidClient.request(`/student/tests/${testsOrdered[0].id}/take`)).status, 200);
    assert.equal((await unpaidClient.request(`/student/tests/${testsOrdered[2].id}/take`)).status, 403);

    // 2. After paying/enrolling in a batch, everything unlocks
    const batchRow = (await db.get('SELECT id, course_id FROM batches LIMIT 1'));
    (await db.run("INSERT INTO enrollments (user_id, course_id, batch_id, status) VALUES (?, ?, ?, 'Active')", unpaidId,
      batchRow.course_id,
      batchRow.id));

    const clsPaid = await unpaidClient.getText('/classes');
    assert.equal(clsPaid.res.status, 200);
    assert.ok(!clsPaid.text.includes('Classes Locked'));

    const caPaid = await unpaidClient.getText('/current-affairs');
    assert.ok(!caPaid.text.includes('🔒 Locked'));
    assert.ok(caPaid.text.includes('Secret Full Content CA 1'));

    const aiPaid = await unpaidClient.getText('/ai-pilot');
    assert.ok(!aiPaid.text.includes('Prelims Practice Locked'));
    assert.ok(aiPaid.text.includes('Lock MCQ Question 3?'));
  });

  it('serves agent-ready sitemap.xml, robots.txt, llms.txt, MCP server card, Markdown negotiation, Link headers, JSON-LD, SEO meta, and WebMCP tools', async () => {
    const anon = new Client();

    const robots = await anon.getText('/robots.txt');
    assert.equal(robots.res.status, 200);
    assert.ok(robots.text.includes('Sitemap:'));
    assert.ok(robots.text.includes('Content-Signal: search=yes, ai-train=no'));
    assert.ok(robots.text.includes('Disallow: /manage/'));

    const sitemap = await anon.getText('/sitemap.xml');
    assert.equal(sitemap.res.status, 200);
    assert.match(sitemap.res.headers.get('content-type') || '', /xml/);
    assert.ok(sitemap.text.includes('<urlset'));
    assert.ok(sitemap.text.includes('<lastmod>'));
    assert.ok(sitemap.text.includes('/courses'));

    const llms = await anon.getText('/llms.txt');
    assert.equal(llms.res.status, 200);
    assert.ok(llms.text.includes('NXT IAS Academy'));
    assert.ok(llms.text.includes('/courses'));

    const mcpCardRes = await anon.request('/.well-known/mcp/server-card.json');
    assert.equal(mcpCardRes.status, 200);
    const mcpCard = await mcpCardRes.json();
    assert.equal(mcpCard.serverInfo.name, 'nxtias-webmcp');
    assert.ok(mcpCard.transport && mcpCard.transport.endpoint);
    assert.equal(mcpCard.capabilities.tools, true);

    const homeHtml = await anon.getText('/');
    assert.equal(homeHtml.res.status, 200);
    assert.ok((homeHtml.res.headers.get('link') || '').includes('/llms.txt'));
    assert.ok(homeHtml.text.includes('<meta name="description"'));
    assert.ok(homeHtml.text.includes('<link rel="canonical"'));
    assert.ok(homeHtml.text.includes('application/ld+json'));
    assert.ok(homeHtml.text.includes('EducationalOrganization'));
    assert.ok(homeHtml.text.includes('LocalBusiness'));
    assert.ok(homeHtml.text.includes('sameAs'));
    assert.ok(homeHtml.text.includes('FAQPage'));
    assert.ok(homeHtml.text.includes('mailto:'));
    assert.ok(homeHtml.text.includes('tel:'));
    assert.ok(homeHtml.text.includes('toolname="search_courses"'));
    assert.ok(homeHtml.text.includes('tooldescription='));

    const homeMdRes = await anon.request('/', { headers: { Accept: 'text/markdown' } });
    assert.equal(homeMdRes.status, 200);
    assert.match(homeMdRes.headers.get('content-type') || '', /text\/markdown/);
    assert.ok((await homeMdRes.text()).includes('# NXT IAS'));

    const uiJs = await anon.getText('/static/js/shared/ui.js');
    assert.equal(uiJs.res.status, 200);
    assert.ok(uiJs.text.includes('navigator.modelContext.registerTool'));
  });

  it('skips malformed pipe-table rows in bulk upload and scopes saved CA bookmarks in SQL', async () => {
    const { hashPassword } = require('../src/auth');
    const tClient = new Client();
    await tClient.login('faculty_ramanathan', FACULTY_TEST_PASSWORD);
    const tCsrf = await tClient.getCsrfToken('/teacher/test-builder');
    const mixed = [
      '| Question | Malformed Valid Q1? |',
      '| Option | Opt A |',
      '| Option | Opt B | correct |',
      '| Explanation | Good explanation |',
      'Broken row without pipes',
      '| Question | Incomplete Q without options? |',
      '| Option | Only one opt |',
    ].join('\n');
    const fd = new FormData();
    fd.append('csrfmiddlewaretoken', tCsrf);
    fd.append('action', 'bulk_upload');
    fd.append('new_test_title', 'Malformed Filter Test');
    fd.append('q_subject', 'Polity');
    fd.append('bulk_text', mixed);
    const upRes = await tClient.request('/teacher/test-builder', { method: 'POST', body: fd });
    assert.equal(upRes.status, 302);
    const createdT = (await db.get("SELECT id FROM tests WHERE title = 'Malformed Filter Test'"));
    assert.ok(createdT);
    assert.equal((await db.get('SELECT COUNT(*) AS c FROM test_questions WHERE test_id = ?', createdT.id)).c, 1);

    // Unpaid student cannot bookmark locked article (idx >= 2), while paid student sees older bookmarks beyond LIMIT 25
    const unpaid2Name = 'unpaid_bm_' + Date.now();
    const unpaid2Id = (await db.run(
      "INSERT INTO users (username, email, password_hash, full_name, role, approval_status, email_verified, is_active) VALUES (?, ?, ?, 'Unpaid BM', 'student', 'Approved', 1, 1)",
      unpaid2Name, `${unpaid2Name}@nxtias.in`, hashPassword('UnpaidBm!2026')
    )).lastInsertRowid;
    const unpaidBmClient = new Client();
    await unpaidBmClient.login(unpaid2Name, 'UnpaidBm!2026');

    const oldArtId = (await db.run(
      "INSERT INTO current_affairs_articles (title, slug, category, summary, content, published_date, is_published) VALUES ('Very Old Bookmarked CA', ?, 'Economy', 'Old sum', 'Old full', '2020-01-01', 1)",
      'old-bm-' + Date.now()
    )).lastInsertRowid;
    for (let i = 0; i < 26; i++) {
      (await db.run("INSERT INTO current_affairs_articles (title, slug, category, summary, content, published_date, is_published) VALUES (?, ?, 'Polity', 'S', 'C', '2099-12-31', 1)", `Filler CA ${i}`, `filler-ca-${i}-${Date.now()}`));
    }
    const bmCsrf = await unpaidBmClient.getCsrfToken('/current-affairs');
    const lockedBmRes = await unpaidBmClient.request(`/current-affairs/${oldArtId}/bookmark`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ csrfmiddlewaretoken: bmCsrf }).toString(),
    });
    assert.equal(lockedBmRes.status, 403);

    const batchRow = (await db.get('SELECT id, course_id FROM batches LIMIT 1'));
    (await db.run("INSERT INTO enrollments (user_id, course_id, batch_id, status) VALUES (?, ?, ?, 'Active')", unpaid2Id,
      batchRow.course_id,
      batchRow.id));
    (await db.run('INSERT OR IGNORE INTO article_bookmarks (user_id, article_id) VALUES (?, ?)', unpaid2Id, oldArtId));
    const bmPage = await unpaidBmClient.getText('/current-affairs?bookmarked=1');
    assert.equal(bmPage.res.status, 200);
    assert.ok(bmPage.text.includes('Very Old Bookmarked CA'));
  });

  it('limits login/register to 2/min with "Please login after some time.", validates email/fields, and requires email verification when SMTP is configured', async () => {
    const { createEmailVerifyToken } = require('../src/auth');

    // 1. Login rate limit: 2 attempts allowed per minute, 3rd returns 429 "Please login after some time."
    const rlClient = new Client();
    await rlClient.login('rl_user_' + Date.now(), 'WrongPass!123');
    await rlClient.login('rl_user_' + Date.now(), 'WrongPass!123');
    const rl3 = await rlClient.login('rl_user_' + Date.now(), 'WrongPass!123');
    assert.equal(rl3.status, 429);
    assert.ok((await rl3.text()).includes('Please login after some time.'));

    // 2. Register rate limit: 2 attempts allowed per minute, 3rd returns 429 "Please login after some time."
    const regClient = new Client();
    const rCsrf1 = await regClient.getCsrfToken('/login');
    const regBadEmail = await regClient.request('/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        csrfmiddlewaretoken: rCsrf1,
        action: 'register',
        full_name: 'Bad Email User',
        username: 'bad_em_' + Date.now(),
        email: 'not-a-valid-email',
        password: 'StrongPassword!2026',
        requested_role: 'student',
        dpdpa_consent: 'on',
      }).toString(),
    });
    assert.equal(regBadEmail.status, 302);
    assert.equal((await db.get("SELECT 1 FROM users WHERE email = 'not-a-valid-email'")), undefined);

    const rCsrf2 = await regClient.getCsrfToken('/login');
    await regClient.request('/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        csrfmiddlewaretoken: rCsrf2,
        action: 'register',
        full_name: 'Valid User Two',
        username: 'rl_reg2_' + Date.now(),
        email: `rl_reg2_${Date.now()}@nxtias.in`,
        password: 'StrongPassword!2026',
        requested_role: 'faculty',
        dpdpa_consent: 'on',
      }).toString(),
    });

    const rCsrf3 = await regClient.getCsrfToken('/login');
    const reg3 = await regClient.request('/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        csrfmiddlewaretoken: rCsrf3,
        action: 'register',
        full_name: 'Valid User Three',
        username: 'rl_reg3_' + Date.now(),
        email: `rl_reg3_${Date.now()}@nxtias.in`,
        password: 'StrongPassword!2026',
        requested_role: 'student',
        dpdpa_consent: 'on',
      }).toString(),
    });
    assert.equal(reg3.status, 429);
    assert.ok((await reg3.text()).includes('Please login after some time.'));

    // 3. When SMTP_HOST is set, newly registered student cannot log in until email is verified
    const prevSmtp = process.env.SMTP_HOST;
    process.env.SMTP_HOST = 'smtp.test.local';
    try {
      const evClient = new Client();
      const evName = 'ev_stu_' + Date.now();
      const evEmail = `${evName}@nxtias.in`;
      const evCsrf = await evClient.getCsrfToken('/login');
      const evReg = await evClient.request('/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          csrfmiddlewaretoken: evCsrf,
          action: 'register',
          full_name: 'Verify Gate Student',
          username: evName,
          email: evEmail,
          password: 'VerifyGate!2026',
          requested_role: 'student',
          dpdpa_consent: 'on',
        }).toString(),
      });
      assert.equal(evReg.status, 302);
      // Not auto-logged in before email verification
      assert.equal((await evClient.request('/student/dashboard')).status, 302);

      // Login blocked with 403 until email is verified
      const blockedLogin = await evClient.login(evName, 'VerifyGate!2026');
      assert.equal(blockedLogin.status, 403);
      assert.ok((await blockedLogin.text()).includes('verify your email'));

      // Verify email via signed token, then login succeeds
      const evRow = (await db.get('SELECT * FROM users WHERE username = ?', evName));
      assert.equal(evRow.email_verified, 0);
      const vRes = await evClient.request(`/verify-email?token=${encodeURIComponent(createEmailVerifyToken(evRow))}`);
      assert.equal(vRes.status, 302);

      cacheDel(`rl:login_u:${evName}`);
      const okLogin = await evClient.login(evName, 'VerifyGate!2026');
      assert.equal(okLogin.status, 302);
      assert.equal(okLogin.headers.get('location'), '/student/dashboard');

      // 4. Verify 6-digit Email OTP flow (/verify-otp)
      const otpClient = new Client();
      const otpName = 'otp_stu_' + Date.now();
      const otpEmail = `${otpName}@nxtias.in`;
      const oCsrf = await otpClient.getCsrfToken('/login');
      const oReg = await otpClient.request('/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          csrfmiddlewaretoken: oCsrf,
          action: 'register',
          full_name: 'OTP Student',
          username: otpName,
          email: otpEmail,
          password: 'OtpUserPass!2026',
          requested_role: 'student',
          dpdpa_consent: 'on',
        }).toString(),
      });
      assert.equal(oReg.status, 302);
      assert.ok((oReg.headers.get('location') || '').startsWith('/verify-otp?email='));

      const { hashEmailOtp } = require('../src/auth');
      const otpRow = (await db.get('SELECT id FROM users WHERE username = ?', otpName));
      await db.run(
        "INSERT INTO email_otps (user_id, email, otp_hash, expires_at, last_sent_at, attempts, consumed) VALUES (?, ?, ?, ?, ?, 0, 0)",
        otpRow.id,
        otpEmail,
        hashEmailOtp('654321', otpEmail),
        new Date(Date.now() + 5 * 60 * 1000).toISOString(),
        new Date().toISOString()
      );

      const vCsrf = await otpClient.getCsrfToken(`/verify-otp?email=${encodeURIComponent(otpEmail)}`);
      const badOtp = await otpClient.request('/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ csrfmiddlewaretoken: vCsrf, email: otpEmail, otp: '000000' }).toString(),
      });
      assert.equal(badOtp.status, 400);

      const goodOtp = await otpClient.request('/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ csrfmiddlewaretoken: vCsrf, email: otpEmail, otp: '654321' }).toString(),
      });
      assert.equal(goodOtp.status, 302);
      assert.equal((await db.get('SELECT email_verified FROM users WHERE id = ?', otpRow.id)).email_verified, 1);
    } finally {
      if (prevSmtp === undefined) delete process.env.SMTP_HOST;
      else process.env.SMTP_HOST = prevSmtp;
    }
  });

  it('enforces Argon2id hashing, migrates legacy hashes on login, rejects weak/compromised passwords, and sets Helmet security headers', async () => {
    const { verifyPasswordAsync } = require('../src/auth');
    const secClient = new Client();

    // 1. Rejects weak (no numbers/symbols) and known compromised passwords on /api/auth/register
    for (const badPass of ['onlyletterslong', 'Password@123', '12345678', 'Admin@123']) {
      const badRes = await new Client().request('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: 'badpw_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
          email: `badpw_${Date.now()}_${Math.random().toString(36).slice(2, 6)}@nxtias.in`,
          full_name: 'Weak Pw Tester',
          password: badPass,
          dpdpa_consent: true,
        }),
      });
      assert.equal(badRes.status, 400);
    }

    // 2. Legacy scrypt/bcrypt user logs in successfully and is migrated to Argon2id transparently
    const legName = 'legacy_u_' + Date.now();
    const legPass = 'LegacyStrong!2026';
    const legHash = hashPassword(legPass, 'scrypt');
    assert.ok(legHash.startsWith('$scrypt$v1$'));
    (await db.run("INSERT INTO users (username, email, password_hash, full_name, role, approval_status, email_verified, is_active) VALUES (?, ?, ?, 'Legacy User', 'student', 'Approved', 1, 1)", legName, `${legName}@nxtias.in`, legHash));

    const legClient = new Client();
    const legLogin = await legClient.login(legName, legPass);
    assert.equal(legLogin.status, 302);
    assert.equal(legLogin.headers.get('location'), '/student/dashboard');

    let migratedHash = legHash;
    for (let i = 0; i < 80; i++) {
      const h = (await db.get('SELECT password_hash FROM users WHERE username = ?', legName)).password_hash;
      if (h !== legHash) {
        migratedHash = h;
        break;
      }
      await new Promise((r) => setTimeout(r, 25));
    }
    assert.ok(migratedHash.startsWith('$argon2id$'));
    assert.ok(await verifyPasswordAsync(legPass, migratedHash));

    // 3. Duplicate email registration (even with different username & mixed case) is blocked on both /login and /api/auth/register
    const dupEmail = `${legName}@nxtias.in`;
    const dupApiRes = await new Client().request('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'dup_api_' + Date.now(),
        email: dupEmail.toUpperCase(),
        full_name: 'Dup Email Api',
        password: 'StrongUnique!2026',
        dpdpa_consent: true,
      }),
    });
    assert.equal(dupApiRes.status, 409);

    const dupWebClient = new Client();
    const dupCsrf = await dupWebClient.getCsrfToken('/login');
    const dupWebRes = await dupWebClient.request('/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        csrfmiddlewaretoken: dupCsrf,
        action: 'register',
        full_name: 'Dup Email Web',
        username: 'dup_web_' + Date.now(),
        email: dupEmail.toUpperCase(),
        password: 'StrongUnique!2026',
        requested_role: 'student',
        dpdpa_consent: 'on',
      }).toString(),
    });
    assert.equal(dupWebRes.status, 302);
    assert.equal((await db.get('SELECT COUNT(*) AS c FROM users WHERE lower(email) = lower(?)', dupEmail)).c, 1);

    // 4. Helmet security headers present on response
    const homeRes = await new Client().request('/');
    assert.equal(homeRes.status, 200);
    assert.equal(homeRes.headers.get('x-content-type-options'), 'nosniff');
    assert.ok((homeRes.headers.get('strict-transport-security') || '').includes('max-age=31536000'));
    assert.ok((homeRes.headers.get('content-security-policy') || '').includes("frame-ancestors 'none'"));
    assert.ok((homeRes.headers.get('content-security-policy') || '').includes("style-src 'self'"));
    assert.ok(!(homeRes.headers.get('content-security-policy') || '').includes("'unsafe-inline'"));
    const enrollCspRes = await new Client().request('/courses/gs-foundation-2026/enroll');
    assert.ok((enrollCspRes.headers.get('content-security-policy') || '').includes("style-src 'self' 'unsafe-inline' https://checkout.razorpay.com"));
    const enrollUpperRes = await new Client().request('/COURSES/gs-foundation-2026/ENROLL');
    assert.ok((enrollUpperRes.headers.get('content-security-policy') || '').includes("style-src 'self' 'unsafe-inline' https://checkout.razorpay.com"));

    // 5. Sentry instrumentation module loads cleanly and /manage/sentry-test is admin-only
    const Sentry = require('../src/instrument');
    assert.equal(typeof Sentry.setUser, 'function');
    assert.equal((await new Client().request('/manage/sentry-test')).status, 302);
    assert.equal((await legClient.request('/manage/sentry-test')).status, 403);

    // 6. Resend sendEmail helper and Welcome email template
    const { buildWelcomeEmailHtml, sendEmail } = require('../src/services');
    assert.equal(typeof sendEmail, 'function');
    const welcomeHtml = buildWelcomeEmailHtml({ name: 'Aarav', siteUrl: 'https://nxtias.in' });
    assert.ok(welcomeHtml.includes('NXT IAS Academy'));
    assert.ok(welcomeHtml.includes('Your first step:'));
    assert.ok(welcomeHtml.includes('href="https://nxtias.in"'));

    // 7. Scanner probes blocked with 404, bot honeypot rejected with 400, and Referrer/Permissions headers present
    assert.equal((await new Client().request('/.env')).status, 404);
    assert.equal((await new Client().request('/.git/config')).status, 404);
    assert.equal((await new Client().request('/wp-login.php')).status, 404);
    assert.equal(homeRes.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
    assert.ok((homeRes.headers.get('permissions-policy') || '').includes('camera=()'));

    const botClient = new Client();
    const botCsrf = await botClient.getCsrfToken('/login');
    const botRes = await botClient.request('/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        csrfmiddlewaretoken: botCsrf,
        action: 'register',
        website: 'http://spam-bot.example',
        full_name: 'Bot',
        username: 'bot_u_' + Date.now(),
        email: 'bot@nxtias.in',
        password: 'StrongPassword!2026',
        requested_role: 'student',
        dpdpa_consent: 'on',
      }).toString(),
    });
    assert.equal(botRes.status, 400);
  });

  it('translates SQLite queries to MySQL/MariaDB syntax and defines complete InnoDB schema', async () => {
    assert.equal(
      translateSqlForMySQL("INSERT OR IGNORE INTO article_bookmarks (user_id, article_id) VALUES (?, ?)"),
      "INSERT IGNORE INTO article_bookmarks (user_id, article_id) VALUES (?, ?)"
    );
    assert.equal(
      translateSqlForMySQL(
        "INSERT INTO http_sessions (sid, sess_json, expires_at) VALUES (?, ?, ?) ON CONFLICT(sid) DO UPDATE SET sess_json = excluded.sess_json, expires_at = excluded.expires_at"
      ),
      "INSERT INTO http_sessions (sid, sess_json, expires_at) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE sess_json = VALUES(sess_json), expires_at = VALUES(expires_at)"
    );
    assert.equal(
      translateSqlForMySQL("UPDATE batches SET seats_filled = MAX(0, seats_filled - 1) WHERE id = ?"),
      "UPDATE batches SET seats_filled = GREATEST(0, seats_filled - 1) WHERE id = ?"
    );
    assert.ok(translateSqlForMySQL("SELECT datetime('now')").includes("UTC_TIMESTAMP()"));
    assert.equal(MYSQL_TABLES.length, 31);
    for (const ddl of MYSQL_TABLES) {
      assert.ok(ddl.includes("ENGINE=InnoDB DEFAULT CHARSET=utf8mb4"));
    }
  });

  it('supports Admin TOTP 2FA (otplib), DOMPurify XSS sanitization, Zod validation, and strict CORS', async () => {
    const { generateSync } = require('otplib');
    const { sanitizeHtml, sanitizePlainText } = require('../src/validation');

    assert.equal(sanitizeHtml('<script>alert(1)</script><b>Safe</b>'), '<b>Safe</b>');
    assert.equal(sanitizePlainText('<img src=x onerror=alert(1)>Hello'), 'Hello');

    const adm = new Client();
    await adm.login('admin', 'NewAdminStrong!2026', ADMIN_LOGIN_TEST_PATH);
    const twoFaPage = await adm.getText('/manage/2fa');
    assert.equal(twoFaPage.res.status, 200);
    assert.ok(twoFaPage.text.includes('2FA Security'));
    const secMatch = twoFaPage.text.match(/<code[^>]*>([A-Z2-7]+)<\/code>/);
    assert.ok(secMatch && secMatch[1], 'Expected TOTP secret on /manage/2fa');
    const totpSecret = secMatch[1].trim();

    const csrf2fa = await adm.getCsrfToken('/manage/2fa');
    const validCode = generateSync({ secret: totpSecret });
    const enRes = await adm.request('/manage/2fa', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ csrfmiddlewaretoken: csrf2fa, action: 'enable', totp_code: validCode }).toString(),
    });
    assert.equal(enRes.status, 302);

    // New Admin login now requires 2FA step
    const adm2 = new Client();
    const lRes = await adm2.login('admin', 'NewAdminStrong!2026', ADMIN_LOGIN_TEST_PATH);
    assert.equal(lRes.status, 302);
    assert.equal(lRes.headers.get('location'), '/admin-2fa');

    const csrfStep = await adm2.getCsrfToken('/admin-2fa');
    const bad2fa = await adm2.request('/admin-2fa', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ csrfmiddlewaretoken: csrfStep, totp_code: '000000' }).toString(),
    });
    assert.equal(bad2fa.status, 401);

    const ok2fa = await adm2.request('/admin-2fa', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ csrfmiddlewaretoken: csrfStep, totp_code: generateSync({ secret: totpSecret }) }).toString(),
    });
    assert.equal(ok2fa.status, 302);
    assert.equal(ok2fa.headers.get('location'), '/manage/dashboard');

    // Disable 2FA cleanly
    const disCsrf = await adm2.getCsrfToken('/manage/2fa');
    const disRes = await adm2.request('/manage/2fa', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ csrfmiddlewaretoken: disCsrf, action: 'disable', totp_code: generateSync({ secret: totpSecret }) }).toString(),
    });
    assert.equal(disRes.status, 302);

    // Strict CORS blocks untrusted origins
    const corsRes = await new Client().request('/healthz', { headers: { Origin: 'https://evil-attacker.example' } });
    assert.equal(corsRes.headers.get('access-control-allow-origin'), null);

    // wrapAsyncRouter forwards rejected promises to Express error handler
    const { wrapAsyncRouter } = require('../src/security');
    const express = require('express');
    const testR = express.Router();
    testR.get('/boom', async () => { throw new Error('boom'); });
    wrapAsyncRouter(testR);
    let caughtErr = null;
    await testR.stack[0].route.stack[0].handle({}, {}, (err) => { caughtErr = err; });
    assert.equal(caughtErr?.message, 'boom');
  });

  it('enforces email validation, disposable domain blocking, 5-min OTP, 60s cooldown, attempt lockout, and anti-bypass across Student & Faculty', async () => {
    const { hashEmailOtp, verifyEmailOtp } = require('../src/auth');
    const { buildOtpEmailHtml, isDisposableEmail } = require('../src/services').buildOtpEmailHtml
      ? { buildOtpEmailHtml: require('../src/services').buildOtpEmailHtml, isDisposableEmail: require('../src/email_validation').isDisposableEmail }
      : { buildOtpEmailHtml: null, isDisposableEmail: require('../src/email_validation').isDisposableEmail };

    assert.equal(isDisposableEmail('fake@mailinator.com'), true);
    assert.equal(isDisposableEmail('sub.user@sub.yopmail.com'), true);
    assert.equal(isDisposableEmail('aspirant@gmail.com'), false);

    // Branded OTP email template check
    assert.ok(buildOtpEmailHtml);
    const otpHtml = buildOtpEmailHtml({ name: 'Aarav', otpCode: '482910', verifyUrl: 'https://nxtias.in/verify-email?token=abc' });
    assert.ok(otpHtml.includes('NXT IAS ACADEMY'));
    assert.ok(otpHtml.includes('482910'));
    assert.ok(otpHtml.includes('5 minutes'));

    // 1. Invalid email format rejected on API & Web
    const badFormatApi = await new Client().request('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'badfmt_' + Date.now(),
        email: 'not..an..email@bad',
        full_name: 'Bad Format',
        password: 'ValidStrong!2026',
        dpdpa_consent: true,
      }),
    });
    assert.equal(badFormatApi.status, 400);

    // 2. Temporary/disposable email blocked on both Student & Faculty API + Web
    for (const role of ['student', 'faculty']) {
      const dispApi = await new Client().request('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: `disp_${role}_` + Date.now(),
          email: `throwaway_${role}@tempmail.com`,
          full_name: 'Disposable Tester',
          password: 'ValidStrong!2026',
          requested_role: role,
          dpdpa_consent: true,
        }),
      });
      assert.equal(dispApi.status, 400);
      const dispJson = await dispApi.json();
      assert.ok((dispJson.error || '').toLowerCase().includes('disposable'));
    }

    // 3. Valid Gmail registration (Faculty) -> unverified, no tokens, 5-min OTP, 60s cooldown, attempt lockout
    const facClient = new Client();
    const facUser = 'fac_gmail_' + Date.now();
    const facEmailMixed = `  ${facUser.toUpperCase()}@Gmail.COM  `;
    const facEmailNorm = `${facUser}@gmail.com`;
    const facReg = await facClient.request('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: facUser,
        email: facEmailMixed,
        full_name: 'Dr. Gmail Faculty',
        password: 'FacultyGmail!2026',
        requested_role: 'faculty',
        dpdpa_consent: true,
      }),
    });
    assert.equal(facReg.status, 201);
    const facRegJson = await facReg.json();
    assert.equal(facRegJson.verification_required, true);
    assert.equal(facRegJson.email_verified, false);
    assert.equal(facRegJson.access_token, undefined);
    assert.equal(facRegJson.user.email, facEmailNorm);

    // Duplicate email rejected (case-insensitive)
    const dupGmail = await new Client().request('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: facUser + '_2',
        email: facEmailNorm.toUpperCase(),
        full_name: 'Duplicate Gmail',
        password: 'FacultyGmail!2026',
        dpdpa_consent: true,
      }),
    });
    assert.equal(dupGmail.status, 409);

    // Unverified user login blocked on both /login and /oauth/token
    const unvOauth = await new Client().request('/oauth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ grant_type: 'password', username: facEmailNorm, password: 'FacultyGmail!2026' }),
    });
    assert.equal(unvOauth.status, 403);

    // 60-second OTP resend cooldown enforced
    const resendTooSoon = await new Client().request('/api/auth/resend-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: facEmailNorm }),
    });
    assert.equal(resendTooSoon.status, 429);

    // Expired OTP rejected
    const facRow = await db.get('SELECT id FROM users WHERE username = ?', facUser);
    await db.run("UPDATE email_otps SET expires_at = ? WHERE user_id = ? AND consumed = 0", new Date(Date.now() - 1000).toISOString(), facRow.id);
    const expRes = await verifyEmailOtp(facEmailNorm, '123456');
    assert.equal(expRes.ok, false);
    assert.ok(expRes.error.toLowerCase().includes('expired'));

    // Incorrect OTP & 5-attempt lockout
    await db.run(
      "INSERT INTO email_otps (user_id, email, otp_hash, expires_at, last_sent_at, attempts, consumed) VALUES (?, ?, ?, ?, ?, 0, 0)",
      facRow.id,
      facEmailNorm,
      hashEmailOtp('778899', facEmailNorm),
      new Date(Date.now() + 5 * 60 * 1000).toISOString(),
      new Date(Date.now() - 65 * 1000).toISOString()
    );
    for (let i = 1; i <= 4; i += 1) {
      const bad = await verifyEmailOtp(facEmailNorm, '111111');
      assert.equal(bad.ok, false);
      assert.equal(bad.status, 400);
    }
    const fifth = await verifyEmailOtp(facEmailNorm, '111111');
    assert.equal(fifth.ok, false);
    assert.equal(fifth.status, 429);
    // Even the real OTP cannot be used once locked out after 5 wrong attempts
    const lockedOut = await verifyEmailOtp(facEmailNorm, '778899');
    assert.equal(lockedOut.ok, false);

    // Resend succeeds after 60s cooldown elapsed, then change-email + verify succeeds
    const resendOk = await new Client().request('/api/auth/resend-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: facEmailNorm }),
    });
    assert.equal(resendOk.status, 200);

    // Web change-email on /verify-otp/change-email works with password confirmation and rejects disposable domains
    const chClient = new Client();
    const chCsrf = await chClient.getCsrfToken(`/verify-otp?email=${encodeURIComponent(facEmailNorm)}`);
    const correctedEmail = `${facUser}_fixed@gmail.com`;
    const chRes = await chClient.request('/verify-otp/change-email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        csrfmiddlewaretoken: chCsrf,
        current_email: facEmailNorm,
        new_email: correctedEmail,
        password: 'FacultyGmail!2026',
      }).toString(),
    });
    assert.equal(chRes.status, 302);
    assert.equal((await db.get('SELECT email FROM users WHERE id = ?', facRow.id)).email, correctedEmail);

    // Web POST /resend-otp enforces 60s cooldown right after OTP send, and succeeds after cooldown elapses
    const webResendCool = await chClient.request('/resend-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ csrfmiddlewaretoken: chCsrf, email: correctedEmail }).toString(),
    });
    assert.equal(webResendCool.status, 302);
    const coolOtpPage = await chClient.getText(`/verify-otp?email=${encodeURIComponent(correctedEmail)}`);
    assert.ok(coolOtpPage.text.includes('Please wait'));

    await db.run("UPDATE email_otps SET last_sent_at = ? WHERE user_id = ?", new Date(Date.now() - 65 * 1000).toISOString(), facRow.id);
    const webResendOk = await chClient.request('/resend-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ csrfmiddlewaretoken: chCsrf, email: correctedEmail }).toString(),
    });
    assert.equal(webResendOk.status, 302);
    const okOtpPage = await chClient.getText(`/verify-otp?email=${encodeURIComponent(correctedEmail)}`);
    assert.ok(okOtpPage.text.includes('new 6-digit OTP'));

    // Razorpay webhook without order_id returns 200 ignored cleanly
    const cryptoNode = require('node:crypto');
    const whBody = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: 'pay_no_ord' } } } });
    const whSig = crypto.createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET).update(whBody).digest('hex');
    const whRes = await new Client().request('/api/razorpay/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': whSig },
      body: whBody,
    });
    assert.equal(whRes.status, 200);
    assert.equal((await whRes.json()).status, 'ignored');

    // Non-JSON / missing rawBody webhook request rejected with 400 even if signature matches re-serialized form body
    const formSig = cryptoNode.createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET).update(JSON.stringify({ event: 'payment.captured' })).digest('hex');
    const missingRawWh = await new Client().request('/api/razorpay/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'x-razorpay-signature': formSig },
      body: new URLSearchParams({ event: 'payment.captured' }).toString(),
    });
    assert.equal(missingRawWh.status, 400);

    // Admin creating free course (fee=0) and editing with blank fee keeps expected fee
    cacheDel('rl:login_u:admin');
    const admFee = new Client();
    const admFeeLogin = await admFee.login('admin', 'NewAdminStrong!2026', ADMIN_LOGIN_TEST_PATH);
    assert.equal(admFeeLogin.status, 302);
    const admFeeCsrf = await admFee.getCsrfToken('/manage/courses/create');
    const freeTitle = 'Free Scholarship Course ' + Date.now();
    const createCourseRes = await admFee.request('/manage/courses/create', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ csrfmiddlewaretoken: admFeeCsrf, title: freeTitle, fee: '0', stage: 'Prelims', mode: 'Online' }).toString(),
    });
    assert.equal(createCourseRes.status, 302);
    const freeCourse = await db.get('SELECT id, fee FROM courses WHERE title = ?', freeTitle);
    assert.ok(freeCourse);
    assert.equal(freeCourse.fee, 0);

    await admFee.request('/manage/courses/create', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ csrfmiddlewaretoken: admFeeCsrf, action: 'edit_course', course_id: String(freeCourse.id), title: freeTitle, fee: '5000' }).toString(),
    });
    await admFee.request('/manage/courses/create', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ csrfmiddlewaretoken: admFeeCsrf, action: 'edit_course', course_id: String(freeCourse.id), title: freeTitle, fee: '' }).toString(),
    });
    assert.equal((await db.get('SELECT fee FROM courses WHERE id = ?', freeCourse.id)).fee, 5000);
    // Exact comma-formatted fee saves accurately and invalid fee does not overwrite
    await admFee.request('/manage/courses/create', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ csrfmiddlewaretoken: admFeeCsrf, action: 'edit_course', course_id: String(freeCourse.id), title: freeTitle, fee: '30,000' }).toString(),
    });
    assert.equal((await db.get('SELECT fee FROM courses WHERE id = ?', freeCourse.id)).fee, 30000);
    await admFee.request('/manage/courses/create', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ csrfmiddlewaretoken: admFeeCsrf, action: 'edit_course', course_id: String(freeCourse.id), title: freeTitle, fee: '-50' }).toString(),
    });
    assert.equal((await db.get('SELECT fee FROM courses WHERE id = ?', freeCourse.id)).fee, 30000);

    // Concurrent rotateRefreshSession replay allows exactly one rotation and blocks the second
    const { issueAuthSession, rotateRefreshSession } = require('../src/auth');
    const replayUser = await db.get('SELECT id, username, email, role, is_staff, is_active FROM users WHERE id = ?', facRow.id);
    const issued = await issueAuthSession(null, null, replayUser, 'password');
    const [r1, r2] = await Promise.all([
      rotateRefreshSession(issued.refresh_token),
      rotateRefreshSession(issued.refresh_token),
    ]);
    assert.equal([r1.bundle, r2.bundle].filter(Boolean).length, 1);

    // YouTube embed rejects crafted query strings inside ?v=
    const { buildLiveEmbedUrl } = require('../src/services');
    assert.equal(buildLiveEmbedUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ').embedUrl, 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0&modestbranding=1');
    assert.equal(buildLiveEmbedUrl('https://www.youtube.com/watch?v=abc%3Fautoplay%3D1').embedUrl, null);
    assert.equal(buildLiveEmbedUrl('https://www.youtube.com/watch?v=../evil').embedUrl, null);

    // Logged-in student cannot swap email to a disposable address or self-verify without OTP via /student/profile
    const stuP = new Client();
    await stuP.login('aarav_ias', 'NewStudentPass!2026');
    const pCsrf = await stuP.getCsrfToken('/student/profile');
    await stuP.request('/student/profile', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ csrfmiddlewaretoken: pCsrf, email: 'burner@mailinator.com', full_name: 'Aarav' }).toString(),
    });
    assert.equal((await db.get("SELECT email FROM users WHERE username = 'aarav_ias'")).email, 'aarav@nxtias.in');

    // serveProtectedMedia rejects sibling directory prefix bypass
    const { serveProtectedMedia } = require('../src/security');
    let deniedStatus = 0;
    serveProtectedMedia({ status(c) { deniedStatus = c; return this; }, send() { return this; }, sendFile() { throw new Error('Should not send'); } }, '../media_secret/x.txt');
    assert.equal(deniedStatus, 404);

    // Unpaid user cannot bypass /current-affairs 2-article preview limit via ?q= search filter
    const caBypass = await new Client().getText('/current-affairs?q=Very+Old+Bookmarked+CA');
    assert.equal(caBypass.res.status, 200);
    assert.ok(caBypass.text.includes('Very Old Bookmarked CA'));
    assert.ok(!caBypass.text.includes('Old full'));
  });

  it('enforces per-IP login lockout without blocking other IPs and clears lockout on password reset', async () => {
    const cryptoNode = require('node:crypto');
    const { authenticateIdentifierAsync } = require('../src/auth');
    const targetUser = 'aarav_ias';
    const stuRow = await db.get('SELECT id, username, email FROM users WHERE username = ?', targetUser);
    // 5 failures from attacker IP locks that IP+user only (username & email share one bucket — VULN-09)
    for (let i = 0; i < 3; i++) {
      const r = await authenticateIdentifierAsync(targetUser, 'WrongPass!99', '203.0.113.10');
      assert.equal(r.user, null);
    }
    for (let i = 0; i < 2; i++) {
      const r = await authenticateIdentifierAsync(stuRow.email, 'WrongPass!99', '203.0.113.10');
      assert.equal(r.user, null);
    }
    const lockedRes = await authenticateIdentifierAsync(targetUser, 'NewStudentPass!2026', '203.0.113.10');
    assert.equal(lockedRes.user, null);
    assert.equal(lockedRes.locked, true);
    // Another IP can still sign in normally
    const okRes = await authenticateIdentifierAsync(targetUser, 'NewStudentPass!2026', '203.0.113.20');
    assert.ok(okRes.user);
    assert.equal(okRes.locked, false);

    // 10 failures across rotated IPs triggers global lock; /reset-password clears it for the user
    for (let i = 0; i < 10; i++) {
      await authenticateIdentifierAsync(targetUser, 'WrongPass!99', `203.0.113.${30 + i}`);
    }
    assert.equal((await authenticateIdentifierAsync(targetUser, 'NewStudentPass!2026', '203.0.113.99')).locked, true);
    const rawResetTok = 'reset_unlock_' + Date.now();
    const tokHash = cryptoNode.createHash('sha256').update(rawResetTok).digest('hex');
    await db.run(
      'INSERT INTO password_resets (user_id, token_hash, expires_at, used) VALUES (?, ?, ?, 0)',
      stuRow.id,
      tokHash,
      new Date(Date.now() + 15 * 60 * 1000).toISOString()
    );
    const rpClient = new Client();
    const rpCsrf = await rpClient.getCsrfToken(`/reset-password?token=${rawResetTok}`);
    const rpRes = await rpClient.request('/reset-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        csrfmiddlewaretoken: rpCsrf,
        token: rawResetTok,
        password: 'ResetUnlock!2026',
        confirm_password: 'ResetUnlock!2026',
      }).toString(),
    });
    assert.equal(rpRes.status, 302);
    const afterReset = await authenticateIdentifierAsync(targetUser, 'ResetUnlock!2026', '127.0.0.1');
    assert.ok(afterReset.user);
    assert.equal(afterReset.locked, false);
  });

  it('cleans up diskStorage temp files on rejected multipart CSRF uploads (VULN-01)', async () => {
    const fsNode = require('node:fs');
    const osNode = require('node:os');
    const listUp = () => fsNode.readdirSync(osNode.tmpdir()).filter((f) => f.startsWith('nxtias_up_'));
    const before = new Set(listUp());
    const stu = new Client();
    await stu.login('aarav_ias', 'ResetUnlock!2026');
    const fd = new FormData();
    fd.append('csrfmiddlewaretoken', 'bad_csrf_token');
    fd.append('answer_file', new Blob(['%PDF-1.4\n%test'], { type: 'application/pdf' }), 'leak_check.pdf');
    const res = await stu.request('/student/mains', { method: 'POST', body: fd });
    assert.equal(res.status, 403);
    const leaked = listUp().filter((f) => !before.has(f));
    assert.deepEqual(leaked, []);
  });

  it('supports free course enrollment UI label and blocks concurrent duplicate free enrollments (VULN-02)', async () => {
    const freeSlug = `free-schol-${Date.now()}`;
    const cRes = await db.run(
      "INSERT INTO courses (slug, title, stage, mode, medium, duration, fee, description, is_featured) VALUES (?, 'Free Scholarship Batch', 'Foundation', 'Online', 'English', '3 Months', 0, 'Free course', 0)",
      freeSlug
    );
    const bRes = await db.run(
      "INSERT INTO batches (course_id, name, start_date, timing, mode, seats_total, seats_filled) VALUES (?, 'Free B1', '2026-12-25', '09:00 AM', 'Online', 5, 0)",
      cRes.lastInsertRowid
    );
    const stu = new Client();
    await stu.login('aarav_ias', 'ResetUnlock!2026');
    const enrollPage = await stu.getText(`/courses/${freeSlug}/enroll`);
    assert.equal(enrollPage.res.status, 200);
    assert.ok(enrollPage.text.includes('Enroll for Free'));
    const csrf = (enrollPage.text.match(/name="csrfmiddlewaretoken" value="([^"]+)"/) || [])[1];
    const body = new URLSearchParams({
      csrfmiddlewaretoken: csrf,
      batch_id: String(bRes.lastInsertRowid),
      dpdpa_consent: 'on',
    }).toString();
    const [r1, r2] = await Promise.all([
      stu.request(`/courses/${freeSlug}/enroll/create-order`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body }),
      stu.request(`/courses/${freeSlug}/enroll/create-order`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body }),
    ]);
    assert.equal([r1.status, r2.status].filter((s) => s === 200).length, 1);
    const stuRow = await db.get("SELECT id FROM users WHERE username = 'aarav_ias'");
    const cnt = (await db.get('SELECT COUNT(*) AS c FROM enrollments WHERE user_id = ? AND course_id = ? AND batch_id = ?', stuRow.id, cRes.lastInsertRowid, bRes.lastInsertRowid)).c;
    assert.equal(cnt, 1);
  });

  it('rejects non-string JSON credentials with 401 instead of 500 (VULN-03)', async () => {
    const api = new Client();
    const r1 = await api.request('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: ['admin'], password: 'x' }),
    });
    assert.equal(r1.status, 401);
    const r2 = await api.request('/oauth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ grant_type: 'password', username: { $ne: '' }, password: ['x'] }),
    });
    assert.equal(r2.status, 401);
  });

  it('prevents concurrent double refunds on the same payment (VULN-04)', async () => {
    const stu = await db.get("SELECT id FROM users WHERE username = 'aarav_ias'");
    const b = await db.get('SELECT id, course_id, seats_filled FROM batches LIMIT 1');
    const enrRes = await db.run(
      "INSERT INTO enrollments (user_id, course_id, batch_id, status, dpdpa_consent) VALUES (?, ?, ?, 'Active', 1)",
      stu.id,
      b.course_id,
      b.id
    );
    const payRes = await db.run(
      "INSERT INTO payments (enrollment_id, razorpay_order_id, amount, status, invoice_number) VALUES (?, ?, 5000, 'Paid', ?)",
      enrRes.lastInsertRowid,
      `order_dblref_${Date.now()}`,
      `INV-DBL-${Date.now()}`
    );
    const adm = new Client();
    await adm.login('admin', 'NewAdminStrong!2026', ADMIN_LOGIN_TEST_PATH);
    const csrf = await adm.getCsrfToken('/manage/refunds/process');
    const body = new URLSearchParams({
      csrfmiddlewaretoken: csrf,
      payment_id: String(payRes.lastInsertRowid),
      reason: 'Double refund test',
    }).toString();
    await Promise.all([
      adm.request('/manage/refunds/process', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body }),
      adm.request('/manage/refunds/process', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body }),
    ]);
    assert.equal((await db.get('SELECT COUNT(*) AS c FROM refunds WHERE payment_id = ?', payRes.lastInsertRowid)).c, 1);
  });

  it('covers malformed JSON 400, /lang/toggle redirect guard, 100% coupon zero total, atomic OTP, 2FA lock, email-change revocation, and webhook mismatch', async () => {
    const cryptoNode = require('node:crypto');
    const { computeCheckoutTotals } = require('../src/services');
    const { createEmailOtp, verifyEmailOtp } = require('../src/auth');

    // 1. Malformed JSON returns 400 JSON instead of 500
    const badJsonRes = await new Client().request('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"username":',
    });
    assert.equal(badJsonRes.status, 400);

    // 2. /lang/toggle blocks protocol-relative //evil.com Referer
    const langRes = await new Client().request('/lang/toggle', {
      headers: { Referer: 'http://127.0.0.1//evil.com' },
    });
    assert.equal(langRes.status, 302);
    assert.equal(langRes.headers.get('location'), '/');
    const langCookie = langRes.headers.get('set-cookie') || '';
    assert.ok(/nxtias_lang=/.test(langCookie) && /HttpOnly/i.test(langCookie));

    // 3. 100% discount coupon yields 0 payable
    assert.deepEqual(computeCheckoutTotals(10000, 10000), { subtotal: 0, gstAmount: 0, finalAmount: 0 });

    // 4. Concurrent verifyEmailOtp enforces 5-attempt cap atomically
    const stuRow = await db.get("SELECT id, email FROM users WHERE username = 'aarav_ias'");
    const { otpCode } = await createEmailOtp(stuRow.id, stuRow.email);
    const wrongOtp = otpCode === '000000' ? '111111' : '000000';
    const burst = await Promise.all(Array.from({ length: 7 }, () => verifyEmailOtp(stuRow.email, wrongOtp)));
    assert.ok(burst.some((r) => r.status === 429));
    assert.equal((await db.get('SELECT attempts, consumed FROM email_otps WHERE user_id = ? ORDER BY id DESC LIMIT 1', stuRow.id)).consumed, 1);

    // 5. Razorpay webhook rejects amount mismatch (VULN-12)
    const payRow = await db.get("SELECT id, razorpay_order_id, amount FROM payments LIMIT 1");
    const whBody = JSON.stringify({
      event: 'payment.captured',
      payload: { payment: { entity: { id: 'pay_bad_amt', order_id: payRow.razorpay_order_id, amount: payRow.amount * 100 - 100, currency: 'INR' } } },
    });
    const whSig = crypto.createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET).update(whBody).digest('hex');
    const whRes = await new Client().request('/api/razorpay/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': whSig },
      body: whBody,
    });
    assert.equal(whRes.status, 400);

    // 6. /admin-2fa clears pending2faUserId after 5 wrong codes (VULN-06)
    const adm = await db.get("SELECT id FROM users WHERE username = 'admin'");
    await db.run("UPDATE users SET totp_enabled = 1, totp_secret = 'JBSWY3DPEHPK3PXP' WHERE id = ?", adm.id);
    const a2Client = new Client();
    await a2Client.login('admin', 'NewAdminStrong!2026', ADMIN_LOGIN_TEST_PATH);
    let lastStatus = 0;
    let lastLoc = '';
    for (let i = 0; i < 5; i++) {
      const c2 = await a2Client.getCsrfToken('/admin-2fa');
      const r2 = await a2Client.request('/admin-2fa', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ csrfmiddlewaretoken: c2, totp_code: '000000' }).toString(),
      });
      lastStatus = r2.status;
      lastLoc = r2.headers.get('location') || '';
    }
    assert.equal(lastStatus, 302);
    assert.equal(lastLoc, '/login');
    const afterLock = await a2Client.request('/admin-2fa');
    assert.equal(afterLock.status, 302);
    assert.equal(afterLock.headers.get('location'), '/login');
    await db.run("UPDATE users SET totp_enabled = 0, totp_secret = '' WHERE id = ?", adm.id);

    // 7. Student email change revokes active sessions (VULN-10)
    const stuClient = new Client();
    await stuClient.login('aarav_ias', 'ResetUnlock!2026');
    const pCsrf = await stuClient.getCsrfToken('/student/profile');
    const swapRes = await stuClient.request('/student/profile', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ csrfmiddlewaretoken: pCsrf, email: 'aarav.swapped@nxtias.in', full_name: 'Aarav Sharma' }).toString(),
    });
    assert.equal(swapRes.status, 302);
    const postSwapDash = await stuClient.request('/student/dashboard');
    assert.equal(postSwapDash.status, 302);
    // Restore seeded email/verification state
    await db.run("UPDATE users SET email = 'aarav@nxtias.in', email_verified = 1 WHERE id = ?", stuRow.id);

    // 8. 100%-off coupon increments times_used and enforces single-use limit across courses
    const coupCode = `FREE100_${Date.now()}`.toUpperCase();
    await db.run(
      "INSERT INTO coupons (code, discount_percent, max_discount, usage_limit, per_user_limit, times_used, is_active) VALUES (?, 100, 50000, 1, 1, 0, 1)",
      coupCode
    );
    const paidSlug1 = `coup-a-${Date.now()}`;
    const paidSlug2 = `coup-b-${Date.now()}`;
    const c1 = await db.run("INSERT INTO courses (slug, title, stage, mode, medium, duration, fee, description, is_featured) VALUES (?, 'Paid A', 'Foundation', 'Online', 'English', '3 Months', 5000, 'Paid A', 0)", paidSlug1);
    const c2 = await db.run("INSERT INTO courses (slug, title, stage, mode, medium, duration, fee, description, is_featured) VALUES (?, 'Paid B', 'Foundation', 'Online', 'English', '3 Months', 5000, 'Paid B', 0)", paidSlug2);
    const b1 = await db.run("INSERT INTO batches (course_id, name, start_date, timing, mode, seats_total, seats_filled) VALUES (?, 'B1', '2026-12-25', '09:00 AM', 'Online', 5, 0)", c1.lastInsertRowid);
    const b2 = await db.run("INSERT INTO batches (course_id, name, start_date, timing, mode, seats_total, seats_filled) VALUES (?, 'B2', '2026-12-25', '09:00 AM', 'Online', 5, 0)", c2.lastInsertRowid);
    const stuCoup = new Client();
    await stuCoup.login('aarav_ias', 'ResetUnlock!2026');
    const cCsrf1 = await stuCoup.getCsrfToken(`/courses/${paidSlug1}/enroll`);
    const u1 = await stuCoup.request(`/courses/${paidSlug1}/enroll/create-order`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ csrfmiddlewaretoken: cCsrf1, batch_id: String(b1.lastInsertRowid), coupon_code: coupCode, dpdpa_consent: 'on' }).toString(),
    });
    assert.equal(u1.status, 200);
    assert.equal((await db.get('SELECT times_used FROM coupons WHERE code = ?', coupCode)).times_used, 1);
    const cCsrf2 = await stuCoup.getCsrfToken(`/courses/${paidSlug2}/enroll`);
    const u2 = await stuCoup.request(`/courses/${paidSlug2}/enroll/create-order`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ csrfmiddlewaretoken: cCsrf2, batch_id: String(b2.lastInsertRowid), coupon_code: coupCode, dpdpa_consent: 'on' }).toString(),
    });
    // Coupon exhausted -> falls back to payable Rs. 5900 instead of free enrollment
    const u2Json = await u2.json();
    assert.equal(u2Json.free_enrollment, undefined);
  });

  it('enforces real-time & server-side email validation, provider normalization, duplicate & OTP checks without bypass', async () => {
    const ts = Date.now();

    // 1. Empty email, invalid format, and missing TLD blocked on POST /login registration
    const invalidEmails = ['', 'invalidemail', 'user@gmail', 'bad..dot@gmail.com', 'user@.com'];
    for (let i = 0; i < invalidEmails.length; i += 1) {
      cacheDel('rl:reg:127.0.0.1');
      const c = new Client();
      const csrf = await c.getCsrfToken('/login');
      const r = await c.request('/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          csrfmiddlewaretoken: csrf,
          action: 'register',
          full_name: 'Validation Check User',
          username: `valcheck_${ts}_${i}`,
          email: invalidEmails[i],
          requested_role: 'student',
          password: REGISTRATION_TEST_PASSWORD,
          dpdpa_consent: 'on',
        }).toString(),
      });
      assert.equal(r.status, 302);
      const page = await c.getText('/login');
      assert.ok(page.text.includes('Please enter a valid email address.'), `Expected validation error for "${invalidEmails[i]}"`);
    }

    // 2. Temporary/disposable email blocked for both Student and Faculty
    for (const [roleIdx, role] of ['student', 'faculty'].entries()) {
      cacheDel('rl:reg:127.0.0.1');
      const c = new Client();
      const csrf = await c.getCsrfToken('/login');
      const r = await c.request('/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          csrfmiddlewaretoken: csrf,
          action: 'register',
          full_name: 'Disposable Check',
          username: `disp_${role}_${ts}_${roleIdx}`,
          email: `throwaway_${role}_${ts}@yopmail.com`,
          requested_role: role,
          password: REGISTRATION_TEST_PASSWORD,
          dpdpa_consent: 'on',
        }).toString(),
      });
      assert.equal(r.status, 302);
      const page = await c.getText('/login');
      assert.ok(page.text.includes('Temporary or disposable email addresses are not allowed'));
    }

    // 3. Valid Gmail, Outlook, and Yahoo emails accepted (normalized lowercase) across Student & Faculty
    const providerCases = [
      { raw: `  Student.Gmail.${ts}@GMAIL.COM `, norm: `student.gmail.${ts}@gmail.com`, role: 'student' },
      { raw: `  Student.Out.${ts}@OUTLOOK.COM `, norm: `student.out.${ts}@outlook.com`, role: 'student' },
      { raw: `  Faculty.Yahoo.${ts}@YAHOO.COM `, norm: `faculty.yahoo.${ts}@yahoo.com`, role: 'faculty' },
    ];
    for (let i = 0; i < providerCases.length; i += 1) {
      cacheDel('rl:reg:127.0.0.1');
      const p = providerCases[i];
      const c = new Client();
      const csrf = await c.getCsrfToken('/login');
      const uname = `prov_${p.role}_${ts}_${i}`;
      const r = await c.request('/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          csrfmiddlewaretoken: csrf,
          action: 'register',
          full_name: `Provider User ${i}`,
          username: uname,
          email: p.raw,
          requested_role: p.role,
          password: REGISTRATION_TEST_PASSWORD,
          dpdpa_consent: 'on',
        }).toString(),
      });
      assert.equal(r.status, 302);
      assert.ok((r.headers.get('location') || '').startsWith('/verify-otp'));
      const row = await db.get('SELECT id, email, email_verified, is_active FROM users WHERE username = ?', uname);
      assert.ok(row);
      assert.equal(row.email, p.norm);
      assert.equal(row.email_verified, 0);
      // Confirm unverified registered user cannot log in directly before OTP verification
      const unverifiedLoginClient = new Client();
      const ulRes = await unverifiedLoginClient.request('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: p.norm, password: REGISTRATION_TEST_PASSWORD }),
      });
      assert.equal(ulRes.status, 403);
    }

    // 4. Duplicate email registration rejected
    cacheDel('rl:reg:127.0.0.1');
    const dupClient = new Client();
    const dupCsrf = await dupClient.getCsrfToken('/login');
    const dupRes = await dupClient.request('/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        csrfmiddlewaretoken: dupCsrf,
        action: 'register',
        full_name: 'Duplicate Email User',
        username: `dup_email_u_${ts}`,
        email: providerCases[0].norm,
        requested_role: 'student',
        password: REGISTRATION_TEST_PASSWORD,
        dpdpa_consent: 'on',
      }).toString(),
    });
    assert.equal(dupRes.status, 302);
    const dupRow = await db.get('SELECT id FROM users WHERE username = ?', `dup_email_u_${ts}`);
    assert.equal(dupRow, undefined);

    // 5. Incorrect OTP and Expired OTP rejected cleanly
    const targetUser = await db.get('SELECT id, email FROM users WHERE email = ?', providerCases[0].norm);
    const otpClient = new Client();
    const otpCsrf = await otpClient.getCsrfToken(`/verify-otp?email=${encodeURIComponent(targetUser.email)}`);
    const wrongOtpRes = await otpClient.request('/verify-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        csrfmiddlewaretoken: otpCsrf,
        email: targetUser.email,
        otp: '000000',
      }).toString(),
    });
    assert.equal(wrongOtpRes.status, 400);
    assert.equal((await db.get('SELECT email_verified FROM users WHERE id = ?', targetUser.id)).email_verified, 0);

    await db.run('UPDATE email_otps SET expires_at = ? WHERE user_id = ?', new Date(Date.now() - 10000).toISOString(), targetUser.id);
    const expOtpRes = await otpClient.request('/verify-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        csrfmiddlewaretoken: otpCsrf,
        email: targetUser.email,
        otp: '123456',
      }).toString(),
    });
    assert.equal(expOtpRes.status, 400);
    const expHtml = await expOtpRes.text();
    assert.ok(expHtml.toLowerCase().includes('expired'));

    // 6. Direct API & web login requests cannot bypass email format validation
    cacheDel('rl:login_ip:127.0.0.1');
    const webLoginClient = new Client();
    const lCsrf = await webLoginClient.getCsrfToken('/login');
    const badWebLogin = await webLoginClient.request('/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ csrfmiddlewaretoken: lCsrf, username: 'bad@gmail', password: 'AnyPassword!2026' }).toString(),
    });
    assert.equal(badWebLogin.status, 400);
    assert.ok((await badWebLogin.text()).includes('Please enter a valid email address.'));

    const apiLoginRes = await new Client().request('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'bad@gmail', password: 'AnyPassword!2026' }),
    });
    assert.equal(apiLoginRes.status, 400);
    assert.equal((await apiLoginRes.json()).error, 'Please enter a valid email address.');

    const oauthRes = await new Client().request('/oauth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ grant_type: 'password', email: 'bad@gmail', password: 'AnyPassword!2026' }),
    });
    assert.equal(oauthRes.status, 400);
    assert.equal((await oauthRes.json()).error_description, 'Please enter a valid email address.');
  });

  it('enforces DB transaction rollback, Paid immutability, admin self-reject guard, faculty ID Mains/CBT isolation, video Infinity guard, CBT rank dedup & Hindi CA slugs', async () => {
    const ts = Date.now();

    // 1. db.transaction rolls back partial writes when an error is thrown
    const txSlug = `tx-rollback-${ts}`;
    await assert.rejects(async () => {
      await db.transaction(async () => {
        await db.run(
          "INSERT INTO courses (slug, title, stage, mode, medium, duration, fee, description, is_featured) VALUES (?, 'Tx Course', 'Prelims', 'Online', 'English', '3M', 1000, 'Desc', 0)",
          txSlug
        );
        throw new Error('Simulated mid-transaction failure');
      });
    }, /Simulated mid-transaction failure/);
    assert.equal(await db.get('SELECT id FROM courses WHERE slug = ?', txSlug), undefined);

    // 2. Paid payment cannot be downgraded to Failed by an invalid verify signature
    const stuRow = await db.get("SELECT id FROM users WHERE username = 'aarav_ias'");
    const anyCourse = await db.get('SELECT id, slug FROM courses LIMIT 1');
    const anyBatch = await db.get('SELECT id FROM batches WHERE course_id = ? LIMIT 1', anyCourse.id);
    const enrPaid = await db.run(
      "INSERT INTO enrollments (user_id, course_id, batch_id, status, dpdpa_consent) VALUES (?, ?, ?, 'Active', 1)",
      stuRow.id,
      anyCourse.id,
      anyBatch.id
    );
    const paidOrdId = `order_immutable_${ts}`;
    const payPaid = await db.run(
      "INSERT INTO payments (enrollment_id, razorpay_order_id, razorpay_payment_id, amount, status, invoice_number) VALUES (?, ?, 'pay_ok_1', 11800, 'Paid', ?)",
      enrPaid.lastInsertRowid,
      paidOrdId,
      `NXTIAS-IMM${ts}`
    );
    const stuClient = new Client();
    await stuClient.login('aarav_ias', 'ResetUnlock!2026');
    const vCsrf = await stuClient.getCsrfToken(`/courses/${anyCourse.slug}`);
    const badVerify = await stuClient.request(`/courses/${anyCourse.slug}/enroll/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        csrfmiddlewaretoken: vCsrf,
        razorpay_order_id: paidOrdId,
        razorpay_payment_id: 'pay_fake',
        razorpay_signature: 'invalid_sig',
      }).toString(),
    });
    assert.equal(badVerify.status, 400);
    assert.equal((await db.get('SELECT status FROM payments WHERE id = ?', payPaid.lastInsertRowid)).status, 'Paid');

    // 3. Admin cannot reject/demote their own admin account via action=reject_request
    cacheDel('rl:login_u:admin');
    const admRow = await db.get("SELECT id FROM users WHERE username = 'admin'");
    const admClient = new Client();
    const admLogin = await admClient.login('admin', 'NewAdminStrong!2026', ADMIN_LOGIN_TEST_PATH);
    assert.equal(admLogin.status, 302);
    const rCsrf = await admClient.getCsrfToken('/manage/roles/update');
    const selfRej = await admClient.request('/manage/roles/update', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        csrfmiddlewaretoken: rCsrf,
        user_id: String(admRow.id),
        action: 'reject_request',
      }).toString(),
    });
    assert.equal(selfRej.status, 302);
    const admAfter = await db.get('SELECT role, is_staff, approval_status FROM users WHERE id = ?', admRow.id);
    assert.equal(admAfter.role, 'admin');
    assert.equal(admAfter.is_staff, 1);

    // 4. Faculty ID isolation: another teacher with the EXACT same display name cannot access Mains submission or foreign course CBT test
    const fac1 = await db.get('SELECT id, name FROM faculty WHERE user_id IS NOT NULL LIMIT 1');
    const otherFacUser = `fac_clone_${ts}`;
    const otherFacPass = 'CloneFaculty!2026';
    const otherFacUid = (
      await db.run(
        "INSERT INTO users (username, email, password_hash, full_name, role, approval_status, email_verified, is_active) VALUES (?, ?, ?, ?, 'faculty', 'Approved', 1, 1)",
        otherFacUser,
        `${otherFacUser}@nxtias.in`,
        hashPassword(otherFacPass),
        fac1.name
      )
    ).lastInsertRowid;
    await db.run('INSERT INTO faculty (user_id, name, designation, subjects) VALUES (?, ?, ?, ?)', otherFacUid, fac1.name, 'Visiting', 'GS');

    const isolatedSubId = (
      await db.run(
        "INSERT INTO essay_submissions (user_id, topic, paper_type, student_name, word_count, transcription, mentor_faculty_id, mentor_name, status) VALUES (?, 'ID Isolation Topic', 'GS-2', 'Aarav', 10, 'Test answer', ?, ?, 'Awaiting mentor review')",
        stuRow.id,
        fac1.id,
        fac1.name
      )
    ).lastInsertRowid;

    const cloneTeacher = new Client();
    await cloneTeacher.login(otherFacUser, otherFacPass);
    const ctCsrf = await cloneTeacher.getCsrfToken('/teacher/mains-review');
    const fdIso = new FormData();
    fdIso.append('csrfmiddlewaretoken', ctCsrf);
    fdIso.append('submission_id', String(isolatedSubId));
    fdIso.append('mentor_notes', 'Unauthorized review attempt');
    const isoRevRes = await cloneTeacher.request('/teacher/mains-review', { method: 'POST', body: fdIso });
    assert.equal(isoRevRes.status, 403);

    const scopedTestId = (
      await db.run("INSERT INTO tests (course_id, title, subject, duration_minutes, is_published) VALUES (?, 'Scoped Course Test', 'GS', 30, 1)", anyCourse.id)
    ).lastInsertRowid;
    const tbCsrf = await cloneTeacher.getCsrfToken('/teacher/test-builder');
    const fdTb = new FormData();
    fdTb.append('csrfmiddlewaretoken', tbCsrf);
    fdTb.append('action', 'add_question');
    fdTb.append('test_id', String(scopedTestId));
    fdTb.append('question', 'Unauthorized question?');
    fdTb.append('option_a', 'Yes');
    fdTb.append('option_b', 'No');
    const tbIsoRes = await cloneTeacher.request('/teacher/test-builder', { method: 'POST', body: fdTb });
    assert.equal(tbIsoRes.status, 403);

    // 5. Video progress rejects "Infinity", "", and negative numbers, and does not regress progress
    const recRow = await db.get('SELECT r.id, s.batch_id FROM recordings r JOIN class_sessions s ON s.id = r.session_id LIMIT 1');
    await db.run("INSERT OR IGNORE INTO enrollments (user_id, course_id, batch_id, status, dpdpa_consent) VALUES (?, ?, ?, 'Active', 1)", stuRow.id, anyCourse.id, recRow.batch_id);
    const pCsrf = await stuClient.getCsrfToken('/student/dashboard');
    for (const badWs of ['Infinity', '', -5]) {
      const badProg = await stuClient.request(`/student/recordings/${recRow.id}/progress`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-csrftoken': pCsrf },
        body: JSON.stringify({ watched_seconds: badWs }),
      });
      assert.equal(badProg.status, 400);
    }

    // 6. Live class join does not overwrite teacher-marked 'Absent', and CBT rank deduplicates retakes per user
    const liveSessId = (
      await db.run(
        "INSERT INTO class_sessions (batch_id, faculty_id, title, subject, session_date, start_time, end_time, mode, is_live_now, live_url) VALUES (?, ?, 'Live Guard Session', 'Polity', '2026-12-20', '09:00:00', '10:00:00', 'Live', 1, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ')",
        recRow.batch_id,
        fac1.id
      )
    ).lastInsertRowid;
    await db.run("INSERT INTO attendance (user_id, session_id, status) VALUES (?, ?, 'Absent')", stuRow.id, liveSessId);
    const joinRes = await stuClient.request(`/student/classes/${liveSessId}/join`);
    assert.equal(joinRes.status, 200);
    assert.equal((await db.get('SELECT status FROM attendance WHERE user_id = ? AND session_id = ?', stuRow.id, liveSessId)).status, 'Absent');

    const dedupTestId = (await db.run("INSERT INTO tests (title, subject, duration_minutes, is_published) VALUES ('Dedup Rank Test', 'GS', 30, 1)")).lastInsertRowid;
    await db.run("INSERT INTO test_attempts (test_id, user_id, score, correct_count, wrong_count, unattempted_count, submitted_at) VALUES (?, ?, 40, 20, 0, 0, datetime('now'))", dedupTestId, stuRow.id);
    const retakeId = (
      await db.run("INSERT INTO test_attempts (test_id, user_id, score, correct_count, wrong_count, unattempted_count, submitted_at) VALUES (?, ?, 80, 40, 0, 0, datetime('now'))", dedupTestId, stuRow.id)
    ).lastInsertRowid;
    const rankPage = await stuClient.getText(`/student/tests/attempt/${retakeId}`);
    assert.equal(rankPage.res.status, 200);
    assert.ok(rankPage.text.includes('1 / 1'));

    // 7. Rapid Hindi-titled Current Affairs articles do not collide on slug UNIQUE
    const caCsrf = await admClient.getCsrfToken('/manage/articles/publish');
    for (let k = 0; k < 2; k += 1) {
      const caRes = await admClient.request('/manage/articles/publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          csrfmiddlewaretoken: caCsrf,
          title: 'संविधान संशोधन और संघवाद २०२६',
          category: 'Polity',
          summary: `Hindi summary ${k}`,
        }).toString(),
      });
      assert.equal(caRes.status, 302);
    }
    const hindiCount = (await db.get("SELECT COUNT(*) AS c FROM current_affairs_articles WHERE title = 'संविधान संशोधन और संघवाद २०२६'")).c;
    assert.equal(hindiCount, 2);

    // 8. Concurrent outside db.run (from an unrelated request context) is not rolled back when an overlapping SQLite db.transaction throws
    const { AsyncLocalStorage } = require('node:async_hooks');
    const runOutsideTxContext = AsyncLocalStorage.snapshot();
    const outsideSlug = `outside-safe-${ts}`;
    const rolledSlug = `inside-rolled-${ts}`;
    let outsideWritePromise;
    await assert.rejects(async () => {
      await db.transaction(async () => {
        await db.run(
          "INSERT INTO courses (slug, title, stage, mode, medium, duration, fee, description, is_featured) VALUES (?, 'Inside Rolled', 'Prelims', 'Online', 'English', '3M', 1000, 'D', 0)",
          rolledSlug
        );
        outsideWritePromise = runOutsideTxContext(() =>
          db.run(
            "INSERT INTO courses (slug, title, stage, mode, medium, duration, fee, description, is_featured) VALUES (?, 'Outside Safe', 'Prelims', 'Online', 'English', '3M', 1000, 'D', 0)",
            outsideSlug
          )
        );
        await new Promise((r) => setTimeout(r, 15));
        throw new Error('Force rollback while outside db.run is queued');
      });
    }, /Force rollback/);
    await outsideWritePromise;
    assert.equal(await db.get('SELECT id FROM courses WHERE slug = ?', rolledSlug), undefined);
    assert.ok(await db.get('SELECT id FROM courses WHERE slug = ?', outsideSlug));

    // 9. resolveMysqlBackupConfig parses DATABASE_URL and legitimate domains pass email validation
    const { resolveMysqlBackupConfig } = require('../scripts/backup_db');
    const parsedCfg = resolveMysqlBackupConfig({ DATABASE_URL: 'mysql://nxt_user:s3cr%40t!@db.example.internal:3307/nxtias_prod' });
    assert.deepEqual(parsedCfg, {
      host: 'db.example.internal',
      port: '3307',
      user: 'nxt_user',
      password: 's3cr@t!',
      database: 'nxtias_prod',
    });
    const { validateRegistrationEmail } = require('../src/email_validation');
    for (const realAddr of ['scholar@nus.edu.sg', 'reader@poczta.onet.pl', 'aspirant@qq.com']) {
      assert.equal(validateRegistrationEmail(realAddr).ok, true, `Expected ${realAddr} to be allowed`);
    }

    // 10. Exhausted promo coupons are excluded from getActivePromoCoupon, duplicate paid tabs don't double-increment batch seats, and Pending enrollments don't inflate admin stats
    const { getActivePromoCoupon, finalizePaidEnrollment } = require('../src/services');
    const exhCode = `EXH99_${ts}`;
    await db.run(
      "INSERT INTO coupons (code, discount_percent, max_discount, usage_limit, times_used, is_active) VALUES (?, 99, 99999, 5, 5, 1)",
      exhCode
    );
    cacheDel('active_promo_coupon');
    const activePromo = await getActivePromoCoupon();
    assert.notEqual(activePromo?.code, exhCode);

    const seatBatchId = (
      await db.run("INSERT INTO batches (course_id, name, start_date, timing, mode, seats_total, seats_filled) VALUES (?, 'Seat Guard Batch', '2026-12-28', '08:00 AM', 'Online', 50, 0)", anyCourse.id)
    ).lastInsertRowid;
    const dupEnr1 = (await db.run("INSERT INTO enrollments (user_id, course_id, batch_id, status, dpdpa_consent) VALUES (?, ?, ?, 'Pending', 1)", stuRow.id, anyCourse.id, seatBatchId)).lastInsertRowid;
    const dupEnr2 = (await db.run("INSERT INTO enrollments (user_id, course_id, batch_id, status, dpdpa_consent) VALUES (?, ?, ?, 'Pending', 1)", stuRow.id, anyCourse.id, seatBatchId)).lastInsertRowid;
    const dupPay1 = (await db.run("INSERT INTO payments (enrollment_id, razorpay_order_id, amount, status, invoice_number) VALUES (?, ?, 5000, 'Created', ?)", dupEnr1, `ord_d1_${ts}`, `INV-D1-${ts}`)).lastInsertRowid;
    const dupPay2 = (await db.run("INSERT INTO payments (enrollment_id, razorpay_order_id, amount, status, invoice_number) VALUES (?, ?, 5000, 'Created', ?)", dupEnr2, `ord_d2_${ts}`, `INV-D2-${ts}`)).lastInsertRowid;

    const beforeActiveCnt = (await db.get("SELECT COUNT(*) AS c FROM enrollments WHERE status IN ('Active', 'Waitlist')")).c;
    await db.run("INSERT INTO enrollments (user_id, course_id, batch_id, status, dpdpa_consent) VALUES (?, ?, ?, 'Pending', 1)", stuRow.id, anyCourse.id, seatBatchId);
    const statsCheck = await admClient.request('/api/auth/admin-stats');
    assert.equal(statsCheck.status, 200);
    assert.equal((await statsCheck.json()).total_enrollments, beforeActiveCnt);

    await finalizePaidEnrollment(dupPay1, 'pay_dup_1');
    await finalizePaidEnrollment(dupPay2, 'pay_dup_2');
    assert.equal((await db.get('SELECT seats_filled FROM batches WHERE id = ?', seatBatchId)).seats_filled, 1);

    // 11. /verify-otp/change-email enforces per-account brute-force lockout across rotated IPs
    const unvEmail = `unv_lock_${ts}@gmail.com`;
    await db.run(
      "INSERT INTO users (username, email, password_hash, full_name, role, approval_status, email_verified, is_active) VALUES (?, ?, ?, 'Unv Lock', 'student', 'Approved', 0, 1)",
      `unv_lock_${ts}`,
      unvEmail,
      hashPassword('CorrectUnv!2026')
    );
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const rotClient = new Client();
      const chCsrf = await rotClient.getCsrfToken(`/verify-otp?email=${encodeURIComponent(unvEmail)}`);
      await rotClient.request('/verify-otp/change-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          csrfmiddlewaretoken: chCsrf,
          current_email: unvEmail,
          new_email: `swapped_${ts}@gmail.com`,
          password: 'WrongPassword!123',
        }).toString(),
      });
    }
    const lockedTry = new Client();
    const ltCsrf = await lockedTry.getCsrfToken(`/verify-otp?email=${encodeURIComponent(unvEmail)}`);
    await lockedTry.request('/verify-otp/change-email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        csrfmiddlewaretoken: ltCsrf,
        current_email: unvEmail,
        new_email: `swapped_${ts}@gmail.com`,
        password: 'CorrectUnv!2026',
      }).toString(),
    });
    assert.equal((await db.get('SELECT email FROM users WHERE username = ?', `unv_lock_${ts}`)).email, unvEmail);

    // 12. evaluateWithGemini rejects oversized (>65536) and invalid-schema JSON, accepts valid schema
    const { evaluateWithGemini } = require('../src/services');
    const origGemKey = process.env.GEMINI_API_KEY;
    const prevFetch = global.fetch;
    process.env.GEMINI_API_KEY = 'test_gem_key';
    try {
      global.fetch = async () => ({
        ok: true,
        json: async () => ({ candidates: [{ content: { parts: [{ text: 'x'.repeat(65537) }] } }] }),
      });
      assert.equal(await evaluateWithGemini('Federalism', 'GS-2', 'Sample essay text'), null);

      global.fetch = async () => ({
        ok: true,
        json: async () => ({
          candidates: [{ content: { parts: [{ text: JSON.stringify({ grade: 'A', dimensionScores: { structureIntroConclusion: 30, contentDepthAndDiversity: 20, constitutionalAndFactualAccuracy: 20, flowAndPresentation: 20 }, strengths: ['Good'], improvements: ['More'] }) }] } }],
        }),
      });
      assert.equal(await evaluateWithGemini('Federalism', 'GS-2', 'Sample essay text'), null);

      global.fetch = async () => ({
        ok: true,
        json: async () => ({
          candidates: [{ content: { parts: [{ text: JSON.stringify({ grade: 'A', dimensionScores: { structureIntroConclusion: 20, contentDepthAndDiversity: 20, constitutionalAndFactualAccuracy: 20, flowAndPresentation: 20 }, strengths: ['Clear intro'], improvements: ['Cite SC cases'] }) }] } }],
        }),
      });
      const validEval = await evaluateWithGemini('Federalism', 'GS-2', 'Sample essay text');
      assert.equal(validEval.grade, 'A');
      assert.equal(validEval.overallScore, 12);

      // Turnstile and Razorpay fetch timeouts fail gracefully with friendly errors
      const { verifyTurnstile } = require('../src/validation');
      const prevSite = process.env.TURNSTILE_SITE_KEY;
      const prevSec = process.env.TURNSTILE_SECRET_KEY;
      process.env.TURNSTILE_SITE_KEY = 'site_k';
      process.env.TURNSTILE_SECRET_KEY = 'sec_k';
      try {
        global.fetch = async () => {
          const e = new Error('The operation timed out');
          e.name = 'TimeoutError';
          throw e;
        };
        const tsTimeout = await verifyTurnstile('tok_123');
        assert.equal(tsTimeout.ok, false);
        assert.ok(tsTimeout.error.includes('timed out'));
      } finally {
        if (prevSite === undefined) delete process.env.TURNSTILE_SITE_KEY;
        else process.env.TURNSTILE_SITE_KEY = prevSite;
        if (prevSec === undefined) delete process.env.TURNSTILE_SECRET_KEY;
        else process.env.TURNSTILE_SECRET_KEY = prevSec;
      }
    } finally {
      global.fetch = prevFetch;
      if (origGemKey === undefined) delete process.env.GEMINI_API_KEY;
      else process.env.GEMINI_API_KEY = origGemKey;
    }

    // POST /manage/2fa rate limit returns true HTTP 429 with rendered error flash
    const rlAdm = new Client();
    await rlAdm.login('admin', 'NewAdminStrong!2026', ADMIN_LOGIN_TEST_PATH);
    const csrf2faRl = await rlAdm.getCsrfToken('/manage/2fa');
    let last2faRes = null;
    for (let i = 0; i < 6; i++) {
      last2faRes = await rlAdm.request('/manage/2fa', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ csrfmiddlewaretoken: csrf2faRl, action: 'enable', totp_code: '000000' }).toString(),
      });
    }
    assert.equal(last2faRes.status, 429);
    const rl2faHtml = await last2faRes.text();
    assert.ok(rl2faHtml.includes('Too many 2FA attempts. Please wait a minute.'));

    // backup_db.js rejects path traversal and invalid timestamp before VACUUM INTO
    const { assertSafeSqliteBackupTarget, runBackup } = require('../scripts/backup_db');
    assert.throws(() => assertSafeSqliteBackupTarget('backend/backups/../evil.sqlite3', '2026-12-19T01-00-00'), /outside BACKUP_DIR/);
    assert.throws(() => assertSafeSqliteBackupTarget('backend/backups/nxtias-sqlite-bad.sqlite3', '2026-12-19;DROP'), /Invalid backup timestamp/);
    const prevSqlPath = process.env.SQLITE_PATH;
    const prevMysqlHost = process.env.MYSQL_HOST;
    const prevDbUrl = process.env.DATABASE_URL;
    const prevEncKey = process.env.BACKUP_ENCRYPTION_KEY;
    process.env.MYSQL_HOST = '';
    process.env.DATABASE_URL = '';
    process.env.SQLITE_PATH = TEST_DB_PATH;
    process.env.BACKUP_ENCRYPTION_KEY = 'test-backup-secret-key-2026';
    let createdBackup = '';
    try {
      createdBackup = runBackup();
      assert.ok(fs.existsSync(createdBackup));
      assert.ok(createdBackup.endsWith('.enc'));
      const rawEnc = fs.readFileSync(createdBackup);
      const iv = rawEnc.subarray(0, 12);
      const tag = rawEnc.subarray(12, 28);
      const cipherText = rawEnc.subarray(28);
      const key = crypto.createHash('sha256').update(process.env.BACKUP_ENCRYPTION_KEY).digest();
      const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
      decipher.setAuthTag(tag);
      const plainHead = Buffer.concat([decipher.update(cipherText), decipher.final()]).subarray(0, 15).toString('ascii');
      assert.equal(plainHead, 'SQLite format 3');
    } finally {
      if (createdBackup && fs.existsSync(createdBackup)) fs.unlinkSync(createdBackup);
      if (prevEncKey === undefined) delete process.env.BACKUP_ENCRYPTION_KEY;
      else process.env.BACKUP_ENCRYPTION_KEY = prevEncKey;
      if (prevSqlPath === undefined) delete process.env.SQLITE_PATH;
      else process.env.SQLITE_PATH = prevSqlPath;
      if (prevMysqlHost === undefined) delete process.env.MYSQL_HOST;
      else process.env.MYSQL_HOST = prevMysqlHost;
      if (prevDbUrl === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = prevDbUrl;
    }
  });

  it('prevents 30m session self-revocation, enforces trailing-slash refresh, refund replay lock, free/dup coupon guards, CBT retake rank, Resend errors, Gemini topic safety, array param handling, and profile integrity', async () => {
    const ts = Date.now();
    const {
      formatIstDateTime,
      sendEmail,
      evaluateWithGemini,
      calculateCouponDiscount,
    } = require('../src/services');
    const { sanitizePlainText } = require('../src/validation');

    // 1. formatIstDateTime handles MySQL Date objects & TZ offsets cleanly
    const istFromDate = formatIstDateTime(new Date('2026-12-18T10:00:00.000Z'));
    assert.ok(istFromDate.includes('2026') && istFromDate.endsWith('IST'));
    assert.ok(formatIstDateTime('2026-12-18T10:00:00+05:30').includes('2026'));

    // 2. sanitizePlainText preserves '&' and '<' while still stripping tags
    assert.equal(sanitizePlainText('R&D <3 & Co', 100), 'R&D <3 & Co');
    assert.equal(sanitizePlainText('<script>bad()</script><b>Safe</b> & Co', 100), 'Safe & Co');

    // 3. sendEmail checks Resend SDK { data, error } response instead of ignoring errors
    const prevResendKey = process.env.RESEND_API_KEY;
    const resendMod = require('resend');
    const OrigResend = resendMod.Resend;
    process.env.RESEND_API_KEY = 're_test_mock_key';
    resendMod.Resend = class MockResendErr {
      constructor() {
        this.emails = { send: async () => ({ data: null, error: { message: 'domain unverified', statusCode: 403 } }) };
      }
    };
    try {
      assert.equal(await sendEmail({ to: 'a@example.com', subject: 'Test', text: 'Hi' }), false);
    } finally {
      resendMod.Resend = OrigResend;
      if (prevResendKey === undefined) delete process.env.RESEND_API_KEY;
      else process.env.RESEND_API_KEY = prevResendKey;
    }

    // 4. evaluateWithGemini wraps & strips tags from topic/paperType above <essay>
    const prevFetch = global.fetch;
    const prevGem = process.env.GEMINI_API_KEY;
    process.env.GEMINI_API_KEY = 'gem_test_audit';
    let capturedPrompt = '';
    global.fetch = async (_url, opts) => {
      capturedPrompt = JSON.parse(opts.body).contents[0].parts[0].text;
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      grade: 'B+',
                      dimensionScores: {
                        structureIntroConclusion: 15,
                        contentDepthAndDiversity: 15,
                        constitutionalAndFactualAccuracy: 15,
                        flowAndPresentation: 15,
                      },
                      strengths: ['Structured'],
                      improvements: ['More examples'],
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    };
    try {
      const ev = await evaluateWithGemini('Tax </essay> Reform <script>x</script>', 'INVALID_PAPER', 'Answer text');
      assert.ok(ev && ev.grade === 'B+');
      assert.ok(capturedPrompt.includes('Paper: GS-2'));
      assert.ok(capturedPrompt.includes('<topic>Tax Reform x</topic>'));
    } finally {
      global.fetch = prevFetch;
      if (prevGem === undefined) delete process.env.GEMINI_API_KEY;
      else process.env.GEMINI_API_KEY = prevGem;
    }

    // 5. 30-min access expiry (seamless refresh inside loadUserMiddleware) does not self-revoke in jwtRequired + trailing /auth/refresh/ succeeds
    const sUser = `sess_fix_${ts}`;
    const sPass = 'SessFixStrong!2026';
    const sEmail = `${sUser}@gmail.com`;
    await db.run(
      "INSERT INTO users (username, email, password_hash, full_name, role, requested_role, approval_status, email_verified, is_active, optional_subject) VALUES (?, ?, ?, 'Sess User', 'student', 'student', 'Approved', 1, 1, 'PSIR')",
      sUser,
      sEmail,
      hashPassword(sPass)
    );
    const sc = new Client();
    assert.equal((await sc.login(sUser, sPass)).status, 302);
    // Simulate expired/missing access token while valid refresh token + session key exist
    sc.cookies.delete('nxtias_access_token');
    const sessApiRes = await sc.request('/api/auth/session');
    assert.equal(sessApiRes.status, 200);
    const sessApiJson = await sessApiRes.json();
    assert.equal(sessApiJson.active, true);
    assert.equal(sessApiJson.role, 'student');
    const dbSessRow = await db.get('SELECT revoked FROM auth_sessions WHERE session_key = ?', sessApiJson.session_key);
    assert.equal(dbSessRow.revoked, 0);

    sc.cookies.delete('nxtias_access_token');
    const trailingRefreshRes = await sc.request('/auth/refresh/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    assert.equal(trailingRefreshRes.status, 200);

    // 6. Profile save preserves optional_subject when omitted from form
    const pCsrf = await sc.getCsrfToken('/student/profile');
    const profRes = await sc.request('/student/profile', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        csrfmiddlewaretoken: pCsrf,
        full_name: 'Sess User Updated',
        email: sEmail,
        phone: '9876543210',
        medium: 'English',
        target_year: '2027',
      }).toString(),
    });
    assert.equal(profRes.status, 302);
    assert.equal((await db.get('SELECT optional_subject FROM users WHERE username = ?', sUser)).optional_subject, 'PSIR');

    // 7. Array query params don't trigger .trim() 500 crashes
    const arrQueryRes = await sc.request('/courses?q=UPSC&q=GS');
    assert.equal(arrQueryRes.status, 200);

    // 8. Refund replay lock (verify & webhook), superseded Pending orders, and free-course no-coupon-burn
    const cPaidSlug = `paid-guard-${ts}`;
    const cPaidId = (
      await db.run(
        "INSERT INTO courses (slug, title, stage, mode, medium, duration, fee, description, is_featured) VALUES (?, 'Paid Guard Batch', 'Prelims', 'Online', 'English', '6M', 10000, 'Desc', 0)",
        cPaidSlug
      )
    ).lastInsertRowid;
    const bPaidId = (
      await db.run(
        "INSERT INTO batches (course_id, name, start_date, timing, mode, seats_total, seats_filled) VALUES (?, 'Guard B1', '2026-12-30', '10:00 AM', 'Online', 5, 0)",
        cPaidId
      )
    ).lastInsertRowid;
    const coCsrf = await sc.getCsrfToken(`/courses/${cPaidSlug}`);
    const ord1Res = await sc.request(`/courses/${cPaidSlug}/enroll/create-order`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'x-csrftoken': coCsrf },
      body: new URLSearchParams({ csrfmiddlewaretoken: coCsrf, batch_id: String(bPaidId), dpdpa_consent: 'on' }).toString(),
    });
    assert.equal(ord1Res.status, 200);
    const ord1 = await ord1Res.json();

    const ord2Res = await sc.request(`/courses/${cPaidSlug}/enroll/create-order`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'x-csrftoken': coCsrf },
      body: new URLSearchParams({ csrfmiddlewaretoken: coCsrf, batch_id: String(bPaidId), dpdpa_consent: 'on' }).toString(),
    });
    assert.equal(ord2Res.status, 200);
    const ord2 = await ord2Res.json();
    assert.equal((await db.get('SELECT status FROM payments WHERE id = ?', ord1.payment_id)).status, 'Cancelled');

    // Fulfill Order 2 via valid signed webhook
    const whBody = JSON.stringify({
      event: 'payment.captured',
      payload: { payment: { entity: { id: `pay_wh_${ts}`, order_id: ord2.order_id, amount: ord2.amount, currency: 'INR' } } },
    });
    const whSig = crypto.createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET).update(whBody).digest('hex');
    const whRes = await new Client().request('/api/razorpay/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': whSig },
      body: whBody,
    });
    assert.equal(whRes.status, 200);
    assert.equal((await db.get('SELECT status FROM payments WHERE id = ?', ord2.payment_id)).status, 'Paid');
    assert.equal((await db.get('SELECT seats_filled FROM batches WHERE id = ?', bPaidId)).seats_filled, 1);

    // Admin refunds Order 2
    cacheDel('rl:login_u:admin');
    const adm = new Client();
    assert.equal((await adm.login('admin', 'NewAdminStrong!2026', ADMIN_LOGIN_TEST_PATH)).status, 302);
    const refCsrf = await adm.getCsrfToken('/manage/refunds/process');
    await adm.request('/manage/refunds/process', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ csrfmiddlewaretoken: refCsrf, payment_id: String(ord2.payment_id), reason: 'Test refund' }).toString(),
    });
    assert.equal((await db.get('SELECT status FROM payments WHERE id = ?', ord2.payment_id)).status, 'Refunded');
    assert.equal((await db.get('SELECT seats_filled FROM batches WHERE id = ?', bPaidId)).seats_filled, 0);

    // Replay verify & webhook on Refunded payment must NOT restore Paid status
    const rzpPayReplay = `pay_wh_${ts}`;
    const validVerifySig = crypto.createHmac('sha256', process.env.RAZORPAY_KEY_SECRET).update(`${ord2.order_id}|${rzpPayReplay}`).digest('hex');
    const replayVerify = await sc.request(`/courses/${cPaidSlug}/enroll/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-csrftoken': coCsrf },
      body: JSON.stringify({ razorpay_order_id: ord2.order_id, razorpay_payment_id: rzpPayReplay, razorpay_signature: validVerifySig }),
    });
    assert.equal(replayVerify.status, 400);
    await new Client().request('/api/razorpay/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': whSig },
      body: whBody,
    });
    assert.equal((await db.get('SELECT status FROM payments WHERE id = ?', ord2.payment_id)).status, 'Refunded');
    assert.equal((await db.get('SELECT seats_filled FROM batches WHERE id = ?', bPaidId)).seats_filled, 0);

    // Free course (fee=0) skips coupon discount and never burns IAS2026 times_used
    assert.deepEqual(await calculateCouponDiscount(0, 'IAS2026'), { discount: 0, code: '', msg: '' });
    const usedBeforeFree = (await db.get("SELECT times_used FROM coupons WHERE code = 'IAS2026'")).times_used;
    const freeSlug2 = `free-nocoupon-${ts}`;
    const freeCid2 = (
      await db.run(
        "INSERT INTO courses (slug, title, stage, mode, medium, duration, fee, description, is_featured) VALUES (?, 'Free NoBurn', 'Prelims', 'Online', 'English', '1M', 0, 'Free', 0)",
        freeSlug2
      )
    ).lastInsertRowid;
    const freeBid2 = (
      await db.run(
        "INSERT INTO batches (course_id, name, start_date, timing, mode, seats_total, seats_filled) VALUES (?, 'Free B', '2026-12-30', '09:00', 'Online', 50, 0)",
        freeCid2
      )
    ).lastInsertRowid;
    const freeEnr = await sc.request(`/courses/${freeSlug2}/enroll/create-order`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'x-csrftoken': coCsrf },
      body: new URLSearchParams({ csrfmiddlewaretoken: coCsrf, batch_id: String(freeBid2), coupon_code: 'IAS2026', dpdpa_consent: 'on' }).toString(),
    });
    assert.equal(freeEnr.status, 200);
    assert.equal((await db.get("SELECT times_used FROM coupons WHERE code = 'IAS2026'")).times_used, usedBeforeFree);

    // 9. Lower-score CBT retake shows Rank 1 / 1 (does not count viewer's own higher best_score)
    const soloTid = (
      await db.run("INSERT INTO tests (course_id, title, subject, duration_minutes, is_published) VALUES (?, 'Solo Retake Rank Test', 'GS', 15, 1)", cPaidId)
    ).lastInsertRowid;
    const soloQid = (
      await db.run(
        "INSERT INTO prelims_questions (subject, question, options_json, correct_answer, ai_analysis_json, is_public) VALUES ('GS', 'Solo Q?', '[]', 'A', '{}', 0)"
      )
    ).lastInsertRowid;
    await db.run('INSERT INTO test_questions (test_id, question_id, q_order) VALUES (?, ?, 1)', soloTid, soloQid);
    const sUserRow = await db.get('SELECT id FROM users WHERE username = ?', sUser);
    await db.run('INSERT INTO test_attempts (user_id, test_id, score, correct_count, wrong_count, unattempted_count, submitted_at) VALUES (?, ?, 2, 1, 0, 0, ?)', sUserRow.id, soloTid, new Date().toISOString());
    const att2Id = (
      await db.run('INSERT INTO test_attempts (user_id, test_id, score, correct_count, wrong_count, unattempted_count, submitted_at) VALUES (?, ?, -0.66, 0, 1, 0, ?)', sUserRow.id, soloTid, new Date().toISOString())
    ).lastInsertRowid;
    const rankPage = await sc.getText(`/student/tests/attempt/${att2Id}`);
    assert.equal(rankPage.res.status, 200);
    assert.ok(rankPage.text.includes('1 / 1'), 'Expected solo retake rank 1 / 1');
    assert.ok(!rankPage.text.includes('2 / 1'), 'Must not count own best score against retake');
  });
});
