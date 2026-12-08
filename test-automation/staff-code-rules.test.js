'use strict';
// Real Firestore emulator only. v299: staff_directory mang mã riêng staffCode (chuỗi ngắn).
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
            for (const [uid, role] of [['sc-admin', 'admin'], ['sc-teacher', 'teacher']]) {
                await db.collection('user_roles').doc(uid).set({ userId: uid, role, roles: [role] });
                await db.collection('users').doc(uid).set({ id: uid, name: 'Fixture', role, username: uid });
                await db.collection('staff_directory').doc(uid).set({ id: uid, name: 'Fixture', role, username: uid });
            }
        });
        const admin = env.authenticatedContext('sc-admin').firestore();
        const teacher = env.authenticatedContext('sc-teacher').firestore();
        const base = { id: 'sc-teacher', name: 'Fixture', role: 'teacher', username: 'sc-teacher' };
        const dir = db => db.collection('staff_directory').doc('sc-teacher');
        await dir(admin).set({ ...base, staffCode: '40' });
        await dir(admin).set({ ...base, staffCode: '' });
        await denied(dir(admin).set({ ...base, staffCode: 40 }));
        await denied(dir(admin).set({ ...base, staffCode: 'x'.repeat(9) }));
        await denied(dir(teacher).set({ ...base, staffCode: '01' }));
        await admin.collection('users').doc('sc-teacher').set({ staffCode: '40' }, { merge: true });
        await denied(teacher.collection('users').doc('sc-teacher').set({ staffCode: '01' }, { merge: true }));
        assert.equal((await dir(teacher).get()).data().staffCode, '', 'mọi người đọc được mã');
        console.log('staff-code rules tests passed');
    } finally {
        await env.cleanup();
    }
})().catch(error => { console.error(error); process.exit(1); });
