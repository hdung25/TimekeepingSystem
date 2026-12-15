'use strict';
// Emulator UI flow (v302, chị Diễm 15/12/2026 "cho chị nút tra… lướt tên loạn não"):
// popup Đổi lớp / Chuyển giáo viên — ô "Lớp đích" và "GV tiếp quản lớp nguồn" gõ để tìm
// (không dấu, thứ tự từ tùy ý), ↑↓ Enter chọn, cảnh báo GV trùng giờ, gõ mà chưa chọn thì
// không lưu; lưu bàn giao ghi đúng GV vào cả lớp nguồn và lớp đích, lớp khác không đổi.
// Đồng thời bảng "Chọn GV thay cho …" có ô tìm riêng.
// Chạy: firebase emulators:exec --only auth,firestore --project demo-timekeeping
//       --config ../firebase.browser.json "node teacher-transfer-search-ui.cjs"
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const puppeteer = require('puppeteer-core');
const { initializeTestEnvironment } = require('@firebase/rules-unit-testing');
const root = path.resolve(__dirname, '..');
const password = 'LocalFixtureOnly-20260905';
const emulatorHost = process.env.FIRESTORE_EMULATOR_HOST;
const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
const shotDir = process.env.SHOT_DIR || '';
const shot = async (page, name) => { if (shotDir) await page.screenshot({ path: path.join(shotDir, name + '.png') }); };
const dateKey = new Date(Date.now() + 7 * 3600000 + 86400000).toISOString().slice(0, 10);
const scheduleId = `cs1__${dateKey}`;
const teacher = (id, name) => ({ id, username: id.replace(/-/g, ''), name, roles: ['teacher'] });
const users = [
    { id: 'fixture-admin', username: 'fixtureadmin', name: 'Fixture Admin', roles: ['admin'] },
    teacher('gv-yen', 'Nguyễn Ngọc Mỹ Yến'),
    teacher('gv-ngan', 'Lê Võ Thanh Ngân'),
    teacher('gv-busy', 'Phạm Thị Trúc My'),
    teacher('gv-giau', 'Nguyễn Thị Ngọc Giàu'),
    teacher('gv-huy', 'Quang Huy'),
    teacher('gv-anh', 'Lê Ngọc Anh'),
    teacher('gv-dung', 'Hà Huy Dũng')
];
const row = (shiftId, lop, phong, id, name) => ({
    shiftId, start: '18:00', end: '19:30', lop, lopId: 'fixture-subject', phong,
    gvId: id, gv: name, gvList: [{ id, name }], registeredTeachers: []
});

