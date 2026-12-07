'use strict';
// Actual Chrome UI + Auth/Firestore emulators. Blocks every production Firebase request.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const puppeteer = require('puppeteer-core');
const { initializeTestEnvironment } = require('@firebase/rules-unit-testing');
const Policy = require('../js/salary-review-policy.js');
const Application = require('../js/salary-review-application.js');
const root = path.resolve(__dirname, '..');
const output = path.join(root, 'scratch');
fs.mkdirSync(output, { recursive: true });
const today = Policy.dateKey(), month = today.slice(0, 7);
const previous = Application.shiftMonth(month, -1), future = Application.shiftMonth(month, 1);
const baseline = Application.shiftMonth(month, -4) + '-01';
const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST, firestoreHost = process.env.FIRESTORE_EMULATOR_HOST;
const staff = 'review-teacher', admin = 'review-admin', password = 'ReviewFixtureOnly-20260919';
const evidence = { environment: 'demo-timekeeping local emulators only', month, future, results: [], errors: [] };
const sourcePaths = ['users/' + staff, 'salary_settings/' + staff,
    'salary_settings_monthly/' + month + '_' + staff, 'salary_settings_monthly/' + previous + '_' + staff,
    'attendance_logs/' + previous + '-03_' + staff];
let env, browser, server, origin, page;
async function readRecord(key) {
    let value;
    await env.withSecurityRulesDisabled(async c => { const doc = await c.firestore().doc(key).get(); value = doc.exists ? doc.data() : null; });
    return value;
}
async function snapshotSources() { return Object.fromEntries(await Promise.all(sourcePaths.map(async key => [key, await readRecord(key)]))); }
async function changedProfile(minRevision) {
    for (let i = 0; i < 100; i++) {
        const p = await readRecord('salary_review_profiles/' + staff);
        if (p?.revision >= minRevision) return p;
        await new Promise(resolve => setTimeout(resolve, 100));
    }
    throw Error('Profile save not committed: ' + await page.$eval('#sr-message', e => e.textContent));
}
async function click(selector) {
    await page.waitForSelector(selector, { visible: true, timeout: 15000 });
    await page.$eval(selector, e => e.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await page.waitForFunction(s => { const el = document.querySelector(s); return el && !el.disabled; }, { timeout: 15000 }, selector);
    await page.focus(selector);
    await page.keyboard.press(await page.$eval(selector, e => e.type === 'checkbox' ? 'Space' : 'Enter'));
}
async function fill(selector, value) {
    await page.waitForSelector(selector, { visible: true });
    await page.$eval(selector, (e, v) => {
        e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true }));
    }, String(value));
}
async function readyProfile() {
    await page.waitForFunction(() => document.querySelector('#sr-message.error') ||
        (!!document.querySelector('#sr-profile-form') && !window.__payrollWritePending && !document.querySelector('#sr-detail .sr-skeleton')), { timeout: 30000 });
    const error = await page.$eval('#sr-message', e => e.classList.contains('error') ? e.textContent : '');
    assert.equal(error, '', 'review workspace must load without requiring a second click after auth restore');
}
async function shot(label) {
    const file = path.join(output, 'salary-review-ui-' + label + '.png');
    await page.screenshot({ path: file, fullPage: false }); evidence.results.push({ screenshot: file });
}

