'use strict';
// Owner 08/12: thưởng/phạt cố định hằng tháng (vd phí dạy song ngữ của bé Vy, đơn
// giá riêng mỗi người). Dòng tích "Các tháng sau" được điền sẵn cho tháng sau;
// bỏ tích thì dừng; tháng đã tính / đã gửi phiếu không bị đổi.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const report = fs.readFileSync(path.join(__dirname, '../js/report.js'), 'utf8');
const slice = (from, to) => {
    const a = report.indexOf(from), b = report.indexOf(to, a);
    assert.ok(a >= 0 && b > a, 'cannot extract ' + from);
    return report.slice(a, b);
};
const code = [
    slice('function normalizeEvaluationEntries', 'function capturePayrollSettingsBaseline'),
    slice('const EVAL_RATE_NOTE_PATTERN', 'function getTeacherPayrollHours'),
    slice('function parseEvaluationRate', 'function evaluationRateNote'),
    slice('const CLASS_RATE_INHERIT_LOOKBACK_MONTHS', 'const inheritedClassRateCache'),
    slice('function shiftPayrollMonthKey', 'function pickPositiveClassRates'),
    slice('const EVAL_CARRY_EXCLUDED_IDS', '// Combined classes')
].join('\n');

function harness(docs, viewer = ['admin']) {
    const reads = [];
    const context = {
        console, Number, String, Object, Array, Map, Set, Math, Date, parseInt,
        getReportViewerRoles: () => viewer,
        DBService: {
            async getMonthlySalarySettings(staffId, month) { reads.push(month); return structuredClone(docs[month] || {}); },
            getPayslipLifecycleState(published) {
                const st = published.status_gv || published.status;
                return { has_gv: !!(published.details_gv || st), locked_gv: ['published', 'received'].includes(st), has_tt: false };
            }
        }
    };
    vm.createContext(context);
    vm.runInContext(code + '\nthis.apply = applyInheritedEvaluationCarry; this.cache = inheritedEvaluationCarryCache;', context);
    return { apply: context.apply, cache: context.cache, reads };
}
const row = (id, extra) => ({ id, amount: 0, note: '', ...extra });
const find = (settings, id) => settings.giao_vien.evaluation.find(e => Number(e.id) === id);

