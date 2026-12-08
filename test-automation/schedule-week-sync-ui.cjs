'use strict';
// Real-browser check of the "Tuần sau" dialog (v293, no Firebase): 7 days of next week vs the
// viewed week, sync picked days (keeps next-week-only classes unless ticked), open the week.
// Case of 08/12/2026: Thảo's Kèm tại nhà added in week 07–13/12 missing from a copied 14–20/12.
// Optional screenshots: SHOTS=<dir>.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const puppeteer = require('puppeteer-core');

const root = path.resolve(__dirname, '..');
const shiftState = fs.readFileSync(path.join(root, 'js/teacher-shift-state.js'), 'utf8');
const moduleSource = fs.readFileSync(path.join(root, 'js/schedule-carryover.js'), 'utf8');
const css = fs.readFileSync(path.join(root, 'css/app-ui.css'), 'utf8');
const shots = process.env.SHOTS || '';

(async () => {
    const executablePath = ['C:/Program Files/Google/Chrome/Application/chrome.exe',
        'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(file => fs.existsSync(file));
    const browser = await puppeteer.launch({ executablePath, headless: true, args: ['--no-sandbox'] });
    try {
        for (const viewport of [{ width: 1280, height: 900 }, { width: 390, height: 844, isMobile: true, hasTouch: true }]) {
            const page = await browser.newPage();
            await page.setViewport(viewport);
            const errors = [];
            page.on('pageerror', error => errors.push(error.message));
            page.on('console', message => { if (message.type() === 'error' && !/Failed to load resource/.test(message.text())) errors.push(message.text()); });
            await page.setRequestInterception(true);
            page.on('request', request => {
                if (request.isNavigationRequest()) request.respond({ contentType: 'text/html', body:
                    `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style></head><body style="font-family:system-ui"><button id="open">Tuần sau</button><table id="schedule-table"><tbody id="table-body"></tbody></table></body></html>` });
                else request.abort();
            });
            await page.goto('http://week-sync.invalid/');
            await page.evaluate(() => {
                localStorage.clear();
                localStorage.setItem('currentRole', JSON.stringify(['assistant']));
                localStorage.setItem('currentUserId', 'nv_giau');
                window.getLocalDateKeyFromDate = () => '2026-12-08';
                window.currentBranch = 'cs1';
                window.currentWeekStart = new Date(2026, 11, 7);
                window.calls = [];
                const t = (id, name) => ({ gvList: [{ id, name }], gvId: id, gv: name });
                const r = (lop, start, end, phong, gv, extra = {}) => ({ lop, start, end, phong, soHS: 3, note: '', shiftId: `s_${lop}_${start}_${Math.random().toString(36).slice(2, 6)}`, ...t(gv, gv), ...extra });
                const kem = (gv, extra = {}) => r('Kèm 1:1 tại nhà', '19:45', '21:00', '', gv, { note: 'Ngô Phạm Gia Linh', soHS: 1, ...extra });
                const docs = {
                    'settings/schedule_manifest_cs1': { 0: ['cs1__2026-12-06', 'cs1__2026-12-20'], 1: ['cs1__2026-12-07', 'cs1__2026-12-14'], 2: ['cs1__2026-12-08', 'cs1__2026-12-15'],
                        3: ['cs1__2026-12-09'], 4: ['cs1__2026-12-10', 'cs1__2026-12-17'], 5: ['cs1__2026-12-11'], 6: ['cs1__2026-12-12'] },
                    'schedules/cs1__2026-12-06': { morning1: [r('E2', '07:30', '09:00', 'P01', 'Thanh Thảo')], evening1: [r('E4', '17:00', '18:30', 'P03', 'Thanh Thảo')] },
                    'schedules/cs1__2026-12-20': { morning1: [r('E2', '07:30', '09:00', 'P01', 'Thanh Thảo')], evening1: [r('E4', '17:00', '18:30', 'P06', 'Thanh Thảo')] },
                    'schedules/cs1__2026-12-07': { evening1: [r('E4', '18:00', '19:30', 'P06', 'Ngọc Công')] },
                    'schedules/cs1__2026-12-14': { evening1: [r('E4', '18:00', '19:30', 'P06', 'Ngọc Công')], evening2: [kem('Thanh Nhàn')] },
                    'schedules/cs1__2026-12-08': { evening1: [r('FFS04', '18:00', '19:30', 'P09', 'Trí Hải')], evening2: [kem('Thanh Thảo')] },
                    'schedules/cs1__2026-12-15': { evening1: [r('FFS04', '18:00', '19:30', 'P09', 'test', { gvThayTeList: [{ id: 'sub', name: 'Người thay' }] }), r('FFSO4', '18:00', '19:30', 'P09', 'Thu Thuỷ')], evening2: [r('Pre I3', '19:30', '21:00', '', 'Mỹ Yến')] },
                    'schedules/cs1__2026-12-09': { evening2: [kem('Thanh Nhàn')] },
                    'schedules/cs1__2026-12-10': { evening2: [kem('Thanh Thảo')] },
                    'schedules/cs1__2026-12-17': { evening2: [] },
                    'schedules/cs1__2026-12-11': { evening2: [kem('Thanh Thảo')] },
                    'schedules/cs1__2026-12-12': { evening2: [kem('Thanh Thảo')] }
                };
                window.fakeDocs = docs;
                const copy = value => (value == null ? value : JSON.parse(JSON.stringify(value)));
                const ref = (collection, id) => ({ path: `${collection}/${id}`,
                    get: async () => ({ exists: !!docs[`${collection}/${id}`], data: () => copy(docs[`${collection}/${id}`]) }) });
                window.db = {
                    collection: collection => ({ doc: id => ref(collection, id) }),
                    runTransaction: async fn => fn({ get: reference => reference.get(),
                        set: (reference, data) => { calls.push(['set', reference.path]); docs[reference.path] = copy(data); } })
                };
                window.firebase = { firestore: { FieldValue: { serverTimestamp: () => new Date().toISOString() } } };
                window.UIService = { toast: (text, type) => calls.push(['toast', type, text]) };
                window.DBService = { isScheduleInheritanceStop: data => !!(data && data._inheritanceStop), _invalidate: () => {} };
                window.beginScheduleMutation = () => true;
                window.finishScheduleMutation = async () => { calls.push(['finish']); };
                window.renderTable = () => calls.push(['render']);
                window.changeWeek = offset => calls.push(['changeWeek', offset]);
            });
            await page.addScriptTag({ content: shiftState });
            await page.addScriptTag({ content: moduleSource });
            await page.evaluate(() => { openScheduleWeekSync(); });
            await page.waitForSelector('.sw-days');
            const text = await page.$eval('[data-sw-list]', el => el.innerText);
            assert.match(text, /T2 14\/12[\s\S]*Chỉ khác ở 1 lớp riêng/, text);
            assert.match(text, /T3 15\/12[\s\S]*khác T3 08\/12 \d+ chỗ \+ 2 lớp riêng/, text);
            assert.match(text, /T4 16\/12[\s\S]*Tự theo lịch T4 09\/12/);
            assert.match(text, /T5 17\/12[\s\S]*khác T5 10\/12/);
            assert.match(text, /T6 18\/12[\s\S]*Tự theo lịch T6 11\/12/);
            assert.match(text, /CN 20\/12[\s\S]*khác CN 13\/12/, 'the viewed day is named even when it inherits 06/12');
            const picked = await page.$$eval('[data-sw-pick]', inputs => inputs.map(input => [input.dataset.swPick, input.checked]));
            assert.deepEqual(picked, [['0', false], ['1', true], ['3', true], ['6', true]], 'only days with real changes are pre-ticked');
            assert.match(await page.$eval('[data-sw-apply]', el => el.textContent), /Đồng bộ 3 ngày/);
            assert.match(await page.$eval('[data-sw-open]', el => el.textContent), /Mở tuần 14\/12 – 20\/12/);
            // Chi tiết T3: thêm Kèm Thảo, đổi GV FFS04; FFSO4 + Pre I3 là lớp riêng (giữ, chưa tích bỏ).
            await page.click('[data-sw-toggle="1"]');
            const detail = await page.$eval('[data-sw-detail="1"]', el => el.innerText);
            assert.match(detail, /Thêm:\s*Kèm 1:1 tại nhà · 19:45–21:00 · Thanh Thảo/);
            assert.match(detail, /FFS04: GV test → Trí Hải/);
            assert.match(detail, /Bỏ Tối - Ca 1 · FFSO4/);
            assert.match(detail, /đổi GV chính nên bỏ GV thay/);
            if (shots) await page.screenshot({ path: path.join(shots, `week-sync-${viewport.width}.png`), fullPage: false });
            // Tích bỏ FFSO4 (trùng tên do gõ nhầm), giữ Pre I3; bỏ chọn CN.
            await page.click('[data-sw-drop="1"][value="evening1:1"]');
            await page.click('[data-sw-pick="6"]');
            assert.match(await page.$eval('[data-sw-apply]', el => el.textContent), /Đồng bộ 2 ngày/);
            await page.click('[data-sw-apply]');
            await page.waitForFunction(() => calls.some(call => call[0] === 'finish'));
            await page.waitForFunction(() => document.querySelector('.sw-days') && /T3 15\/12[\s\S]*Chỉ khác ở 1 lớp riêng/.test(document.querySelector('[data-sw-list]').innerText));
            const state = await page.evaluate(() => ({ calls: window.calls, d15: window.fakeDocs['schedules/cs1__2026-12-15'], d17: window.fakeDocs['schedules/cs1__2026-12-17'], d14: window.fakeDocs['schedules/cs1__2026-12-14'] }));
            assert.deepEqual(state.calls.filter(call => call[0] === 'set').map(call => call[1]), ['schedules/cs1__2026-12-15', 'schedules/cs1__2026-12-17']);
            assert.deepEqual(state.d15.evening1.map(row => `${row.lop}|${row.gv}`), ['FFS04|Trí Hải']);
            assert.deepEqual(state.d15.evening2.map(row => `${row.lop}|${row.gv}`), ['Kèm 1:1 tại nhà|Thanh Thảo', 'Pre I3|Mỹ Yến']);
            assert.deepEqual(state.d17.evening2.map(row => `${row.lop}|${row.gv}|${row.note}`), ['Kèm 1:1 tại nhà|Thanh Thảo|Ngô Phạm Gia Linh']);
            assert.deepEqual(state.d14.evening2.map(row => row.gv), ['Thanh Nhàn'], 'unpicked day untouched');
            assert.ok(state.calls.some(call => call[0] === 'toast' && call[1] === 'success' && /T3 15\/12, T5 17\/12/.test(call[2])));
            assert.ok(state.calls.some(call => call[0] === 'render'));
            if (shots) await page.screenshot({ path: path.join(shots, `week-sync-${viewport.width}-after.png`), fullPage: false });
            // Tuần sau nữa + mở tuần.
            await page.select('[data-sw-week]', '2026-12-21');
            await page.waitForFunction(() => /T2 21\/12/.test(document.querySelector('[data-sw-list]').innerText));
            assert.match(await page.$eval('[data-sw-list]', el => el.innerText), /T2 21\/12[\s\S]*Đang theo lịch riêng của T2 14\/12/);
            await page.click('[data-sw-open]');
            assert.equal(await page.$('.ch-backdrop'), null, 'dialog closes when opening the week');
            assert.deepEqual((await page.evaluate(() => window.calls)).filter(call => call[0] === 'changeWeek'), [['changeWeek', 14]]);
            // Esc đóng.
            await page.evaluate(() => { openScheduleWeekSync(); });
            await page.waitForSelector('.sw-days');
            await page.keyboard.press('Escape');
            assert.equal(await page.$('.ch-backdrop'), null);
            assert.deepEqual(errors, []);
            console.log(`PASS week sync dialog ${viewport.width}px: statuses, defaults, keep/drop extras, apply, open week`);
            await page.close();
        }
    } finally {
        await browser.close();
    }
})().catch(error => { console.error(error); process.exitCode = 1; });
