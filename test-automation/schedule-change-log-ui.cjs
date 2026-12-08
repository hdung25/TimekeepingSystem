'use strict';
// Real-browser check of "Nhật ký sửa lịch" (v294, no Firebase): owner-only button, week list
// newest first, day/person filters, flags (deleted day, past-day edit, forged _updatedBy).
// Optional screenshots: SHOTS=<dir>.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const puppeteer = require('puppeteer-core');

const root = path.resolve(__dirname, '..');
const moduleSource = fs.readFileSync(path.join(root, 'js/schedule-change-log.js'), 'utf8');
const css = fs.readFileSync(path.join(root, 'css/app-ui.css'), 'utf8');
const shots = process.env.SHOTS || '';

(async () => {
    const executablePath = ['C:/Program Files/Google/Chrome/Application/chrome.exe',
        'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(file => fs.existsSync(file));
    const browser = await puppeteer.launch({ executablePath, headless: true, args: ['--no-sandbox'] });
    try {
        for (const viewport of [{ width: 1280, height: 900 }, { width: 390, height: 844, isMobile: true, hasTouch: true }]) {
            for (const role of ['assistant', 'admin']) {
                const page = await browser.newPage();
                await page.setViewport(viewport);
                const errors = [];
                page.on('pageerror', error => errors.push(error.message));
                page.on('console', message => { if (message.type() === 'error' && !/Failed to load resource/.test(message.text())) errors.push(message.text()); });
                await page.setRequestInterception(true);
                page.on('request', request => {
                    if (request.isNavigationRequest()) request.respond({ contentType: 'text/html; charset=utf-8', body:
                        `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style></head><body style="font-family:system-ui"><button id="btn-schedule-change-log" style="display:none">Nhật ký sửa</button></body></html>` });
                    else request.abort();
                });
                await page.goto('http://change-log.invalid/');
                await page.evaluate(role => {
                    localStorage.clear();
                    localStorage.setItem('currentRole', JSON.stringify([role]));
                    window.currentBranch = 'cs1';
                    window.currentWeekStart = new Date(2026, 11, 14);
                    window.queries = [];
                    window.toasts = [];
                    const at = text => ({ toDate: () => new Date(text) });
                    const docs = [
                        { id: 'a', data: { dateId: 'cs1__2026-12-15', dateKey: '2026-12-15', at: at('2026-12-08T10:38:02+07:00'), kind: 'update', authType: 'service_account', authUid: '', lines: ['Tối 2 · Thêm Kèm 1:1 tại nhà 19:45–21:00 · Phùng Thị Thanh Thảo'], rowsJson: JSON.stringify({ before: {}, after: { k: { lop: 'Kèm 1:1 tại nhà', start: '19:45', end: '21:00', gvList: [{ name: 'Phùng Thị Thanh Thảo' }] } } }) } },
                        { id: 'b', data: { dateId: 'cs1__2026-12-14', dateKey: '2026-12-14', at: at('2026-12-08T07:58:49+07:00'), kind: 'update', authType: 'app_user', authUid: 'u1', actorUserId: 'nv_giau', actorName: 'Nguyễn Thị Ngọc Giàu', actorRoles: ['assistant'], claimedBy: 'nv_giau', lines: ['Thêm Tối 2 · Kèm 1:1 tại nhà 19:45–21:00 · Nguyễn Phan Thanh Nhàn'] } },
                        { id: 'r', data: { scope: 'reception', dateId: 'reception:cs1__2026-12-14', dateKey: '2026-12-14', at: at('2026-12-17T09:00:00+07:00'), kind: 'update', authType: 'app_user', actorName: 'Văn Thị Ngọc Thuý', actorRoles: ['senior_assistant'], lines: ['T2 14/12 · Chiều: bỏ Lê Thu Ngân 14:00–18:00', 'T6 18/12 · Chiều: thêm Vy 14:00–18:00'], changes: [{ type: 'remove', section: 'afternoon', day: 'mon' }, { type: 'add', section: 'afternoon', day: 'fri' }], rowsJson: '{}' } },
                        { id: 's', data: { scope: 'settings', dateId: 'settings:system', dateKey: '2026-12-10', at: at('2026-12-10T08:00:00+07:00'), kind: 'update', authType: 'app_user', actorName: 'Chủ', actorRoles: ['admin'], lines: ['Ngày nghỉ 02/12/2026: nghỉ cả ngày', 'Cài đặt gpsCS1Radius: 100 → 500'], changes: [{ type: 'add', date: '2026-12-02' }, { type: 'setting', key: 'gpsCS1Radius' }] } },
                        { id: 'c', data: { dateId: 'cs1__2026-12-16', dateKey: '2026-12-16', at: at('2026-12-17T09:00:00+07:00'), kind: 'delete', authType: 'app_user', authUid: 'u2', actorUserId: 'nv_x', actorName: 'Người Khác', actorRoles: ['assistant'], claimedBy: 'nv_giau', claimMismatch: true, lines: ['XOÁ lịch riêng của ngày', 'Đã có 2 lớp: E4 18:00, E5 18:00'] } }
                    ];
                    window.db = { collection: name => ({ where: (field, op, values) => ({ get: async () => {
                        queries.push([name, field, op, values]);
                        const wanted = op === 'in' ? values : [values];
                        return { docs: docs.filter(doc => wanted.includes(doc.data.dateId)).map(doc => ({ id: doc.id, data: () => doc.data })) };
                    } }) }) };
                    window.UIService = { toast: (text, type) => toasts.push([type, text]) };
                }, role);
                await page.addScriptTag({ content: moduleSource });
                const visible = await page.$eval('#btn-schedule-change-log', el => el.style.display);
                if (role === 'assistant') {
                    assert.equal(visible, 'none', 'scheduler never sees the log button');
                    await page.evaluate(() => { openScheduleChangeLog(); });
                    assert.equal(await page.$('.ch-backdrop'), null);
                    assert.match((await page.evaluate(() => window.toasts))[0][1], /Chỉ Admin/);
                    assert.deepEqual(await page.evaluate(() => window.queries), []);
                    assert.deepEqual(errors, []);
                    await page.close();
                    continue;
                }
                assert.equal(visible, 'flex');
                await page.evaluate(() => { openScheduleChangeLog(); });
                await page.waitForSelector('.cl-entry');
                const query = (await page.evaluate(() => window.queries))[0];
                assert.deepEqual(query.slice(0, 3), ['schedule_change_log', 'dateId', 'in']);
                assert.equal(query[3].length, 7);
                assert.equal(query[3][0], 'cs1__2026-12-14');
                const text = await page.$eval('[data-cl-list]', el => el.innerText);
                const order = ['Người Khác', 'Script quản trị', 'Nguyễn Thị Ngọc Giàu'].map(name => text.indexOf(name));
                assert.ok(order.every(index => index >= 0) && order[0] < order[1] && order[1] < order[2], 'newest first\n' + text);
                assert.match(text, /Máy khai người sửa là "nv_giau" nhưng tài khoản thật là Người Khác/);
                assert.match(text, /Xoá cả ngày/);
                assert.match(text, /ngày ĐÃ QUA/);
                assert.match(text, /Xoá lịch riêng lịch T4 16\/12/);
                if (shots) await page.screenshot({ path: path.join(shots, `change-log-${viewport.width}.png`), fullPage: false });
                await page.select('[data-cl-actor]', 'Nguyễn Thị Ngọc Giàu');
                assert.equal(await page.$$eval('.cl-entry', els => els.length), 1);
                await page.select('[data-cl-actor]', '');
                await page.select('[data-cl-day]', '2026-12-15');
                assert.match(await page.$eval('[data-cl-list]', el => el.innerText), /Phùng Thị Thanh Thảo/);
                assert.equal(await page.$$eval('.cl-entry', els => els.length), 1);
                await page.select('[data-cl-day]', '2026-12-18');
                assert.match(await page.$eval('[data-cl-list]', el => el.innerText), /Chưa có thay đổi/);
                // Lịch tiếp tân tuần đang xem: ô lọc ngày ẩn, cờ "ngày đã qua" chỉ cho T2 14/12.
                await page.select('[data-cl-scope]', 'reception');
                await page.waitForFunction(() => /Thuý/.test(document.querySelector('[data-cl-list]').innerText));
                assert.equal(await page.$eval('[data-cl-day]', el => el.hidden), true);
                const reception = await page.$eval('[data-cl-list]', el => el.innerText);
                assert.match(reception, /Sửa Lịch tiếp tân tuần 14\/12/);
                assert.match(reception, /ngày ĐÃ QUA \(T2 14\/12\)/);
                assert.doesNotMatch(reception, /T6 18\/12\)/);
                assert.match(reception, /Đã lưu bản trước khi sửa/);
                assert.deepEqual((await page.evaluate(() => window.queries)).at(-1).slice(1), ['dateId', '==', 'reception:cs1__2026-12-14']);
                if (shots) await page.screenshot({ path: path.join(shots, `change-log-${viewport.width}-reception.png`), fullPage: false });
                await page.select('[data-cl-scope]', 'office');
                await page.waitForFunction(() => /Chưa có thay đổi/.test(document.querySelector('[data-cl-list]').innerText));
                await page.select('[data-cl-scope]', 'settings');
                await page.waitForFunction(() => /Ngày nghỉ 02\/12/.test(document.querySelector('[data-cl-list]').innerText));
                const settings = await page.$eval('[data-cl-list]', el => el.innerText);
                assert.match(settings, /Đổi ngày nghỉ của ngày ĐÃ QUA \(T4 02\/12\)/);
                assert.match(settings, /Đổi cài đặt hệ thống/);
                assert.deepEqual((await page.evaluate(() => window.queries)).at(-1).slice(1), ['dateId', '==', 'settings:system']);
                await page.select('[data-cl-scope]', 'teaching');
                await page.waitForFunction(() => document.querySelectorAll('.cl-entry').length === 3);
                assert.equal(await page.$eval('[data-cl-day]', el => el.hidden), false);
                await page.keyboard.press('Escape');
                assert.equal(await page.$('.ch-backdrop'), null);
                assert.deepEqual(errors, []);
                console.log(`PASS change log ${viewport.width}px: owner-only, newest first, flags, filters, reception/office/settings scopes`);
                await page.close();
            }
        }
    } finally {
        await browser.close();
    }
})().catch(error => { console.error(error); process.exitCode = 1; });
