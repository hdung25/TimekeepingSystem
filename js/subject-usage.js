// ================= THỐNG KÊ SỬ DỤNG MÔN (v297) =================
// Trước khi bấm "Ngừng dạy" hay "Xóa" một môn, quản lý cần biết môn đó còn được dùng ở đâu:
//   - Lịch sắp tới: các ngày đã xếp (tài liệu schedules có ngày >= hôm nay).
//   - Lặp hằng tuần: lịch ngày mới nhất của từng thứ (theo manifest) có môn này → các tuần
//     sau chưa xếp sẽ KẾ THỪA lịch đó, nên môn vẫn tự xuất hiện mãi cho tới khi đổi lịch.
//   - Lịch gần đây: 5 tuần trước hôm nay (để biết môn vừa mới dạy).
//   - Công: phiên chấm công từ đầu tháng trước tới nay (lương có thể chưa chốt).
// Chỉ ĐỌC dữ liệu. Phần phân tích là hàm thuần (chạy được trong Node để kiểm thử).
(function (root) {
    'use strict';

    var BRANCHES = ['cs1', 'cs2', 'cs3'];
    var SECTION_LABELS = {
        morning1: 'Sáng 1', morning2: 'Sáng 2', afternoon1: 'Chiều 1',
        afternoon2: 'Chiều 2', evening1: 'Tối 1', evening2: 'Tối 2'
    };
    var WEEKDAYS = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
    var RECENT_DAYS = 35;
    var CACHE_MS = 3 * 60 * 1000;

    function pad(n) { return String(n).padStart(2, '0'); }
    function dateKey(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
    function parseKey(key) {
        var p = String(key || '').split('-').map(Number);
        return new Date(p[0], (p[1] || 1) - 1, p[2] || 1);
    }
    function addDays(key, days) {
        var d = parseKey(key);
        d.setDate(d.getDate() + days);
        return dateKey(d);
    }
    function prevMonthStart(key) {
        var d = parseKey(key);
        return dateKey(new Date(d.getFullYear(), d.getMonth() - 1, 1));
    }
    function weekdayOf(key) { return WEEKDAYS[parseKey(key).getDay()]; }
    function shortDate(key) { var p = String(key).split('-'); return p[2] + '/' + p[1]; }
    function niceDate(key) { return weekdayOf(key) + ' ' + shortDate(key); }
    function str(v) { return String(v == null ? '' : v).normalize('NFC').trim(); }

    // "cs2__2026-12-10" → { branch: 'cs2', date: '2026-12-10' }
    function parseScheduleDocId(id) {
        var m = /^([a-z0-9]+)__(\d{4}-\d{2}-\d{2})$/.exec(String(id || ''));
        return m ? { branch: m[1], date: m[2] } : null;
    }

    function rowSubjectIds(row) {
        var ids = [];
        str(row && row.lopId).split('+').forEach(function (id) { if (str(id)) ids.push(str(id)); });
        if (row && Array.isArray(row.lopIds)) row.lopIds.forEach(function (id) { if (str(id)) ids.push(str(id)); });
        return ids;
    }

    // Ca có mã môn → so mã. Ca cũ chưa có mã → so đúng tên (phân biệt hoa/thường, vì
    // "Kèm 1:1 tại nhà" và "KÈM 1:1 TẠI NHÀ" là hai môn khác nhau).
    function rowMatches(row, subject) {
        if (!row || typeof row !== 'object') return false;
        var ids = rowSubjectIds(row);
        if (ids.length) return ids.indexOf(String(subject.id)) !== -1;
        return !!str(row.lop) && str(row.lop) === str(subject.name);
    }

    function rowTeachers(row) {
        var names = [];
        if (Array.isArray(row.gvList)) row.gvList.forEach(function (t) { if (t && str(t.name)) names.push(str(t.name)); });
        if (!names.length && str(row.gv)) names.push(str(row.gv));
        if (str(row.gvThayThe)) names.push(str(row.gvThayThe) + ' (thay)');
        return names;
    }

    function scheduleRows(data) {
        var rows = [];
        Object.keys(data || {}).forEach(function (section) {
            if (section.charAt(0) === '_' || !Array.isArray(data[section])) return;
            data[section].forEach(function (row, index) {
                if (row && typeof row === 'object') rows.push({ section: section, index: index, row: row });
            });
        });
        return rows;
    }

    function sessionSubjectIds(session) {
        var ids = [];
        str(session && session.role).split('+').forEach(function (id) { if (str(id)) ids.push(str(id)); });
        (Array.isArray(session && session.linkedScheduleLocators) ? session.linkedScheduleLocators : [])
            .forEach(function (loc) { if (loc && str(loc.classId)) str(loc.classId).split('+').forEach(function (id) { if (str(id)) ids.push(str(id)); }); });
        return ids;
    }

    function emptyUsage() {
        return {
            upcoming: [], repeating: [], recentDays: 0, lastPastDate: '',
            attendance: { thisMonth: 0, prevMonth: 0, lastDate: '', staff: [] },
            teachers: [], status: 'idle', canDelete: true
        };
    }

    // input: { subjects, today, scheduleDocs:[{id,data}], latestDocIds:[docId],
    //          attendanceDocs:[{id,data}] }
    function analyze(input) {
        var today = input.today;
        var recentFrom = addDays(today, -RECENT_DAYS);
        var monthStart = today.slice(0, 8) + '01';
        var prevStart = prevMonthStart(today);
        var latest = {};
        (input.latestDocIds || []).forEach(function (id) { latest[id] = true; });
        var subjects = (input.subjects || []).filter(function (s) { return s && s.isGroup !== true; });
        var result = {};
        subjects.forEach(function (s) { result[s.id] = emptyUsage(); });
        var seenDoc = {};
        var recentDays = {};
        var teacherSets = {};
        var staffSets = {};

        (input.scheduleDocs || []).forEach(function (doc) {
            if (!doc || seenDoc[doc.id]) return;
            seenDoc[doc.id] = true;
            var where = parseScheduleDocId(doc.id);
            if (!where) return;
            var rows = scheduleRows(doc.data);
            subjects.forEach(function (subject) {
                var usage = result[subject.id];
                rows.forEach(function (item) {
                    if (!rowMatches(item.row, subject)) return;
                    var entry = {
                        date: where.date, branch: where.branch, section: item.section,
                        sectionLabel: SECTION_LABELS[item.section] || item.section,
                        start: str(item.row.start), end: str(item.row.end), room: str(item.row.phong),
                        teachers: rowTeachers(item.row), weekday: weekdayOf(where.date)
                    };
                    if (where.date >= today) {
                        usage.upcoming.push(entry);
                        (teacherSets[subject.id] = teacherSets[subject.id] || {});
                        entry.teachers.forEach(function (t) { teacherSets[subject.id][t] = true; });
                    } else if (where.date >= recentFrom) {
                        (recentDays[subject.id] = recentDays[subject.id] || {})[where.date] = true;
                        if (where.date > usage.lastPastDate) usage.lastPastDate = where.date;
                    }
                    if (latest[doc.id]) {
                        usage.repeating.push(entry);
                        (teacherSets[subject.id] = teacherSets[subject.id] || {});
                        entry.teachers.forEach(function (t) { teacherSets[subject.id][t] = true; });
                    }
                });
            });
        });

        (input.attendanceDocs || []).forEach(function (doc) {
            var data = doc && doc.data || {};
            var date = str(data.date) || str(doc && doc.id).slice(0, 10);
            if (date < prevStart || date > today) return;
            (Array.isArray(data.sessions) ? data.sessions : []).forEach(function (session) {
                var ids = sessionSubjectIds(session);
                if (!ids.length) return;
                subjects.forEach(function (subject) {
                    if (ids.indexOf(String(subject.id)) === -1) return;
                    var a = result[subject.id].attendance;
                    if (date >= monthStart) a.thisMonth++; else a.prevMonth++;
                    if (date > a.lastDate) a.lastDate = date;
                    if (str(data.name)) (staffSets[subject.id] = staffSets[subject.id] || {})[str(data.name)] = true;
                });
            });
        });

        var order = function (a, b) {
            return (a.date + a.branch + a.start).localeCompare(b.date + b.branch + b.start);
        };
        subjects.forEach(function (subject) {
            var u = result[subject.id];
            u.upcoming.sort(order);
            u.repeating.sort(function (a, b) {
                return (parseKey(a.date).getDay() || 7) - (parseKey(b.date).getDay() || 7) ||
                    a.branch.localeCompare(b.branch) || a.start.localeCompare(b.start);
            });
            u.recentDays = Object.keys(recentDays[subject.id] || {}).length;
            u.teachers = Object.keys(teacherSets[subject.id] || {}).sort();
            u.attendance.staff = Object.keys(staffSets[subject.id] || {}).sort();
            var upcomingDays = {};
            u.upcoming.forEach(function (e) { upcomingDays[e.branch + e.date] = true; });
            u.upcomingDays = Object.keys(upcomingDays).length;
            u.nextDate = u.upcoming.length ? u.upcoming[0].date : '';
            var hasAttendance = u.attendance.thisMonth + u.attendance.prevMonth > 0;
            if (u.upcoming.length || u.repeating.length) u.status = 'scheduled';
            else if (u.recentDays || hasAttendance) u.status = 'recent';
            else u.status = 'idle';
            u.canDelete = u.status === 'idle';
        });
        return {
            today: today, recentFrom: recentFrom, attendanceFrom: prevStart,
            bySubject: result
        };
    }

    // Câu tóm tắt dùng trong hộp xác nhận Ngừng dạy / Xóa.
    function describe(usage) {
        var parts = [];
        if (usage.upcoming.length) {
            parts.push('còn ' + usage.upcoming.length + ' ca lịch sắp tới trong ' + usage.upcomingDays +
                ' ngày (gần nhất ' + niceDate(usage.nextDate) + ')');
        }
        if (usage.repeating.length) {
            var slots = {};
            usage.repeating.forEach(function (e) { slots[e.weekday + ' ' + e.branch.toUpperCase()] = true; });
            parts.push('đang lặp hằng tuần (' + Object.keys(slots).join(', ') + ')');
        }
        if (!usage.upcoming.length && !usage.repeating.length && usage.recentDays) {
            parts.push('có lịch ' + usage.recentDays + ' ngày trong 5 tuần qua (gần nhất ' + niceDate(usage.lastPastDate) + ')');
        }
        var a = usage.attendance;
        if (a.thisMonth + a.prevMonth > 0) {
            parts.push('có ' + (a.thisMonth + a.prevMonth) + ' phiên chấm công từ đầu tháng trước (gần nhất ' + niceDate(a.lastDate) + ')');
        }
        return parts;
    }

    // ---- Đọc dữ liệu (trình duyệt) ----
    var cache = null;

    async function load(options) {
        options = options || {};
        var subjects = options.subjects || [];
        // Nhớ dữ liệu thô vài phút (mở bảng rồi bấm Ngừng không đọc lại); phân tích lại mỗi
        // lần theo danh sách môn hiện tại để môn vừa thêm/ngừng luôn đúng.
        if (!options.force && cache && Date.now() - cache.at < CACHE_MS) return finish(cache.raw, subjects);
        if (typeof db === 'undefined' || typeof firebase === 'undefined') throw new Error('Chưa kết nối được dữ liệu.');
        var today = dateKey(new Date());
        var recentFrom = addDays(today, -RECENT_DAYS);
        var documentId = firebase.firestore.FieldPath.documentId();

        var rangeSnaps = await Promise.all(BRANCHES.map(function (branch) {
            return db.collection('schedules')
                .where(documentId, '>=', branch + '__' + recentFrom)
                .where(documentId, '<=', branch + '__')
                .get({ source: 'server' });
        }));
        var scheduleDocs = [];
        var have = {};
        rangeSnaps.forEach(function (snap) {
            snap.docs.forEach(function (d) { have[d.id] = true; scheduleDocs.push({ id: d.id, data: d.data() }); });
        });

        // Ngày mới nhất của từng thứ ở mỗi cơ sở = nguồn kế thừa cho các tuần chưa xếp.
        var manifests = await Promise.all(BRANCHES.map(function (branch) {
            return db.collection('settings').doc('schedule_manifest_' + branch).get({ source: 'server' })
                .then(function (snap) {
                    if (snap.exists || branch !== 'cs1') return snap;
                    return db.collection('settings').doc('schedule_manifest').get({ source: 'server' });
                });
        }));
        var latestDocIds = [];
        manifests.forEach(function (snap, i) {
            if (!snap || !snap.exists) return;
            var data = snap.data() || {};
            Object.keys(data).forEach(function (key) {
                if (!/^[0-6]$/.test(key) || !Array.isArray(data[key])) return;
                var ids = data[key].filter(function (id) {
                    var p = parseScheduleDocId(id);
                    return p && p.branch === BRANCHES[i];
                }).sort();
                if (ids.length) latestDocIds.push(ids[ids.length - 1]);
            });
        });
        var older = latestDocIds.filter(function (id) { return !have[id]; });
        var olderSnaps = await Promise.all(older.map(function (id) {
            return db.collection('schedules').doc(id).get({ source: 'server' });
        }));
        olderSnaps.forEach(function (snap) {
            if (snap.exists) scheduleDocs.push({ id: snap.id, data: snap.data() });
        });

        var attSnap = await db.collection('attendance_logs')
            .where('date', '>=', prevMonthStart(today))
            .get({ source: 'server' });
        var attendanceDocs = attSnap.docs.map(function (d) { return { id: d.id, data: d.data() }; });

        var raw = {
            today: today, scheduleDocs: scheduleDocs, latestDocIds: latestDocIds,
            attendanceDocs: attendanceDocs, loadedAt: new Date(),
            reads: scheduleDocs.length + manifests.length + attendanceDocs.length
        };
        cache = { at: Date.now(), raw: raw };
        return finish(raw, subjects);
    }

    function finish(raw, subjects) {
        var result = analyze({
            subjects: subjects, today: raw.today, scheduleDocs: raw.scheduleDocs,
            latestDocIds: raw.latestDocIds, attendanceDocs: raw.attendanceDocs
        });
        result.loadedAt = raw.loadedAt;
        return result;
    }

    function clearCache() { cache = null; }

    var api = {
        analyze: analyze, describe: describe, load: load, clearCache: clearCache,
        parseScheduleDocId: parseScheduleDocId, rowMatches: rowMatches,
        niceDate: niceDate, shortDate: shortDate, SECTION_LABELS: SECTION_LABELS, RECENT_DAYS: RECENT_DAYS
    };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    root.SubjectUsage = api;
})(typeof window !== 'undefined' ? window : globalThis);
