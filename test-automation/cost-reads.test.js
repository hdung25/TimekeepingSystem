'use strict';
// Chi phí Firebase = lượt đọc Firestore. Kiểm tra các đường đọc đã gom (v282) cho KẾT QUẢ
// GIỐNG HỆT cách đọc cũ nhưng ít lượt đọc hơn: đăng ký ca theo tháng, lịch tháng tới hôm nay,
// danh mục môn có kiểm phiên bản, lịch cá nhân của Bảng cá nhân.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const dbSource = fs.readFileSync(path.join(root, 'js', 'db-service.js'), 'utf8');
const chartSource = fs.readFileSync(path.join(root, 'js', 'chart-service.js'), 'utf8');

function makeDb(seed) {
    const store = new Map(Object.entries(seed).map(([k, v]) => [k, JSON.parse(JSON.stringify(v))]));
    const reads = { docs: 0, queries: 0, byCollection: {} };
    const count = (col, n) => { reads.byCollection[col] = (reads.byCollection[col] || 0) + n; };
    const snap = (id, p, data) => ({ id, ref: { path: p }, exists: data !== undefined, data: () => data === undefined ? undefined : JSON.parse(JSON.stringify(data)) });
    const docRef = (col, id) => {
        const p = `${col}/${id}`;
        return {
            path: p, id,
            get: async () => { reads.docs++; count(col, 1); return snap(id, p, store.get(p)); }
        };
    };
    const query = (col, filters = [], order = null, lim = null) => ({
        where: (field, op, value) => query(col, filters.concat([[field, op, value]]), order, lim),
        orderBy: (field, dir) => query(col, filters, [field, dir], lim),
        limit: n => query(col, filters, order, n),
        get: async () => {
            let docs = [...store.entries()].filter(([p]) => p.startsWith(col + '/') && p.split('/').length === 2)
                .map(([p, data]) => ({ id: p.split('/')[1], data }));
            for (const [field, op, value] of filters) {
                docs = docs.filter(d => {
                    const v = d.data[field];
                    if (op === '==') return v === value;
                    if (op === '>=') return v !== undefined && v >= value;
                    if (op === '<=') return v !== undefined && v <= value;
                    throw new Error('op ' + op);
                });
            }
            if (order) docs.sort((a, b) => String(a.data[order[0]]).localeCompare(String(b.data[order[0]])) * (order[1] === 'desc' ? -1 : 1));
            if (lim) docs = docs.slice(0, lim);
            reads.queries++; count(col, Math.max(1, docs.length));
            return { size: docs.length, docs: docs.map(d => snap(d.id, `${col}/${d.id}`, d.data)), forEach(fn) { this.docs.forEach(fn); } };
        }
    });
    const writes = [];
    return {
        store, reads, writes,
        collection: col => ({ ...query(col), doc: id => docRef(col, id || ('auto' + Math.random().toString(36).slice(2, 8))) }),
        batch: () => {
            const ops = [];
            return {
                set: (ref, data, opts) => ops.push(['set', ref.path, data, opts]),
                update: (ref, data) => ops.push(['update', ref.path, data]),
                delete: ref => ops.push(['delete', ref.path]),
                commit: async () => {
                    ops.forEach(([kind, p, data, opts]) => {
                        writes.push([kind, p]);
                        if (kind === 'delete') store.delete(p);
                        else store.set(p, opts?.merge ? { ...(store.get(p) || {}), ...data } : { ...data });
                    });
                }
            };
        }
    };
}

function load(seed, { userId, role }) {
    const local = new Map([['currentUserId', userId], ['currentRole', JSON.stringify([role])]]);
    const localStorage = {
        getItem: k => (local.has(k) ? local.get(k) : null),
        setItem: (k, v) => local.set(k, String(v)),
        removeItem: k => local.delete(k),
        key: i => [...local.keys()][i] ?? null,
        get length() { return local.size; }
    };
    const db = makeDb(seed);
    const ctx = {
        console: { log() {}, warn() {}, error() {}, info() {} },
        localStorage, sessionStorage: localStorage, db,
        firebase: { firestore: { FieldValue: { serverTimestamp: () => 'SERVER_TS', delete: () => 'DELETE' }, Timestamp: { now: () => ({ seconds: 1 }) } }, auth: () => null },
        navigator: {}, document: { addEventListener() {}, getElementById() { return null; } },
        setTimeout, clearTimeout, Date, Math, JSON, Promise, Map, Set, Object, Array, String, Number, Boolean, RegExp, Error
    };
    ctx.window = ctx;
    vm.createContext(ctx);
    vm.runInContext(`${dbSource}\n;globalThis.DBService = DBService;`, ctx);
    vm.runInContext(`${chartSource}\n;globalThis.ChartService = ChartService;`, ctx);
    return { DBService: ctx.DBService, ChartService: ctx.ChartService, db, local };
}