(async () => {
    {
        // Nov: VII = 6.000đ/giờ ticked, IV = 200.000đ ticked (manual), V typed but not ticked.
        const docs = { '2026-11': { giao_vien: { evaluation: [
            row(3, { amount: 200000, manual: true, note: 'Phụ cấp lớp song ngữ', carry: true }),
            row(4, { amount: 50000, manual: true, note: 'một lần' }),
            row(6, { rate: 6000, amount: 210000, note: 'Tính theo giờ: 35 giờ × 6,000đ/giờ = 210,000đ; Song ngữ', carry: true })
        ] } } };
        const h = harness(docs);
        const dec = { giao_vien: { class_rates: { E1: 50000 } } };
        await h.apply('vy', '2026-12', dec);
        assert.deepEqual(JSON.parse(JSON.stringify(find(dec, 6))), { id: 6, amount: 0, note: 'Song ngữ', carry: true, carryFrom: '2026-11', manual: false, rate: 6000 },
            'rate row carried; the old hours formula is dropped (recomputed with this month hours)');
        assert.equal(find(dec, 3).amount, 200000); assert.equal(find(dec, 3).manual, true); assert.equal(find(dec, 3).carry, true);
        assert.equal(find(dec, 4), undefined, 'unticked rows never carry');
        assert.deepEqual(dec.giao_vien.class_rates, { E1: 50000 }, 'nothing else changes');
    }
    {
        // Dec saved with the tick removed: Jan gets nothing. Dec own entry wins over Nov.
        const docs = {
            '2026-11': { giao_vien: { evaluation: [row(6, { rate: 6000, carry: true })] } },
            '2026-12': { giao_vien: { evaluation: [row(6, { rate: 6000, amount: 0, carry: false })] } }
        };
        const jan = { giao_vien: { evaluation: [] } };
        await harness(docs).apply('vy', '2027-01', jan);
        assert.equal(find(jan, 6), undefined, 'unticked in December stops the carry');
        // Dec still ticked but with a new rate: Jan follows Dec.
        docs['2026-12'].giao_vien.evaluation = [row(6, { rate: 7000, carry: true })];
        const jan2 = { giao_vien: { evaluation: [] } };
        await harness(docs).apply('vy', '2027-01', jan2);
        assert.equal(find(jan2, 6).rate, 7000);
    }
    {
        // A month saved before the tick existed (blank row) is skipped, older tick found;
        // a month never saved (no doc) is skipped too.
        const docs = {
            '2026-10': { giao_vien: { evaluation: [row(6, { rate: 5000, carry: true })] } },
            '2026-11': { giao_vien: { evaluation: [row(6, {})] } }
        };
        const jan = {};
        jan.giao_vien = { evaluation: [row(6, { note: 'giữ ghi chú tháng này' })] };
        await harness(docs).apply('vy', '2027-01', jan);
        assert.equal(find(jan, 6).rate, 5000); assert.equal(find(jan, 6).carryFrom, '2026-10');
        assert.equal(find(jan, 6).note, 'giữ ghi chú tháng này');
    }
    {
        // The month's own typed value / explicit untick is never overwritten.
        const docs = { '2026-11': { giao_vien: { evaluation: [row(6, { rate: 6000, carry: true }), row(3, { amount: 1, manual: true, carry: true })] } } };
        const dec = { giao_vien: { evaluation: [row(6, { rate: 8000 }), row(3, { carry: false })] } };
        const before = structuredClone(dec);
        await harness(docs).apply('vy', '2026-12', dec);
        assert.deepEqual(dec, before);
    }
    {
        // Calculated / sent teacher payslip month: untouched (no reads at all).
        const docs = { '2026-11': { giao_vien: { evaluation: [row(6, { rate: 6000, carry: true })] } } };
        for (const published of [{ role: 'giao-vien', status: 'draft', details_gv: { netPay: 1 } }, { status_gv: 'received' }]) {
            const dec = { giao_vien: { evaluation: [] }, published };
            const h = harness(docs);
            await h.apply('vy', '2026-12', dec);
            assert.deepEqual(dec.giao_vien.evaluation, []); assert.deepEqual(h.reads, []);
        }
    }
    {
        // Automatic rows (I chuyên cần, X họp) and non-admin viewers are never filled.
        const docs = { '2026-11': { giao_vien: { evaluation: [row(0, { amount: 9, carry: true }), row(9, { rate: 3000, carry: true }), row(2, { amount: 5, automatic: 'v1', carry: true })] } } };
        const dec = { giao_vien: { evaluation: [] } };
        await harness(docs).apply('vy', '2026-12', dec);
        assert.deepEqual(dec.giao_vien.evaluation, []);
        const staffView = { giao_vien: { evaluation: [] } };
        const h = harness({ '2026-11': { giao_vien: { evaluation: [row(6, { rate: 6000, carry: true })] } } }, ['staff']);
        await h.apply('vy', '2026-12', staffView);
        assert.deepEqual(staffView.giao_vien.evaluation, []); assert.deepEqual(h.reads, []);
    }
    {
        // Lookback stops after 6 months; the hyphen role key is read too.
        const docs = { '2026-05': { giao_vien: { evaluation: [row(6, { rate: 6000, carry: true })] } },
            '2026-08': { 'giao-vien': { evaluation: [row(4, { amount: 100000, manual: true, carry: true })] } } };
        const dec = { 'giao-vien': { evaluation: [] } };
        await harness(docs).apply('vy', '2026-12', dec);
        assert.equal(dec['giao-vien'].evaluation.length, 1); assert.equal(dec['giao-vien'].evaluation[0].id, 4);
    }

    // Wiring: both load paths apply it; saves write the tick; caches are cleared after saving.
    assert.equal((report.match(/await applyInheritedEvaluationCarry\(/g) || []).length, 2);
    const modalSave = slice('async function saveSalarySettingsFromModal', 'function exportSalaryPDFFromModal');
    assert.match(modalSave, /carryInp\?\.checked\) entry\.carry = true/);
    assert.match(modalSave, /wasCarry === 'true'\) entry\.carry = false/);
    assert.match(modalSave, /inheritedEvaluationCarryCache\.clear\(\)/);
    const mainSave = slice('async function saveSalarySettings()', 'async function applyInheritedClassRates');
    assert.match(mainSave, /entry\.carry = loadedCarry/);
    assert.match(mainSave, /inheritedEvaluationCarryCache\.clear\(\)/);
    assert.match(report, /class="modal-eval-carry"/);
    console.log('evaluation-carry.test.js: carry forward, untick stop, own value wins, calculated months untouched passed');
})().catch(error => { console.error(error); process.exitCode = 1; });
