'use strict';
// Real Firestore emulator only. Nhật ký sửa lịch (v294): không ai ghi/sửa/xoá từ máy người dùng,
// chỉ Admin chính đọc; người xếp lịch vẫn sửa lịch bình thường.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { initializeTestEnvironment } = require('@firebase/rules-unit-testing');
const root = path.resolve(__dirname, '..');
const denied = promise => assert.rejects(promise, { code: 'permission-denied' });

(async () => {
    assert.match(process.env.FIRESTORE_EMULATOR_HOST || '', /^(127\.0\.0\.1|localhost):\d+$/, 'Never run Rules tests against production');
    const env = await initializeTestEnvironment({ projectId: 'demo-timekeeping', firestore: { rules: fs.readFileSync(path.join(root, 'firestore.rules'), 'utf8') } });
    try {
        await env.clearFirestore();
        await env.withSecurityRulesDisabled(async context => {
            const db = context.firestore();
            for (const [uid, roles] of [['log-admin', ['admin']], ['log-senior', ['senior_assistant']], ['log-assistant', ['assistant', 'teaching_assistant']], ['log-teacher', ['teacher']]]) {
                await db.collection('user_roles').doc(uid).set({ userId: uid, role: roles[0], roles });
                await db.collection('users').doc(uid).set({ id: uid, name: uid, role: roles[0] });
            }
            await db.collection('schedule_change_log').doc('cs1__2026-12-15__e1').set({ dateId: 'cs1__2026-12-15', lines: ['Thêm Kèm'], actorUserId: 'log-assistant' });
        });
        const ctx = uid => env.authenticatedContext(uid).firestore();
        const log = db => db.collection('schedule_change_log').doc('cs1__2026-12-15__e1');
        const fresh = db => db.collection('schedule_change_log').doc('fake');

        // Chủ đọc được (từng dòng và truy vấn theo ngày).
        assert.equal((await log(ctx('log-admin')).get()).data().actorUserId, 'log-assistant');
        assert.equal((await ctx('log-admin').collection('schedule_change_log').where('dateId', 'in', ['cs1__2026-12-15']).get()).size, 1);
        // Không ai — kể cả chủ — sửa/xoá/tạo nhật ký từ máy người dùng.
        for (const uid of ['log-admin', 'log-senior', 'log-assistant', 'log-teacher']) {
            await denied(log(ctx(uid)).update({ lines: ['đã sửa'] }));
            await denied(log(ctx(uid)).delete());
            await denied(fresh(ctx(uid)).set({ dateId: 'cs1__2026-12-15', lines: ['giả'] }));
        }
        // Người xếp lịch / TLCC / GV không đọc được nhật ký.
        for (const uid of ['log-senior', 'log-assistant', 'log-teacher']) await denied(log(ctx(uid)).get());
        // Người xếp lịch vẫn sửa lịch bình thường.
        await ctx('log-assistant').collection('schedules').doc('cs1__2026-12-15').set({ evening1: [], _revision: 1 });
        console.log('schedule-change-log rules tests passed');
    } finally {
        await env.cleanup();
    }
})().catch(error => { console.error(error); process.exit(1); });