async function main() {
    for (const host of [emulatorHost, authHost]) assert.match(host || '', /^127\.0\.0\.1:\d+$/, 'Local emulators required');
    const env = await initializeTestEnvironment({ projectId: 'demo-timekeeping', firestore: { rules: fs.readFileSync(path.join(root, 'firestore.rules'), 'utf8') } });
    let browser, server;
    try {
        await env.clearFirestore();
        await fetch(`http://${authHost}/emulator/v1/projects/demo-timekeeping/accounts`, { method: 'DELETE' });
        for (const user of users) {
            const response = await fetch(`http://${authHost}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fixture`, {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email: user.username + '@tuduytre.com', password, returnSecureToken: true })
            });
            assert.equal(response.ok, true);
            user.authUid = (await response.json()).localId;
        }
        await env.withSecurityRulesDisabled(async c => {
            const db = c.firestore();
            for (const u of users) {
                await db.collection('users').doc(u.id).set({ ...u, role: u.roles[0] });
                await db.collection('user_roles').doc(u.authUid).set({ userId: u.id, username: u.username, role: u.roles[0], roles: u.roles });
                const { authUid, ...publicUser } = u;
                await db.collection('staff_directory').doc(u.id).set({ ...publicUser, role: u.roles[0] });
            }
            await db.collection('settings').doc('system').set({ gpsCS1Lat: 10, gpsCS1Lng: 106, gpsCS1Radius: 200 });
            await db.collection('subjects').doc('fixture-subject').set({ name: 'Fixture class', rate: 100000 });
            await db.collection('schedules').doc(scheduleId).set({
                evening1: [
                    row('fx-source', 'Mover 1', 'P10', 'gv-yen', 'Nguyễn Ngọc Mỹ Yến'),
                    row('fx-target', 'E8', 'P17', 'gv-ngan', 'Lê Võ Thanh Ngân'),
                    row('fx-busy', 'E9', 'P18', 'gv-busy', 'Phạm Thị Trúc My')
                ],
                evening2: [{ ...row('fx-later', 'Kids 2', 'P2', 'gv-huy', 'Quang Huy'), start: '19:30', end: '21:00', note: 'Must survive' }]
            });
        });
        server = http.createServer((req, res) => {
            const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
            const file = path.resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
            if (!file.startsWith(root + path.sep) || !/\.(html|js|css|png|jpg|jpeg|svg|ico|json|woff2?|ttf)$/i.test(file) || /node_modules|\/\./.test(pathname)) { res.writeHead(403); res.end(); return; }
            try {
                let body = fs.readFileSync(file);
                if (pathname === '/js/firebase-config.js') {
                    body = body.toString().replace(/projectId: "[^"]+"/, 'projectId: "demo-timekeeping"')
                        .replace('window.auth = firebase.auth();', `window.auth = firebase.auth();\nwindow.auth.useEmulator('http://${authHost}', {disableWarnings:true});\nwindow.db.useEmulator('127.0.0.1', ${emulatorHost.split(':')[1]});`);
                }
                if (pathname === '/service-worker.js') body = 'self.addEventListener("install",()=>self.skipWaiting());';
                const type = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' }[path.extname(file)] || 'application/octet-stream';
                res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' }); res.end(body);
            } catch (_) { res.writeHead(404); res.end(); }
        });
        await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
        const origin = `http://127.0.0.1:${server.address().port}`;
        browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--no-sandbox'] });
        const page = await browser.newPage();
        await page.setViewport({ width: 1280, height: 900 });
        await page.emulateTimezone('Asia/Ho_Chi_Minh');
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        page.on('dialog', d => d.accept());
        await page.setRequestInterception(true);
        page.on('request', req => {
            const url = new URL(req.url());
            const sdk = /^\/firebasejs\/12\.18\.0\/(firebase-[a-z-]+-compat\.js)$/.exec(url.pathname);
            if (url.hostname === 'www.gstatic.com' && sdk) {
                req.respond({ status: 200, contentType: 'text/javascript', body: fs.readFileSync(path.join(__dirname, 'node_modules/firebase', sdk[1])) }); return;
            }
            if (/googleapis\.com$/.test(url.hostname)) { req.abort(); return; }
            if (!['localhost', '127.0.0.1'].includes(url.hostname)) {
                req.respond({ status: 200, contentType: req.resourceType() === 'stylesheet' ? 'text/css' : 'text/javascript', body: '' }); return;
            }
            req.continue();
        });
        await page.goto(origin + '/index.html', { waitUntil: 'domcontentloaded' });
        await page.type('#username', 'fixtureadmin');
        await page.type('#password', password);
        await Promise.all([page.waitForNavigation({ waitUntil: 'domcontentloaded' }), page.click('#login-form button[type="submit"]')]);
        await page.goto(origin + '/lich-lam.html', { waitUntil: 'domcontentloaded', timeout: 60000 });
        await page.waitForFunction(() => window.__TDT_CORE_BOOTSTRAP_READY__ === true, { timeout: 30000 });
        await page.evaluate(date => { goToDatePickerDate(date); }, dateKey);
        const sourceCell = 'tr[data-row-locator*="fx-source"] [data-field="gv"] .gv-multi-btn';
        await page.waitForSelector(sourceCell, { timeout: 30000 });
        await page.waitForFunction(() => Array.isArray(window._teacherList) && window._teacherList.some(item => item.id === 'gv-giau'), { timeout: 30000 });
        await page.click(sourceCell);
        await page.waitForSelector('#gv-picker-overlay', { visible: true, timeout: 30000 });
        await page.waitForSelector('[data-action="open-transfer"]', { visible: true, timeout: 30000 });

        // ---- Bảng "Chọn GV thay cho …" có ô tìm riêng (đánh dấu GV chính vắng → Chọn GV thay).
        // Admin: chỉ ghi nghỉ được sau khi popup đối chiếu xong dữ liệu công → bấm lại tới khi nhận.
        const pickButton = '[data-action="pick-replacement"][data-teacher-id="gv-yen"]';
        for (let attempt = 0; attempt < 40 && !(await page.$(pickButton)); attempt += 1) {
            await page.$eval('[data-action="set-status"][data-teacher-id="gv-yen"][data-status="VP"]', el => el.click());
            await new Promise(resolve => setTimeout(resolve, 500));
        }
        await page.waitForSelector(pickButton, { visible: true, timeout: 5000 });
        await page.$eval('[data-action="pick-replacement"][data-teacher-id="gv-yen"]', el => el.click());
        await page.waitForSelector('[data-action="replacement-search"]', { visible: true });
        const candidateNames = await page.$$eval('.replacement-candidate', cards => cards.map(card => card.querySelector('strong').textContent));
        const anhIndex = candidateNames.indexOf('Lê Ngọc Anh');
        const giauIndex = candidateNames.indexOf('Nguyễn Thị Ngọc Giàu');
        const huyIndex = candidateNames.indexOf('Quang Huy');
        assert.ok(anhIndex >= 0 && anhIndex < giauIndex && giauIndex < huyIndex, 'GV thay xếp theo tên: Anh < Giàu < Huy — ' + candidateNames.join(', '));
        await page.type('[data-action="replacement-search"]', 'ngoc giau');
        const visibleCandidates = await page.$$eval('.replacement-candidate', cards => cards.filter(card => !card.hidden).map(card => card.querySelector('strong').textContent));
        assert.deepEqual(visibleCandidates, ['Nguyễn Thị Ngọc Giàu'], 'tìm "ngoc giau" không dấu chỉ còn Giàu');
        await shot(page, '0-gv-thay-search');
        const busyText = await page.$eval('.replacement-candidate[data-substitute-id="gv-busy"] small', el => el.textContent);
        assert.match(busyText, /Trùng giờ: E9 18:00–19:30/, 'GV đang dạy lớp khác cùng giờ được nhắc');
        await page.keyboard.press('Enter');
        await page.waitForFunction(() => /Đã có GV thay · Nguyễn Thị Ngọc Giàu/.test(document.querySelector('#gv-picker-overlay')?.innerText || ''), { timeout: 10000 });
        console.log('PASS Chọn GV thay: ô tìm không dấu, xếp theo tên, nhắc trùng giờ, Enter chọn');
        // Trả lại trạng thái Đang dạy để thử popup chuyển lớp từ đầu (chưa lưu gì).
        await page.$eval('[data-action="set-status"][data-teacher-id="gv-yen"][data-status="ACTIVE"]', el => el.click());
        let stored;
        await env.withSecurityRulesDisabled(async c => { stored = (await c.firestore().collection('schedules').doc(scheduleId).get()).data(); });
        assert.equal(stored.evening1[0].gvId, 'gv-yen', 'chưa bấm Lưu thì Firestore chưa đổi');

        // ---- Popup Đổi lớp / Chuyển giáo viên
        await page.$eval('[data-action="open-transfer"]', el => el.click());
        await page.waitForSelector('#teacher-transfer-overlay', { visible: true });
        const replacementSearch = '[data-transfer-picker="replacement"] [data-action="transfer-picker-search"]';
        const targetSearch = '[data-transfer-picker="target"] [data-action="transfer-picker-search"]';
        assert.equal(await page.$eval(replacementSearch, el => el.disabled), true, 'GV tiếp quản khóa khi chưa chọn Bàn giao');
        assert.equal(await page.$eval('[data-action="transfer-target"]', el => el.value), '', 'nhiều lớp đích thì không chọn sẵn lớp đầu');

        // Lớp đích: gõ "e8" → còn 1 lớp, Enter chọn.
        await page.click(targetSearch);
        await page.waitForSelector('[data-transfer-picker="target"] [data-picker-list]:not([hidden])');
        await page.type(targetSearch, 'e8');
        const targetVisible = await page.$$eval('[data-transfer-picker="target"] .transfer-picker-item', items => items.filter(i => !i.hidden).map(i => i.dataset.label));
        assert.deepEqual(targetVisible, ['E8 · 18:00–19:30']);
        await page.keyboard.press('Enter');
        assert.equal(await page.$eval('[data-action="transfer-target"]', el => el.value), 'evening1::1');
        assert.equal(await page.$eval('[data-transfer-picker="target"] [data-picker-list]', el => el.hidden), true, 'chọn xong thì danh sách đóng');

        // Bàn giao → con trỏ sang ô GV tiếp quản, danh sách mở, xếp theo tên.
        await page.select('[data-action="transfer-source-action"]', 'handoff');
        await page.waitForFunction(sel => document.activeElement === document.querySelector(sel), {}, replacementSearch);
        await page.waitForSelector('[data-transfer-picker="replacement"] [data-picker-list]:not([hidden])');
        const replacementNames = await page.$$eval('[data-transfer-picker="replacement"] .transfer-picker-item', items => items.map(i => i.dataset.label));
        assert.ok(!replacementNames.includes('Nguyễn Ngọc Mỹ Yến'), 'GV đang chuyển không nằm trong danh sách tiếp quản');
        assert.ok(replacementNames.indexOf('Lê Ngọc Anh') < replacementNames.indexOf('Hà Huy Dũng') &&
            replacementNames.indexOf('Hà Huy Dũng') < replacementNames.indexOf('Nguyễn Thị Ngọc Giàu'), 'xếp theo tên: ' + replacementNames.join(', '));
        await shot(page, '1-replacement-list-open');
        const busyWarn = await page.$eval('[data-transfer-picker="replacement"] .transfer-picker-item[data-value="gv-busy"] em', el => el.textContent);
        assert.match(busyWarn, /trùng giờ: E9 18:00–19:30/);

        // Gõ mà không chọn → không lưu, Firestore không đổi.
        await page.type(replacementSearch, 'zzz');
        assert.equal(await page.$eval('[data-transfer-picker="replacement"] [data-picker-empty]', el => el.hidden), false, 'không khớp thì báo không tìm thấy');
        await page.type('[data-action="transfer-reason"]', 'Fixture: GV chuyển sang E8 theo phân công');
        await page.$eval('[data-action="submit-transfer"]', el => el.click());
        await new Promise(resolve => setTimeout(resolve, 800));
        assert.ok(await page.$('#teacher-transfer-overlay'), 'popup vẫn mở khi chưa chọn tên');
        await env.withSecurityRulesDisabled(async c => { stored = (await c.firestore().collection('schedules').doc(scheduleId).get()).data(); });
        assert.equal(stored.evening1[0].gvId, 'gv-yen', 'gõ chữ chưa chọn thì không được lưu');
        assert.equal(await page.evaluate(sel => document.activeElement === document.querySelector(sel), replacementSearch), true, 'con trỏ quay về ô GV tiếp quản');

        // Xóa chữ, gõ "giau" không dấu → chỉ còn Giàu; bấm chọn.
        await page.$eval(replacementSearch, el => { el.value = ''; el.dispatchEvent(new Event('input', { bubbles: true })); });
        await page.type(replacementSearch, 'giau');
        await shot(page, '2-replacement-search-giau');
        const giauOnly = await page.$$eval('[data-transfer-picker="replacement"] .transfer-picker-item', items => items.filter(i => !i.hidden).map(i => i.dataset.value));
        assert.deepEqual(giauOnly, ['gv-giau']);
        await page.click('[data-transfer-picker="replacement"] .transfer-picker-item[data-value="gv-giau"]');
        assert.equal(await page.$eval('[data-action="transfer-replacement"]', el => el.value), 'gv-giau');
        assert.equal(await page.$eval(replacementSearch, el => el.value), 'Nguyễn Thị Ngọc Giàu');

        // Đổi sang Vắng có phép → ô tiếp quản bị khóa và xóa lựa chọn; quay lại Bàn giao rồi chọn lại bằng phím.
        await page.select('[data-action="transfer-source-action"]', 'absence-vp');
        assert.equal(await page.$eval('[data-action="transfer-replacement"]', el => el.value), '');
        assert.equal(await page.$eval(replacementSearch, el => el.disabled), true);
        await page.select('[data-action="transfer-source-action"]', 'handoff');
        await page.waitForFunction(sel => document.activeElement === document.querySelector(sel), {}, replacementSearch);
        await page.type(replacementSearch, 'ngoc gia');
        await page.keyboard.press('Enter');
        assert.equal(await page.$eval('[data-action="transfer-replacement"]', el => el.value), 'gv-giau');

        await page.$eval('[data-action="transfer-picker-search"]', el => el.blur());
        await shot(page, '3-picked');
        if (shotDir) {
            await page.setViewport({ width: 390, height: 844 });
            await page.$eval(targetSearch, el => el.scrollIntoView());
            await shot(page, '4-mobile');
            await page.setViewport({ width: 1280, height: 900 });
        }
        // Lưu → lớp nguồn: Giàu tiếp quản; lớp đích: Yến là GV chính; lớp khác giữ nguyên.
        await page.$eval('[data-action="submit-transfer"]', el => el.click());
        await page.waitForFunction(() => !document.getElementById('teacher-transfer-overlay'), { timeout: 30000 });
        await env.withSecurityRulesDisabled(async c => { stored = (await c.firestore().collection('schedules').doc(scheduleId).get()).data(); });
        const source = stored.evening1.find(r => r.shiftId === 'fx-source');
        const target = stored.evening1.find(r => r.shiftId === 'fx-target');
        const busy = stored.evening1.find(r => r.shiftId === 'fx-busy');
        const later = stored.evening2.find(r => r.shiftId === 'fx-later');
        assert.deepEqual((source.gvList || []).map(t => t.id), ['gv-giau'], 'lớp nguồn: Giàu tiếp quản');
        assert.ok((target.gvList || []).map(t => t.id).includes('gv-yen'), 'lớp đích: Yến là GV chính');
        assert.ok((target.gvList || []).map(t => t.id).includes('gv-ngan'), 'lớp đích: GV cũ vẫn còn');
        assert.deepEqual(busy.gvList.map(t => t.id), ['gv-busy'], 'lớp E9 không đổi');
        assert.equal(later.note, 'Must survive');
        assert.deepEqual(later.gvList.map(t => t.id), ['gv-huy'], 'ca khác không đổi');
        console.log('PASS Đổi lớp: tìm lớp đích + GV tiếp quản, chặn gõ-chưa-chọn, lưu đúng nguồn/đích');

        assert.deepEqual(errors, [], 'page errors: ' + errors.join(' | '));
        console.log('teacher-transfer-search-ui.cjs: all assertions passed');
    } finally {
        if (browser) await browser.close();
        if (server) server.close();
        await env.cleanup();
    }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
