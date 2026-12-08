'use strict';
// Read-only: for each weekday, diff next-week's own schedule (e.g. created by "Sao chép lịch
// tuần" on 04/12) against the same weekday of the previous week, using the app's own
// ScheduleCarryover diff — shows every change made last week that did NOT flow forward.
// Usage: node scripts/inspect-week-copy-diff-20261208.cjs [--branch cs1] [--from 2026-12-07]
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const { decodeFields } = require('./repair-evening-attendance-20260831.js');
const root = 'https://firestore.googleapis.com/v1/projects/timekeeping-69f3f/databases/(default)/documents';
const token = execFileSync('powershell.exe', ['-NoProfile', '-File', 'C:/Users/Admin/AppData/Local/Google/Cloud SDK/google-cloud-sdk/bin/gcloud.ps1', 'auth', 'print-access-token'], { encoding: 'utf8', windowsHide: true }).trim();
const H = { Authorization: 'Bearer ' + token };
global.window = global;
require(path.join(__dirname, '..', 'js', 'teacher-shift-state.js'));
require(path.join(__dirname, '..', 'js', 'schedule-carryover.js'));
const { diffDays } = global.ScheduleCarryover._test;
const arg = name => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : '');
const WD = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
const pad = v => String(v).padStart(2, '0');
const keyOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
async function load(id) {
    const r = await fetch(`${root}/schedules/${id}`, { headers: H });
    if (r.status === 404) return null;
    if (!r.ok) throw Error(id + ' ' + r.status);
    const doc = await r.json();
    return { data: decodeFields(doc.fields || {}), createTime: doc.createTime };
}
(async () => {
    const branch = arg('--branch') || 'cs1';
    const [y, m, d] = (arg('--from') || '2026-12-07').split('-').map(Number);
    for (let i = 0; i < 7; i++) {
        const src = new Date(y, m - 1, d + i);
        const tgt = new Date(y, m - 1, d + i + 7);
        const srcId = `${branch}__${keyOf(src)}`;
        const tgtId = `${branch}__${keyOf(tgt)}`;
        // Source may itself inherit: walk back by weeks to its own doc.
        let source = null; let sourceId = srcId;
        for (let back = 0; back < 10 && !source; back++) {
            const s = new Date(src); s.setDate(s.getDate() - back * 7);
            sourceId = `${branch}__${keyOf(s)}`;
            source = await load(sourceId);
        }
        const target = await load(tgtId);
        if (!target) { console.log(`${WD[tgt.getDay()]} ${keyOf(tgt)}: no own doc → inherits (OK)`); continue; }
        const diff = diffDays(source.data, target.data);
        console.log(`\n${WD[tgt.getDay()]} ${keyOf(tgt)} (created ${target.createTime}) vs ${sourceId}: ${diff.count} khác biệt`);
        diff.sections.forEach(sec => sec.changes.forEach(c => console.log(`   [${sec.label}] ${c.text}`)));
        diff.warnings.forEach(w => console.log('   ⚠ ' + w));
    }
})().catch(e => { console.error(e.stack || e.message); process.exitCode = 1; });