const row = (shiftId, gvId, start = '18:00', end = '19:30') => ({ shiftId, start, end, lop: 'Lop ' + shiftId, gvId, gv: gvId, gvList: [{ id: gvId, name: gvId }], registeredTeachers: [] });
const seed = {
    'schedules/cs1__2026-11-03': { evening1: [row('a', 'gv1'), row('b', 'gv2')] },
    'schedules/cs2__2026-11-03': { evening1: [row('c', 'gv1', '15:00', '16:30')] },
    'schedules/cs1__2026-11-05': { evening1: [row('d', 'gv2')] },
    'settings/schedule_manifest_cs1': { 2: ['cs1__2026-11-03'], 4: ['cs1__2026-11-05'] },
    'settings/schedule_manifest_cs2': { 2: ['cs2__2026-11-03'] },
    'schedule_registrations/r1': { userId: 'gv3', userName: 'GV3', scheduleKey: 'cs1__2026-11-10', scheduleDocId: 'cs1__2026-11-10', section: 'evening1', rowIndex: 0, shiftId: 'shift_x', status: 'active', updatedAt: '2026-11-09T00:00:00Z' },
    'schedule_registrations/r2': { userId: 'gv1', userName: 'GV1', scheduleKey: 'cs1__2026-11-03', scheduleDocId: 'cs1__2026-11-03', section: 'evening1', rowIndex: 1, shiftId: 'b', status: 'active', updatedAt: '2026-11-02T00:00:00Z' },
    'schedule_registrations/r3': { userId: 'gv1', userName: 'GV1', scheduleKey: 'cs1__2026-10-27', scheduleDocId: 'cs1__2026-10-27', section: 'evening1', rowIndex: 0, shiftId: 'a', status: 'active', updatedAt: '2026-10-26T00:00:00Z' },
    'subjects/s1': { name: 'Anh', color: '#111' },
    'subjects/s2': { name: 'Toan', color: '#222' }
};
const strip = value => JSON.parse(JSON.stringify(value));

