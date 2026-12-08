'use strict';
// Real Firestore emulator only. v298: mốc IX (settings/hours_bonus_policy) chỉ Admin sửa;
// trợ lý vẫn sửa được các settings khác như trước.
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
            for (const [uid, role] of [['hb-admin', 'admin'], ['hb-assistant', 'assistant'], ['hb-reception', 'receptionist_assistant'], ['hb-teacher', 'teacher']]) {
                await db.collection('user_roles').doc(uid).set({ userId: uid, role, roles: [role] });
                await db.collection('users').doc(uid).set({ id: uid, name: 'Fixture', role });
            }
            await db.collection('settings').doc('system').set({ receptionistShifts: [] });
        });
        const as = uid => env.authenticatedContext(uid).firestore();
        const policy = db => db.collection('settings').doc('hours_bonus_policy');
        const v1 = { versions: [{ from: '2026-12', new: [{ minHours: 50, rate: 1000, strictlyAbove: false }], old: [] }] };

        await denied(policy(as('hb-assistant')).set(v1));
        await policy(as('hb-admin')).set(v1);
        assert.equal((await policy(as('hb-teacher')).get()).data().versions[0].from, '2026-12', 'mọi người đọc được để tính lương');
        await policy(as('hb-admin')).set({ ...v1, updatedAt: 1 });
        await denied(policy(as('hb-assistant')).set({ versions: [] }));
        await denied(policy(as('hb-reception')).set({ versions: [] }));
        await denied(policy(as('hb-teacher')).set({ versions: [] }));
        await denied(policy(as('hb-assistant')).delete());
        // Không làm hỏng quyền cũ: trợ lý vẫn sửa settings/system.
        await as('hb-assistant').collection('settings').doc('system').set({ receptionistShifts: [1] });
        await as('hb-reception').collection('settings').doc('system').update({ receptionistShifts: [2] });
        // v300: mốc riêng từng giáo viên — Admin ghi, chỉ Admin + chính người đó đọc.
        const own = db => db.collection('hours_bonus_people').doc('hb-teacher');
        const p1 = { staffId: 'hb-teacher', name: 'Fixture', versions: [{ from: '2026-12', tiers: [{ minHours: 30, rate: 2500, strictlyAbove: false }] }] };
        await denied(own(as('hb-assistant')).set(p1));
        await denied(own(as('hb-teacher')).set(p1));
        await own(as('hb-admin')).set(p1);
        await own(as('hb-admin')).set({ ...p1, versions: [...p1.versions, { from: '2027-01', tiers: null }] });
        await denied(own(as('hb-admin')).set({ ...p1, staffId: 'someone-else' }));
        await denied(own(as('hb-admin')).set({ ...p1, extra: 1 }));
        await denied(own(as('hb-admin')).delete());
        assert.equal((await own(as('hb-teacher')).get()).data().versions.length, 2, 'giáo viên xem được mốc của mình');
        await denied(own(as('hb-reception')).get());
        await denied(as('hb-teacher').collection('hours_bonus_people').doc('hb-reception').get());
        console.log('hours-bonus-policy rules tests passed');
    } finally {
        await env.cleanup();
    }
})().catch(error => { console.error(error); process.exit(1); });
