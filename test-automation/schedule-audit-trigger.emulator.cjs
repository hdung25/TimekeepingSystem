'use strict';
// Emulator only (functions + firestore): writing schedules/{id} through the Admin SDK makes the
// real auditScheduleChanges trigger write schedule_change_log; a metadata-only write does not.
// Run: firebase emulators:exec --only functions,firestore --project demo-timekeeping --config ../firebase.json "node schedule-audit-trigger.emulator.cjs"
const assert = require('node:assert/strict');
const path = require('node:path');
const { initializeApp } = require(path.join(__dirname, '..', 'functions', 'node_modules', 'firebase-admin', 'lib', 'app'));
const { getFirestore } = require(path.join(__dirname, '..', 'functions', 'node_modules', 'firebase-admin', 'lib', 'firestore'));

(async () => {
    assert.match(process.env.FIRESTORE_EMULATOR_HOST || '', /^(127\.0\.0\.1|localhost):\d+$/, 'Never run against production');
    initializeApp({ projectId: 'demo-timekeeping' });
    const db = getFirestore();
    const ref = db.collection('schedules').doc('cs1__2026-12-15');
    const logs = () => db.collection('schedule_change_log').where('dateId', '==', 'cs1__2026-12-15').get();
    const waitFor = async count => {
        for (let i = 0; i < 60; i += 1) { const snap = await logs(); if (snap.size >= count) return snap; await new Promise(r => setTimeout(r, 500)); }
        throw new Error(`timed out waiting for ${count} log entries`);
    };
    const row = { shiftId: 'k', lop: 'Kèm 1:1 tại nhà', start: '19:45', end: '21:00', phong: '', gvList: [{ id: 'thao', name: 'Thảo' }], gvId: 'thao', gv: 'Thảo', soHS: 1, note: 'HS' };
    await ref.set({ evening2: [], _revision: 1, _updatedBy: 'nv_giau' });
    await waitFor(1);
    await ref.set({ evening2: [row], _revision: 2, _updatedBy: 'nv_giau' });
    await waitFor(2);
    await ref.set({ evening2: [row], _revision: 3, _updatedAt: 'only-meta', _updatedBy: 'nv_giau' });
    await new Promise(r => setTimeout(r, 3000));
    await ref.delete();
    const snap = await waitFor(3);
    const entries = snap.docs.map(doc => doc.data()).sort((a, b) => a.at.toMillis() - b.at.toMillis());
    assert.equal(entries.length, 3, 'metadata-only write is not logged');
    assert.deepEqual(entries.map(entry => entry.kind), ['create', 'update', 'delete']);
    assert.deepEqual(entries[1].lines, ['Thêm Tối 2 · Kèm 1:1 tại nhà 19:45–21:00 · Thảo']);
    assert.equal(entries[1].claimedBy, 'nv_giau');
    assert.equal(entries[1].revisionBefore, 1);
    assert.equal(entries[1].revisionAfter, 2);
    assert.ok(typeof entries[1].authType === 'string');
    assert.match(entries[2].lines[0], /XOÁ lịch riêng/);
    assert.ok(JSON.parse(entries[2].rowsJson).before.k, 'deleted rows kept for recovery');
    console.log('auditScheduleChanges trigger: create/update/delete logged, metadata-only skipped; authType =', entries[1].authType);
    process.exit(0);
})().catch(error => { console.error(error); process.exit(1); });
