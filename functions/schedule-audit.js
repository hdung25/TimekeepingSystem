'use strict';
// Nhật ký sửa lịch (v294, yêu cầu chủ TT 08/12/2026: "người xếp lịch xếp hay sai… không để
// lấp liếm, phải truy vết được").
//
// Mỗi lần tài liệu schedules/{cs__ngày} đổi, hàm máy chủ (Firestore trigger, có danh tính người
// ghi do Firebase xác thực — không phải trường do máy người dùng tự khai) gọi
// summarizeScheduleChange(before, after) và ghi một dòng vào schedule_change_log. Rules cấm mọi
// máy người dùng ghi/sửa/xoá nhật ký; chỉ chủ (admin) được đọc.
//
// Module thuần (không Firebase) — có test ở functions/test/schedule-audit.test.js.

const SECTION_KEYS = ['morning1', 'morning2', 'afternoon1', 'afternoon2', 'evening1', 'evening2'];
const SECTION_LABELS = {
    morning1: 'Sáng 1', morning2: 'Sáng 2', afternoon1: 'Chiều 1',
    afternoon2: 'Chiều 2', evening1: 'Tối 1', evening2: 'Tối 2'
};
const MAX_LINES = 120;
const MAX_ROW_JSON = 120000;

const str = value => String(value == null ? '' : value).normalize('NFC').trim();
const norm = value => str(value).replace(/\s+/g, ' ').toLowerCase();
const people = list => (Array.isArray(list) ? list : [])
    .filter(item => item && (item.id || item.name))
    .map(item => ({ id: str(item.id), name: str(item.name) }));

function mainTeachers(row) {
    const list = people(row && row.gvList);
    if (list.length) return list;
    return row && (row.gv || row.gvId) ? [{ id: str(row.gvId), name: str(row.gv) }] : [];
}
function substitutes(row) {
    const merged = [...people(row && row.gvThayTeList), ...people(row && row.gvThayTheList)];
    if (!merged.length) {
        if (row && (row.gvThayTe || row.gvThayTeId)) merged.push({ id: str(row.gvThayTeId), name: str(row.gvThayTe) });
        if (row && (row.gvThayThe || row.gvThayTheId)) merged.push({ id: str(row.gvThayTheId), name: str(row.gvThayThe) });
    }
    const seen = new Set();
    return merged.filter(item => { const key = item.id || norm(item.name); if (seen.has(key)) return false; seen.add(key); return true; });
}
const namesOf = list => list.map(item => item.name || item.id).join(', ') || 'trống';
const idsOf = list => list.map(item => item.id || norm(item.name)).sort().join(',');
const absencesOf = row => [...(Array.isArray(row && row.teacherAbsences) ? row.teacherAbsences : []),
    ...(Array.isArray(row && row.substituteAbsences) ? row.substituteAbsences : [])]
    .filter(Boolean)
    .map(item => `${str(item.teacherName || item.teacherId)}:${str(item.type)}:${str(item.status)}`)
    .sort().join(';');
const registrationsOf = row => people(row && row.registeredTeachers).map(item => item.id || norm(item.name)).sort().join(',');
const rowTitle = row => `${str(row && row.lop) || `Lớp chưa đặt tên${row && row.phong ? ` (${str(row.phong)})` : ''}`} ${str(row && row.start)}`.trim();

function rowsByKey(day) {
    const map = new Map();
    SECTION_KEYS.forEach(section => {
        const rows = Array.isArray(day && day[section]) ? day[section] : [];
        rows.forEach((row, index) => {
            if (!row || typeof row !== 'object') return;
            let key = str(row.shiftId) || `${section}|${norm(row.lop)}|${norm(row.start)}|${norm(row.phong)}`;
            while (map.has(key)) key += '#';
            map.set(key, { section, index, row });
        });
    });
    return map;
}

// Danh sách thay đổi của một dòng lớp đã có ở cả hai bản.
function rowFieldChanges(before, after) {
    const parts = [];
    if (norm(before.lop) !== norm(after.lop)) parts.push(`tên lớp ${str(before.lop) || 'trống'} → ${str(after.lop) || 'trống'}`);
    if (norm(before.start) !== norm(after.start) || norm(before.end) !== norm(after.end)) {
        parts.push(`giờ ${str(before.start)}–${str(before.end)} → ${str(after.start)}–${str(after.end)}`);
    }
    if (norm(before.phong) !== norm(after.phong)) parts.push(`phòng ${str(before.phong) || 'trống'} → ${str(after.phong) || 'trống'}`);
    const mainBefore = mainTeachers(before), mainAfter = mainTeachers(after);
    if (idsOf(mainBefore) !== idsOf(mainAfter)) parts.push(`GV ${namesOf(mainBefore)} → ${namesOf(mainAfter)}`);
    const subBefore = substitutes(before), subAfter = substitutes(after);
    if (idsOf(subBefore) !== idsOf(subAfter)) parts.push(`GV thay ${namesOf(subBefore)} → ${namesOf(subAfter)}`);
    if ((before.isClosed === true) !== (after.isClosed === true)) parts.push(after.isClosed === true ? 'TẮT lớp' : 'mở lại lớp');
    if (absencesOf(before) !== absencesOf(after)) parts.push('đổi báo vắng');
    if (registrationsOf(before) !== registrationsOf(after)) parts.push('đổi người nhận lớp');
    if (Number(before.soHS || 0) !== Number(after.soHS || 0)) parts.push(`số HS ${Number(before.soHS || 0)} → ${Number(after.soHS || 0)}`);
    if (str(before.note) !== str(after.note)) parts.push(`ghi chú "${str(before.note)}" → "${str(after.note)}"`);
    return parts;
}

