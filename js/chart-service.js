// Chart Data Service v2 — Optimized with batch queries + memory cache
// Uses existing DBService functions. Does NOT modify any data.

const ChartService = {

    // ===== MEMORY CACHE =====
    _cache: {},

    _getCacheKey: (type, monthStr, userId) => `${type}_${monthStr}_${userId || 'all'}`,

    _clearCache: () => { ChartService._cache = {}; },

    // ===== BATCH: Get ALL attendance for a month (single WHERE query) =====
    _getAllMonthAttendance: async (monthStr, userId = null) => {
        const cacheKey = ChartService._getCacheKey('attendance', monthStr, userId);
        if (ChartService._cache[cacheKey]) return ChartService._cache[cacheKey];

        try {
            if (userId) {
                const logs = await DBService.getMonthlyAttendance(monthStr, userId, true, { strict: true });
                const ownLogs = logs.map(log => ({ ...log, _userId: userId }));
                ChartService._cache[cacheKey] = ownLogs;
                return ownLogs;
            }
            const [year, month] = monthStr.split('-').map(Number);
            const daysInMonth = new Date(year, month, 0).getDate();
            const startDate = `${monthStr}-01`;
            const endDate = `${monthStr}-${String(daysInMonth).padStart(2, '0')}`;

            // Single Firestore query for ALL users in the month
            const snap = await db.collection('attendance_logs')
                .where('date', '>=', startDate)
                .where('date', '<=', endDate)
                .get();

            const allLogs = [];
            snap.forEach(doc => {
                const data = doc.data();
                if (!data.date) data.date = doc.id.split('_')[0];
                if (!data.sessions || !Array.isArray(data.sessions)) {
                    if (data.checkIn) {
                        data.sessions = [{ id: 'legacy', start: data.checkIn, checkIn: data.checkIn, checkOut: data.checkOut || null }];
                    } else {
                        data.sessions = [];
                    }
                }
                // Extract userId from doc ID pattern: "YYYY-MM-DD_userId"
                data._userId = doc.id.includes('_') ? doc.id.split('_').slice(1).join('_') : (data.userId || '');
                data._docId = doc.id;
                allLogs.push(data);
            });

            ChartService._cache[cacheKey] = allLogs;
            return allLogs;
        } catch (e) {
            console.error('[ChartService] Batch attendance error:', e);
            return [];
        }
    },

    // ===== BATCH: Get ALL schedules for a month =====
    _getAllMonthSchedules: async (monthStr) => {
        const cacheKey = ChartService._getCacheKey('schedules', monthStr);
        if (ChartService._cache[cacheKey]) return ChartService._cache[cacheKey];

        try {
            const schedules = await DBService.getMonthlySchedule(monthStr);

            ChartService._cache[cacheKey] = schedules;
            return schedules;
        } catch (e) {
            console.error('[ChartService] Batch schedules error:', e);
            return {};
        }
    },

    // ===== MASTER: Load all data at once for a month =====
    // Có userId (Bảng cá nhân): chỉ cần lịch của chính người đó tới hôm nay và không cần danh
    // sách nhân sự → xem _getStaffMonthSchedules. Không có userId (thống kê quản lý): như cũ.
    loadMonthData: async (monthStr, userId = null) => {
        if (userId) {
            const [allLogs, schedules] = await Promise.all([
                ChartService._getAllMonthAttendance(monthStr, userId),
                ChartService._getStaffMonthSchedules(monthStr, userId)
            ]);
            return { allLogs, schedules, users: [] };
        }
        const [allLogs, schedules, users] = await Promise.all([
            ChartService._getAllMonthAttendance(monthStr, userId),
            ChartService._getAllMonthSchedules(monthStr),
            ChartService._getCachedUsers()
        ]);
        return { allLogs, schedules, users };
    },

    _STAFF_SCHEDULE_CACHE_VERSION: 1,
    _STAFF_SCHEDULE_CACHE_MAX_AGE_MS: 3 * 60 * 60 * 1000,

    _localDateKey: (date = new Date()) =>
        `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`,

    // Chỉ giữ các lớp người đó được xếp/nhận (cùng phép lọc với thống kê đúng giờ).
    _assignedRowsByDay: (schedules, userId, keepDay = () => true) => {
        const sections = ['morning1', 'morning2', 'afternoon1', 'afternoon2', 'evening1', 'evening2'];
        const days = {};
        Object.entries(schedules || {}).forEach(([dateKey, day]) => {
            if (!keepDay(dateKey)) return;
            const kept = {};
            sections.forEach(sec => {
                const rows = (day?.[sec] || []).filter(cls => ChartService._getRegisteredClasses({ [sec]: [cls] }, userId).length > 0);
                if (rows.length) kept[sec] = rows;
            });
            days[dateKey] = kept;
        });
        return days;
    },

    // Bảng cá nhân mở rất nhiều lần mỗi ngày. Trước đây mỗi lần đọc lại lịch CẢ THÁNG của
    // 3 cơ sở (kể cả ngày tương lai, ≈220 lượt đọc). Nay: chỉ tới hôm nay; các ngày đã qua
    // được nhớ trên máy tối đa 3 giờ (trong cùng ngày) → lần mở sau chỉ đọc lịch hôm nay.
    // Chỉ dùng cho biểu đồ/thống kê hiển thị; không có gì được ghi hay tính lương từ đây.
    _getStaffMonthSchedules: async (monthStr, userId) => {
        const cacheKey = ChartService._getCacheKey('staff_schedules', monthStr, userId);
        if (ChartService._cache[cacheKey]) return ChartService._cache[cacheKey];
        const today = ChartService._localDateKey();
        const todayMonth = today.slice(0, 7);
        if (monthStr > todayMonth) return {};
        const until = monthStr === todayMonth ? today : '';
        const storeKey = `chart_staff_sched_${userId}_${monthStr}`;
        const promise = (async () => {
            let stored = null;
            try { stored = JSON.parse(localStorage.getItem(storeKey) || 'null'); } catch (_) { stored = null; }
            const usable = stored && stored.v === ChartService._STAFF_SCHEDULE_CACHE_VERSION && stored.savedOn === today &&
                Date.now() - Number(stored.savedAt || 0) < ChartService._STAFF_SCHEDULE_CACHE_MAX_AGE_MS &&
                stored.days && typeof stored.days === 'object';
            try {
                let schedules;
                if (usable && until) {
                    // Đọc lại mọi ngày từ ngày cuối đã nhớ (không kể) tới hôm nay.
                    const readCache = new Map();
                    const missing = [];
                    const lastDay = Number(until.slice(8, 10));
                    for (let d = 1; d <= lastDay; d++) {
                        const dateKey = `${monthStr}-${String(d).padStart(2, '0')}`;
                        if (dateKey === today || !stored.days[dateKey]) missing.push(dateKey);
                    }
                    const fetched = {};
                    await Promise.all(missing.flatMap(dateKey => ['cs1', 'cs2', 'cs3'].map(branch =>
                        DBService.getSchedule(`${branch}__${dateKey}`, { readCache }).then(data => {
                            const day = (fetched[dateKey] ||= {});
                            Object.entries(data || {}).forEach(([sec, rows]) => {
                                if (!Array.isArray(rows)) return;
                                day[sec] = (day[sec] || []).concat(rows.map((row, idx) => ({ ...row, _branch: branch, _compositeKey: `${branch}__${dateKey}`, _originalIndex: idx })));
                            });
                        }))));
                    schedules = { ...stored.days, ...ChartService._assignedRowsByDay(fetched, userId) };
                } else {
                    const full = await DBService.getMonthlySchedule(monthStr, until ? { untilDateKey: until } : {});
                    schedules = ChartService._assignedRowsByDay(full, userId);
                }
                try {
                    const pastDays = {};
                    Object.keys(schedules).forEach(dateKey => { if (dateKey < today) pastDays[dateKey] = schedules[dateKey]; });
                    localStorage.setItem(storeKey, JSON.stringify({
                        v: ChartService._STAFF_SCHEDULE_CACHE_VERSION, savedOn: today,
                        savedAt: usable ? stored.savedAt : Date.now(), days: pastDays
                    }));
                    ChartService._pruneStaffScheduleCache(storeKey);
                } catch (_) { /* bộ nhớ máy đầy: chỉ mất phần nhớ đệm */ }
                return schedules;
            } catch (e) {
                console.error('[ChartService] Staff schedules error:', e);
                delete ChartService._cache[cacheKey];
                return {};
            }
        })();
        ChartService._cache[cacheKey] = promise;
        return promise;
    },

    _pruneStaffScheduleCache: (keepKey) => {
        try {
            for (let i = localStorage.length - 1; i >= 0; i--) {
                const key = localStorage.key(i);
                if (key && key.startsWith('chart_staff_sched_') && key !== keepKey) localStorage.removeItem(key);
            }
        } catch (_) { /* ignore */ }
    },

    _getCachedUsers: async () => {
        const cacheKey = 'users_all';
        if (ChartService._cache[cacheKey]) return ChartService._cache[cacheKey];
        const users = await DBService.getUsers();
        ChartService._cache[cacheKey] = users;
        return users;
    },

    // ===== HELPER: Get registered classes for a user =====
    _getRegisteredClasses: (daySchedule, userId) => {
        const sections = ['morning1', 'morning2', 'afternoon1', 'afternoon2', 'evening1', 'evening2'];
        const classes = [];
        sections.forEach(sec => {
            (daySchedule[sec] || []).forEach(cls => {
                // Dùng helper chung (db-service.js): lớp xếp NHIỀU GV lưu ở gvList/gvThayTeList,
                // chỉ so registeredTeachers thì bỏ sót toàn bộ GV do admin xếp sẵn.
                const assigned = typeof isAssignedToClass === 'function'
                    ? isAssignedToClass(cls, userId)
                    : (cls.registeredTeachers || []).some(t => t.id === userId);
                if (assigned) classes.push(cls);
            });
        });
        return classes;
    },

    // ===== 1. PUNCTUALITY (from cached data) =====
    getStaffPunctuality: (allLogs, schedules, userId) => {
        let ontime = 0, late = 0, absent = 0;
        const userLogs = allLogs.filter(l => l._userId === userId);
        const today = new Date();

        Object.keys(schedules).forEach(dateKey => {
            const daySchedule = schedules[dateKey];
            const dayLog = userLogs.find(l => l.date === dateKey);
            const sessions = dayLog ? (dayLog.sessions || []) : [];
            const registeredClasses = ChartService._getRegisteredClasses(daySchedule, userId);

            registeredClasses.forEach(cls => {
                const schedStart = new Date(`${dateKey}T${cls.start}`);
                if (!Number.isFinite(schedStart.getTime()) || schedStart > today) return;
                let schedEnd = new Date(`${dateKey}T${cls.end}`);
                if (schedEnd <= schedStart) schedEnd = new Date(schedEnd.getTime() + 86400000);
                const candidates = sessions.filter(s => {
                    if (s.isAbsent) return false;
                    if (s.branch && cls._branch && s.branch !== cls._branch) return false;
                    const checkIn = new Date(s.checkIn || s.start);
                    const checkOut = s.checkOut ? new Date(s.checkOut) : today;
                    return checkIn < schedEnd && checkOut > schedStart;
                }).sort((a,b) => new Date(a.checkIn || a.start) - new Date(b.checkIn || b.start));
                const matched = candidates[0];

                if (!matched) {
                    if (schedEnd <= today) absent++;
                } else {
                    const checkIn = new Date(matched.checkIn || matched.start);
                    const diffMs = schedStart - checkIn;
                    // Trễ tối đa 30 giây vẫn là đúng giờ, như Bảng Công.
                    if (diffMs < -30 * 1000) late++;
                    else ontime++;
                }
            });
        });

        return { ontime, late, absent, total: ontime + late + absent };
    },

    // ===== 2. WEEKLY HOURS (from cached data) =====
    getWeeklyHours: (allLogs, monthStr, userId) => {
        const userLogs = allLogs.filter(l => l._userId === userId);
        const [year, month] = monthStr.split('-').map(Number);
        const daysInMonth = new Date(year, month, 0).getDate();

        const weeks = [];
        for (let d = 1; d <= daysInMonth; d++) {
            const weekNum = Math.ceil(d / 7);
            if (!weeks[weekNum - 1]) weeks[weekNum - 1] = { week: `Tuần ${weekNum}`, totalMinutes: 0 };

            const dateKey = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
            const dayLog = userLogs.find(l => l.date === dateKey);
            if (!dayLog || !dayLog.sessions) continue;

            dayLog.sessions.forEach(s => {
                if (s.checkIn && s.checkOut) {
                    const mins = (new Date(s.checkOut) - new Date(s.checkIn)) / 60000;
                    if (mins > 0 && mins < 720) weeks[weekNum - 1].totalMinutes += mins;
                }
            });
        }

        return weeks.filter(w => w).map(w => ({
            week: w.week,
            hours: Math.round(w.totalMinutes / 60 * 10) / 10
        }));
    },

    // ===== 3. STAFF COMPARISON (from cached data) =====
    getAllStaffComparison: (allLogs, users) => {
        const staffUsers = users.filter(u => u.role !== 'admin');

        const results = staffUsers.map(u => {
            const userLogs = allLogs.filter(l => l._userId === u.id);
            let totalMins = 0, sessionCount = 0;

            userLogs.forEach(day => {
                (day.sessions || []).forEach(s => {
                    if (s.checkIn && s.checkOut) {
                        const mins = (new Date(s.checkOut) - new Date(s.checkIn)) / 60000;
                        if (mins > 0 && mins < 720) { totalMins += mins; sessionCount++; }
                    }
                });
            });

            return {
                name: u.name || u.username || 'N/A',
                hours: Math.round(totalMins / 60 * 10) / 10,
                sessions: sessionCount
            };
        });

        results.sort((a, b) => b.hours - a.hours);
        return results;
    },

    // ===== 4. LATE TREND (uses batch per month) =====
    getLateTrend: async (numMonths = 3) => {
        const now = new Date();
        const results = [];

        for (let i = numMonths - 1; i >= 0; i--) {
            const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
            const monthStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
            const monthLabel = `T${d.getMonth() + 1}`;

            const { allLogs, schedules, users } = await ChartService.loadMonthData(monthStr);
            const staffUsers = users.filter(u => u.role !== 'admin');

            let totalLate = 0, totalSessions = 0;

            staffUsers.forEach(u => {
                const punct = ChartService.getStaffPunctuality(allLogs, schedules, u.id);
                totalLate += punct.late;
                totalSessions += punct.total;
            });

            results.push({
                month: monthLabel,
                lateCount: totalLate,
                latePercent: totalSessions > 0 ? Math.round(totalLate / totalSessions * 100) : 0
            });
        }

        return results;
    },

    // ===== 5. ROLE DISTRIBUTION (from cached data) =====
    getRoleDistribution: (allLogs) => {
        const roleMap = {};

        allLogs.forEach(day => {
            (day.sessions || []).forEach(s => {
                if (s.checkIn && s.checkOut && s.role) {
                    const roleName = (typeof s.role === 'object' ? s.role.name : s.role) || 'Chưa chọn';
                    const mins = (new Date(s.checkOut) - new Date(s.checkIn)) / 60000;
                    if (mins > 0 && mins < 720) roleMap[roleName] = (roleMap[roleName] || 0) + mins;
                }
            });
        });

        return Object.entries(roleMap)
            .map(([role, mins]) => ({ role, hours: Math.round(mins / 60 * 10) / 10 }))
            .sort((a, b) => b.hours - a.hours);
    },

    // ===== SUMMARY STATS (from cached data) =====
    getSummaryStats: (allLogs, users) => {
        const staffUsers = users.filter(u => u.role !== 'admin');
        let totalHours = 0, totalSessions = 0, activeDays = new Set();

        allLogs.forEach(day => {
            (day.sessions || []).forEach(s => {
                if (s.checkIn && s.checkOut) {
                    const mins = (new Date(s.checkOut) - new Date(s.checkIn)) / 60000;
                    if (mins > 0 && mins < 720) {
                        totalHours += mins / 60;
                        totalSessions++;
                        activeDays.add(day.date);
                    }
                }
            });
        });

        return {
            totalStaff: staffUsers.length,
            totalHours: Math.round(totalHours),
            totalSessions,
            activeDays: activeDays.size
        };
    }
};