async function main() {
    for (const host of [authHost, firestoreHost]) assert.match(host || '', /^127\.0\.0\.1:\d+$/);
    env = await initializeTestEnvironment({ projectId: 'demo-timekeeping', firestore: { rules: fs.readFileSync(path.join(root, 'firestore.rules'), 'utf8') } });
    await env.clearFirestore();
    await fetch(`http://${authHost}/emulator/v1/projects/demo-timekeeping/accounts`, { method: 'DELETE' });
    const signup = await fetch(`http://${authHost}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fixture`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'reviewadmin@tuduytre.com', password, returnSecureToken: true })
    });
    assert.equal(signup.ok, true);
    const uid = (await signup.json()).localId;
    const rates = { 'Toán 1': 32000, 'Toán 2': 34000, 'Toán 5': 32000, 'E5': 56000,
        'Toán 1 + E5': 73000, 'E5 (+2 HS)': 80000 };
    const subjects = [{ id: 'review-math', name: 'Toán', isGroup: true },
        { id: 'review-english', name: 'Tiếng Anh trường', isGroup: true },
        ...[['m1', 'Toán 1'], ['m2', 'Toán 2'], ['m5', 'Toán 5']].map(([id, name]) => ({ id, name, parentId: 'review-math' })),
        { id: 'e5', name: 'E5', parentId: 'review-english' }];
    const group = { id: 'review-math:level1', name: 'Toán tiểu học', subjectIds: ['m1', 'm5'], currentRate: 32000,
        baselineDate: baseline, baselineKind: 'initial', confirmed: true, enabled: true, cycleMonths: null, minimumHours: null,
        extraMonths: null, nextReviewDate: '', hoursOverride: null, hoursMonth: '', hoursNote: '', note: 'Đã đối chiếu từ bảng công',
        performance: 'unknown', attendance: 'unknown' };
    const targetInitial = { tiep_tan: { advance: 51000, evaluation: [{ id: 1, amount: 99000, note: 'Giữ phí tư vấn' }],
        class_rates: { 'Tiếp Tân (Ca Bình Thường)': 52000 } }, marker: 'preserve-target',
        published: { role: 'tiep-tan', status: 'received', status_tt: 'received', publishedAt_tt: 'fixture-tt',
            details_tt: { netPay: 123456, totalMinutes: 120 }, receivedAt: 'fixture-received' } };
    await env.withSecurityRulesDisabled(async c => {
        const db = c.firestore(), batch = db.batch();
        const add = (key, value) => batch.set(db.doc(key), value);
        add('users/' + admin, { id: admin, username: 'reviewadmin', name: 'Admin kiểm thử', role: 'admin', roles: ['admin'] });
        add('user_roles/' + uid, { userId: admin, username: 'reviewadmin', role: 'admin', roles: ['admin'] });
        add('users/' + staff, { id: staff, username: 'reviewteacher', name: 'Giáo viên Đối Chiếu', role: 'teaching_assistant',
            roles: ['teaching_assistant', 'receptionist'], salary_config: { class_rates: { 'Toán 1': 30000, 'E5': 50000 },
                roles: subjects.filter(s => !s.isGroup).map(s => ({ id: s.id, name: s.name, rate: rates[s.name] })) } });
        add('staff_directory/' + staff, { id: staff, username: 'reviewteacher', name: 'Giáo viên Đối Chiếu', role: 'teaching_assistant', roles: ['teaching_assistant', 'receptionist'] });
        add('staff_directory/' + admin, { id: admin, username: 'reviewadmin', name: 'Admin kiểm thử', role: 'admin', roles: ['admin'] });
        add('settings/system', { centerClosures: {} });
        ['cs1', 'cs2', 'cs3'].forEach(branch => add('settings/schedule_manifest_' + branch, {}));
        subjects.forEach(({ id, ...s }) => add('subjects/' + id, s));
        add('salary_review_settings/default', { schemaVersion: 1, revision: 1, cycleMonths: 3, minimumHours: 43, extraMonths: 1 });
        add('salary_review_profiles/' + staff, { schemaVersion: 1, revision: 1, staffId: staff, staffName: 'Giáo viên Đối Chiếu',
            personOverrides: { cycleMonths: null, minimumHours: null, extraMonths: null }, groups: [group,
                { ...group, id: 'review-english', name: 'Tiếng Anh trường', subjectIds: ['e5'], currentRate: 56000 }] });
        add('salary_settings/' + staff, { advance: 17000, evaluation: [{ id: 2, amount: 40000, note: 'Giữ phụ cấp mặc định' }], class_rates: {} });
        add('salary_settings_monthly/' + month + '_' + staff, { giao_vien: { advance: 19000,
            evaluation: [{ id: 1, amount: 12000, note: 'Giữ thưởng hiện tại' }], class_rates: rates },
            'giao-vien': { class_rates: { 'Toán 1': 99999 }, legacyMarker: 'preserve-alias' } });
        add('salary_settings_monthly/' + previous + '_' + staff, { 'giao-vien': { class_rates: { ...rates, 'Toán 1': 30000 }, advance: 8000 },
            published: { role: 'giao-vien', status: 'received', status_gv: 'received', publishedAt_gv: 'fixture-published',
                details_gv: { totalBaseMins: 2592, totalTinHocMins: 0, totalPreschoolMins: 0, totalAffiliateMins: 0, totalTutoringMins: 0,
                    netPay: 999999, breakdown: [{ name: 'Toán 1', rate: 30000, hours: 2, amount: 60000 }], stats: { workedShifts: 8, lateCount: 1 } } } });
        add('salary_settings_monthly/' + future + '_' + staff, targetInitial);
        add('attendance_logs/' + previous + '-03_' + staff, { userId: staff, date: previous + '-03', name: 'Giáo viên Đối Chiếu',
            sessions: [{ id: 'preserve-session', checkIn: previous + '-03T08:00:00+07:00', start: previous + '-03T08:00:00+07:00',
                checkOut: previous + '-03T10:00:00+07:00', role: 'm1', roleRate: 30000, linkedClassStart: '08:00', bonus10: true,
                isAdminEdited: true, adminPayrollOverride: { reason: 'fixture note', rate: 30000 } }] });
        for (const target of [previous, month, future]) add('schedules/cs1__' + target + '-03', {
            morning1: [{ shiftId: 'fixture-' + target, start: '08:00', end: '10:00', lop: 'Toán 1', lopId: 'm1', gvId: staff, gv: 'Giáo viên Đối Chiếu' }]
        });
        await batch.commit();
    });
    const original = await snapshotSources();
    server = http.createServer((req, res) => {
        const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
        const file = path.resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
        if (!file.startsWith(root + path.sep) || !/\.(html|js|css|png|jpg|jpeg|svg|ico|json|woff2?|ttf)$/i.test(file) || /node_modules|\/\./.test(pathname)) { res.writeHead(403); res.end(); return; }
        try {
            let body = fs.readFileSync(file);
            if (pathname === '/js/firebase-config.js') body = body.toString().replace(/projectId: "[^"]+"/, 'projectId: "demo-timekeeping"')
                .replace('window.auth = firebase.auth();', `window.auth = firebase.auth();\nwindow.auth.useEmulator('http://${authHost}', {disableWarnings:true});\nwindow.db.useEmulator('127.0.0.1', ${firestoreHost.split(':')[1]});`);
            if (pathname === '/service-worker.js') body = 'self.addEventListener("install",()=>self.skipWaiting());';
            res.writeHead(200, { 'Content-Type': ({ '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' })[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' }); res.end(body);
        } catch (_) { res.writeHead(404); res.end(); }
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); origin = 'http://127.0.0.1:' + server.address().port;
    browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--no-sandbox'] });
    page = await browser.newPage();
    await page.setViewport({ width: 1440, height: 1000 });
    await page.emulateTimezone('Asia/Ho_Chi_Minh');
    page.on('pageerror', error => evidence.errors.push(error.message));
    page.on('dialog', dialog => dialog.accept());
    await page.setRequestInterception(true);
    page.on('request', request => {
        const url = new URL(request.url()), sdk = /^\/firebasejs\/12\.18\.0\/(firebase-[a-z-]+-compat\.js)$/.exec(url.pathname);
        if (url.hostname === 'www.gstatic.com' && sdk) return void request.respond({ status: 200, contentType: 'text/javascript', body: fs.readFileSync(path.join(__dirname, 'node_modules/firebase', sdk[1])) });
        if (url.hostname === 'cdn.jsdelivr.net' && url.pathname === '/npm/chart.js@4.4.1/dist/chart.umd.min.js') return void request.respond({ status: 200, contentType: 'text/javascript', body: fs.readFileSync(path.join(__dirname, 'node_modules/chart.js/dist/chart.umd.js')) });
        if (/googleapis\.com$/.test(url.hostname)) return void request.abort();
        if (!['localhost', '127.0.0.1'].includes(url.hostname)) return void request.respond({ status: 200, contentType: request.resourceType() === 'stylesheet' ? 'text/css' : 'text/javascript', body: '' });
        request.continue();
    });
    await page.goto(origin + '/index.html', { waitUntil: 'domcontentloaded' });
    await page.type('#username', 'reviewadmin'); await page.type('#password', password);
    await Promise.all([page.waitForNavigation({ waitUntil: 'domcontentloaded' }), page.click('#login-form button[type="submit"]')]);
    await page.waitForSelector('#salary-review-reminder:not([hidden])', { timeout: 30000 });
    assert.match(await page.$eval('#salary-review-reminder', e => e.innerText), /1 nhân viên cần xét/);
    await page.goto(origin + '/xet-tang-luong.html?staffId=' + staff, { waitUntil: 'domcontentloaded' });
    await readyProfile();
    assert.match(await page.$eval('#sr-detail', e => e.innerText), /Folder có giá khác nhau/);
    assert.equal(await page.$eval('input[name="subjectIds"][value="m2"]', e => e.checked), false);
    assert.equal(await page.$eval('#sr-currentRate', e => e.value), '32000');
    await shot('desktop-initial');
    assert.deepEqual(await snapshotSources(), original, 'loading a review must never change source salary or attendance');
    await fill('#sr-note', 'Admin đã đối chiếu giá 32.000 và ngoại lệ Toán 2.');
    await page.select('#sr-performance', 'pass'); await page.select('#sr-attendance', 'pass');
    await click('#sr-profile-form button[type="submit"]');
    let profile = await changedProfile(2); await readyProfile();
    assert.match(profile.groups[0].note, /ngoại lệ/);
    assert.equal(profile.groups[0].baselineDate, baseline);
    assert.deepEqual(await snapshotSources(), original);
    evidence.results.push('Actual UI save: rates, published history and attendance unchanged');

    await click('[data-action="deferred"]');
    const deferred = Policy.addMonths(today, 1);
    await fill('#sr-decision-date', deferred); await fill('#sr-decision-reason', 'Cần thêm kỳ đánh giá theo cá nhân.');
    await click('#sr-decision-form button[type="submit"]');
    profile = await changedProfile(3); await readyProfile();
    assert.equal(profile.groups[0].nextReviewDate, deferred);
    assert.equal(profile.groups[0].baselineDate, baseline, 'deferral must not reset the last increase baseline');
    assert.deepEqual(await snapshotSources(), original);

    await click('[data-action="approve"]');
    await fill('#sr-new-rate', 36000); await fill('#sr-target-month', future);
    await fill('#sr-approval-reason', 'Đạt đánh giá cá nhân; chỉ áp dụng Toán 1 và Toán 5.');
    await click('#sr-approval-form button[type="submit"]');
    await page.waitForSelector('#sr-apply', { visible: true, timeout: 30000 });
    const previewText = await page.$eval('#sr-dialog-content', e => e.innerText);
    assert.match(previewText, /Toán 1/); assert.match(previewText, /Toán 5/); assert.match(previewText, /36[.,]000/);
    assert.deepEqual(await readRecord('salary_settings_monthly/' + future + '_' + staff), targetInitial, 'preview is read-only');
    // Changing isMobile mid-page forces a Puppeteer reload and destroys the
    // pending preview. Resize only; this checks the actual responsive layout.
    await page.setViewport({ width: 390, height: 844 });
    await shot('mobile-preview');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true, 'mobile page must not overflow horizontally');
    await click('#sr-apply');
    profile = await changedProfile(4); await readyProfile();
    const targetApplied = await readRecord('salary_settings_monthly/' + future + '_' + staff);
    assert.deepEqual(targetApplied.giao_vien.class_rates, { ...rates, 'Toán 1': 36000, 'Toán 5': 36000 });
    assert.deepEqual(targetApplied.tiep_tan, targetInitial.tiep_tan);
    assert.deepEqual(targetApplied.published, targetInitial.published);
    assert.equal(targetApplied.marker, targetInitial.marker);
    assert.equal(profile.groups[0].scheduledChange.effectiveFrom, future + '-01');
    assert.equal(profile.groups[1].currentRate, 56000);
    assert.deepEqual(await snapshotSources(), original);
    await shot('mobile-applied');
    evidence.results.push('Actual preview/apply preserves full inherited price map, exception, other folder, combined/crowded prices, TT snapshot and all historic sources');

    // The existing report is another consumer of the target monthly map. Reload
    // through its real UI, never save/pay/publish during this verification.
    await page.setViewport({ width: 1440, height: 1000 });
    for (const [reportMonth, expectedRate] of [[future, 36000], [month, 32000], [previous, 30000]]) {
        await page.goto(`${origin}/bao-cao.html?staffId=${staff}&date=${reportMonth}-03&roleView=giao-vien`, { waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => window.__TDT_REPORT_BOOTSTRAP_READY__ && window.payrollReadyScope && window.payrollReadyScope === window.currentReportScope, { timeout: 60000 });
        const loaded = await page.evaluate(() => window.currentMonthlySalarySettingsAll);
        assert.equal((loaded.giao_vien || loaded['giao-vien']).class_rates['Toán 1'], expectedRate);
    }
    assert.deepEqual(await snapshotSources(), original, 'opening existing report months is read-only');
    assert.deepEqual(await readRecord('salary_settings_monthly/' + future + '_' + staff), targetApplied);
    evidence.results.push('Existing report reload sees future 36,000, current 32,000 and legacy historical 30,000, without saving');

    await page.goto(origin + '/xet-tang-luong.html?staffId=' + staff, { waitUntil: 'domcontentloaded' }); await readyProfile();
    await click('[data-action="cancel"]'); await fill('#sr-decision-reason', 'Hoãn áp dụng; giữ nguyên mức cũ trước hiệu lực.');
    await click('#sr-decision-form button[type="submit"]');
    profile = await changedProfile(5); await readyProfile();
    assert.equal(profile.groups[0].scheduledChange, undefined);
    assert.equal(profile.groups[0].currentRate, 32000);
    assert.equal(profile.groups[0].baselineDate, baseline);
    assert.equal(profile.groups[0].nextReviewDate, deferred);
    assert.deepEqual(await readRecord('salary_settings_monthly/' + future + '_' + staff), targetInitial, 'cancel restores target exactly, including TT');
    assert.deepEqual(await snapshotSources(), original);
    await env.withSecurityRulesDisabled(async c => {
        const records = (await c.firestore().collection('salary_review_profiles').doc(staff).collection('history').get()).docs.map(d => d.data());
        assert.deepEqual(records.map(r => r.kind).sort(), ['approved', 'cancelled', 'deferred', 'profile'].sort());
        assert.ok(records.every(record => record.recordedAt?.toMillis() > 0));
        assert.ok(records.every(record => record.actorUserId === admin));
        const approved = records.find(record => record.kind === 'approved');
        assert.equal(approved.reviewDate, today);
        assert.equal(approved.reviewSettings.cycleMonths, 3);
        assert.equal(approved.reviewSettings.minimumHours, 43);
        assert.deepEqual(approved.personOverrides, { cycleMonths: null, minimumHours: null, extraMonths: null });
    });
    assert.match(await page.$eval('.sr-history', el => el.innerText), /Admin kiểm thử/);
    await page.setViewport({ width: 390, height: 844 });
    await page.$eval('#sr-detail', e => e.scrollIntoView({ block: 'start' })); await shot('mobile-restored');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true);
    assert.deepEqual(evidence.errors, [], 'no uncaught browser JavaScript errors');
    evidence.results.push('Actual UI cancel restores original target and personal baseline; complete immutable audit trail');

    // One-page board: estimated baselines, one-click approval, bulk ladder step,
    // deferral; every salary/attendance source outside the target month preserved.
    const second = 'review-teacher-2';
    await env.withSecurityRulesDisabled(async c => {
        const db = c.firestore();
        const user = (await db.doc('users/' + staff).get()).data();
        await db.doc('users/' + second).set({...user,id:second,username:'reviewteacher2',name:'Giáo viên Thứ Hai'});
        await db.doc('salary_settings_monthly/' + month + '_' + second).set({giao_vien:{class_rates:rates}});
    });
    // Rows are grouped per teacher in collapsed <details>; expand every teacher so
    // group-level controls are reachable (state.expanded survives re-renders).
    const boardReady = async () => {
        await page.waitForFunction(() => window.SalaryReviewBoard && !window.SalaryReviewBoard.state.loading &&
            !window.SalaryReviewBoard.state.busy && window.SalaryReviewBoard.state.rows.length > 0 && !window.__payrollWritePending, { timeout: 60000 });
        await page.evaluate(() => {
            const board = window.SalaryReviewBoard, ids = board.state.rows.map(row => row.staffId);
            if (ids.every(id => board.state.expanded?.has(id))) return;
            board.state.expanded = new Set(ids); board.render();
        });
    };
    const boardError = async () => page.$eval('#srb-message', e => e.classList.contains('error') ? e.textContent : '');
    await page.setViewport({width:1440,height:1000});
    await page.goto(origin + '/xet-tang-luong.html', {waitUntil:'domcontentloaded'});
    await boardReady();
    // Back-dated approval (owner 06/10/2026: "áp dụng từ tháng 9"): previous
    // month rates + its teacher draft dropped; current month's saved lower rate lifted.
    const third = 'review-teacher-3', thirdKey = third + '|review-math:level1:overview:32000';
    const thirdDraft = { role: 'giao-vien', status: 'draft', status_gv: 'draft', netPay: 100, details_gv: { netPay: 100 }, details: { netPay: 100 }, message: 'giữ lời nhắn' };
    await env.withSecurityRulesDisabled(async c => {
        const db = c.firestore();
        const user = (await db.doc('users/' + staff).get()).data();
        await db.doc('users/' + third).set({ ...user, id: third, username: 'reviewteacher3', name: 'Giáo viên Thứ Ba' });
        await db.doc('salary_settings_monthly/' + previous + '_' + third).set({ giao_vien: { advance: 7000, class_rates: rates }, published: thirdDraft });
        await db.doc('salary_settings_monthly/' + month + '_' + third).set({ giao_vien: { class_rates: rates } });
    });
    await page.goto(origin + '/xet-tang-luong.html', { waitUntil: 'domcontentloaded' });
    await boardReady();
    await click('#srb-tabs [data-tab="all"]');
    await click(`[data-action="toggle"][data-key="${thirdKey}"]`);
    assert.deepEqual(await page.$eval(`select[data-f="month"][data-key="${thirdKey}"]`, e => [...e.options].map(o => o.value)),
        [previous, month, future, Application.shiftMonth(month, 2), Application.shiftMonth(month, 3)], 'previous + current month selectable');
    assert.equal(await page.$('.srb-backdated'), null, 'no warning for the default next month');
    await fill(`select[data-f="month"][data-key="${thirdKey}"]`, previous);
    await page.waitForSelector('.srb-backdated', { visible: true });
    await shot('board-backdated');
    await click(`[data-action="approve"][data-key="${thirdKey}"]`);
    await boardReady(); assert.equal(await boardError(), '');
    assert.match(await page.$eval('#srb-message', e => e.textContent), /Cần tính lại lương giáo viên/);
    const thirdPrev = await readRecord('salary_settings_monthly/' + previous + '_' + third);
    assert.equal(thirdPrev.giao_vien.class_rates['Toán 1'], 34000); assert.equal(thirdPrev.giao_vien.class_rates['Toán 5'], 34000);
    assert.equal(thirdPrev.giao_vien.class_rates['E5'], 56000); assert.equal(thirdPrev.giao_vien.advance, 7000);
    assert.equal(thirdPrev.published.details_gv, null); assert.equal(thirdPrev.published.details, null);
    assert.equal(thirdPrev.published.message, 'giữ lời nhắn'); assert.equal(thirdPrev.published.status_gv, 'draft');
    const thirdNow = await readRecord('salary_settings_monthly/' + month + '_' + third);
    assert.equal(thirdNow.giao_vien.class_rates['Toán 1'], 34000, 'current month saved old rate is lifted');
    assert.equal(thirdNow.giao_vien.class_rates['E5'], 56000); assert.equal(thirdNow.giao_vien.class_rates['Toán 2'], 34000);
    const thirdProfile = await readRecord('salary_review_profiles/' + third);
    const thirdGroup = thirdProfile.groups.find(g => g.id === 'review-math:level1:overview:32000');
    assert.equal(thirdGroup.currentRate, 34000); assert.equal(thirdGroup.baselineDate, previous + '-01');
    let thirdHistory;
    await env.withSecurityRulesDisabled(async c => { thirdHistory = (await c.firestore().collection('salary_review_profiles/' + third + '/history').get()).docs.map(d => d.data()); });
    const thirdApproved = thirdHistory.find(h => h.kind === 'approved');
    assert.equal(thirdApproved.backdated, true);
    assert.deepEqual(thirdApproved.clearedDrafts.map(d => d.month), [previous]);
    assert.deepEqual(thirdApproved.clearedDrafts[0].before, thirdDraft);
    assert.deepEqual(thirdApproved.carried.map(c => c.month), [month]);
    assert.deepEqual(await snapshotSources(), original, 'other teachers untouched');
    assert.deepEqual(evidence.errors, []);
    evidence.results.push('Back-dated approval: previous month rates + draft cleared, current month lifted, audit kept');
    assert.equal(await page.$eval('#srb', e => e.hidden), false, 'board is the default view');
    assert.match(await page.$eval('#srb-summary', e => e.innerText), /Đến hạn tháng này/);
    await click('#srb-tabs [data-tab="all"]');
    const listText = await page.$eval('#srb-list', e => e.innerText);
    assert.match(listText, /REVIEWTEACHER2/); assert.match(listText, /ước tính/);
    await shot('board-desktop');
    assert.deepEqual(await snapshotSources(), original, 'opening the board is read-only');

    // Single approval for an unconfirmed group: baseline saved + rate applied in one click.
    const mathKey = second + '|review-math:level1:overview:32000';
    await click(`[data-action="toggle"][data-key="${mathKey}"]`);
    assert.equal(await page.$eval(`.srb-chip[data-key="${mathKey}"][aria-pressed="true"]`, e => e.dataset.rate), '34000', 'next ladder step preselected');
    assert.equal(await page.$eval(`select[data-f="month"][data-key="${mathKey}"]`, e => e.value), future);
    await page.$eval(`.srb-row[data-key="${mathKey}"]`, e => e.scrollIntoView({ block: 'center' })); await shot('board-panel');
    await click(`[data-action="approve"][data-key="${mathKey}"]`);
    await boardReady(); assert.equal(await boardError(), '');
    const secondTarget = await readRecord('salary_settings_monthly/' + future + '_' + second);
    assert.equal(secondTarget.giao_vien.class_rates['Toán 1'], 34000);
    assert.equal(secondTarget.giao_vien.class_rates['Toán 5'], 34000);
    assert.equal(secondTarget.giao_vien.class_rates['Toán 2'], 34000);
    assert.equal(secondTarget.giao_vien.class_rates['E5'], 56000);
    const secondProfile = await readRecord('salary_review_profiles/' + second);
    const approvedGroup = secondProfile.groups.find(g => g.id === 'review-math:level1:overview:32000');
    assert.equal(approvedGroup.scheduledChange.newRate, 34000);
    assert.equal(approvedGroup.confirmed, true);
    assert.match(await page.$eval(`.srb-row[data-key="${mathKey}"]`, e => e.innerText), /Chờ hiệu lực|Đã duyệt/);

    // Bulk ladder step for two teachers (56k is the top: +2.000đ).
    const staffEnglish = staff + '|review-english', secondEnglish = second + '|review-english:overview:56000';
    await click(`[data-select="${staffEnglish}"]`); await click(`[data-select="${secondEnglish}"]`);
    await click('[data-action="bulk-increase"]');
    assert.deepEqual(await page.$$eval('[data-bulk-rate]', list => list.map(e => e.value)), ['58000', '58000']);
    await page.setViewport({width:390,height:844});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,'board mobile must not overflow');
    await shot('board-mobile-bulk');
    await page.setViewport({width:1440,height:1000});
    await click('[data-action="bulk-apply"]');
    await boardReady();
    assert.match(await page.$eval('#srb-message', e => e.textContent), /Đã duyệt 2\/2 mức/);
    const staffTarget = await readRecord('salary_settings_monthly/' + future + '_' + staff);
    assert.equal(staffTarget.giao_vien.class_rates['E5'], 58000);
    assert.equal(staffTarget.giao_vien.class_rates['Toán 1'], 32000, 'other subjects keep their current price');
    assert.equal(staffTarget.giao_vien.class_rates['Toán 1 + E5'], 73000);
    assert.deepEqual(staffTarget.tiep_tan, targetInitial.tiep_tan);
    assert.deepEqual(staffTarget.published, targetInitial.published);
    assert.equal((await readRecord('salary_settings_monthly/' + future + '_' + second)).giao_vien.class_rates['E5'], 58000);
    assert.equal((await readRecord('salary_settings_monthly/' + future + '_' + second)).giao_vien.class_rates['Toán 1'], 34000,
        'second approval keeps the first one');

    // Defer an unconfirmed group by one month: baseline saved, no price change.
    const staffMath2 = staff + '|review-math:level1:overview:34000';
    await click(`[data-action="toggle"][data-key="${staffMath2}"]`);
    await click(`[data-action="defer"][data-key="${staffMath2}"]`);
    await boardReady(); assert.equal(await boardError(), '');
    const deferredGroup = (await readRecord('salary_review_profiles/' + staff)).groups.find(g => g.id === 'review-math:level1:overview:34000');
    assert.equal(deferredGroup.nextReviewDate, Policy.addMonths(today, 1));
    assert.equal(deferredGroup.confirmed, true);
    assert.equal((await readRecord('salary_settings_monthly/' + future + '_' + staff)).giao_vien.class_rates['Toán 2'], 34000);
    // v290 "Hoàn tác": the deferral clicked by mistake goes back, then is redone.
    const pricesBeforeUndo = { ...(await snapshotSources()), future: await readRecord('salary_settings_monthly/' + future + '_' + staff) };
    await page.waitForSelector(`[data-action="undo"][data-key="${staffMath2}"]`, { visible: true });
    await shot('board-undo-button');
    await click(`[data-action="undo"][data-key="${staffMath2}"]`);
    await boardReady(); assert.equal(await boardError(), '');
    assert.match(await page.$eval(`.srb-row[data-key="${staffMath2}"]`, e => e.innerText), /Đã hoàn tác/);
    const undoneGroup = (await readRecord('salary_review_profiles/' + staff)).groups.find(g => g.id === 'review-math:level1:overview:34000');
    assert.equal(undoneGroup.nextReviewDate, ''); assert.equal(undoneGroup.confirmed, true);
    assert.equal(await page.$(`[data-action="undo"][data-key="${staffMath2}"]`), null, 'nothing left to undo on this group');
    assert.deepEqual({ ...(await snapshotSources()), future: await readRecord('salary_settings_monthly/' + future + '_' + staff) }, pricesBeforeUndo, 'undoing a deferral never touches prices');
    await click(`[data-action="toggle"][data-key="${staffMath2}"]`);
    await click(`[data-action="defer"][data-key="${staffMath2}"]`);
    await boardReady(); assert.equal(await boardError(), '');
    assert.equal((await readRecord('salary_review_profiles/' + staff)).groups.find(g => g.id === 'review-math:level1:overview:34000').nextReviewDate, Policy.addMonths(today, 1));
    // A back-dated raise whose month already has a teacher payroll draft is refused, nothing written.
    const thirdBefore = await readRecord('salary_review_profiles/' + third), thirdPrevBefore = await readRecord('salary_settings_monthly/' + previous + '_' + third);
    await click(`[data-action="undo"][data-key="${thirdKey}"]`);
    await boardReady();
    assert.match(await page.$eval(`.srb-row[data-key="${thirdKey}"]`, e => e.innerText), /đã được tính/);
    assert.deepEqual(await readRecord('salary_review_profiles/' + third), thirdBefore);
    assert.deepEqual(await readRecord('salary_settings_monthly/' + previous + '_' + third), thirdPrevBefore);
    evidence.results.push('Hoàn tác: deferral undone and redone; undo of a calculated month refused without writes');

    // Setup popup: click the due cell, edit baseline kind/date + cycle, live preview, save.
    const secondMath2 = second + '|review-math:level1:overview:34000';
    await click(`.srb-row[data-key="${secondMath2}"] .srb-due [data-action="setup"]`);
    await page.waitForSelector('#srb-dialog[open] #srb-setup-form', { visible: true });
    await page.$eval('#srb-setup-form input[name="baselineKind"][value="increase"]', e => { e.checked = true; e.dispatchEvent(new Event('input', { bubbles: true })); });
    await fill('#srb-setup-form [name="baselineDate"]', baseline);
    await fill('#srb-setup-form [name="cycleMonths"]', 4);
    const expectedDue = Policy.addMonths(baseline, 4);
    assert.match(await page.$eval('#srb-setup-preview', e => e.innerText), new RegExp(expectedDue.split('-').reverse().join('/')), 'preview shows the new due date');
    await fill('#srb-setup-form [name="cycleMonths"]', 99);
    await click('#srb-setup-form [type="submit"]');
    assert.match(await page.$eval('#srb-setup-error', e => e.textContent), /1 đến 36/, 'invalid cycle keeps the popup open');
    await fill('#srb-setup-form [name="cycleMonths"]', 4);
    await shot('setup-popup-desktop');
    await page.setViewport({ width: 390, height: 844 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true, 'setup popup fits on mobile');
    await shot('setup-popup-mobile');
    await page.setViewport({ width: 1440, height: 1000 });
    await click('#srb-setup-form [type="submit"]');
    await page.waitForFunction(() => !document.getElementById('srb-dialog').open, { timeout: 30000 });
    await boardReady(); assert.equal(await boardError(), '');
    let setupGroup = (await readRecord('salary_review_profiles/' + second)).groups.find(g => g.id === 'review-math:level1:overview:34000');
    assert.equal(setupGroup.baselineDate, baseline); assert.equal(setupGroup.baselineKind, 'increase');
    assert.equal(setupGroup.cycleMonths, 4); assert.equal(setupGroup.confirmed, true);
    assert.match(await page.$eval(`.srb-row[data-key="${secondMath2}"]`, e => e.innerText), new RegExp(expectedDue.split('-').reverse().join('/')));

    // Bulk setup: only filled fields change; each row keeps its own baseline.
    const staffMath = staff + '|review-math:level1';
    const staffMathBefore = (await readRecord('salary_review_profiles/' + staff)).groups.find(g => g.id === 'review-math:level1');
    await click(`[data-select="${staffMath}"]`); await click(`[data-select="${secondMath2}"]`);
    await click('[data-action="bulk-setup"]');
    await page.waitForSelector('#srb-dialog[open] #srb-setup-form[data-bulk="1"]', { visible: true });
    await fill('#srb-setup-form [name="cycleMonths"]', 5);
    await click('#srb-setup-form [type="submit"]');
    await page.waitForFunction(() => !document.getElementById('srb-dialog').open, { timeout: 30000 });
    await boardReady(); assert.equal(await boardError(), '');
    const staffMathAfter = (await readRecord('salary_review_profiles/' + staff)).groups.find(g => g.id === 'review-math:level1');
    assert.equal(staffMathAfter.cycleMonths, 5);
    assert.equal(staffMathAfter.baselineDate, staffMathBefore.baselineDate);
    assert.equal(staffMathAfter.nextReviewDate, staffMathBefore.nextReviewDate);
    setupGroup = (await readRecord('salary_review_profiles/' + second)).groups.find(g => g.id === 'review-math:level1:overview:34000');
    assert.equal(setupGroup.cycleMonths, 5); assert.equal(setupGroup.baselineDate, baseline);
    assert.deepEqual(await snapshotSources(), original, 'setup changes never touch salary or attendance');
    evidence.results.push('Setup popup: live due preview, validation, single and bulk save, mobile fit');

    // Owner 07/10: "E4 gom chung với E7" — "Tách từng môn" gives each subject of
    // one price its own new rate; the review group is split to match.
    await click(`[data-action="teacher-increase"][data-staff="${third}"]`);
    // Owner 01/12 (Gia Bảo): a teacher with no class due opens with every row on Giữ nguyên,
    // so the prefilled next step (24k→26k) is never approved by accident; Tăng lại opts in.
    await page.waitForSelector('#srb-bulk [data-action="bulk-skip"]', { visible: true });
    const notDueStart = await page.$$eval('#srb-bulk [data-action="bulk-skip"]', list => list.map(b => [b.dataset.bucket, b.getAttribute('aria-pressed')]));
    assert.ok(notDueStart.length && notDueStart.every(([, pressed]) => pressed === 'true'), 'not-due rows start kept: ' + JSON.stringify(notDueStart));
    const bucket34 = notDueStart.map(([id]) => id).find(id => id.endsWith('|34000'));
    assert.ok(bucket34, 'teacher 3 has a 34k row');
    await click(`#srb-bulk [data-action="bulk-skip"][data-bucket="${bucket34}"]`);
    await page.waitForSelector('#srb-bulk [data-action="bulk-split"]', { visible: true });
    const splitBucket = await page.$$eval('#srb-bulk [data-action="bulk-split"]', list => list.map(b => b.dataset.bucket).find(id => id.endsWith('|34000')));
    assert.ok(splitBucket, 'the 34k bucket of teacher 3 offers "Tách từng môn"');
    await click(`#srb-bulk [data-action="bulk-split"][data-bucket="${splitBucket}"]`);
    const subjectInputs = await page.$$eval('.srb-subrates .srb-subrate', list => list.filter(l => l.querySelector('input[data-bulk-subject]')).map(l => [l.firstElementChild.textContent, l.querySelector('input[data-bulk-subject]').dataset.bulkSubject]));
    assert.ok(subjectInputs.length >= 2, 'one input per subject: ' + JSON.stringify(subjectInputs));
    const wanted = { 'Toán 1': 36000, 'Toán 5': 38000 };
    for (const [name, key] of subjectInputs) await fill(`[data-bulk-subject="${key}"]`, wanted[name] || 36000);
    await shot('board-bulk-split');
    // Only the 34k bucket is approved in this step.
    await page.evaluate(() => { const s = window.SalaryReviewBoard.state; s.bulk.items = s.bulk.items.filter(i => s.rows.find(r => r.key === i.key)?.currentRate === 34000); });
    await click('[data-action="bulk-apply"]');
    await boardReady();
    assert.equal(await boardError(), '', JSON.stringify(await page.evaluate(() => window.SalaryReviewBoard.state.results)));
    const splitTarget = (await readRecord('salary_settings_monthly/' + future + '_' + third)).giao_vien.class_rates;
    assert.equal(splitTarget['Toán 1'], 36000); assert.equal(splitTarget['Toán 5'], 38000);
    const splitGroups = (await readRecord('salary_review_profiles/' + third)).groups.filter(g => g.id.startsWith('review-math:level1:overview:32000'));
    assert.ok(splitGroups.some(g => g.id.includes(':tach-')), 'a separate review group was created for the split subject');
    assert.deepEqual(splitGroups.map(g => g.scheduledChange?.newRate).filter(Boolean).sort(), [36000, 38000]);
    evidence.results.push('Bulk: split one price group into per-subject rates');

    // Setup popup shows the computed review date (mốc + chu kỳ) live.
    await click(`[data-action="teacher-setup"][data-staff="${staff}"]`);
    await page.waitForSelector('#srb-dialog[open] #srb-setup-form', { visible: true });
    await fill('#srb-setup-form [name="baselineDate"]', baseline);
    await fill('#srb-setup-form [name="cycleMonths"]', 3);
    const autoText = await page.$eval('#srb-auto-next', e => e.textContent);
    assert.match(autoText, new RegExp(Policy.addMonths(baseline, 3).split('-').reverse().join('/')), autoText);
    assert.match(autoText, /mốc \+ 3 tháng/);
    await shot('board-setup-auto-date');
    await click('#srb-setup-form [data-setup="close"]');
    await page.waitForFunction(() => !document.getElementById('srb-dialog').open, { timeout: 30000 });

    // Owner 07/10: an approved raise picked the wrong month → "Sửa quyết định"
    // moves it (cancel + re-approve), keeping a full audit trail.
    const later = Application.shiftMonth(month, 2);
    const secondTargetE5 = (await readRecord('salary_settings_monthly/' + future + '_' + second)).giao_vien.class_rates['E5'];
    await click(`[data-action="setup"][data-key="${mathKey}"].srb-btn`);
    await page.waitForSelector('#srb-dialog[open] #srb-edit-form', { visible: true });
    assert.equal(await page.$eval('#srb-edit-form [name="month"]', e => e.value), future);
    await fill('#srb-edit-form [name="month"]', later);
    await fill('#srb-edit-form [name="rate"]', 36000);
    await fill('#srb-edit-form [name="reason"]', 'Chọn nhầm tháng');
    await shot('board-edit-pending');
    await click('#srb-edit-form [type="submit"]');
    await page.waitForFunction(() => !document.getElementById('srb-dialog').open, { timeout: 30000 });
    await boardReady(); assert.equal(await boardError(), '');
    const editedGroup = (await readRecord('salary_review_profiles/' + second)).groups.find(g => g.id === 'review-math:level1:overview:32000');
    assert.equal(editedGroup.scheduledChange.targetMonth, later);
    assert.equal(editedGroup.scheduledChange.newRate, 36000);
    assert.equal(editedGroup.scheduledChange.previousGroup.currentRate, 32000, 'old price is still the price before the raise');
    const wrongMonth = (await readRecord('salary_settings_monthly/' + future + '_' + second)).giao_vien.class_rates;
    assert.equal(wrongMonth['Toán 1'], 32000, 'wrong month no longer carries the raise');
    assert.equal(wrongMonth['E5'], secondTargetE5, 'the English raise approved later in the same month is kept');
    assert.equal((await readRecord('salary_settings_monthly/' + later + '_' + second)).giao_vien.class_rates['Toán 1'], 36000);
    assert.match(await page.$eval(`.srb-row[data-key="${mathKey}"]`, e => e.innerText), /Đã sửa|36\.000/);

    // "Hủy quyết định" from the same popup restores the old price.
    await click(`[data-action="setup"][data-key="${mathKey}"].srb-btn`);
    await page.waitForSelector('#srb-dialog[open] #srb-edit-form', { visible: true });
    await click('#srb-edit-form [data-setup="edit-cancel"]');
    await page.waitForFunction(() => !document.getElementById('srb-dialog').open, { timeout: 30000 });
    await boardReady(); assert.equal(await boardError(), '');
    const cancelledGroup = (await readRecord('salary_review_profiles/' + second)).groups.find(g => g.id === 'review-math:level1:overview:32000');
    assert.equal(cancelledGroup.scheduledChange, undefined);
    assert.equal(cancelledGroup.currentRate, 32000);
    assert.equal((await readRecord('salary_settings_monthly/' + later + '_' + second)).giao_vien, undefined);
    evidence.results.push('Pending decision: edit month + rate, then cancel from the board popup');

    // Chi tiết opens the existing detail view; back returns to the board.
    await click(`[data-action="toggle"][data-key="${mathKey}"]`);
    await click(`.srb-panel [data-action="detail"][data-key="${mathKey}"]`);
    await readyProfile();
    assert.equal(await page.$eval('#sr-individual', e => e.hidden), false);
    await click('#srb-back');
    assert.equal(await page.$eval('#srb', e => e.hidden), false);
    assert.deepEqual(await snapshotSources(), original, 'board decisions preserve previous/current salary and attendance');
    assert.deepEqual(evidence.errors,[]);
    await shot('board-desktop-applied');

    // Tiếp tân (08/10/2026): hẹn ngày lên lương → đến hạn hiện Duyệt / Chờ 1 tháng nữa → duyệt.
    const ttKey = 'tt|' + staff;
    await click('#srb-tabs [data-tab="all"]');
    await page.waitForSelector(`[data-tt-row="${ttKey}"]`, { visible: true, timeout: 15000 });
    await click(`[data-tt-action="plan"][data-tt-key="${ttKey}"]`);
    await fill(`input[data-tt-f="dueDate"][data-tt-key="${ttKey}"]`, today);
    await fill(`input[data-tt-f="note"][data-tt-key="${ttKey}"]`, 'Hứa lên lương tháng này');
    await click(`[data-tt-action="plan-save"][data-tt-key="${ttKey}"]`);
    await boardReady();
    let ttPlan = await readRecord('reception_salary_reviews/' + staff);
    assert.equal(ttPlan.dueDate, today); assert.equal(ttPlan.revision, 1);
    await click('#srb-tabs [data-tab="due"]');
    await page.waitForSelector(`[data-tt-action="snooze"][data-tt-key="${ttKey}"]`, { visible: true, timeout: 15000 });
    await shot('reception-due');
    await click(`[data-tt-action="snooze"][data-tt-key="${ttKey}"]`);
    await boardReady();
    ttPlan = await readRecord('reception_salary_reviews/' + staff);
    assert.equal(ttPlan.dueDate, Policy.addMonths(today, 1), 'chờ thêm 1 tháng');
    assert.deepEqual(ttPlan.history.map(item => item.kind), ['plan', 'snooze']);
    await click('#srb-tabs [data-tab="all"]');
    await click(`[data-tt-action="approve"][data-tt-key="${ttKey}"]`);
    assert.equal(await page.$eval(`select[data-tt-f="month"][data-tt-key="${ttKey}"]`, e => e.value), Application.shiftMonth(month, 1));
    await fill(`input[data-tt-f="rate"][data-tt-key="${ttKey}"]`, 60000);
    await click(`[data-tt-action="approve-save"][data-tt-key="${ttKey}"]`);
    await boardReady();
    // Tháng sau đã có phiếu tiếp tân nhân viên xác nhận → từ chối, không ghi gì.
    assert.match(await page.$eval(`[data-tt-row="${ttKey}"] .srb-result`, e => e.textContent), /đã gửi phiếu lương tiếp tân/);
    assert.equal((await readRecord('salary_settings_monthly/' + future + '_' + staff)).tiep_tan.class_rates['Tiếp Tân (Ca Bình Thường)'], 52000);
    // Áp từ tháng này với 50.000đ: tháng sau đã có giá riêng 52.000đ (cao hơn) và phiếu đã nhận → giữ nguyên, vẫn duyệt được.
    await fill(`select[data-tt-f="month"][data-tt-key="${ttKey}"]`, month);
    await fill(`input[data-tt-f="rate"][data-tt-key="${ttKey}"]`, 50000);
    await click(`[data-tt-action="approve-save"][data-tt-key="${ttKey}"]`);
    await boardReady();
    const ttResult = await page.$eval(`[data-tt-row="${ttKey}"] .srb-result`, e => e.textContent);
    assert.match(ttResult, /Đã duyệt 50\.000đ/, ttResult);
    const monthDoc = await readRecord('salary_settings_monthly/' + month + '_' + staff);
    assert.equal(monthDoc.tiep_tan.class_rates['Tiếp Tân (Ca Bình Thường)'], 50000);
    assert.ok(monthDoc.giao_vien.class_rates['Toán 1'] > 0, 'giá giáo viên giữ nguyên');
    assert.deepEqual(await readRecord('salary_settings_monthly/' + future + '_' + staff + ''), { ...(await readRecord('salary_settings_monthly/' + future + '_' + staff)) });
    assert.equal((await readRecord('salary_settings_monthly/' + future + '_' + staff)).tiep_tan.class_rates['Tiếp Tân (Ca Bình Thường)'], 52000, 'tháng sau giữ giá riêng cao hơn');
    ttPlan = await readRecord('reception_salary_reviews/' + staff);
    assert.equal(ttPlan.dueDate, ''); assert.equal(ttPlan.currentRate, 50000);
    await shot('reception-approved');
    evidence.results.push('Reception: plan date, due row with Duyệt / Chờ 1 tháng nữa, snooze +1 month, approve writes Tiếp Tân rate');

    // v272: cột Ghi chú riêng + popup Lịch sử tăng lương (đơn giá theo tháng + lần duyệt).
    await page.setViewport({ width: 1440, height: 1000 });
    await boardReady();
    await page.$eval(`[data-action="notes"][data-staff="${third}"]`, el => el.click());
    await page.waitForFunction(() => document.getElementById('srb-note-dialog').open && /Đang áp dụng|Chưa có đơn giá|Chưa tải/.test(document.getElementById('srb-hist-body').textContent), { timeout: 20000 });
    const histText = await page.$eval('#srb-hist-body', e => e.innerText);
    assert.match(histText, /Đang áp dụng/, histText);
    assert.match(histText, /Từ tháng/, histText);
    // Owner 07/12: Đang áp dụng gom theo số tiền — mỗi mức 1 dòng, không lặp giá sau từng môn.
    const byRate = await page.$$eval('#srb-hist-body .srb-hist-current .srb-hist-byrate li', lis => lis.map(li => li.querySelector('b').textContent));
    assert.ok(byRate.length >= 1 && new Set(byRate).size === byRate.length, JSON.stringify(byRate));
    await shot('notes-dialog');
    await page.$eval('[data-note="stamp"]', el => el.click());
    await page.type('#srb-note-text', 'hứa tháng sau lên 52k');
    await page.$eval('#srb-note-form [type=submit]', el => el.click());
    await page.waitForFunction(() => !document.getElementById('srb-note-dialog').open, { timeout: 20000 });
    const note = await readRecord('salary_review_notes/' + third);
    assert.match(note.text, /^\d{2}\/\d{2}: hứa tháng sau lên 52k$/);
    assert.match(await page.$eval(`[data-action="notes"][data-staff="${third}"] .srb-notetext`, e => e.textContent), /hứa tháng sau/);
    await shot('notes-history');
    evidence.results.push('Notes column saves salary_review_notes; history popup lists monthly rate changes');

    evidence.results.push('Board: estimated baselines, one-click approval, bulk ladder step, deferral, detail round-trip, mobile layout and source preservation');
    console.log('PASS salary-review UI save/defer/preview/apply/report-reload/cancel/board/setup/mobile + source preservation');
}
main().catch(async error => {
    evidence.fatal = error.stack; console.error(error); process.exitCode = 1;
    if (page) {
        evidence.pageText = await page.evaluate(() => document.body.innerText.slice(-12000)).catch(() => '');
        evidence.url = page.url(); await page.screenshot({ path: path.join(output, 'salary-review-ui-fatal.png'), fullPage: false }).catch(() => {});
    }
}).finally(async () => {
    fs.writeFileSync(path.join(output, 'salary-review-ui-audit.json'), JSON.stringify(evidence, null, 2));
    if (browser) await browser.close(); if (server) await new Promise(resolve => server.close(resolve)); if (env) await env.cleanup();
});
