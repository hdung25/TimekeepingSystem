'use strict';
// v297: "Ngừng dạy" môn + bảng Thống kê lịch & công theo môn.
// - Phân tích: lịch sắp tới (mã môn, lớp ghép a+b, ca cũ chưa có mã thì so đúng tên),
//   lặp hằng tuần (lịch mới nhất mỗi thứ), lịch 5 tuần qua, công từ đầu tháng trước.
// - Môn ngừng dạy vẫn nằm trong danh mục; chỉ ẩn khỏi ô gợi ý xếp lịch và ô thêm lương.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const SU = require('../js/subject-usage.js');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

const today = '2026-12-08'; // T3
const subjects = [
    { id: 'grp', name: 'Năng khiếu', isGroup: true },
    { id: 've', name: 'Vẽ', parentId: 'grp' },
    { id: 'kem', name: 'Kèm 1:1 tại nhà' },
    { id: 'KEM', name: 'KÈM 1:1 TẠI NHÀ' },
    { id: 'e2', name: 'E2' },
    { id: 'e8', name: 'E8' },
    { id: 'rec', name: 'Kèm 1:1 cấp 2' },
    { id: 'att', name: 'Tin học NL' },
    { id: 'old', name: 'BTH' },
    { id: 'stp', name: 'MC', inactive: true }
];
const row = (extra) => ({ start: '18:00', end: '19:30', phong: 'P03', gvList: [{ name: 'Cô A', id: 'nv1' }], gv: 'Cô A', ...extra });
const scheduleDocs = [
    { id: 'cs2__2026-12-10', data: { _revision: 3, evening1: [row({ lop: 'Vẽ', lopId: 've' }), row({ lop: 'E2 + E8', lopId: 'e2+e8', gvThayThe: 'Thầy C' })] } },
    // Ca cũ chưa có mã: so đúng tên, phân biệt hoa/thường.
    { id: 'cs1__2026-12-12', data: { morning1: [{ lop: 'Kèm 1:1 tại nhà', start: '08:00', end: '09:30', gv: 'Cô D' }] } },
    // Lịch mới nhất của Thứ 5 ở CS1 (đã qua) → các tuần sau kế thừa.
    { id: 'cs1__2026-12-03', data: { afternoon1: [row({ lop: 'Vẽ', lopId: 've', start: '14:00', end: '15:30' })] } },
    // Lịch 2 tuần trước, không phải bản mới nhất.
    { id: 'cs2__2026-11-19', data: { evening2: [row({ lop: 'Kèm 1:1 cấp 2', lopId: 'rec' })] } },
    // Quá 5 tuần và không phải bản mới nhất → không tính.
    { id: 'cs2__2026-10-01', data: { evening2: [row({ lop: 'BTH', lopId: 'old' })] } },
    { id: 'bad-id', data: { evening1: [row({ lop: 'BTH', lopId: 'old' })] } }
];
const attendanceDocs = [
    { id: '2026-12-07_nv9', data: { date: '2026-12-07', name: 'Thầy B', sessions: [{ role: 'att' }, { role: 'tiep-tan' }] } },
    { id: '2026-11-28_nv8', data: { date: '2026-11-28', name: 'Cô E', sessions: [{ role: '', linkedScheduleLocators: [{ classId: 'att' }] }] } },
    { id: '2026-10-30_nv8', data: { date: '2026-10-30', name: 'Cô E', sessions: [{ role: 'old' }] } }
];
const result = SU.analyze({ subjects, today, scheduleDocs, latestDocIds: ['cs1__2026-12-03', 'cs2__2026-12-10'], attendanceDocs });
const u = id => result.bySubject[id];

assert.equal(result.recentFrom, '2026-11-03');
assert.equal(result.attendanceFrom, '2026-11-01');
assert.equal(result.bySubject.grp, undefined, 'nhóm môn không có dòng thống kê');

assert.equal(u('ve').status, 'scheduled');
assert.equal(u('ve').upcoming.length, 1);
assert.deepEqual(u('ve').upcoming[0], {
    date: '2026-12-10', branch: 'cs2', section: 'evening1', sectionLabel: 'Tối 1', start: '18:00', end: '19:30',
    room: 'P03', teachers: ['Cô A'], weekday: 'T5'
});
assert.equal(u('ve').nextDate, '2026-12-10');
assert.deepEqual(u('ve').repeating.map(e => e.weekday + ' ' + e.branch + ' ' + e.start), ['T5 cs1 14:00', 'T5 cs2 18:00']);
assert.equal(u('ve').canDelete, false);
assert.match(SU.describe(u('ve')).join('; '), /còn 1 ca lịch sắp tới trong 1 ngày \(gần nhất T5 10\/12\); đang lặp hằng tuần \(T5 CS1, T5 CS2\)/);

