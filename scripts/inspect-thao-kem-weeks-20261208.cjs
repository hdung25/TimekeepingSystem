'use strict';
// Read-only: Phùng Thị Thanh Thảo — why 19:45 Kèm 1:1 tại nhà shows in week 07–13/12
// but not 14–20/12. Lists each schedule doc (own vs inherited), its create/update
// time and the rows that mention "kèm" or her name/uid, plus the cs1 manifest.
const { execFileSync } = require('node:child_process');
const { decodeFields } = require('./repair-evening-attendance-20260831.js');
const root = 'https://firestore.googleapis.com/v1/projects/timekeeping-69f3f/databases/(default)/documents';
const token = execFileSync('powershell.exe', ['-NoProfile', '-File', 'C:/Users/Admin/AppData/Local/Google/Cloud SDK/google-cloud-sdk/bin/gcloud.ps1', 'auth', 'print-access-token'], { encoding: 'utf8', windowsHide: true }).trim();
const H = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' };
const SECTIONS = ['morning1', 'morning2', 'afternoon1', 'afternoon2', 'evening1', 'evening2'];
const WD = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
const arg = name => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : '');
(async () => {
    const r = await fetch(root + ':runQuery', { method: 'POST', headers: H, body: JSON.stringify({ structuredQuery: { from: [{ collectionId: 'users' }], where: { fieldFilter: { field: { fieldPath: 'name' }, op: 'EQUAL', value: { stringValue: 'Phùng Thị Thanh Thảo' } } } } }) });
    const users = (await r.json()).filter(x => x.document);
    const ids = users.map(u => u.document.name.split('/').pop());
    users.forEach(u => { const d = decodeFields(u.document.fields); console.log('user', u.document.name.split('/').pop(), d.username || '', d.role || '', d.staffCode || ''); });
    const needle = new RegExp(['k[eè]m', 'Thanh Th[aả]o', ...ids].join('|'), 'i');
    const b = arg('--branch') || 'cs1';
    const m = await fetch(`${root}/settings/schedule_manifest_${b}`, { headers: H });
    if (m.ok) {
        const man = decodeFields((await m.json()).fields);
        console.log(`manifest ${b}:`, JSON.stringify(Object.fromEntries(Object.entries(man)
            .map(([k, v]) => [k, (v || []).filter(id => id >= `${b}__2026-11-15`)]))));
    }
    const from = new Date(arg('--from') || '2026-11-23T00:00:00');
    const to = new Date(arg('--to') || '2026-12-27T00:00:00');
    for (let day = new Date(from); day <= to; day.setDate(day.getDate() + 1)) {
        const key = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
        const id = `${b}__${key}`;
        const s = await fetch(`${root}/schedules/${id}`, { headers: H });
        if (s.status === 404) { console.log(`${id} ${WD[day.getDay()]} — none (inherits)`); continue; }
        if (!s.ok) throw Error(id + s.status);
        const doc = await s.json();
        const data = decodeFields(doc.fields || {});
        const extra = Object.keys(data).filter(k => !SECTIONS.includes(k));
        console.log(`${id} ${WD[day.getDay()]} created ${doc.createTime} updated ${doc.updateTime} extra=${extra.join(',')}`);
        for (const sec of SECTIONS) {
            (data[sec] || []).forEach((row, i) => {
                const s2 = JSON.stringify(row);
                if (!needle.test(s2)) return;
                console.log(`   ${sec}#${i} ${row.start}-${row.end} ${row.lop} ${row.phong || ''} gv=${row.gvChinh || ''} ${row.isClosed ? '[TẮT]' : ''} id=${row.shiftId || ''} inh=${row._inheritedFromScheduleDocId || ''}`);
                if (process.argv.includes('--rows')) console.log('      ', s2.slice(0, 900));
            });
        }
        if (process.argv.includes('--meta')) console.log('   meta', JSON.stringify(Object.fromEntries(extra.map(k => [k, data[k]]))).slice(0, 1500));
    }
})().catch(e => { console.error(e.message); process.exitCode = 1; });