function rowLabel(entry) {
    const row = entry.row;
    const teachers = namesOf(mainTeachers(row));
    return `${SECTION_LABELS[entry.section] || entry.section} · ${rowTitle(row)}–${str(row.end)}${row.phong ? ` · ${str(row.phong)}` : ''} · ${teachers}`;
}

const stripRow = row => {
    const { teacherAbsenceHistory, classClosureHistory, assignmentTransferHistory, ...rest } = row || {};
    return rest;
};

// before/after: dữ liệu tài liệu (hoặc null nếu chưa có / đã xoá).
function summarizeScheduleChange(before, after) {
    const kind = !before && after ? 'create' : (before && !after ? 'delete' : 'update');
    const lines = [];
    const changes = [];
    const beforeRows = {};
    const afterRows = {};
    const beforeMap = rowsByKey(before || {});
    const afterMap = rowsByKey(after || {});
    const wasStop = !!(before && before._inheritanceStop);
    const isStop = !!(after && after._inheritanceStop);
    if (kind === 'create') lines.push(isStop ? 'Tạo điểm dừng kế thừa (ngày để trống)' : 'Ngày này thành LỊCH RIÊNG (không còn tự theo tuần trước)');
    if (kind === 'delete') lines.push('XOÁ lịch riêng của ngày (ngày quay về tự theo tuần trước)');
    if (kind === 'update' && wasStop !== isStop) lines.push(isStop ? 'Đặt điểm dừng kế thừa' : 'Gỡ điểm dừng kế thừa');
    const carryBefore = before && before._carryoverFrom && before._carryoverFrom.at;
    const carryAfter = after && after._carryoverFrom;
    if (carryAfter && carryAfter.at && carryAfter.at !== carryBefore) {
        lines.push(`Lấy/đồng bộ lịch từ ${str(carryAfter.sourceDocId).split('__').pop() || '?'}`);
    }

    afterMap.forEach((entry, key) => {
        const old = beforeMap.get(key);
        if (!old) {
            if (kind === 'create') return; // tạo mới: liệt kê ở dưới gọn hơn
            lines.push(`Thêm ${rowLabel(entry)}`);
            changes.push({ type: 'add', key, section: entry.section });
            afterRows[key] = stripRow(entry.row);
            return;
        }
        const parts = rowFieldChanges(old.row, entry.row);
        if (old.section !== entry.section) parts.unshift(`chuyển ${SECTION_LABELS[old.section]} → ${SECTION_LABELS[entry.section]}`);
        if (!parts.length) return;
        lines.push(`${SECTION_LABELS[entry.section]} · ${rowTitle(entry.row)}: ${parts.join('; ')}`);
        changes.push({ type: 'change', key, section: entry.section, fields: parts });
        beforeRows[key] = stripRow(old.row);
        afterRows[key] = stripRow(entry.row);
    });
    beforeMap.forEach((entry, key) => {
        if (afterMap.has(key)) return;
        if (kind === 'delete') return;
        lines.push(`Bỏ ${rowLabel(entry)}`);
        changes.push({ type: 'remove', key, section: entry.section });
        beforeRows[key] = stripRow(entry.row);
    });
    if (kind === 'create' && afterMap.size) {
        lines.push(`${afterMap.size} lớp: ${[...afterMap.values()].map(entry => rowTitle(entry.row)).slice(0, 40).join(', ')}${afterMap.size > 40 ? '…' : ''}`);
    }
    if (kind === 'delete' && beforeMap.size) {
        lines.push(`Đã có ${beforeMap.size} lớp: ${[...beforeMap.values()].map(entry => rowTitle(entry.row)).slice(0, 40).join(', ')}${beforeMap.size > 40 ? '…' : ''}`);
        beforeMap.forEach((entry, key) => { beforeRows[key] = stripRow(entry.row); });
    }
    if (kind === 'update') {
        // Map giữ thứ tự chèn = thứ tự lớp trong từng ca; so thứ tự của các lớp có ở cả hai bản.
        const commonInOrder = (map, section) => [...map]
            .filter(([key, entry]) => entry.section === section && beforeMap.has(key) && afterMap.has(key)).map(([key]) => key).join('|');
        const order = SECTION_KEYS.some(section => commonInOrder(beforeMap, section) !== commonInOrder(afterMap, section));
        if (order && !changes.length) lines.push('Đổi thứ tự lớp');
    }
    let rowsJson = JSON.stringify({ before: beforeRows, after: afterRows });
    if (rowsJson.length > MAX_ROW_JSON) rowsJson = rowsJson.slice(0, MAX_ROW_JSON) + '…(cắt bớt)';
    return {
        kind,
        meaningful: lines.length > 0,
        lines: lines.slice(0, MAX_LINES),
        truncated: lines.length > MAX_LINES,
        changeCount: changes.length,
        changes: changes.slice(0, 300),
        rowsJson,
        rowCountBefore: beforeMap.size,
        rowCountAfter: afterMap.size
    };
}

module.exports = { summarizeScheduleChange, rowFieldChanges, SECTION_KEYS };