assert.equal(u('e2').upcoming.length, 1, 'lớp ghép e2+e8 tính cho E2');
assert.equal(u('e8').upcoming.length, 1, 'lớp ghép e2+e8 tính cho E8');
assert.deepEqual(u('e8').teachers, ['Cô A', 'Thầy C (thay)']);

assert.equal(u('kem').upcoming.length, 1, 'ca chưa có mã khớp đúng tên');
assert.equal(u('KEM').upcoming.length, 0, 'tên khác hoa/thường là môn khác');
assert.equal(u('KEM').status, 'idle');

assert.equal(u('rec').status, 'recent');
assert.equal(u('rec').recentDays, 1);
assert.equal(u('rec').lastPastDate, '2026-11-19');
assert.equal(u('rec').canDelete, false);
assert.match(SU.describe(u('rec')).join(''), /có lịch 1 ngày trong 5 tuần qua \(gần nhất T5 19\/11\)/);

assert.equal(u('att').status, 'recent');
assert.deepEqual(u('att').attendance, { thisMonth: 1, prevMonth: 1, lastDate: '2026-12-07', staff: ['Cô E', 'Thầy B'] });
assert.match(SU.describe(u('att')).join(''), /có 2 phiên chấm công từ đầu tháng trước \(gần nhất T2 07\/12\)/);

assert.equal(u('old').status, 'idle', 'lịch quá 5 tuần và công trước tháng trước không chặn xóa');
assert.equal(u('old').canDelete, true);
assert.deepEqual(SU.describe(u('old')), []);
assert.equal(u('stp').status, 'idle', 'trạng thái dùng/không dùng không phụ thuộc cờ ngừng dạy');

assert.deepEqual(SU.parseScheduleDocId('cs3__2026-07-05'), { branch: 'cs3', date: '2026-07-05' });
assert.equal(SU.parseScheduleDocId('schedule_manifest_cs1'), null);
assert.equal(SU.niceDate('2026-12-13'), 'CN 13/12');

// Ngừng dạy chỉ ẩn khỏi ô chọn mới; danh mục đầy đủ vẫn dùng để tra mã/màu/tên.
const schedule = read('js/schedule.js');
assert.match(schedule, /window\._subjectList = subjects;\s*\n[\s\S]{0,400}?dl\.innerHTML = subjects\.filter\(s => s\.inactive !== true\)\.map/,
    'Lịch dạy: datalist bỏ môn ngừng dạy, _subjectList giữ đủ');
assert.match(read('js/personnel.js'), /s\.isGroup !== true && s\.inactive !== true/, 'Nhân sự: không thêm dòng lương mới cho môn đã ngừng');

// Xóa luôn kiểm tra lịch/công trước; môn còn dùng thì đề nghị Ngừng dạy.
const monHoc = read('js/mon-hoc.js');
assert.match(monHoc, /var check = await checkDeletable\(\[subject\]\);[\s\S]{0,200}offerStopInstead/);
assert.match(monHoc, /var check = await checkDeletable\(picked\);[\s\S]{0,200}offerStopInstead/);
assert.match(monHoc, /inactive: true, inactiveAt: at/);

// Tài sản: trang và service worker cùng khoá ?v=.
const page = read('mon-hoc.html');
const worker = read('service-worker.js');
for (const asset of ['js/subject-usage.js', 'js/mon-hoc.js']) {
    const key = (page.match(new RegExp(asset.replace(/[./]/g, '\\$&') + '\\?v=([0-9a-z-]+)')) || [])[1];
    assert.ok(key, asset + ' nạp trong mon-hoc.html');
    assert.ok(worker.includes("'/" + asset + '?v=' + key + "'"), asset + ' pre-cache cùng khoá ' + key);
}
assert.ok(page.indexOf('js/subject-usage.js') < page.indexOf('js/mon-hoc.js'), 'subject-usage.js nạp trước mon-hoc.js');
console.log('subject-usage.test.js: all assertions passed');
