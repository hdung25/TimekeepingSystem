'use strict';
// Nhật ký sửa lịch (v294): tóm tắt trước/sau của một ngày lịch thành các dòng dễ đọc.
const assert = require('node:assert/strict');
const { summarizeScheduleChange } = require('../schedule-audit.js');

const t = (id, name) => ({ gvList: [{ id, name }], gvId: id, gv: name });
const row = (shiftId, lop, start, end, phong, teacher, extra = {}) => ({ shiftId, lop, start, end, phong, soHS: 3, note: '', ...t(teacher, teacher), ...extra });

{
    // Thêm Kèm của Thảo + đổi GV + tắt lớp + đổi phòng — mỗi việc một dòng.
    const before = { evening1: [row('a', 'E4', '18:00', '19:30', 'P06', 'Công'), row('b', 'FFS04', '18:00', '19:30', 'P09', 'test')], _revision: 3, _updatedBy: 'nv_giau' };
    const after = {
        evening1: [row('a', 'E4', '18:00', '19:30', 'P03', 'Công', { isClosed: true }), row('b', 'FFS04', '18:00', '19:30', 'P09', 'Trí Hải')],
        evening2: [row('k', 'Kèm 1:1 tại nhà', '19:45', '21:00', '', 'Thảo', { note: 'Ngô Phạm Gia Linh', soHS: 1 })],
        _revision: 4, _updatedBy: 'nv_giau'
    };
    const s = summarizeScheduleChange(before, after);
    assert.equal(s.kind, 'update');
    assert.equal(s.meaningful, true);
    assert.ok(s.lines.includes('Tối 1 · E4 18:00: phòng P06 → P03; TẮT lớp'), s.lines.join('\n'));
    assert.ok(s.lines.includes('Tối 1 · FFS04 18:00: GV test → Trí Hải'), s.lines.join('\n'));
    assert.ok(s.lines.includes('Thêm Tối 2 · Kèm 1:1 tại nhà 19:45–21:00 · Thảo'), s.lines.join('\n'));
    assert.equal(s.changeCount, 3);
    const rows = JSON.parse(s.rowsJson);
    assert.equal(rows.before.a.phong, 'P06');
    assert.equal(rows.after.k.note, 'Ngô Phạm Gia Linh');
}
{
    // Chỉ đổi metadata (_updatedAt/_revision) → không ghi nhật ký.
    const day = { evening1: [row('a', 'E4', '18:00', '19:30', 'P06', 'Công')], _revision: 1 };
    assert.equal(summarizeScheduleChange(day, { ...day, _revision: 2, _updatedAt: 'x' }).meaningful, false);
}
{
    // Bỏ lớp, xoá cả ngày, tạo ngày mới (sao chép/lịch riêng), điểm dừng.
    const day = { evening1: [row('a', 'E4', '18:00', '19:30', 'P06', 'Công'), row('b', 'E5', '18:00', '19:30', 'P12', 'Ân')] };
    const removed = summarizeScheduleChange(day, { evening1: [day.evening1[0]] });
    assert.deepEqual(removed.lines, ['Bỏ Tối 1 · E5 18:00–19:30 · P12 · Ân']);
    const deleted = summarizeScheduleChange(day, null);
    assert.equal(deleted.kind, 'delete');
    assert.match(deleted.lines[0], /XOÁ lịch riêng/);
    assert.match(deleted.lines[1], /Đã có 2 lớp: E4 18:00, E5 18:00/);
    assert.equal(Object.keys(JSON.parse(deleted.rowsJson).before).length, 2, 'deleted rows are kept for recovery');
    const created = summarizeScheduleChange(null, day);
    assert.equal(created.kind, 'create');
    assert.match(created.lines[0], /LỊCH RIÊNG/);
    assert.match(created.lines[1], /2 lớp/);
    assert.match(summarizeScheduleChange(null, { _inheritanceStop: { at: 1 } }).lines[0], /điểm dừng/);
}
{
    // Lấy lịch tuần trước / Tuần sau ghi _carryoverFrom → có dòng nguồn.
    const day = { evening1: [row('a', 'E4', '18:00', '19:30', 'P06', 'Công')], _carryoverFrom: { at: '1', sourceDocId: 'cs1__2026-12-01' } };
    const synced = summarizeScheduleChange(day, { ...day, evening1: [row('a', 'E4', '18:00', '19:30', 'P01', 'Công')], _carryoverFrom: { at: '2', sourceDocId: 'cs1__2026-12-08' } });
    assert.ok(synced.lines.includes('Lấy/đồng bộ lịch từ 2026-12-08'), synced.lines.join('\n'));
}
{
    // Đổi thứ tự lớp (không đổi gì khác) vẫn được ghi.
    const a = row('a', 'E4', '18:00', '19:30', 'P06', 'Công');
    const b = row('b', 'E5', '18:00', '19:30', 'P12', 'Ân');
    assert.deepEqual(summarizeScheduleChange({ evening1: [a, b] }, { evening1: [b, a] }).lines, ['Đổi thứ tự lớp']);
    // GV thay + báo vắng + nhận lớp + số HS + ghi chú.
    const changed = summarizeScheduleChange({ evening1: [a] }, { evening1: [{ ...a, gvThayTeList: [{ id: 's', name: 'Sub' }], teacherAbsences: [{ teacherId: 'Công', type: 'VP' }], registeredTeachers: [{ id: 'r', name: 'R' }], soHS: 10, note: 'mang loa' }] });
    assert.deepEqual(changed.lines, ['Tối 1 · E4 18:00: GV thay trống → Sub; đổi báo vắng; đổi người nhận lớp; số HS 3 → 10; ghi chú "" → "mang loa"']);
    // Dòng không có shiftId vẫn ghép theo tên lớp + giờ + phòng.
    const legacy = { lop: 'Vẽ', start: '08:30', end: '10:00', phong: 'P1', gv: 'Hiền', gvId: 'h' };
    assert.equal(summarizeScheduleChange({ morning1: [legacy] }, { morning1: [{ ...legacy, gv: 'Hoa', gvId: 'o' }] }).lines[0], 'Sáng 1 · Vẽ 08:30: GV Hiền → Hoa');
}
{
    // v295 lịch tiếp tân / văn phòng (tuần bắt đầu T2 07/12/2026).
    const { summarizeRosterChange } = require('../schedule-audit.js');
    const p = (id, name, start, end, extra = {}) => ({ id, name, customStart: start, customEnd: end, color: '#fff', ...extra });
    const before = {
        afternoon: { mon: [p('thuy', 'Thuý', '14:00', '18:00'), p('nguyet', 'Nguyệt', '14:00', '18:00')], wed: [p('ngan', 'Ngân', '14:00', '18:00')] },
        morning: { sun: [p('phuong', 'Phương', '07:00', '11:30', { isFixedShift: true })] },
        _shiftConfig: { evening: { start: '17:30', end: '21:30' } }, _notes: { mon: 'a' }, _revision: 3, _updatedBy: 'thuy'
    };
    const after = {
        afternoon: { mon: [p('thuy', 'Thuý', '14:00', '18:00'), p('nguyet', 'Nguyệt', '14:00', '21:30')], wed: [], thu: [p('vy', 'Vy', '14:00', '18:00')] },
        morning: { sun: [p('phuong', 'Phương', '07:00', '11:30')] },
        _shiftConfig: { evening: { start: '17:00', end: '21:30' } }, _notes: { mon: 'b' }, _revision: 4, _updatedBy: 'thuy'
    };
    const s = summarizeRosterChange(before, after, '2026-12-07');
    assert.equal(s.lines.length, 6, s.lines.join('\n'));
    assert.ok(s.lines.includes('CN 13/12 · Sáng: Phương bỏ cố định'), s.lines.join('\n'));
    assert.ok(s.lines.includes('T2 07/12 · Chiều: Nguyệt giờ 14:00–18:00 → 14:00–21:30'), s.lines.join('\n'));
    assert.ok(s.lines.includes('T5 10/12 · Chiều: thêm Vy 14:00–18:00'), s.lines.join('\n'));
    assert.ok(s.lines.includes('T4 09/12 · Chiều: bỏ Ngân 14:00–18:00'), s.lines.join('\n'));
    assert.ok(s.lines.includes('Đổi ghi chú lịch'));
    assert.ok(s.lines.includes('Khung giờ ca Tối: 17:30–21:30 → 17:00–21:30'));
    assert.ok(s.lines.indexOf('CN 13/12 · Sáng: Phương bỏ cố định') < s.lines.indexOf('T2 07/12 · Chiều: Nguyệt giờ 14:00–18:00 → 14:00–21:30'), 'Sáng before Chiều');
    assert.equal(JSON.parse(s.rowsJson).before.afternoon.wed[0].name, 'Ngân', 'previous week kept for recovery');
    assert.equal(summarizeRosterChange(before, { ...before, _revision: 9, _updatedAt: 'x' }, '2026-12-07').meaningful, false);
    const deleted = summarizeRosterChange(before, null, '2026-12-07');
    assert.equal(deleted.kind, 'delete');
    assert.equal(deleted.lines[0], 'XOÁ cả lịch tuần');
    assert.ok(deleted.lines.includes('T2 07/12 · Chiều: bỏ Thuý 14:00–18:00'));
}
{
    // v295 Ngày nghỉ lễ + cài đặt hệ thống.
    const { summarizeSettingsChange } = require('../schedule-audit.js');
    const ALL = ['morning1', 'morning2', 'afternoon1', 'afternoon2', 'evening1', 'evening2'];
    const before = { centerClosures: { '2026-09-02': ALL, '2026-11-18': ['evening1', 'evening2'], '2026-11-20': ['morning1'] }, centerHolidayNames: { '2026-09-02': 'Quốc khánh' }, gpsCS1Radius: 100, allowedIP: '1.2.3.4' };
    const after = {
        centerClosures: { '2026-09-02': ALL, '2026-11-20': ['morning1', 'morning2'], '2026-12-24': ALL },
        centerHolidayNames: { '2026-09-02': 'Quốc khánh', '2026-12-24': 'Noel' }, gpsCS1Radius: 500, allowedIP: '1.2.3.4',
        centerClosuresUpdatedAt: 'x', centerClosuresUpdatedBy: { id: 'admin', name: 'A' }
    };
    const s = summarizeSettingsChange(before, after);
    assert.deepEqual(s.lines, [
        'Ngày nghỉ 18/11/2026: MỞ LẠI (trước nghỉ Tối 1, Tối 2)',
        'Ngày nghỉ 20/11/2026: Sáng 1 → Sáng 1, Sáng 2',
        'Ngày nghỉ 24/12/2026 (Noel): nghỉ cả ngày',
        'Cài đặt gpsCS1Radius: 100 → 500'
    ]);
    assert.deepEqual(JSON.parse(s.rowsJson).before.centerClosures['2026-11-18'], ['evening1', 'evening2']);
    assert.equal(summarizeSettingsChange(before, { ...before, centerClosuresUpdatedAt: 'y' }).meaningful, false, 'timestamps alone are not logged');
    // Khoá cũ 'all' / cả buổi + mở lại bằng mảng rỗng (schedule.js ghi centerClosures.date = []).
    const legacy = summarizeSettingsChange({ centerClosures: { '2026-09-02': ['all'], '2026-12-01': ['evening'] } }, { centerClosures: { '2026-09-02': ['all'], '2026-12-01': [] } });
    assert.deepEqual(legacy.lines, ['Ngày nghỉ 01/12/2026: MỞ LẠI (trước nghỉ cả buổi Tối)']);
    assert.equal(summarizeSettingsChange(null, { centerClosures: { '2026-12-25': ['all', 'morning1'] } }).lines[0], 'Ngày nghỉ 25/12/2026: nghỉ cả ngày');
}
console.log('schedule-audit.test.js: all assertions passed');