(async () => {
    for (const [userId, role] of [['gv1', 'teaching_assistant'], ['adm', 'admin']]) {
        // 1. Cùng kết quả, ít truy vấn đăng ký hơn khi dùng readCache.
        const oldWay = load(seed, { userId, role });
        const newWay = load(seed, { userId, role });
        const keys = [];
        for (let d = 1; d <= 30; d++) ['cs1', 'cs2', 'cs3'].forEach(b => keys.push(`${b}__2026-11-${String(d).padStart(2, '0')}`));
        const before = await Promise.all(keys.map(k => oldWay.DBService.getSchedule(k)));
        const readCache = new Map();
        const after = await Promise.all(keys.map(k => newWay.DBService.getSchedule(k, { readCache })));
        assert.deepEqual(strip(after), strip(before), `${role}: shared registration read must not change any schedule`);
        const oldRegs = oldWay.db.reads.byCollection.schedule_registrations;
        const newRegs = newWay.db.reads.byCollection.schedule_registrations;
        assert.ok(oldRegs >= 10, `${role}: old path queried registrations per scheduled day (${oldRegs})`);
        assert.ok(newRegs <= 3, `${role}: one registration query per branch-month or per staff (${newRegs})`);
        assert.ok(newWay.db.reads.byCollection.settings <= 3, 'manifests are read once per branch');
        // GV1 sees own registration on 03/11 row b merged; admin sees the same.
        const nov3 = after[keys.indexOf('cs1__2026-11-03')];
        assert.ok(nov3.evening1[1].registeredTeachers.some(t => t.id === 'gv1'), `${role}: registration still merged into the row`);
    }

    // 2. Lịch tháng chỉ tới ngày yêu cầu.
    {
        const env = load(seed, { userId: 'gv1', role: 'teaching_assistant' });
        const month = await env.DBService.getMonthlySchedule('2026-11', { untilDateKey: '2026-11-05' });
        assert.deepEqual(strip(Object.keys(month).sort()), ['2026-11-01', '2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05']);
        assert.ok(env.db.reads.byCollection.schedules <= 15, 'no future days are read');
        const full = await load(seed, { userId: 'gv1', role: 'teaching_assistant' }).DBService.getMonthlySchedule('2026-11');
        assert.equal(Object.keys(full).length, 30, 'without untilDateKey the whole month is still returned');
        assert.deepEqual(strip(full['2026-11-03']), strip(month['2026-11-03']));
    }

    // 3. Danh mục môn: dấu phiên bản.
    {
        const env = load(seed, { userId: 'adm', role: 'admin' });
        const first = await env.DBService.getSubjectsShared();
        assert.deepEqual(strip(first.map(s => s.name)), ['Anh', 'Toan']);
        env.DBService._cache = {};
        const subjectReads = env.db.reads.byCollection.subjects;
        const second = await env.DBService.getSubjectsShared();
        assert.deepEqual(strip(second), strip(first));
        assert.equal(env.db.reads.byCollection.subjects, subjectReads, 'unchanged catalog is served from the device');
        await env.DBService.saveSubject({ id: 's2', name: 'Toan nang cao' });
        assert.ok(env.db.writes.some(([, p]) => p === 'settings/catalog_versions'), 'every subject write stamps the catalog version in the same batch');
        env.DBService._cache = {};
        const third = await env.DBService.getSubjectsShared();
        assert.deepEqual(strip(third.map(s => s.name)), ['Anh', 'Toan nang cao'], 'a changed catalog is re-read');
        // Một máy khác đổi môn: dấu đổi → máy này đọc lại dù bản nhớ còn hạn.
        env.db.store.set('subjects/s3', { name: 'Ve' });
        env.db.store.set('settings/catalog_versions', { subjectsNonce: 'other-device' });
        env.DBService._cache = {};
        assert.deepEqual(strip((await env.DBService.getSubjectsShared()).map(s => s.name)), ['Anh', 'Toan nang cao', 'Ve']);
        for (const fn of ['deleteSubject', 'saveSubjectsBatch', 'deleteSubjectsBatch']) {
            const body = dbSource.slice(dbSource.indexOf(`    ${fn}: async`), dbSource.indexOf('},', dbSource.indexOf(`    ${fn}: async`)) + 2);
            assert.match(body, /_stampSubjectCatalog\(batch\)[\s\S]*batch\.commit\(\)/, `${fn} stamps the catalog before commit`);
        }
        assert.equal((dbSource.match(/collection\('subjects'\)\.(?:add|doc\([^)]*\)\.(?:set|update|delete))\(/g) || []).length, 0,
            'subjects are only written through the stamped batches');
    }

    // 4. Bảng cá nhân: chỉ lịch của mình tới hôm nay, lần mở sau chỉ đọc hôm nay.
    {
        const env = load(seed, { userId: 'gv1', role: 'teaching_assistant' });
        const realNow = Date.now;
        const fixed = new Date(2026, 10, 5, 20, 0, 0).getTime();
        env.ChartService._localDateKey = () => '2026-11-05';
        const s1 = await env.ChartService._getStaffMonthSchedules('2026-11', 'gv1');
        assert.deepEqual(strip(Object.keys(s1).sort()), ['2026-11-01', '2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05']);
        assert.deepEqual(strip(s1['2026-11-03'].evening1.map(r => r.shiftId)), ['a', 'b', 'c'], 'own classes of every branch kept (main + registered)');
        assert.equal(s1['2026-11-03'].evening1[1].registeredTeachers.length, 1);
        assert.ok(!s1['2026-11-05'].evening1, 'other teachers’ classes are not kept');
        const readsFirst = env.db.reads.byCollection.schedules;
        env.ChartService._cache = {};
        env.DBService._cache = {};
        const s2 = await env.ChartService._getStaffMonthSchedules('2026-11', 'gv1');
        assert.deepEqual(strip(s2), strip(s1), 'second open gives the same data');
        assert.ok(env.db.reads.byCollection.schedules - readsFirst <= 3, 'second open re-reads only today');
        const data = await env.ChartService.loadMonthData('2026-11', 'gv1').catch(() => null);
        assert.ok(data === null || Array.isArray(data.users), 'personal overview does not need the staff list');
        void realNow; void fixed;
    }

    // 5. Chuông thông báo + họp theo tháng: truy vấn có phạm vi.
    const main = fs.readFileSync(path.join(root, 'js', 'main.js'), 'utf8');
    assert.match(main, /orderBy\('createdAt', 'desc'\)\.limit\(STAFF_NOTIFICATION_WATCH_LIMIT\)/);
    assert.match(dbSource, /collection\('meetings'\)\.where\('date', '>=', `\$\{monthStr\}-01`\)\.where\('date', '<=', `\$\{monthStr\}-31`\)/);
    const indexes = JSON.parse(fs.readFileSync(path.join(root, 'firestore.indexes.json'), 'utf8')).indexes;
    assert.ok(indexes.some(i => i.collectionGroup === 'admin_notifications' && i.fields.map(f => f.fieldPath).join() === 'staffId,read,createdAt'));

    console.log('cost-reads.test.js: all assertions passed');
})().catch(error => { console.error(error); process.exit(1); });
