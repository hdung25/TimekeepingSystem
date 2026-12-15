// Schedule Management Logic

function hasTeachingEmploymentRole(value) {
    if (window.RolePolicy) return window.RolePolicy.hasTeachingEmploymentRole(value);
    const roles = Array.isArray(value)
        ? value
        : (Array.isArray(value?.roles) && value.roles.length ? value.roles : [value?.role || '']);
    return roles.some(r => ['giao-vien', 'teacher', 'teaching_assistant', 'assistant', 'staff'].includes(r));
}

document.addEventListener('DOMContentLoaded', async () => {
    if (window.waitAuth) {
        await window.waitAuth();
    }
    // Only initialize if we are on the page with schedule elements
    if (document.getElementById('schedule-table')) {
        initSchedule();
    }
});

function isCenterClosed(dateStr, shiftKey, centerClosures) {
    if (!centerClosures || !centerClosures[dateStr]) return false;
    const closures = centerClosures[dateStr];
    if (closures.includes('all') || closures.includes(shiftKey)) return true;
    const parentPeriod = /^(morning|afternoon|evening)[12]$/.exec(String(shiftKey || '').trim())?.[1] || '';
    return !!parentPeriod && closures.includes(parentPeriod);
}

function isScheduleTimePast(compositeKey, startTimeStr) {
    if (!compositeKey || !startTimeStr || typeof startTimeStr !== 'string') return false;
    try {
        const parts = compositeKey.split('__');
        if (parts.length < 2) return false;
        const dateStr = parts[1]; // YYYY-MM-DD
        
        const [y, m, d] = dateStr.split('-').map(Number);
        const [hr, min] = startTimeStr.split(':').map(Number);
        
        if (isNaN(y) || isNaN(m) || isNaN(d) || isNaN(hr) || isNaN(min)) return false;
        
        const classStart = new Date(y, m - 1, d, hr, min, 0, 0);
        return new Date() > classStart;
    } catch (e) {
        console.error("Error checking isScheduleTimePast:", e);
        return false;
    }
}

function isPastShift(dateKey, section) {
    const realToday = getLocalDateKey(new Date());
    if (dateKey < realToday) return true;
    if (dateKey > realToday) return false;
    
    // If today: check if current time has passed the default start of the shift
    if (!section.defaultStart) return false;
    const now = new Date();
    const currentMinutes = now.getHours() * 60 + now.getMinutes();
    const [sh, sm] = section.defaultStart.split(':').map(Number);
    return currentMinutes >= (sh * 60 + sm);
}

// Read failures must not become an apparently open centre. Keep this adapter
// local to the schedule page; settings used by other flows retain their API.
async function readScheduleClosureSettings() {
    const snapshot = await window.db.collection('settings').doc('system').get({ source: 'server' });
    if (!snapshot.exists) throw new Error('Chưa có cấu hình đóng/mở ca. Vui lòng kiểm tra Cài đặt hệ thống.');
    return snapshot.data();
}

function scheduleCoveringClosureKeys(keys, shiftKey) {
    const parent = shiftKey.replace(/[12]$/, '');
    return (Array.isArray(keys) ? keys : []).filter(key => ['all', parent, shiftKey].includes(key)).sort();
}

window.toggleSectionClosure = async function (dateKey, shiftKey, isChecked) {
    const mutationKey = `closure:${dateKey}:${shiftKey}`;
    if (!beginScheduleMutation(mutationKey)) return;
    try {
        const section = SECTIONS.find(item => item.key === shiftKey);
        if (!section || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) throw scheduleRowConflictError();
        if (isPastShift(dateKey, section)) throw new Error('Không thể chỉnh sửa buổi đã bắt đầu hoặc đã qua.');
        const settings = await readScheduleClosureSettings();
        const expectedKeys = scheduleCoveringClosureKeys(settings.centerClosures?.[dateKey], shiftKey);
        const scope = expectedKeys.includes('all') ? 'cả ngày' :
            (expectedKeys.some(key => ['morning', 'afternoon', 'evening'].includes(key)) ? 'cả buổi' : section.label);
        const confirmed = await UIService.confirm(isChecked
            ? `Tắt ${section.label} ngày ${dateKey} cho tất cả cơ sở? Trạng thái nghỉ trung tâm dùng chung cho các cơ sở.`
            : `Mở lại ${scope} ngày ${dateKey} cho tất cả cơ sở? Bỏ trạng thái nghỉ ${scope} sẽ áp dụng cho các lịch dùng chung, gồm lịch dạy, lễ tân và văn phòng. Các lớp/ca được tắt riêng vẫn giữ nguyên.`);
        if (!confirmed) return;
        const ref = window.db.collection('settings').doc('system');
        const closures = await window.db.runTransaction(async transaction => {
            const snapshot = await transaction.get(ref);
            if (!snapshot.exists) throw new Error('Không tìm thấy cấu hình đóng/mở ca.');
            if (isPastShift(dateKey, section)) throw new Error('Buổi đã bắt đầu. Hãy kiểm tra từng lớp trước khi thay đổi.');
            const current = snapshot.data().centerClosures || {};
            const currentKeys = Array.isArray(current[dateKey]) ? current[dateKey] : [];
            if (!isChecked && JSON.stringify(scheduleCoveringClosureKeys(currentKeys, shiftKey)) !== JSON.stringify(expectedKeys)) {
                throw new Error('Phạm vi nghỉ đã được thay đổi. Hãy tải lại lịch và xác nhận lại.');
            }
            // Keep legacy parent keys intact: receptionist/office consumers use
            // morning/afternoon/evening. Reopening a parent needs explicit consent
            // above; never convert it silently into teaching-only leaf keys.
            const nextKeys = isChecked ? [...new Set([...currentKeys, shiftKey])] :
                currentKeys.filter(key => !expectedKeys.includes(key));
            // An explicit empty array reopens the last closure. A merge of an
            // object with the date omitted would retain its old Firestore value.
            transaction.update(ref, { [`centerClosures.${dateKey}`]: nextKeys });
            return { ...current, [dateKey]: nextKeys };
        });
        DBService._invalidate('system_settings');
        window.centerClosures = closures;
        scheduleLastMutationFailed = false;
        renderDayTabs();
        UIService.toast(isChecked ? 'Đã tắt ca cho tất cả cơ sở.' : 'Đã mở lại ca cho tất cả cơ sở.', 'success');
    } catch (error) {
        showScheduleMutationError(error);
    } finally {
        await finishScheduleMutation(mutationKey);
    }
};

function requestClassClosureReason(row, dateKey, isClosed) {
    return new Promise(resolve => {
        const overlay = document.createElement('div');
        overlay.className = 'custom-modal-backdrop';
        overlay.innerHTML = `<div class="custom-modal-box" role="dialog" aria-modal="true" aria-label="Ghi nhận lớp nghỉ">
            <h3>${isClosed ? 'Ghi nhận lớp nghỉ' : 'Mở lại lớp'}</h3>
            <p>${scheduleEscapeHTML(dateKey)} · ${scheduleEscapeHTML(row.start)}–${scheduleEscapeHTML(row.end)} · ${scheduleEscapeHTML(row.lop)}</p>
            <p>Chỉ thay đổi trạng thái lớp này trong ngày đã chọn. Không xóa công, phân công hoặc ghi chú. Bảng lương đã gửi không tự thay đổi.</p>
            ${Array.isArray(row.classClosureHistory) && row.classClosureHistory.length ? `<p>Lần thay đổi gần nhất: ${scheduleEscapeHTML(row.classClosureHistory[row.classClosureHistory.length - 1].reason)}</p>` : ''}
            <label>Lý do / thông tin báo nghỉ<textarea class="table-input" maxlength="500" rows="3" data-closure-reason></textarea></label>
            <div class="custom-modal-actions"><button class="btn" data-cancel>Hủy bỏ</button><button class="btn btn-primary" data-save>Xác nhận</button></div>
        </div>`;
        const close = value => { overlay.remove(); resolve(value); };
        overlay.querySelector('[data-cancel]').onclick = () => close(null);
        overlay.querySelector('[data-save]').onclick = () => {
            const reason = overlay.querySelector('[data-closure-reason]').value.trim();
            if (!reason) { UIService.toast('Vui lòng nhập lý do để lưu lịch sử thay đổi.', 'warning'); return; }
            close(reason);
        };
        overlay.onclick = event => { if (event.target === overlay) close(null); };
        document.body.appendChild(overlay);
        overlay.querySelector('[data-closure-reason]').focus();
    });
}

window.toggleClassClosure = async function (compositeKey, caType, index, isChecked, renderedLocator) {
    if (window.__classClosurePending) return;
    const mutationKey = scheduleRowMutationKey(compositeKey, caType, index, renderedLocator);
    if (!beginScheduleMutation(mutationKey)) return;
    window.__classClosurePending = true;
    try {
        const dayData = await DBService.getSchedule(compositeKey, { source: 'server' });
        let locator = renderedLocator ? JSON.parse(renderedLocator) : null;
        const resolvedIndex = locator ? resolveScheduleRowIndex(dayData?.[caType], locator) : index;
        const row = dayData?.[caType]?.[resolvedIndex];
        if (!row) throw scheduleRowConflictError();
        if (!locator) locator = scheduleRowLocator(row, resolvedIndex);
        if (renderedLocator) {
            assertScheduleRowIdentity(row, locator);
        }
        // Same class (by ID) but its room/time may have been edited since the
        // table was drawn: guard the write against this fresh row, not the old one.
        locator = { ...locator, index: resolvedIndex, signature: scheduleRowSignature(row) };
        const reason = await requestClassClosureReason(row, compositeKey.split('__').pop(), isChecked === true);
        if (!reason) return;
        locator.closureCommand = {
            expectedClosed: row.isClosed === true, reason,
            sourceDocId: row._isInheritedSchedule ? row._inheritedFromScheduleDocId : '',
            registeredStaffIds: (row.registeredTeachers || []).map(item => item.id).filter(Boolean)
        };
        await DBService.updateScheduleRowAtomic(
            compositeKey,
            caType,
            locator,
            latestRow => {
                assertScheduleRowIdentity(latestRow, locator);
                return { ...latestRow, isClosed: isChecked === true };
            },
            dayData
        );
        
        scheduleLastMutationFailed = false;
        UIService.toast(isChecked ? 'Đã ghi nhận lớp nghỉ, giữ nguyên dữ liệu công.' : 'Đã mở lại lớp, giữ nguyên lịch sử.', 'success');
    } catch (e) {
        showScheduleMutationError(e);
    } finally {
        try { await finishScheduleMutation(mutationKey); }
        finally { window.__classClosurePending = false; }
    }
};


let currentWeekStart = new Date(); // Start of the currently selected week (Monday)
let selectedDayIndex = 0; // 0 = Monday, 6 = Sunday
let currentBranch = 'cs1'; // Multi-branch support
let scheduleRenderGeneration = 0;
let scheduleAttendanceEvidenceWarningKey = '';
// userId -> { session, checkIn, end, hasOperational }: mạch làm việc liền của phiên đang MỞ.
let scheduleWorkChainsByUser = new Map();
const scheduleMutationsPending = new Set();
let scheduleLastMutationFailed = false;
let scheduleLastRenderedKey = '';
let currentShiftFilter = 'all'; // Filter for shifts (all, morning, afternoon, evening)
const DAYS = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'CN'];

const SECTIONS = [
    { key: 'morning1', label: 'Sáng - Ca 1', defaultStart: '07:30', defaultEnd: '09:00' },
    { key: 'morning2', label: 'Sáng - Ca 2', defaultStart: '09:15', defaultEnd: '10:45' },
    { key: 'afternoon1', label: 'Chiều - Ca 1', defaultStart: '14:00', defaultEnd: '15:30' },
    { key: 'afternoon2', label: 'Chiều - Ca 2', defaultStart: '15:30', defaultEnd: '17:00' },
    { key: 'evening1', label: 'Tối - Ca 1', defaultStart: '18:00', defaultEnd: '19:30' },
    { key: 'evening2', label: 'Tối - Ca 2', defaultStart: '19:30', defaultEnd: '21:00' }
];

// Branch helpers
function getCompositeKey(dateKey) {
    return `${currentBranch}__${dateKey}`;
}

window.switchBranch = function (branchId) {
    currentBranch = branchId;
    // Update tab UI
    document.querySelectorAll('.branch-tab').forEach(tab => {
        tab.classList.toggle('active', tab.dataset.branch === branchId);
    });
    renderTable();
};

function initSchedule() {
    // Payroll review links open the same schedule page on the date being checked.
    const reviewParams = new URLSearchParams(window.location.search);
    const reviewDate = reviewParams.get('date');
    const reviewBranch = reviewParams.get('branch');
    if (['cs1', 'cs2', 'cs3'].includes(reviewBranch)) currentBranch = reviewBranch;
    document.querySelectorAll('.branch-tab').forEach(tab => {
        tab.classList.toggle('active', tab.dataset.branch === currentBranch);
    });
    const parsedReviewDate = scheduleShiftDateTime(reviewDate, '00:00');
    if (parsedReviewDate && getLocalDateKey(parsedReviewDate) === reviewDate) currentWeekStart = parsedReviewDate;
    const activeDay = currentWeekStart.getDay();
    // 1. Align currentWeekStart to the previous Monday
    const day = currentWeekStart.getDay();
    const diff = currentWeekStart.getDate() - day + (day === 0 ? -6 : 1); // adjust when day is sunday
    currentWeekStart.setDate(diff);
    currentWeekStart.setHours(0, 0, 0, 0);

    // 2. Set today's tab as active initially
    selectedDayIndex = activeDay === 0 ? 6 : activeDay - 1;

    // 3. Render initial views
    renderWeekPicker();
    renderDayTabs();
    renderTable();

    // 4. Check for Admin/Assistant Role to show Save Button
    const roleRaw = localStorage.getItem('currentRole');
    const roles = typeof parseRoles === 'function' ? parseRoles(roleRaw) : (roleRaw ? [roleRaw] : []);
    const isEditor = roles.some(r => ['admin', 'assistant', 'senior_assistant'].includes(r));
    if (isEditor) {
        const adminActions = document.getElementById('admin-actions');
        if (adminActions) adminActions.style.display = 'flex';
        // Load teacher list & subject list for dropdowns
        loadTeacherListForSchedule();
        loadSubjectListForSchedule();
    }

    // Tiếp tân: CHỈ XEM lịch lớp + nút "Bảng lịch" (chép ảnh / xuất Excel). Mọi nút sửa lịch
    // bị ẩn; quyền ghi thật vẫn do Firestore Rules chặn (tiếp tân không phải người xếp lịch).
    const isScheduleViewer = !isEditor && roles.some(r =>
        ['receptionist', 'receptionist_assistant', 'receptionist_lead', 'receptionist_staff'].includes(r));
    if (!isEditor) {
        const actions = document.getElementById('admin-actions');
        if (actions) {
            actions.querySelectorAll('button').forEach(button => {
                if (button.id !== 'btn-schedule-sheet') button.hidden = true;
            });
            actions.classList.add('is-viewer');
            if (isScheduleViewer) actions.style.display = 'flex';
            else actions.style.setProperty('display', 'none', 'important');
        }
    }

    // Danh sách điều phối nhanh theo ngày dành cho mọi vai trò được phép xếp lịch.
    // Quyền thật vẫn được kiểm soát ở Firestore Rules, không dựa vào việc ẩn nút.
    if (isEditor) {
        const btnAbs = document.getElementById('btn-gv-absence');
        if (btnAbs) btnAbs.style.display = 'flex';
    }

    // 5. Event Listeners
    document.getElementById('prev-week').addEventListener('click', () => changeWeek(-7));
    document.getElementById('next-week').addEventListener('click', () => changeWeek(7));
}

function changeWeek(offsetDays) {
    currentWeekStart.setDate(currentWeekStart.getDate() + offsetDays);
    renderWeekPicker();
    renderDayTabs();
    renderTable();
}

function renderWeekPicker() {
    const weekEnd = new Date(currentWeekStart);
    weekEnd.setDate(weekEnd.getDate() + 6);

    const startStr = formatDateShort(currentWeekStart);
    const endStr = formatDateShort(weekEnd);

    document.getElementById('week-display').innerText = `${startStr} - ${endStr}`;
}

function renderDayTabs() {
    const container = document.getElementById('day-tabs');
    // Mỗi lần lưu một ô, bảng được tải lại và trước đây 7 thẻ ngày cũng bị dựng lại từ đầu
    // → cả dải ngày nháy. Chỉ dựng lại khi ngày chọn / tuần / ngày nghỉ thật sự đổi.
    const tabSignature = JSON.stringify(DAYS.map((_, index) => {
        const tabDate = new Date(currentWeekStart);
        tabDate.setDate(tabDate.getDate() + index);
        const dateKey = getLocalDateKey(tabDate);
        return [dateKey, index === selectedDayIndex, getHolidayName(dateKey) || '',
            isCenterClosed(dateKey, 'all', window.centerClosures)];
    }));
    if (container.dataset && container.dataset.tabSignature === tabSignature && container.children?.length) return;
    if (container.dataset) container.dataset.tabSignature = tabSignature;
    container.innerHTML = '';

    DAYS.forEach((dayName, index) => {
        const tabDate = new Date(currentWeekStart);
        tabDate.setDate(tabDate.getDate() + index);
        const dateKey = getLocalDateKey(tabDate);
        const holiday = getHolidayName(dateKey);

        const btn = document.createElement('div');
        btn.className = `day-tab ${index === selectedDayIndex ? 'active' : ''}`;

        let holidayHtml = '';
        if (holiday) {
            holidayHtml = `<div style="font-size: 0.65rem; color: #EF4444; font-weight: bold; margin-top: 2px; display:flex; align-items:center; gap:3px;"><svg class="ui-icon" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" x2="4" y1="22" y2="15"/></svg> ${scheduleEscapeHTML(holiday)}</div>`;
            if (index !== selectedDayIndex) btn.style.backgroundColor = '#FEF2F2';
        }

        const isClosedDay = isCenterClosed(dateKey, 'all', window.centerClosures);
        let closureHtml = '';
        if (isClosedDay) {
            closureHtml = `<div style="font-size: 0.65rem; color: #DC2626; font-weight: bold; margin-top: 2px;">[Nghỉ]</div>`;
            if (index !== selectedDayIndex) btn.style.backgroundColor = '#F3F4F6';
        }

        // Dùng class thay cho font-size inline: bản mobile cần thu nhỏ để đủ 7 ngày trên
        // một màn hình, mà style inline thì CSS không đè được.
        btn.innerHTML = `
            <div class="day-tab-name">${dayName}</div>
            <div class="day-tab-date" style="color: ${index === selectedDayIndex ? 'white' : 'var(--text-muted)'}">${formatDateDayOnly(tabDate)}</div>
            ${holidayHtml}
            ${closureHtml}
        `;
        btn.onclick = () => {
            selectedDayIndex = index;
            renderDayTabs();
            renderTable();
        };
        container.appendChild(btn);
    });
}

function getHolidayName(dateStr) {
    const [y, m, d] = dateStr.split('-').map(Number);
    // Tên do người xếp lịch đặt ở công cụ "Ngày nghỉ lễ" — chỉ khi ngày đó đang nghỉ.
    const closureKeys = window.centerClosures?.[dateStr];
    const customName = Array.isArray(closureKeys) && closureKeys.length > 0
        ? String(window.centerHolidayNames?.[dateStr] || '').trim() : '';
    if (customName) return customName;
    if (m === 1 && d === 1) return "Tết Dương";
    if (m === 4 && d === 30) return "30/4";
    if (m === 5 && d === 1) return "1/5";
    if (m === 9 && d === 2) return "2/9";
    if (y === 2026 && m === 9 && d === 1) return "Lễ 2/9"; // Năm 2026 nghỉ Quốc khánh 01–02/09
    if (y >= 2026 && m === 7 && d === 27) return "27/7";
    if (y >= 2026 && m === 11 && d === 24) return "24/11";

    if (y === 2024) {
        if (m === 2 && (d >= 8 && d <= 14)) return "Tết";
        if (m === 4 && d === 18) return "Giỗ Tổ";
    }
    if (y === 2025) {
        if (m === 1 && d >= 28) return "Tết";
        if (m === 2 && d <= 2) return "Tết";
        if (m === 4 && d === 7) return "Giỗ Tổ";
    }
    if (y === 2026) {
        if (m === 2 && (d >= 17 && d <= 22)) return "Tết";
        if (m === 4 && d === 25) return "Giỗ Tổ";
    }
    return null;
}

function getLocalDateKey(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

async function renderTable() {
    const renderGeneration = ++scheduleRenderGeneration;
    const tbody = document.getElementById('table-body');
    const todayDate = new Date(currentWeekStart);
    todayDate.setDate(todayDate.getDate() + selectedDayIndex);

    const dateKey = getLocalDateKey(todayDate);
    const compositeKey = getCompositeKey(dateKey);

    // Check if this is "TODAY" for enabling Join buttons
    const realToday = getLocalDateKey(new Date());
    const isToday = dateKey === realToday;

    // Branch label in header
    const branchLabel = { cs1: 'Cơ Sở 1', cs2: 'Cơ Sở 2', cs3: 'Cơ Sở 3' }[currentBranch] || currentBranch.toUpperCase();
    const reviewScope = new URLSearchParams(window.location.search).get('staffId')
        ? ' · Đang xem toàn bộ lịch của cơ sở, chưa lọc theo nhân viên.' : '';
    document.getElementById('current-day-label').innerText = `${DAYS[selectedDayIndex]}, ${formatDateFull(todayDate)} — ${branchLabel}${reviewScope}`;

    // Giữ nguyên bảng cũ trong lúc tải (chỉ làm mờ) — nếu xoá bảng để hiện "Đang tải..."
    // thì trang co ngắn lại, trình duyệt tuột cuộn lên đầu, admin đang xếp lịch bị mất chỗ.
    // Tải lại CÙNG ngày/cơ sở (sau khi lưu một ô) thì không làm mờ, không khoá bảng: trước
    // đây mỗi lần điền một thông tin cả bảng nháy mờ và ô vừa bấm sang bị mất con trỏ.
    const scrollYBefore = window.scrollY;
    const quietRefresh = tbody.dataset.rendered === '1' && scheduleLastRenderedKey === compositeKey;
    if (tbody.dataset.rendered === '1') {
        if (!quietRefresh) tbody.style.opacity = '0.55';
    } else {
        tbody.innerHTML = '<tr><td colspan="9" style="text-align:center; padding: 2rem; color: var(--text-muted);">Đang tải dữ liệu...</td></tr>';
    }
    if (!quietRefresh) {
        tbody.inert = true;
        tbody.setAttribute('aria-busy', 'true');
    }

    try {
    // Load Data from Cloud (branch-prefixed)
    const [dayData, settings] = await Promise.all([
        DBService.getSchedule(compositeKey, { source: 'server' }),
        readScheduleClosureSettings()
    ]);
    if (!isScheduleRenderCurrent(renderGeneration, compositeKey)) return;
    window.centerClosures = settings.centerClosures || {};
    window.centerHolidayNames = settings.centerHolidayNames || {};
    renderDayTabs();
    let timesheetData = {};
    try { timesheetData = JSON.parse(localStorage.getItem('timesheet_data')) || {}; }
    catch (_error) { /* Old local display data must not prevent a server schedule from loading. */ }

    // Fetch attendance for GV absent highlight (past/today only)
    let attendanceEvidence = new Map();
    const todayRealKey = getLocalDateKey(new Date());
    if (dateKey <= todayRealKey) {
        try {
            attendanceEvidence = await DBService.getDayAttendance(dateKey);
            if (!(attendanceEvidence instanceof Map)) {
                throw new Error('Nguồn trạng thái công trả về dữ liệu không hợp lệ.');
            }
            if (scheduleAttendanceEvidenceWarningKey === dateKey) scheduleAttendanceEvidenceWarningKey = '';
        } catch (error) {
            attendanceEvidence = null;
            console.error('Không tải được trạng thái công cho lịch:', error);
            if (scheduleAttendanceEvidenceWarningKey !== dateKey) {
                scheduleAttendanceEvidenceWarningKey = dateKey;
                window.UIService?.toast?.('Chưa tải được trạng thái công. Lịch vẫn hiển thị nhưng không kết luận ai chưa chấm công.', 'warning');
            }
        }
        if (!isScheduleRenderCurrent(renderGeneration, compositeKey)) return;
    }

    // Fetch all cancelled shifts for the month
    let cancelledShiftsMap = {};
    try {
        const monthStr = dateKey.substring(0, 7);
        cancelledShiftsMap = await DBService.getAllCancelledShifts(monthStr);
    } catch (e) {
        console.error("Error loading cancelled shifts map:", e);
    }
    if (!isScheduleRenderCurrent(renderGeneration, compositeKey)) return;

    // Người làm liền nhiều khúc (VD tiếp tân 13:30–18:00 rồi dạy 18:00) chỉ chấm vào ca
    // MỘT lần; phiên đó phải được nhận cho lớp nối tiếp thay vì báo "Chưa xác minh".
    let workChains = new Map();
    if (attendanceEvidence instanceof Map) {
        workChains = await loadScheduleOpenWorkChains(attendanceEvidence, dateKey, cancelledShiftsMap, settings);
        if (!isScheduleRenderCurrent(renderGeneration, compositeKey)) return;
    }
    scheduleWorkChainsByUser = workChains;

    // Determine Role
    const currentRole = localStorage.getItem('currentRole');
    const currentRoles = typeof parseRoles === 'function' ? parseRoles(currentRole) : (currentRole ? [currentRole] : []);
    const isAdmin = currentRoles.some(r => ['admin', 'assistant', 'senior_assistant'].includes(r)); // Assistant behaves like Admin in Schedule
    // isTeacherOrStaff: true nếu user có bất kỳ role nào liên quan đến dạy/nhân viên
    // (dù họ cũng có role admin) → đảm bảo họ thấy nút "Nhận Lớp"
    const _teacherKeywords = ['gv', 'teacher', 'trợ giảng', 'gv ta', 'nhân viên'];
    const isTeacherOrStaff = currentRoles.some(r => {
        const rl = r.toLowerCase();
        return _teacherKeywords.some(kw => rl.includes(kw)) ||
               ['staff', 'teaching_assistant', 'receptionist', 'receptionist_assistant'].includes(r);
    });

    let html = '';

    // Column counts: admin=10 (SS,Start,End,Lop,Phong,GV,GVTT,SoHS,Note,Del), non-admin=9
    const totalCols = isAdmin ? 10 : 9;

    SECTIONS.forEach(section => {
        // Bộ lọc: 'all' | buổi ('morning'/'afternoon'/'evening') | đúng 1 ca ('morning1', 'evening2'...)
        if (currentShiftFilter !== 'all' && section.key !== currentShiftFilter &&
            !(/^(morning|afternoon|evening)$/.test(currentShiftFilter) && section.key.startsWith(currentShiftFilter))) {
            return;
        }

        const isClosed = isCenterClosed(dateKey, section.key, window.centerClosures);

        // Section Header with Inline Toggle/Closure Feature
        let toggleHtml = '';
        if (isAdmin) {
            const isPast = isPastShift(dateKey, section);
            const disabledAttr = isPast ? 'disabled title="Không thể chỉnh sửa lịch đã qua"' : '';
            const checkedAttr = isClosed ? 'checked' : '';
            
            toggleHtml = `
                <div style="display: inline-flex; align-items: center; gap: 0.5rem; font-size: 0.8rem; font-weight: normal; vertical-align: middle;">
                    <label style="display: inline-flex; align-items: center; cursor: ${isPast ? 'not-allowed' : 'pointer'}; gap: 0.35rem; user-select: none;">
                        <input type="checkbox" ${checkedAttr} ${disabledAttr} 
                            onchange="toggleSectionClosure('${dateKey}', '${section.key}', this.checked)"
                            style="cursor: ${isPast ? 'not-allowed' : 'pointer'}; width: 15px; height: 15px;">
                        <span style="${isClosed ? 'color: #DC2626; font-weight: bold;' : 'color: #047857; font-weight: bold;'}">
                            <span class="shift-state-dot" style="display:inline-block;width:9px;height:9px;border-radius:50%;vertical-align:1px;background:${isClosed ? '#EF4444' : '#10B981'}"></span> ${isClosed ? 'Đã tắt ca' : 'Ca hoạt động'} · Tất cả cơ sở
                        </span>
                    </label>
                </div>
            `;
        } else {
            if (isClosed) {
                toggleHtml = `
                    <span style="font-size: 0.8rem; font-weight: bold; color: #DC2626; vertical-align: middle;">
                        <span style="display:inline-block;width:9px;height:9px;border-radius:50%;background:#EF4444;vertical-align:1px;"></span> Đã tắt ca
                    </span>
                `;
            }
        }

        html += `<tr>
            <td colspan="${totalCols}" class="section-header" style="background: ${isClosed ? '#FEE2E2' : '#D1FAE5'} !important; color: ${isClosed ? '#991B1B' : 'var(--primary-color)'}; padding: 0.75rem !important;">
                <div style="display: flex; align-items: center; justify-content: space-between; padding: 0 0.5rem;">
                    <span style="font-weight: 700;">${section.label}</span>
                    ${toggleHtml}
                </div>
            </td>
        </tr>`;

        if (isClosed) {
            html += `<tr><td colspan="${totalCols}" style="text-align:center; background-color:#F3F4F6; color: #9CA3AF; font-size: 0.875rem; padding: 1rem; font-weight: bold; font-style: italic;">[LỊCH NGHỈ TRUNG TÂM - ĐÃ TẮT LỚP]</td></tr>`;
            return;
        }

        const rows = dayData?.[section.key] || [];

        if (rows.length === 0 && !isAdmin) {
            html += `<tr><td colspan="${totalCols}" style="text-align:center; color: var(--text-muted); font-size: 0.875rem; padding: 0.5rem;">không có lớp</td></tr>`;
        }

        rows.forEach((row, idx) => {
            const rowId = `${dateKey}-${section.key}-${idx}`;
            html += renderRow(row, idx, section.key, isAdmin, compositeKey, rowId, isToday, timesheetData[rowId], isTeacherOrStaff, attendanceEvidence, dateKey, todayRealKey, cancelledShiftsMap);
        });

        if (isAdmin) {
            html += `
                <tr>
                    <td colspan="${totalCols}" style="padding: 0.5rem;">
                        <button class="add-row-btn" onclick="addNewRow('${compositeKey}', '${section.key}', '${section.defaultStart}', '${section.defaultEnd}')">+ Thêm lớp (${section.label})</button>
                    </td>
                </tr>
            `;
        }
    });

    if (!isScheduleRenderCurrent(renderGeneration, compositeKey)) return;
    applyScheduleTableHtml(tbody, html);
    tbody.style.opacity = '';
    tbody.dataset.rendered = '1';
    scheduleLastRenderedKey = compositeKey;
    if (typeof renderScheduleInheritanceHint === 'function') {
        try { renderScheduleInheritanceHint(dayData, dateKey); } catch (hintError) { console.warn('[Schedule] inheritance hint', hintError); }
    }
    // Lịch riêng sắp tới không nhận thay đổi của tuần trước → nhắc + nút lấy lại (schedule-carryover.js).
    if (typeof renderScheduleCarryoverHint === 'function') {
        renderScheduleCarryoverHint(dayData, dateKey).catch(hintError => console.warn('[Schedule] carryover hint', hintError));
    }
    window.scrollTo(0, scrollYBefore);
    syncDatePickerValue();
    } catch (error) {
        if (!isScheduleRenderCurrent(renderGeneration, compositeKey)) return;
        console.error('Không tải được lịch:', error);
        tbody.dataset.rendered = '0';
        scheduleLastRenderedKey = '';
        tbody.innerHTML = '<tr><td colspan="10" style="text-align:center;padding:2rem;">Chưa tải được lịch hoặc trạng thái đóng/mở ca. <button type="button" class="btn" onclick="renderTable()">Tải lại lịch</button></td></tr>';
    } finally {
        if (isScheduleRenderCurrent(renderGeneration, compositeKey)) {
            tbody.style.opacity = '';
            tbody.inert = scheduleLockingMutations.size > 0;
            tbody.setAttribute('aria-busy', scheduleLockingMutations.size > 0 ? 'true' : 'false');
        }
    }
}

// Helper: get array of {id,name} from row data (backward compat)
function getGVList(row, fieldType) {
    if (window.TeacherShiftState) {
        return fieldType === 'gv'
            ? TeacherShiftState.getMainTeachers(row)
            : TeacherShiftState.getSubstituteTeachers(row);
    }
    const isMain = fieldType === 'gv';
    const listFields = isMain ? ['gvList'] : ['gvThayTeList', 'gvThayTheList'];
    const values = listFields.flatMap(field => Array.isArray(row?.[field]) ? row[field] : []);
    if (values.length) return values;
    const name = isMain ? (row?.gv || '') : (row?.gvThayTe || row?.gvThayThe || '');
    const id = isMain ? (row?.gvId || '') : (row?.gvThayTeId || row?.gvThayTheId || '');
    return name ? [{ id, name }] : [];
}

function isScheduleRenderCurrent(renderGeneration, compositeKey) {
    if (renderGeneration !== scheduleRenderGeneration) return false;
    const activeDate = new Date(currentWeekStart);
    activeDate.setDate(activeDate.getDate() + selectedDayIndex);
    return getCompositeKey(getLocalDateKey(activeDate)) === compositeKey;
}

function scheduleShiftDateTime(dateKey, timeValue) {
    const match = String(timeValue || '').match(/^([01]\d|2[0-3]):([0-5]\d)$/);
    const dateMatch = String(dateKey || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match || !dateMatch) return null;
    const result = new Date(
        Number(dateMatch[1]), Number(dateMatch[2]) - 1, Number(dateMatch[3]),
        Number(match[1]), Number(match[2]), 0, 0
    );
    return Number.isNaN(result.getTime()) ? null : result;
}

function resolveAttendanceEvidenceForShift(
    evidenceByUser,
    userId,
    dateKey,
    startValue,
    endValue,
    shiftId = '',
    compositeKey = '',
    section = ''
) {
    if (!(evidenceByUser instanceof Map)) {
        return { status: 'unavailable', session: null, candidates: [], error: 'Không tải được trạng thái công.' };
    }
    const sessions = evidenceByUser.get(String(userId)) || evidenceByUser.get(userId) || [];
    const usableSessions = Array.isArray(sessions) ? sessions.filter(session => session && !session.isAbsent) : [];
    if (!usableSessions.length) return { status: 'none', session: null, candidates: [] };
    if (!window.ScheduleAttendanceAdmin?.buildShiftWindow || !window.ScheduleAttendanceAdmin?.resolveSessionForShift) {
        return { status: 'unavailable', session: null, candidates: [], error: 'Mô-đun đối chiếu công chưa sẵn sàng.' };
    }
    try {
        const shiftWindow = ScheduleAttendanceAdmin.buildShiftWindow(dateKey, startValue, endValue);
        return ScheduleAttendanceAdmin.resolveSessionForShift(usableSessions, {
            dateKey,
            start: startValue,
            end: endValue,
            shiftId: String(shiftId || ''),
            compositeKey: String(compositeKey || ''),
            section: String(section || '')
        }, shiftWindow);
    } catch (error) {
        console.warn('Không thể đối chiếu phiên công với ca lịch:', error);
        return { status: 'unavailable', session: null, candidates: [], error: error?.message || 'Khung giờ ca không hợp lệ.' };
    }
}

function findAttendanceEvidenceForShift(
    evidenceByUser,
    userId,
    dateKey,
    startValue,
    endValue,
    _now = new Date(),
    shiftId = '',
    compositeKey = '',
    section = ''
) {
    const resolution = resolveAttendanceEvidenceForShift(
        evidenceByUser, userId, dateKey, startValue, endValue, shiftId, compositeKey, section
    );
    return resolution.status === 'matched' ? resolution.session : null;
}

// Phiên tự chấm chưa gắn ca nào (gắn tay = quyết định rõ ràng, không đoán lại).
function isUnlinkedScheduleSession(session) {
    return !['linkedScheduleShiftId', 'linkedClassStart', 'linkedReceptionistShift', 'linkedOfficeShift']
        .some(field => String(session?.[field] || '').trim());
}

// Với mỗi người còn phiên MỞ trong ngày: dựng mạch làm việc liền (ca tiếp tân/văn phòng +
// lớp dạy, nối các khúc SÁT NHAU) từ giờ vào ca — đúng luật tự ra ca của main.js. Lỗi đọc
// lịch chỉ làm mất phần "nối ca", không chặn bảng.
async function loadScheduleOpenWorkChains(evidenceByUser, dateKey, cancelledShiftsMap = {}, settings = {}) {
    const chains = new Map();
    if (!(evidenceByUser instanceof Map) || typeof findReceptionistShiftBlocks !== 'function' ||
        typeof findTeachingBlocks !== 'function' || typeof resolveWorkChainEnd !== 'function') return chains;
    const readOptions = { settings: settings || {}, readCache: new Map() };
    const closures = settings?.centerClosures || {};
    const jobs = [];
    evidenceByUser.forEach((sessions, userId) => {
        const open = (Array.isArray(sessions) ? sessions : [])
            .filter(session => session && !session.isAbsent && !session.checkOut &&
                (session.checkIn || session.start) && isUnlinkedScheduleSession(session))
            .map(session => ({ session, checkIn: new Date(session.checkIn || session.start) }))
            .filter(item => Number.isFinite(item.checkIn.getTime()))
            .sort((left, right) => right.checkIn - left.checkIn)[0];
        if (!open) return;
        jobs.push((async () => {
            try {
                const cancelled = Array.isArray(cancelledShiftsMap?.[userId]) ? cancelledShiftsMap[userId] : [];
                const [operational, classes] = await Promise.all([
                    findReceptionistShiftBlocks(userId, dateKey, cancelled, closures, readOptions),
                    findTeachingBlocks(userId, dateKey, cancelled, closures, readOptions)
                ]);
                const end = resolveWorkChainEnd([...operational, ...classes], open.checkIn);
                if (!end) return;
                chains.set(String(userId), {
                    session: open.session,
                    checkIn: open.checkIn,
                    end,
                    hasOperational: operational.some(block => block.start < end && block.end > open.checkIn)
                });
            } catch (error) {
                console.warn('[Schedule] Không dựng được mạch làm việc:', error);
            }
        })());
    });
    await Promise.all(jobs);
    return chains;
}

// Lớp nằm trong mạch làm việc liền của phiên đang mở (vào ca ở khúc trước, chưa ra ca)
// → nhận phiên đó cho lớp. Lớp phải bắt đầu sau giờ vào ca và kết thúc trong mạch.
function resolveScheduleChainedSession(userId, dateKey, startValue, endValue, chains = scheduleWorkChainsByUser) {
    const chain = chains instanceof Map ? chains.get(String(userId)) : null;
    if (!chain || !window.ScheduleAttendanceAdmin?.buildShiftWindow) return null;
    try {
        const shiftWindow = ScheduleAttendanceAdmin.buildShiftWindow(dateKey, startValue, endValue);
        const checkInMs = chain.checkIn.getTime();
        const endMs = chain.end.getTime();
        if (shiftWindow.startMs < checkInMs - 60 * 60 * 1000 || shiftWindow.startMs >= endMs ||
            shiftWindow.endMs > endMs) return null;
        return {
            status: 'matched', method: 'work-chain', session: chain.session, candidates: [chain.session],
            chained: true, chain
        };
    } catch (_error) {
        return null;
    }
}

function hasAttendanceEvidenceForShift(
    evidenceByUser,
    userId,
    dateKey,
    startValue,
    endValue,
    now = new Date(),
    shiftId = '',
    compositeKey = '',
    section = ''
) {
    return !!findAttendanceEvidenceForShift(
        evidenceByUser, userId, dateKey, startValue, endValue, now, shiftId, compositeKey, section
    );
}

function scheduleEscapeHTML(value) {
    return String(value == null ? '' : value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

function scheduleEscapeAttr(value) {
    return scheduleEscapeHTML(value).replace(/`/g, '&#096;');
}

function getMappedReplacementIds(row, teacherId) {
    if (window.TeacherShiftState) {
        return TeacherShiftState.getReplacementIdsForTeacher(row, teacherId);
    }
    const record = getRowTeacherAbsence(row, teacherId);
    return Array.isArray(record?.replacementIds) ? record.replacementIds : [];
}

function getRowTeacherAbsence(row, teacherId) {
    if (typeof getTeacherAbsenceRecord === 'function') {
        return getTeacherAbsenceRecord(row, teacherId);
    }
    return (Array.isArray(row?.teacherAbsences) ? row.teacherAbsences : []).find(item =>
        item && String(item.teacherId || item.id || '') === String(teacherId)
    ) || null;
}

function isRowMainTeacherAbsent(row, teacherId) {
    if (typeof isMainTeacherAbsentFromClass === 'function') {
        return isMainTeacherAbsentFromClass(row, teacherId);
    }
    if (!getGVList(row, 'gv').some(g => String(g.id) === String(teacherId))) return false;
    return Array.isArray(row?.teacherAbsences)
        ? !!getRowTeacherAbsence(row, teacherId)
        : getGVList(row, 'gvThayTe').length > 0;
}

function formatScheduleClock(date) {
    return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

// Nhãn cho phiên chưa ra ca trên một lớp:
//  - lớp đang diễn ra → "Đã vào ca" (nối từ khúc trước thì ghi rõ);
//  - lớp đã hết giờ nhưng người đó vẫn làm tiếp khúc liền sau → "Xong lớp · đang làm ca kế";
//  - lớp đã hết giờ, không còn khúc nào → "Chưa bấm ra ca": lúc mở app hoặc tính công,
//    hệ thống tự chốt ra ca đúng giờ kết thúc theo lịch.
function describeOpenScheduleSession(resolution, userId, dateKey, row, now = new Date(), chains = scheduleWorkChainsByUser) {
    const chain = chains instanceof Map ? chains.get(String(userId)) : null;
    const session = resolution?.session || null;
    const sameChain = !!(chain && session && chain.session === session);
    const chainedLabel = resolution?.method === 'work-chain'
        ? (chain?.hasOperational ? 'Đã vào ca (nối ca tiếp tân)' : 'Đã vào ca (nối ca trước)')
        : 'Đã vào ca';
    let shiftEnd = null;
    try {
        shiftEnd = window.ScheduleAttendanceAdmin?.buildShiftWindow
            ? ScheduleAttendanceAdmin.buildShiftWindow(dateKey, row.start, row.end).end : null;
    } catch (_error) { shiftEnd = null; }
    if (!shiftEnd || now < shiftEnd) {
        return {
            label: chainedLabel,
            chipClass: 'is-attendance-open',
            hint: resolution?.method === 'work-chain' ? 'Một lần vào ca phủ liền ca trước và lớp này, không cần bấm ra/vào lại.' : ''
        };
    }
    if (sameChain && chain.end > now) {
        return {
            label: 'Xong lớp · đang làm ca kế',
            chipClass: 'is-attendance-closed',
            hint: `Đang làm tiếp ca liền sau, tự ra ca lúc ${formatScheduleClock(chain.end)}.`
        };
    }
    const cutoff = sameChain && chain.end > shiftEnd ? chain.end : shiftEnd;
    return {
        label: 'Chưa bấm ra ca',
        chipClass: 'is-attendance-overdue',
        hint: `Hết giờ lúc ${formatScheduleClock(cutoff)} nhưng chưa bấm Ra ca. Khi mở app hoặc tính công, hệ thống tự chốt ra ca lúc ${formatScheduleClock(cutoff)}.`
    };
}

// Render compact multi-teacher cell
function renderGVMultiCell(row, isAdmin, compositeKey, caType, index, fieldType, attendanceEvidence, isPastOrToday, dateKey, cancelledShiftsMap = {}) {
    const isGV = fieldType === 'gv';
    const gvList = getGVList(row, fieldType);

    let nameHtml = '';
    if (gvList.length === 0) {
        nameHtml = isAdmin
            ? `<span style="color:#9CA3AF;font-size:0.78rem;">+ Thêm GV</span>`
            : `<span style="color:#9CA3AF;">—</span>`;
    } else {
        let isShiftPastOrStarted = false;
        if (isPastOrToday && dateKey) {
            const todayRealKey = getLocalDateKey(new Date());
            if (dateKey < todayRealKey) {
                isShiftPastOrStarted = true;
            } else if (dateKey === todayRealKey) {
                const now = new Date();
                const currentMinutes = now.getHours() * 60 + now.getMinutes();
                if (row.start) {
                    const [sH, sM] = row.start.split(':').map(Number);
                    const shiftStartMinutes = sH * 60 + sM;
                    if (currentMinutes >= shiftStartMinutes) {
                        isShiftPastOrStarted = true;
                    }
                }
            }
        }

        const attendanceResolutionByTeacher = new Map();
        if (isShiftPastOrStarted) {
            gvList.forEach(g => {
                if (!g.id) return;
                let resolution = resolveAttendanceEvidenceForShift(
                    attendanceEvidence,
                    g.id,
                    dateKey,
                    row.start,
                    row.end,
                    stableScheduleShiftLocatorId(compositeKey, caType, row, index),
                    compositeKey,
                    caType
                );
                // Vào ca từ khúc trước (VD trực tiếp tân tới 18:00) rồi dạy luôn lớp 18:00.
                if (resolution?.status === 'none') {
                    resolution = resolveScheduleChainedSession(g.id, dateKey, row.start, row.end) || resolution;
                }
                attendanceResolutionByTeacher.set(String(g.id), resolution);
            });
        }
        const unverified = isShiftPastOrStarted ? gvList.filter(g => {
            if (!g.id) return false;
            const userCancelledShifts = cancelledShiftsMap[g.id] || [];
            const isCancelled = userCancelledShifts.includes(`${compositeKey}_${caType}_${index}`);
            const isDeclaredAbsent = isGV && isRowMainTeacherAbsent(row, g.id);
            const resolution = attendanceResolutionByTeacher.get(String(g.id));
            return !isCancelled && !isDeclaredAbsent && resolution?.status === 'none';
        }) : [];

        // Hiện ĐẦY ĐỦ tên từng GV (dạng thẻ, tự xuống dòng) thay vì "Tên +1" —
        // xếp lớp 2 GV thì phải nhìn thấy cả 2 người ngay trên bảng.
        const chips = gvList.map(g => {
            const userCancelledShifts = cancelledShiftsMap[g.id] || [];
            const isCancelled = userCancelledShifts.includes(`${compositeKey}_${caType}_${index}`);
            const isUnverified = !isCancelled && unverified.some(a => a.id === g.id);
            const attendanceResolution = isShiftPastOrStarted && !isCancelled
                ? attendanceResolutionByTeacher.get(String(g.id))
                : null;
            const attendanceSession = attendanceResolution?.status === 'matched'
                ? attendanceResolution.session
                : null;
            // Phiên còn mở nhưng lớp đã hết giờ: không còn là "đang trong ca".
            const openState = attendanceSession && !attendanceSession.checkOut
                ? describeOpenScheduleSession(attendanceResolution, g.id, dateKey, row)
                : null;
            const attendanceAmbiguous = attendanceResolution?.status === 'ambiguous';
            const attendanceUnavailable = attendanceResolution?.status === 'unavailable';
            const declaredAbsence = isGV ? getRowTeacherAbsence(row, g.id) : null;
            const isDeclaredAbsent = !isCancelled && isGV && isRowMainTeacherAbsent(row, g.id);
            const hasAttendanceAbsenceConflict = isDeclaredAbsent && !!attendanceSession;

            const absenceType = String(declaredAbsence?.type || '').toUpperCase();
            const mappedReplacementIds = isGV ? getMappedReplacementIds(row, g.id) : [];
            let chipClass = 'gv-chip';
            if (isCancelled) chipClass += ' is-cancelled';
            else if (hasAttendanceAbsenceConflict) chipClass += ' is-attendance-conflict';
            else if (attendanceAmbiguous) chipClass += ' is-attendance-ambiguous';
            else if (isDeclaredAbsent) chipClass += absenceType === 'VP' ? ' is-absence-vp' : ' is-absence-vdx';
            else if (attendanceUnavailable) chipClass += ' is-attendance-unavailable';
            else if (isUnverified) chipClass += ' is-unverified';
            else if (attendanceSession?.checkOut) chipClass += ' is-attendance-closed';
            else if (attendanceSession) chipClass += ` ${openState.chipClass}`;
            else if (!isGV) chipClass += ' is-substitute';

            const attendanceSuffix = attendanceSession
                ? ` · ${attendanceSession.checkOut ? 'Đủ vào/ra' : openState.label}` +
                    (attendanceSession.bonus10 ? ' · +10p' : '') +
                    (Number.isInteger(Number(attendanceSession.studentCount)) && attendanceSession.studentCountStatus === 'approved'
                        ? ` · ${Number(attendanceSession.studentCount)} HS`
                        : '')
                : '';
            let suffix = attendanceSuffix;
            if (isCancelled) {
                suffix = ' (Admin Hủy)';
            } else if (hasAttendanceAbsenceConflict) {
                suffix = ` · Xung đột: lịch ${absenceType === 'VP' ? 'VP' : 'VĐX'} nhưng đang có công`;
            } else if (attendanceAmbiguous) {
                suffix = ' · Cần đối chiếu nhiều phiên công';
            } else if (isDeclaredAbsent) {
                suffix = ` · ${absenceType === 'VP' ? 'VP' : 'VĐX'} · ${mappedReplacementIds.length ? 'Đã có GV thay' : 'Chờ GV thay'}`;
            } else if (attendanceUnavailable) {
                suffix = ' · Chưa tải được trạng thái công';
            } else if (isUnverified) {
                suffix = ' · Chưa xác minh chấm công';
            }
            // Nhãn "CĐ tuần sau" đã bỏ ở v283 (chủ TT: nút không có tác dụng, xếp thẳng lịch tuần sau).
            const fixedBadge = '';
            const safeName = scheduleEscapeHTML(g.name || '');
            const openHint = openState?.hint && suffix === attendanceSuffix ? ` — ${openState.hint}` : '';
            const safeTitle = scheduleEscapeAttr(`${g.name || ''}${suffix}${openHint}${declaredAbsence?.reason ? ` · ${declaredAbsence.reason}` : ''}`);
            return `<span class="${chipClass}" title="${safeTitle}">${safeName}${scheduleEscapeHTML(suffix)}${fixedBadge}</span>`;
        }).join('');

        nameHtml = `<div class="gv-chip-list">${chips}</div>`;
        if (unverified.length > 0) nameHtml += `<div style="font-size:0.65rem;color:#B45309;margin-top:2px;">Chưa xác minh chấm công: ${unverified.length}</div>`;
    }

    const safeList = encodeURIComponent(JSON.stringify(gvList));
    const clickFn = isAdmin
        ? `openGVPicker('${compositeKey}','${caType}',${index},'${fieldType}',this)`
        : `showGVPopup(this,'${safeList}')`;

    // fieldType của GV thay thế được viết là 'gvThayTe' (thiếu chữ h) nên nhãn trên bản mobile
    // trước đây hiện nhầm thành "GV chinh" — so theo isGV cho chắc.
    const label = isGV ? 'GV chính' : 'GV thay thế';
    return `<td data-field="${isGV ? 'gv' : 'gvtt'}" data-label="${label}"><div class="gv-multi-btn" onclick="${clickFn}">
        <div class="gv-name-display">${nameHtml}</div>
        ${isAdmin ? '<span class="gv-edit-icon"><svg class="ui-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/><path d="m15 5 4 4"/></svg></span>' : ''}
    </div></td>`;
}

// Ô PHÒNG: chữ "P" có sẵn, người xếp lịch chỉ gõ số phòng (bàn phím số trên điện thoại).
// Lưu dạng "P" + số (VD "P01"); dữ liệu cũ "p01", "P 11", "Phòng 3" vẫn hiện đúng số.
// Tên phòng không bắt đầu bằng số (VD "Online") giữ nguyên như người dùng gõ.
function splitScheduleRoom(value) {
    const raw = String(value ?? '').trim();
    const prefixed = raw.match(/^(?:phòng|phong|p)\.?\s*(\d.*)$/i);
    if (prefixed) return { numbered: true, number: prefixed[1].trim() };
    return { numbered: raw === '' || /^\d/.test(raw), number: raw };
}

function normalizeScheduleRoomInput(value) {
    const { number } = splitScheduleRoom(value);
    if (!number) return '';
    return /^\d/.test(number) ? `P${number.replace(/\s+/g, '').toUpperCase()}` : number;
}
window.normalizeScheduleRoomInput = normalizeScheduleRoomInput;

function renderRoomCell(value, canEdit, inputClass, compositeKey, caType, index) {
    if (!canEdit) {
        return `<td data-field="room" data-label="Phòng"><input type="text" class="${inputClass}" value="${scheduleEscapeAttr(normalizeScheduleRoomInput(value))}" placeholder="Phòng" readonly></td>`;
    }
    const room = splitScheduleRoom(value);
    return `<td data-field="room" data-label="Phòng"><label class="room-input${room.numbered ? '' : ' is-named'}" title="Gõ số phòng — chữ P có sẵn">
        <span class="room-input-prefix" aria-hidden="true">P</span><input type="text" class="${inputClass} room-input-field" value="${scheduleEscapeAttr(room.number)}" placeholder="số" inputmode="numeric" autocomplete="off" maxlength="20" aria-label="Số phòng" onchange="updateRow('${compositeKey}', '${caType}', ${index}, 'phong', normalizeScheduleRoomInput(this.value), this.closest('tr').dataset.rowLocator)">
    </label></td>`;
}

// Ô giờ: chỉ người sửa được lịch mới cần ô nhập; người xem thấy chữ "07:30" gọn hơn nhiều.
// lang="vi" ép trình duyệt hiển thị 24h thay vì "07:30 AM" (rộng và khó đọc).
function renderTimeCell(label, value, canEdit, compositeKey, caType, index, field) {
    // data-field: khoá ASCII cố định để CSS (bản mobile) bắt đúng ô — không phụ thuộc dấu
    // tiếng Việt trong data-label, tránh lỗi selector khi file bị lệch bảng mã.
    const fieldKey = field === 'start' ? 'start' : 'end';
    const safeValue = scheduleEscapeAttr(value || '');
    if (!canEdit) {
        return `<td data-field="${fieldKey}" data-label="${label}"><span class="time-text">${scheduleEscapeHTML(value || '—')}</span></td>`;
    }
    return `<td data-field="${fieldKey}" data-label="${label}"><input type="time" lang="vi" class="table-input time-input" value="${safeValue}"
        onchange="updateRow('${compositeKey}', '${caType}', ${index}, '${field}', this.value, this.closest('tr').dataset.rowLocator)"></td>`;
}

function renderRow(data, index, caType, isAdmin, compositeKey, rowId, isToday, sessionData, isTeacherOrStaff = false, attendanceEvidence = new Map(), dateKey = '', todayRealKey = '', cancelledShiftsMap = {}) {
    const isPastClass = isScheduleTimePast(compositeKey, data.start);
    const rowIsAdmin = isAdmin && !isPastClass;
    const inputClass = rowIsAdmin ? 'table-input' : 'table-input read-only-input';
    const readonlyAttr = rowIsAdmin ? '' : 'readonly';

    // === GV FIELD (multi-teacher) ===
    const isPastOrToday = dateKey && todayRealKey && dateKey <= todayRealKey;
    // Personnel status remains editable for schedule managers after a shift starts so
    // an actual last-minute absence can be recorded. Subject/time/room stay locked.
    const gvCell = renderGVMultiCell(data, isAdmin, compositeKey, caType, index, 'gv', attendanceEvidence, isPastOrToday, dateKey, cancelledShiftsMap);

    // === SỐ HS FIELD ===
    let soHSCell = '';
    if (rowIsAdmin) {
        soHSCell = `<td data-field="hs" data-label="Số HS"><input type="number" class="table-input" value="${scheduleEscapeAttr(data.soHS || '')}" placeholder="HS" min="0"
            style="width:60px;text-align:center;"
            onchange="updateRow('${compositeKey}', '${caType}', ${index}, 'soHS', this.value === '' ? 0 : Number(this.value), this.closest('tr').dataset.rowLocator)"></td>`;
    } else {
        const hs = data.soHS || '';
        const hsStyle = hs > 10 ? 'color:var(--primary-color);font-weight:700;' : 'color:var(--text-muted);';
        soHSCell = `<td data-field="hs" data-label="Số HS" style="text-align:center;font-size:0.875rem;"><span style="${hsStyle}">${scheduleEscapeHTML(hs || '—')}</span></td>`;
    }

    // === ACTION CELL ===
    let actionCell = '';
    const isClassClosed = data.isClosed === true;
    if (isAdmin) {
        const checkedAttr = isClassClosed ? 'checked' : '';
        actionCell = `
            <td data-field="action" data-label="Thao tác" style="text-align: center; white-space: nowrap;">
                <div style="display: inline-flex; align-items: center; gap: 0.4rem; justify-content: center;">
                    <label class="class-closure-toggle" style="display: inline-flex; align-items: center; cursor: pointer; font-size: 0.75rem; color: ${isClassClosed ? '#EF4444' : '#6B7280'}; font-weight: 600; user-select: none;" title="Tắt lớp này">
                        <input type="checkbox" ${checkedAttr} data-row-locator="${scheduleEscapeAttr(JSON.stringify(scheduleRowLocator(data, index)))}"
                            onchange="toggleClassClosure('${compositeKey}', '${caType}', ${index}, this.checked, this.dataset.rowLocator)"
                            style="cursor: pointer; width: 14px; height: 14px; margin: 0;">
                        <span>${isClassClosed ? 'Tắt' : 'Bật'}</span>
                    </label>
                    <button class="btn-icon" style="color: #EF4444; padding: 2px;" onclick="deleteRow('${compositeKey}', '${caType}', ${index}, this.closest('tr').dataset.rowLocator)" title="Xóa lớp">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <polyline points="3 6 5 6 21 6"></polyline>
                            <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                        </svg>
                    </button>
                </div>
            </td>`;
    } else {
        if (isClassClosed) {
            actionCell = `<td data-field="action" data-label="Thao tác" style="text-align: center;"><span style="color: #EF4444; font-size: 0.75rem; font-weight: bold; background: #FEE2E2; padding: 2px 6px; border-radius: 4px;">Đã tắt</span></td>`;
        } else {
            actionCell = `<td data-field="action" data-label="Thao tác"></td>`;
        }
    }

    // === CỘT LỚP (Môn học datalist) ===
    const lopVal = scheduleEscapeAttr(data.lop || '');
    // Ca đã có GV nhưng CHƯA có Môn/Lớp → Bảng Công không áp được đơn giá, chip hiện
    // "(CHƯA CHỌN LỚP)". Đánh dấu đỏ ngay trên lịch để người xếp lịch bổ sung.
    const _hasAnyTeacher = !!(data.gvId || data.gvThayTeId || data.gvThayTheId ||
        (data.gvList || []).length > 0 || (data.gvThayTeList || []).length > 0 || (data.gvThayTheList || []).length > 0 ||
        (data.registeredTeachers || []).length > 0);
    const _missingSubject = !String(data.lop || '').trim() && _hasAnyTeacher;
    const _missingBadge = _missingSubject
        ? `<div style="margin-top:3px;font-size:0.68rem;font-weight:700;color:#B91C1C;background:#FEE2E2;border-radius:4px;padding:1px 5px;display:inline-block;"><svg class="ui-icon" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="vertical-align:-1px"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg> Thiếu Môn/Lớp — không tính lương được</div>`
        : '';
    let lopCell = '';
    if (rowIsAdmin) {
        lopCell = `<td data-field="subject" data-label="Môn / Lớp"><input type="text" class="table-input" value="${lopVal}" placeholder="Môn học"
            list="subject-list" style="${_missingSubject ? 'border:1.5px solid #EF4444;background:#FEF2F2;' : ''}"
            onchange="updateSubjectRow('${compositeKey}', '${caType}', ${index}, this.value, this.closest('tr').dataset.rowLocator)">${_missingBadge}</td>`;
    } else {
        const rawSubjectColor = (window._subjectList || []).find(s => s.name === data.lop)?.color || '';
        const subjectColor = /^#[0-9a-f]{6}$/i.test(rawSubjectColor) ? rawSubjectColor : '';
        const dotHtml = subjectColor ? `<span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${subjectColor};margin-right:4px;"></span>` : '';
        lopCell = `<td data-field="subject" data-label="Môn / Lớp" style="font-size:0.875rem;">${dotHtml}${scheduleEscapeHTML(data.lop || '')}${_missingBadge}</td>`;
    }

    // === CỘT GV THAY THẾ (multi-teacher) ===
    const gvTTCell = renderGVMultiCell(data, isAdmin, compositeKey, caType, index, 'gvThayTe', attendanceEvidence, isPastOrToday, dateKey, cancelledShiftsMap);

    const rowBg = isClassClosed ? 'background: #F3F4F6; opacity: 0.75;' : '';

    return `
        <tr style="${rowBg}" data-row-locator="${scheduleEscapeAttr(JSON.stringify(scheduleEditLocator(data, index)))}">
            <td data-field="ss" data-label="SS" style="text-align: center;">${index + 1}</td>
            ${renderTimeCell('Bắt đầu', data.start, rowIsAdmin, compositeKey, caType, index, 'start')}
            ${renderTimeCell('Kết thúc', data.end, rowIsAdmin, compositeKey, caType, index, 'end')}
            ${lopCell}
            ${renderRoomCell(data.phong, rowIsAdmin, inputClass, compositeKey, caType, index)}
            ${gvCell}
            ${gvTTCell}
            ${soHSCell}
            <td data-field="note" data-label="Ghi chú"><input type="text" class="${inputClass}" value="${scheduleEscapeAttr(data.note || '')}" placeholder="Ghi chú" ${readonlyAttr} onchange="updateRow('${compositeKey}', '${caType}', ${index}, 'note', this.value, this.closest('tr').dataset.rowLocator)"></td>
            ${actionCell}
        </tr>
    `;
}

window.addNewRow = async function (compositeKey, caType, defaultStart, defaultEnd) {
    if (isScheduleTimePast(compositeKey, defaultStart)) {
        alert("Không thể thêm lớp học cho thời gian đã qua trong quá khứ!");
        return;
    }

    const mutationKey = `add:${compositeKey}:${caType}`;
    if (!beginScheduleMutation(mutationKey)) return;
    const newRow = {
        shiftId: window.TeacherShiftState ? TeacherShiftState.stableShiftId({}) : `shift_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`,
        staffingSchemaVersion: 2,
        start: defaultStart, end: defaultEnd,
        lop: '', lopId: '', phong: '',
        gv: '', gvId: '', gvList: [],
        gvThayThe: '', gvThayTheId: '', gvThayTheList: [],
        gvThayTe: '', gvThayTeId: '', gvThayTeList: [],
        teacherAbsences: [], teacherAbsenceHistory: [],
        soHS: 0, note: ''
    };

    try {
        const dayData = await DBService.getSchedule(compositeKey, { source: 'server' });
        await DBService.mutateScheduleSectionAtomic(compositeKey, caType, rows => {
            if (isScheduleTimePast(compositeKey, defaultStart)) throw new Error('Ca đã bắt đầu. Không thể thêm lớp.');
            return [...rows, newRow];
        }, dayData);
        scheduleLastMutationFailed = false;
    } catch (error) {
        showScheduleMutationError(error);
    } finally {
        await finishScheduleMutation(mutationKey);
    }
};

window.updateRow = function (compositeKey, caType, index, field, value, renderedLocator) {
    const editableFields = new Set(['start', 'end', 'phong', 'note', 'soHS']);
    if (!editableFields.has(field)) return Promise.resolve();
    const mutationKey = scheduleRowMutationKey(compositeKey, caType, index, renderedLocator);
    // Sửa liên tiếp nhiều ô của CÙNG một lớp (giờ → phòng → ghi chú) được xếp hàng lưu lần
    // lượt, không bị bỏ qua khi ô trước còn đang lưu.
    return queueScheduleRowEdit(mutationKey, () => updateScheduleRowField(compositeKey, caType, index, field, value, renderedLocator, mutationKey));
};

async function updateScheduleRowField(compositeKey, caType, index, field, value, renderedLocator, mutationKey) {
    if (!beginScheduleMutation(mutationKey, { lockTable: false })) return;
    try {
        const dayData = await DBService.getSchedule(compositeKey, { source: 'server' });
        const { locator, row } = resolveScheduleEditTarget(dayData, caType, index, rebaseScheduleLocator(renderedLocator, compositeKey, caType));
        const expectedValue = locator.values?.[field] ?? row[field] ?? '';
        const committed = await DBService.updateScheduleRowAtomic(
            compositeKey,
            caType,
            locator,
            latestRow => {
                assertScheduleRowIdentity(latestRow, locator);
                if (String(latestRow[field] ?? '') !== String(expectedValue)) throw scheduleRowConflictError();
                if (isScheduleTimePast(compositeKey, latestRow.start)) {
                    const error = new Error('Ca đã bắt đầu hoặc đã qua và không thể chỉnh sửa.');
                    error.code = 'schedule/past';
                    throw error;
                }
                const nextRow = { ...latestRow, [field]: value };
                if (field === 'start' || field === 'end') {
                    const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;
                    if (!timePattern.test(nextRow.start) || !timePattern.test(nextRow.end) || nextRow.start >= nextRow.end) {
                        throw new Error('Giờ kết thúc phải sau giờ bắt đầu, trong cùng ngày.');
                    }
                    if (isScheduleTimePast(compositeKey, nextRow.start)) throw new Error('Không thể chuyển lớp về thời gian đã qua.');
                }
                if (field === 'soHS' && (!Number.isInteger(value) || value < 0)) throw new Error('Số học sinh phải là số nguyên không âm.');
                return nextRow;
            },
            dayData
        );
        rememberScheduleRowCommit(row, committed, compositeKey, caType, locator.index);
        scheduleLastMutationFailed = false;
    } catch (error) {
        showScheduleMutationError(error);
    } finally {
        await finishScheduleMutation(mutationKey);
    }
}

window.deleteRow = function (compositeKey, caType, index, renderedLocator) {
    const mutationKey = scheduleRowMutationKey(compositeKey, caType, index, renderedLocator);
    if (scheduleRowDeleteRequests.has(mutationKey)) return scheduleRowDeleteRequests.get(mutationKey);
    // A blur/change event may have just queued an edit for this row. Preserve
    // the delete click and resolve its identity after those writes finish.
    const deleting = queueScheduleRowEdit(mutationKey, () =>
        deleteScheduleRow(compositeKey, caType, index, renderedLocator, mutationKey));
    const request = deleting.finally(() => {
        if (scheduleRowDeleteRequests.get(mutationKey) === request) scheduleRowDeleteRequests.delete(mutationKey);
    });
    scheduleRowDeleteRequests.set(mutationKey, request);
    return request;
};

async function deleteScheduleRow(compositeKey, caType, index, renderedLocator, mutationKey) {
    // Rows with a persisted shiftId are found by ID, so the rest of the table
    // stays usable (next delete/edit) while this one saves.
    const hasStableId = mutationKey.includes(':id:');
    if (!beginScheduleMutation(mutationKey, { lockTable: !hasStableId })) return;
    try {
        const dayData = await DBService.getSchedule(compositeKey, { source: 'server' });
        const { locator, row, changedSinceRender, renderedValues } = resolveScheduleEditTarget(dayData, caType, index,
            rebaseScheduleLocator(renderedLocator, compositeKey, caType));
        const classLabel = `${scheduleEscapeHTML(row.lop || '(chưa chọn môn)')} · ${scheduleEscapeHTML(row.start)}–${scheduleEscapeHTML(row.end)}${row.phong ? ` · ${scheduleEscapeHTML(normalizeScheduleRoomInput(row.phong))}` : ''} ngày ${scheduleEscapeHTML(compositeKey.split('__').pop())}`;
        // The dialog always shows the latest server row; if someone edited it
        // after this table was drawn, say what changed instead of refusing.
        const changeNote = changedSinceRender ? describeScheduleRowChange(row, renderedValues) : '';
        // A started/past class may be removed only while it has no worked
        // attendance; that is verified again inside the delete transaction.
        const startedClass = isScheduleTimePast(compositeKey, row.start);
        const question = startedClass
            ? `Lớp ${classLabel} đã bắt đầu hoặc đã qua. Hệ thống chỉ xóa khi chưa có ai chấm công cho lớp này. Xóa lớp?${changeNote}`
            : `Xóa lớp ${classLabel}?${changeNote}`;
        if (!await UIService.confirm(question)) return;
        const confirmedFingerprint = scheduleRowDeleteFingerprint(row);
        const findLatest = rows => {
            const latestIndex = resolveScheduleRowIndex(rows, locator);
            if (latestIndex < 0) throw scheduleRowConflictError();
            assertScheduleRowIdentity(rows[latestIndex], locator);
            if (scheduleRowDeleteFingerprint(rows[latestIndex]) !== confirmedFingerprint) {
                const error = new Error('Lớp vừa được người khác sửa (giờ, phòng, môn hoặc giáo viên) trong lúc bạn xác nhận xóa. Bảng đã tải lại bản mới nhất — kiểm tra rồi bấm xóa lại nếu vẫn muốn xóa.');
                error.code = 'schedule/conflict';
                throw error;
            }
            return latestIndex;
        };
        await DBService.mutateScheduleSectionAtomic(compositeKey, caType, rows => {
            const latestIndex = findLatest(rows);
            return rows.filter((_, rowIndex) => rowIndex !== latestIndex);
        }, dayData, {
            beforeApply: async (transaction, rows) => {
                const latestRow = rows[findLatest(rows)];
                // Re-check the clock at commit time: a class that started while the
                // confirm dialog was open gets the attendance check too.
                if (startedClass || isScheduleTimePast(compositeKey, latestRow.start)) {
                    await DBService._assertScheduleRowHasNoWorkedAttendance(transaction, compositeKey, caType, latestRow);
                }
            }
        });
        scheduleLastMutationFailed = false;
    } catch (error) {
        showScheduleMutationError(error);
    } finally {
        await finishScheduleMutation(mutationKey);
    }
}

window.saveScheduleManual = function () {
    if (scheduleMutationsPending.size || teacherShiftManagerState?.saving) {
        UIService.toast('Đang lưu thay đổi. Vui lòng chờ hoàn tất.', 'warning');
    } else if (scheduleLastMutationFailed) {
        UIService.toast('Có thay đổi chưa lưu được. Hãy tải lại lịch và thực hiện lại thao tác bị lỗi.', 'error');
    } else {
        UIService.toast('Lịch tự lưu sau mỗi thay đổi. Nút này không gửi thêm dữ liệu.', 'info');
    }
}

// 6. GLOBAL REGISTER CLASS (compositeKey = 'cs1__2026-02-21')
window.registerClass = async function (compositeKey, caType, index, endTimeStr) {
    const currentUserId = localStorage.getItem('currentUserId');
    const userFullName = localStorage.getItem('userFullName') || localStorage.getItem('currentUser');

    if (!currentUserId) {
        alert("Lỗi phiên đăng nhập. Vui lòng đăng nhập lại.");
        return;
    }

    // Validation: Only allow teachers/TAs to register classes
    const currentRole = localStorage.getItem('currentRole');
    let currentRoles = [];
    try {
        const parsed = JSON.parse(currentRole);
        currentRoles = Array.isArray(parsed) ? parsed : [currentRole];
    } catch (e) {
        currentRoles = currentRole ? [currentRole] : [];
    }
    const isTeacherOrTA = hasTeachingEmploymentRole(currentRoles);
    if (!isTeacherOrTA) {
        alert("Bạn không có chức danh Giáo viên hoặc Trợ giảng để nhận lớp này!");
        return;
    }

    const dayData = await DBService.getSchedule(compositeKey);
    if (!dayData || !dayData[caType] || !dayData[caType][index]) return;
    const row = dayData[caType][index];

    if (isScheduleTimePast(compositeKey, row.start)) {
        alert("Lớp học đã bắt đầu hoặc đã qua trong quá khứ! Không thể nhận lớp.");
        return;
    }

    // Ca chưa điền Môn/Lớp thì Bảng Công không biết áp đơn giá nào → chip hiện "(CHƯA CHỌN LỚP)"
    // và giờ đó không tính được lương. Chặn ngay từ khâu nhận lớp.
    if (!String(row.lop || '').trim()) {
        alert("Ca này chưa có Môn / Lớp. Vui lòng nhờ người xếp lịch điền Môn/Lớp trước khi nhận lớp — nếu không, giờ dạy sẽ không tính được lương.");
        return;
    }

    // TIME VALIDATION — extract pure dateKey for Date parsing
    if (endTimeStr) {
        const pureDateKey = compositeKey.includes('__') ? compositeKey.split('__')[1] : compositeKey;
        const now = new Date();
        const classEnd = new Date(`${pureDateKey}T${endTimeStr}`);

        if (now > classEnd) {
            alert("Đã hết giờ học! Không thể nhận lớp sau khi ca dạy đã kết thúc.");
            return;
        }
    }

    const isConfirm = await UIService.confirm('Xác nhận thay đổi trạng thái đăng ký lớp này?');
    if (!isConfirm) return;

    try {
        const registrationStatus = await DBService.registerClass(
            compositeKey,
            caType,
            { index },
            { id: currentUserId, name: userFullName }
        );
        await renderTable();
        localStorage.setItem('schedule_registration_updated', Date.now().toString());
        UIService.toast(registrationStatus === 'active' ? 'Đã nhận lớp.' : 'Đã hủy nhận lớp.', 'success');
    } catch (e) {
        alert("Lỗi: " + e.message);
    }
};
// ================= GV DROPDOWN =================

async function loadSubjectListForSchedule() {
    try {
        // Nhóm môn (isGroup) chỉ là thư mục trong trang Môn Học — không xếp lịch được.
        const subjects = (await DBService.getSubjectsShared() || []).filter(s => s.isGroup !== true);
        window._subjectList = subjects;
        let dl = document.getElementById('subject-list');
        if (!dl) {
            dl = document.createElement('datalist');
            dl.id = 'subject-list';
            document.body.appendChild(dl);
        }
        // v297: môn "Ngừng dạy" không gợi ý khi xếp ca mới, nhưng vẫn nằm trong
        // _subjectList để ca cũ / ca đã xếp tra được mã, màu và tên như trước.
        dl.innerHTML = subjects.filter(s => s.inactive !== true).map(s => {
            const name = scheduleEscapeAttr(s.name || '');
            return `<option value="${name}" data-id="${scheduleEscapeAttr(s.id || '')}">`;
        }).join('');
    } catch (e) {
        console.warn('Could not load subject list:', e);
    }
}

async function loadTeacherListForSchedule(options = {}) {
    try {
        const users = await DBService.getUsers({ forceRefresh: options.forceRefresh === true });
        if (!Array.isArray(users)) throw new Error('Danh bạ nhân sự trả về không hợp lệ.');
        window._teacherList = users.slice();
        // Inject/update datalist in DOM
        let dl = document.getElementById('gv-teacher-list');
        if (!dl) {
            dl = document.createElement('datalist');
            dl.id = 'gv-teacher-list';
            document.body.appendChild(dl);
        }
        dl.innerHTML = window._teacherList.map(u => {
            const name = scheduleEscapeAttr(u.name || u.username || '');
            return `<option value="${name}" data-id="${scheduleEscapeAttr(u.id || '')}">`;
        }).join('');
        return window._teacherList;
    } catch (e) {
        console.warn('Could not load teacher list:', e);
        if (options.throwOnError) throw e;
        return Array.isArray(window._teacherList) ? window._teacherList : [];
    }
}

window.updateSubjectRow = function (compositeKey, caType, index, subjectName, renderedLocator) {
    const mutationKey = scheduleRowMutationKey(compositeKey, caType, index, renderedLocator);
    return queueScheduleRowEdit(mutationKey, () => updateScheduleRowSubject(compositeKey, caType, index, subjectName, renderedLocator, mutationKey));
};

async function updateScheduleRowSubject(compositeKey, caType, index, subjectName, renderedLocator, mutationKey) {
    const subjects = window._subjectList || [];
    const match = subjects.find(s => s.name === subjectName);
    const lopId = match ? match.id : '';
    if (!beginScheduleMutation(mutationKey, { lockTable: false })) return;
    try {
        const dayData = await DBService.getSchedule(compositeKey, { source: 'server' });
        const { locator, row } = resolveScheduleEditTarget(dayData, caType, index, rebaseScheduleLocator(renderedLocator, compositeKey, caType));
        const committed = await DBService.updateScheduleRowAtomic(
            compositeKey,
            caType,
            locator,
            latestRow => {
                assertScheduleRowIdentity(latestRow, locator);
                if (locator.values && String(latestRow.lopId || '') !== String(locator.values.lopId || '')) throw scheduleRowConflictError();
                if (isScheduleTimePast(compositeKey, latestRow.start)) {
                    const error = new Error('Ca đã bắt đầu hoặc đã qua và không thể đổi môn học.');
                    error.code = 'schedule/past';
                    throw error;
                }
                return { ...latestRow, lop: subjectName, lopId };
            },
            dayData
        );
        rememberScheduleRowCommit(row, committed, compositeKey, caType, locator.index);
        scheduleLastMutationFailed = false;
    } catch (error) {
        showScheduleMutationError(error);
    } finally {
        await finishScheduleMutation(mutationKey);
    }
}

let teacherShiftManagerState = null;
let teacherPickerGeneration = 0;

function scheduleRowSignature(row) {
    return [row?.start, row?.end, row?.lop, row?.phong]
        .map(value => String(value || '').trim())
        .join('|');
}

function scheduleIdentityHash(value, seed = 2166136261) {
    let hash = seed >>> 0;
    const input = String(value || '');
    for (let index = 0; index < input.length; index += 1) {
        hash ^= input.charCodeAt(index);
        hash = Math.imul(hash, 16777619) >>> 0;
    }
    return hash.toString(36);
}

function stableScheduleShiftLocatorId(compositeKey, section, row, index) {
    const explicit = String(row?.shiftId || '').trim();
    if (explicit) return explicit;
    const raw = [compositeKey, section, index, scheduleRowSignature(row)].join('::');
    return `legacy_shift_${scheduleIdentityHash(raw)}_${scheduleIdentityHash(raw, 3335557771)}`;
}

function normalizedScheduleSubjectName(value) {
    return String(value || '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('vi');
}

function locallyClaimedScheduleRoles() {
    const raw = localStorage.getItem('currentRole');
    if (typeof parseRoles === 'function') return parseRoles(raw);
    try {
        const parsed = JSON.parse(raw || '[]');
        return Array.isArray(parsed) ? parsed : [parsed];
    } catch (_error) {
        return raw ? [raw] : [];
    }
}

function scheduleRowLocator(row, index) {
    return {
        index,
        shiftId: String(row?.shiftId || ''),
        signature: scheduleRowSignature(row)
    };
}

function scheduleEditLocator(row, index) {
    return {
        ...scheduleRowLocator(row, index),
        values: Object.fromEntries(['start', 'end', 'phong', 'note', 'soHS', 'lopId'].map(field => [field, row[field] ?? '']))
    };
}

function assertScheduleRowIdentity(row, locator) {
    if (!row) throw scheduleRowConflictError();
    // A persisted shiftId names exactly one class. Another scheduler changing its
    // time/room/subject does not make it a different class; collisions on the
    // same field are still rejected by each edit's own expected-value check.
    if (locator.shiftId) {
        if (String(row.shiftId || '') !== locator.shiftId) throw scheduleRowConflictError();
        return;
    }
    if (scheduleRowSignature(row) !== locator.signature) throw scheduleRowConflictError();
}

function resolveScheduleEditTarget(dayData, section, index, renderedLocator) {
    const locator = renderedLocator ? JSON.parse(renderedLocator) : scheduleRowLocator(dayData?.[section]?.[index], index);
    const rows = dayData?.[section];
    let resolvedIndex = resolveScheduleRowIndex(rows, locator);

    // An inherited class gets a deterministic target-date ID that includes its
    // row position. If an earlier class is removed while this table is open, a
    // fresh server projection can legitimately give the unchanged class a new
    // inherited ID. Recover only when the complete rendered edit snapshot still
    // identifies exactly one inherited row. Ordinary/replacement IDs remain
    // strict so a deleted class can never target a newly-created replacement.
    if (resolvedIndex < 0 && isInheritedScheduleShiftId(locator.shiftId)) {
        const matching = (Array.isArray(rows) ? rows : [])
            .map((candidate, candidateIndex) => ({ candidate, candidateIndex }))
            .filter(({ candidate }) => isInheritedScheduleShiftId(candidate?.shiftId) &&
                scheduleRowSignature(candidate) === locator.signature &&
                scheduleRenderedValuesMatch(candidate, locator.values));
        if (matching.length === 1) resolvedIndex = matching[0].candidateIndex;
    }
    const row = dayData?.[section]?.[resolvedIndex];
    if (!row) throw scheduleRowConflictError();
    if (String(row.shiftId || '') === String(locator.shiftId || '')) {
        assertScheduleRowIdentity(row, locator);
    } else if (scheduleRowSignature(row) !== locator.signature ||
        !scheduleRenderedValuesMatch(row, locator.values)) {
        throw scheduleRowConflictError();
    }
    const changedSinceRender = scheduleRowSignature(row) !== locator.signature ||
        (!!locator.values && !scheduleRenderedValuesMatch(row, locator.values));
    return { row, changedSinceRender, renderedValues: locator.values || null,
        locator: { ...locator, index: resolvedIndex,
            shiftId: String(row.shiftId || ''), signature: scheduleRowSignature(row) } };
}

// What a delete confirmation promises: the same class, time, room, subject,
// teachers and open/closed state. Notes, student counts and audit history may
// change while the dialog is open without blocking the scheduler.
function scheduleRowDeleteFingerprint(row) {
    const ids = list => (Array.isArray(list) ? list : []).map(item => String(item?.id || '')).filter(Boolean).sort();
    return JSON.stringify([
        String(row?.shiftId || ''), scheduleRowSignature(row), String(row?.lopId || ''),
        ids(getGVList(row, 'gv')), ids(getGVList(row, 'sub')), row?.isClosed === true
    ]);
}

function describeScheduleRowChange(row, renderedValues) {
    if (!renderedValues) return '';
    const labels = { start: 'giờ bắt đầu', end: 'giờ kết thúc', phong: 'phòng', note: 'ghi chú', soHS: 'sĩ số' };
    const changes = Object.entries(labels)
        .filter(([field]) => String(row?.[field] ?? '') !== String(renderedValues[field] ?? ''))
        .map(([field, label]) => `${label}: ${scheduleEscapeHTML(renderedValues[field] || '—')} → ${scheduleEscapeHTML(row?.[field] || '—')}`);
    if (String(row?.lopId || '') !== String(renderedValues.lopId || '')) changes.push(`môn: ${scheduleEscapeHTML(row?.lop || '—')}`);
    return changes.length ? ` Lưu ý: lớp vừa được cập nhật (${changes.join('; ')}).` : '';
}

// Row writes are serialized per class, not per array position: after a delete
// the next row moves up to the same index and must not share the old queue.
function scheduleRowMutationKey(compositeKey, caType, index, renderedLocator) {
    let shiftId = '';
    try { shiftId = String(JSON.parse(renderedLocator || '{}').shiftId || ''); } catch (_) { shiftId = ''; }
    return shiftId ? `row:${compositeKey}:${caType}:id:${shiftId}` : `row:${compositeKey}:${caType}:${index}`;
}

function isInheritedScheduleShiftId(value) {
    return /^shift_inherited_[a-z0-9]+_[a-z0-9]+$/i.test(String(value || '').trim());
}

function scheduleRenderedValuesMatch(row, values) {
    if (!values || typeof values !== 'object') return false;
    return ['start', 'end', 'phong', 'note', 'soHS', 'lopId'].every(field =>
        String(row?.[field] ?? '') === String(values[field] ?? '')
    );
}

function beginScheduleMutation(key, options = {}) {
    if (scheduleMutationsPending.has(key)) return false;
    scheduleMutationsPending.add(key);
    window.__scheduleMutationPending = true;
    // Sửa MỘT ô (giờ, phòng, ghi chú, môn, sĩ số) không khoá cả bảng: khoá làm ô người dùng
    // vừa bấm sang mất con trỏ. Thêm/xoá lớp, sao chép tuần vẫn khoá vì chúng đổi vị trí dòng.
    if (options.lockTable !== false) {
        scheduleLockingMutations.add(key);
        const tbody = document.getElementById('table-body');
        if (tbody) { tbody.inert = true; tbody.setAttribute('aria-busy', 'true'); }
    }
    setScheduleSaveStatus('saving');
    return true;
}

async function finishScheduleMutation(key) {
    scheduleMutationsPending.delete(key);
    scheduleLockingMutations.delete(key);
    window.__scheduleMutationPending = scheduleMutationsPending.size > 0;
    await renderTable();
    if (!scheduleMutationsPending.size) setScheduleSaveStatus('done');
}

const scheduleLockingMutations = new Set();
const scheduleRowEditQueues = new Map();
const scheduleRowDeleteRequests = new Map();
const scheduleOwnRowCommits = [];
let scheduleSaveStatusTimer = null;

function queueScheduleRowEdit(key, task) {
    const previous = scheduleRowEditQueues.get(key) || Promise.resolve();
    const run = previous.catch(() => undefined).then(() => task());
    scheduleRowEditQueues.set(key, run);
    return run.finally(() => {
        if (scheduleRowEditQueues.get(key) === run) scheduleRowEditQueues.delete(key);
    });
}

// Ô thứ hai của cùng một lớp có thể được sửa trong lúc ô thứ nhất đang lưu; khi đó mốc
// kiểm tra xung đột (data-row-locator) nó mang theo là bản TRƯỚC lần lưu của chính mình.
// Chỉ "nối" sang bản mới khi mốc cũ khớp đúng bản trước một lần lưu do trang này vừa ghi,
// nên sửa của người khác vẫn bị chặn như cũ.
function rememberScheduleRowCommit(before, after, compositeKey, section, index) {
    if (!before || !after || typeof after !== 'object') return;
    scheduleOwnRowCommits.push({ compositeKey, section, index,
        shiftId: String(before.shiftId || ''), before: { ...before }, after: { ...after } });
    if (scheduleOwnRowCommits.length > 40) scheduleOwnRowCommits.shift();
}

function rebaseScheduleLocator(renderedLocator, compositeKey, section) {
    if (!renderedLocator || !scheduleOwnRowCommits.length) return renderedLocator;
    let locator;
    try { locator = JSON.parse(renderedLocator); } catch (_) { return renderedLocator; }
    let rebased = false;
    for (let step = 0; step < scheduleOwnRowCommits.length; step += 1) {
        const commit = [...scheduleOwnRowCommits].reverse().find(item =>
            item.compositeKey === compositeKey && item.section === section &&
            item.shiftId === String(locator.shiftId || '') &&
            (item.shiftId || item.index === locator.index) &&
            (!item.shiftId || String(item.after.shiftId || '') === item.shiftId) &&
            scheduleRowSignature(item.before) === locator.signature &&
            scheduleRenderedValuesMatch(item.before, locator.values) &&
            !(String(item.after.shiftId || '') === String(locator.shiftId || '') &&
                scheduleRowSignature(item.after) === locator.signature && scheduleRenderedValuesMatch(item.after, locator.values)));
        if (!commit) break;
        locator = scheduleEditLocator(commit.after, locator.index);
        rebased = true;
    }
    return rebased ? JSON.stringify(locator) : renderedLocator;
}

// Chỉ báo nhỏ "Đang lưu… / Đã lưu" thay cho việc làm mờ cả bảng.
function setScheduleSaveStatus(state) {
    try {
        if (!document.body || typeof document.createElement !== 'function') return;
        let badge = document.getElementById('schedule-save-status');
        if (!badge) {
            badge = document.createElement('div');
            badge.id = 'schedule-save-status';
            badge.setAttribute('role', 'status');
            badge.setAttribute('aria-live', 'polite');
            badge.style.cssText = 'position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:9000;' +
                'padding:6px 14px;border-radius:999px;font:600 13px/1.4 system-ui,sans-serif;' +
                'box-shadow:0 4px 14px rgba(0,0,0,.12);pointer-events:none;transition:opacity .3s;opacity:0;';
            document.body.appendChild(badge);
        }
        clearTimeout(scheduleSaveStatusTimer);
        const failed = state === 'done' && scheduleLastMutationFailed;
        if (state === 'saving') {
            badge.textContent = 'Đang lưu…';
            badge.style.background = '#EFF6FF'; badge.style.color = '#1D4ED8';
        } else if (failed) {
            badge.textContent = 'Chưa lưu được — xem thông báo lỗi';
            badge.style.background = '#FEF2F2'; badge.style.color = '#B91C1C';
        } else {
            badge.textContent = 'Đã lưu';
            badge.style.background = '#ECFDF5'; badge.style.color = '#047857';
        }
        badge.style.opacity = '1';
        if (state !== 'saving') {
            scheduleSaveStatusTimer = setTimeout(() => { badge.style.opacity = '0'; }, failed ? 5000 : 1400);
        }
    } catch (_) { /* chỉ là chỉ báo, không ảnh hưởng việc lưu */ }
}

function scheduleRowShiftId(tr) {
    try { return String(JSON.parse(tr?.dataset?.rowLocator || '{}').shiftId || ''); }
    catch (_) { return ''; }
}

// Vẽ lại bảng mà KHÔNG phá ô người dùng đang gõ: chỉ thay những dòng thật sự đổi; dòng
// chứa ô đang gõ thì thay từng ô khác, giữ nguyên ô đang gõ (chỉ cập nhật giá trị gốc).
function applyScheduleTableHtml(tbody, html) {
    let parsed = null;
    try {
        if (tbody.dataset.rendered === '1' && tbody.children && typeof tbody.replaceChild === 'function') {
            parsed = document.createElement('tbody');
            parsed.innerHTML = html;
            if (!parsed.children) parsed = null;
        }
    } catch (_) { parsed = null; }
    if (!parsed) {
        tbody.innerHTML = html;
        return;
    }
    const active = document.activeElement;
    const activeInside = !!(active && active !== tbody && tbody.contains(active));
    const nextRows = Array.from(parsed.children);
    const currentRows = Array.from(tbody.children);
    if (nextRows.length !== currentRows.length) {
        const focus = activeInside ? captureScheduleFocus(active) : null;
        tbody.replaceChildren(...nextRows);
        restoreScheduleFocus(tbody, focus);
        return;
    }
    nextRows.forEach((nextRow, rowIndex) => {
        const currentRow = currentRows[rowIndex];
        if (currentRow.outerHTML === nextRow.outerHTML) return;
        const holdsFocus = activeInside && currentRow.contains(active);
        const sameClass = scheduleRowShiftId(currentRow) && scheduleRowShiftId(currentRow) === scheduleRowShiftId(nextRow);
        if (!holdsFocus || !sameClass || currentRow.children.length !== nextRow.children.length) {
            const focus = holdsFocus ? captureScheduleFocus(active) : null;
            tbody.replaceChild(nextRow, currentRow);
            restoreScheduleFocus(tbody, focus);
            return;
        }
        Array.from(currentRow.attributes).forEach(attribute => {
            if (!nextRow.hasAttribute(attribute.name)) currentRow.removeAttribute(attribute.name);
        });
        Array.from(nextRow.attributes).forEach(attribute => currentRow.setAttribute(attribute.name, attribute.value));
        const currentCells = Array.from(currentRow.children);
        Array.from(nextRow.children).forEach((nextCell, cellIndex) => {
            const cell = currentCells[cellIndex];
            if (cell.outerHTML === nextCell.outerHTML) return;
            if (!cell.contains(active)) {
                currentRow.replaceChild(nextCell, cell);
                return;
            }
            const nextInput = nextCell.querySelector('input, select, textarea');
            if (nextInput && nextInput.tagName === active.tagName) {
                // Gán thuộc tính value chỉ đổi giá trị gốc; chữ người dùng đang gõ giữ nguyên.
                Array.from(nextInput.attributes).forEach(attribute => active.setAttribute(attribute.name, attribute.value));
            }
        });
    });
}

function captureScheduleFocus(active) {
    try {
        const shiftId = scheduleRowShiftId(active.closest('tr'));
        const field = active.closest('td')?.dataset?.field || '';
        if (!shiftId || !field) return null;
        let selection = null;
        try { selection = [active.selectionStart, active.selectionEnd]; } catch (_) { selection = null; }
        return { shiftId, field, value: active.value, dirty: active.value !== active.defaultValue, selection };
    } catch (_) {
        return null;
    }
}

function restoreScheduleFocus(tbody, focus) {
    if (!focus) return;
    try {
        const row = Array.from(tbody.querySelectorAll('tr[data-row-locator]'))
            .find(candidate => scheduleRowShiftId(candidate) === focus.shiftId);
        const input = row?.querySelector(`td[data-field="${focus.field}"] input, td[data-field="${focus.field}"] select`);
        if (!input || input.readOnly || input.disabled) return;
        input.focus({ preventScroll: true });
        if (focus.dirty && input.value !== focus.value) {
            // Chữ đang gõ dở được đặt lại vào ô mới; khi rời ô, nếu trình duyệt không tự báo
            // "change" (giá trị gán bằng mã) thì tự gửi để thay đổi không bị mất.
            input.value = focus.value;
            let changed = false;
            input.addEventListener('change', () => { changed = true; }, { once: true });
            input.addEventListener('blur', () => {
                setTimeout(() => {
                    if (!changed && input.isConnected && input.value !== input.defaultValue) {
                        input.dispatchEvent(new Event('change', { bubbles: true }));
                    }
                }, 0);
            }, { once: true });
        }
        if (focus.selection && Number.isInteger(focus.selection[0])) {
            try { input.setSelectionRange(focus.selection[0], focus.selection[1]); } catch (_) { /* ô giờ */ }
        }
    } catch (_) { /* giữ con trỏ chỉ là tiện ích */ }
}

function resolveScheduleRowIndex(rows, locator) {
    const list = Array.isArray(rows) ? rows : [];
    const shiftId = String(locator?.shiftId || '');
    if (shiftId) {
        const matches = list.map((row, index) => String(row?.shiftId || '') === shiftId ? index : -1).filter(index => index >= 0);
        return matches.length === 1 ? matches[0] : -1;
    }
    if (Number.isInteger(locator?.index)) {
        const candidate = list[locator.index];
        if (candidate && (!locator.signature || scheduleRowSignature(candidate) === locator.signature)) {
            return locator.index;
        }
    }
    return -1;
}

function scheduleRowConflictError() {
    const error = new Error('Lớp này vừa được người khác xóa hoặc sửa cùng lúc. Bảng đã tự tải lại bản mới nhất — hãy kiểm tra rồi thao tác lại.');
    error.code = 'schedule/conflict';
    return error;
}

function showScheduleMutationError(error) {
    scheduleLastMutationFailed = true;
    console.error('Schedule mutation failed:', error);
    const message = error?.message || 'Không thể cập nhật lịch.';
    if (typeof UIService !== 'undefined' && typeof UIService.toast === 'function') {
        UIService.toast(scheduleEscapeHTML(message), 'error');
    } else {
        alert(message);
    }
}

function toLocalDateTimeInput(value) {
    const date = value ? new Date(value) : new Date();
    if (Number.isNaN(date.getTime())) return '';
    const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
    return local.toISOString().slice(0, 16);
}

function getTeachingRoleLabel(teacher) {
    const roles = Array.isArray(teacher?.roles) ? teacher.roles : [teacher?.role || ''];
    if (roles.includes('teacher')) return 'Giáo viên';
    if (roles.includes('teaching_assistant')) return 'Trợ giảng';
    if (roles.includes('assistant')) return 'Trợ lý';
    return 'Nhân sự giảng dạy';
}

function normalizeTeacherRosterSearch(value) {
    return String(value || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/đ/g, 'd')
        .replace(/Đ/g, 'D')
        .toLocaleLowerCase('vi')
        .trim();
}

function buildTeachingDirectory(users, assignedTeachers = []) {
    const teachers = [];
    const teacherById = new Map();
    const addTeacher = (teacher, preserveAssigned = false) => {
        const id = String(teacher?.id || '').trim();
        if (!id) return;
        const roles = Array.isArray(teacher?.roles) && teacher.roles.length
            ? teacher.roles
            : [teacher?.role || ''];
        if (!preserveAssigned && !hasTeachingEmploymentRole(roles)) return;
        const normalized = {
            ...teacher,
            id,
            name: teacher?.name || teacher?.username || 'Chưa đặt tên',
            roles: roles.filter(Boolean)
        };
        const existing = teacherById.get(id);
        // Server directory data is authoritative. Assigned rows only fill people
        // that were removed/changed later; they must not overwrite a fresh name,
        // username or role with an older schedule snapshot.
        if (existing) return;
        teachers.push(normalized);
        teacherById.set(id, normalized);
    };

    (Array.isArray(users) ? users : []).forEach(teacher => addTeacher(teacher, false));
    (Array.isArray(assignedTeachers) ? assignedTeachers : []).forEach(teacher => addTeacher({
        ...teacher,
        roles: Array.isArray(teacher?.roles) && teacher.roles.length ? teacher.roles : ['teacher'],
        _preservedScheduleAssignment: true
    }, true));

    return { teachers, teacherById };
}

async function refreshTeacherDirectoryForManager(state = teacherShiftManagerState, announce = true) {
    if (!state || state.directoryRefreshing || teacherShiftManagerState !== state) return false;
    state.directoryRefreshing = true;
    state.directoryError = '';
    renderTeacherShiftManager();
    try {
        const users = await loadTeacherListForSchedule({ forceRefresh: true, throwOnError: true });
        if (teacherShiftManagerState !== state) return false;
        const assignedIds = Array.from(new Set([...(state.mainIds || []), ...(state.substituteIds || [])]));
        const assignedTeachers = assignedIds.map(id =>
            state.teacherById.get(String(id)) || state.substituteById.get(String(id)) || { id, name: 'GV đã xếp lịch' }
        );
        const directory = buildTeachingDirectory(users, assignedTeachers);
        state.teachers = directory.teachers;
        state.teacherById = directory.teacherById;
        state.directoryLoadedAt = Date.now();
        state.directorySourceCount = directory.teachers.filter(teacher => !teacher._preservedScheduleAssignment).length;
        state.substituteById.forEach((substitute, id) => {
            const current = state.teacherById.get(String(id));
            if (current?.name) substitute.name = current.name;
        });
        if (announce) {
            UIService.toast(`Đã làm mới ${state.directorySourceCount} nhân sự giảng dạy từ máy chủ.`, 'success');
        }
        return true;
    } catch (error) {
        if (teacherShiftManagerState !== state) return false;
        console.error('Không làm mới được danh bạ giáo viên:', error);
        state.directoryError = error?.message || 'Không tải được danh bạ mới nhất.';
        if (announce) {
            UIService.toast('Chưa làm mới được danh bạ; danh sách đang mở được giữ nguyên. Vui lòng thử lại.', 'error');
        }
        return false;
    } finally {
        if (teacherShiftManagerState === state) {
            state.directoryRefreshing = false;
            renderTeacherShiftManager();
        }
    }
}

function teacherShiftManagerStaffingFingerprint(state) {
    if (!state) return '';
    const mainIds = [...(state.mainIds || [])].map(String).sort();
    const substituteIds = [...(state.substituteIds || [])].map(String).sort();
    const mainMeta = Object.fromEntries(mainIds.map(id => [id, {
        pendingFixed: state.mainMeta?.[id]?.pendingFixed === true
    }]));
    const statuses = Object.fromEntries(mainIds.map(id => [id, {
        type: String(state.statuses?.[id]?.type || 'ACTIVE'),
        reason: String(state.statuses?.[id]?.reason || ''),
        reportedAt: String(state.statuses?.[id]?.reportedAt || '')
    }]));
    const substitutes = substituteIds.map(id => ({
        id,
        replacesTeacherIds: [...(state.substituteById?.get(id)?.replacesTeacherIds || [])]
            .map(String).sort()
    }));
    const dropouts = teacherManagerDropoutEntries(state).map(item => ({ id: String(item.id), type: item.type }))
        .sort((left, right) => left.id.localeCompare(right.id));
    return JSON.stringify({ mainIds, mainMeta, statuses, substitutes, dropouts });
}

function teacherAttendanceDraftFingerprint(draft) {
    const value = draft || {};
    return JSON.stringify({
        mode: value.mode || 'none',
        checkIn: value.checkIn || '',
        checkOut: value.checkOut || '',
        studentCount: value.studentCount ?? null,
        bonus10: value.bonus10 === true,
        isAbsent: value.isAbsent === true
    });
}

function teacherShiftManagerHasUnsavedAttendance(state = teacherShiftManagerState) {
    if (!state) return false;
    return [...(state.attendance?.entries?.values?.() || [])].some(entry =>
        entry.bonus10Dirty === true || entry.studentCountDirty === true ||
        entry.draft?.studentCountDirty === true ||
        (entry.initialDraftFingerprint && entry.initialDraftFingerprint !== teacherAttendanceDraftFingerprint(entry.draft))
    );
}

function teacherShiftManagerHasUnsavedChanges(state = teacherShiftManagerState) {
    if (!state) return false;
    if (state.initialStaffingFingerprint &&
        state.initialStaffingFingerprint !== teacherShiftManagerStaffingFingerprint(state)) return true;
    return teacherShiftManagerHasUnsavedAttendance(state);
}

function closeTeacherShiftManager(force = false) {
    if (!force && teacherShiftManagerState?.saving) {
        window.UIService?.toast?.('Đang lưu điều phối ca. Vui lòng chờ hoàn tất.', 'warning');
        return false;
    }
    if (!force && isAttendanceSaveInFlight()) {
        window.UIService?.toast?.('Đang lưu công nguyên tử. Vui lòng chờ hoàn tất trước khi đóng popup.', 'warning');
        return false;
    }
    if (!force && teacherShiftManagerHasUnsavedChanges()) {
        const shouldDiscard = typeof window.confirm === 'function' && window.confirm(
            'Bạn đang có thay đổi chưa lưu trong ca này.\n\nChọn Hủy để quay lại bấm “Lưu điều phối ca” hoặc “Lưu công & cập nhật chip”.\nChọn OK chỉ khi muốn bỏ các thay đổi.'
        );
        if (!shouldDiscard) return false;
    }
    teacherPickerGeneration += 1;
    const state = teacherShiftManagerState;
    document.getElementById('gv-picker-overlay')?.remove();
    document.body.classList.remove('teacher-shift-modal-open');
    teacherShiftManagerState = null;
    if (state?.triggerEl && document.contains(state.triggerEl)) state.triggerEl.focus?.();
    return true;
}

function teacherManagerMainEntries() {
    const state = teacherShiftManagerState;
    return (state?.mainIds || []).map(id => state.teacherById.get(id)).filter(Boolean);
}

function teacherManagerAbsentMainEntries() {
    const state = teacherShiftManagerState;
    return teacherManagerMainEntries().filter(item => (state.statuses[item.id]?.type || 'ACTIVE') !== 'ACTIVE');
}

function teacherManagerSubEntries() {
    const state = teacherShiftManagerState;
    return (state?.substituteIds || []).map(id => state.substituteById.get(id)).filter(Boolean);
}

// GV dạy thay đã nhận ca rồi báo bận. Ai đang được xếp lại vào ca (GV chính/GV thay) thì
// không còn là "báo bận" nữa.
function teacherManagerDropoutEntries(state = teacherShiftManagerState) {
    if (!state?.substituteDropouts) return [];
    return Array.from(state.substituteDropouts.values()).filter(item => item?.id &&
        !(state.mainIds || []).includes(item.id) && !(state.substituteIds || []).includes(item.id));
}

function teacherManagerReplacementTarget() {
    const state = teacherShiftManagerState;
    const teacherId = String(state?.replacementTargetId || '').trim();
    if (!teacherId || (state.statuses?.[teacherId]?.type || 'ACTIVE') === 'ACTIVE') return null;
    return state.teacherById?.get(teacherId) || null;
}

// Keep replacement coverage scoped to one absent main teacher. Removing a
// pending coverage must never remove a substitute who still covers another
// teacher in the same class.
function clearTeacherReplacementMappings(state, teacherId) {
    const mainId = String(teacherId || '').trim();
    if (!state || !mainId) return false;
    let changed = false;
    state.substituteById.forEach(substitute => {
        const previousIds = Array.from(new Set((substitute?.replacesTeacherIds || []).map(String)));
        const nextIds = previousIds.filter(id => id !== mainId);
        if (nextIds.length !== previousIds.length) changed = true;
        substitute.replacesTeacherIds = nextIds;
    });
    const retainedIds = (state.substituteIds || []).filter(id => {
        const substitute = state.substituteById.get(id);
        if ((substitute?.replacesTeacherIds || []).length) return true;
        if (substitute) {
            state.substituteById.delete(id);
            changed = true;
        }
        return false;
    });
    if (retainedIds.length !== (state.substituteIds || []).length) changed = true;
    state.substituteIds = retainedIds;
    if (String(state.replacementTargetId || '') === mainId) state.replacementTargetId = '';
    return changed;
}

function assignTeacherReplacement(state, substituteId, teacherId) {
    const mainId = String(teacherId || '').trim();
    const replacementId = String(substituteId || '').trim();
    const isAbsentMain = state?.mainIds?.includes(mainId) &&
        (state.statuses?.[mainId]?.type || 'ACTIVE') !== 'ACTIVE';
    const teacher = state?.teacherById?.get(replacementId);
    if (!isAbsentMain || !replacementId || !teacher || state.mainIds.includes(replacementId)) return false;

    const current = state.substituteById.get(replacementId) || {};
    const replacesTeacherIds = Array.from(new Set([
        ...(current.replacesTeacherIds || []).map(String),
        mainId
    ]));
    state.substituteById.set(replacementId, {
        ...current,
        id: replacementId,
        name: current.name || teacher.name || teacher.username || 'Chưa đặt tên',
        replacesTeacherIds
    });
    if (!state.substituteIds.includes(replacementId)) state.substituteIds.push(replacementId);
    state.replacementTargetId = '';
    return true;
}

function teacherRosterItem(teacher, kind, checked, disabled) {
    const id = scheduleEscapeAttr(teacher.id);
    const name = teacher.name || teacher.username || 'Chưa đặt tên';
    const username = String(teacher.username || '').trim();
    const searchable = scheduleEscapeAttr(normalizeTeacherRosterSearch(`${name} ${username}`));
    const detail = [getTeachingRoleLabel(teacher), username ? `@${username}` : ''].filter(Boolean).join(' · ');
    return `<label class="teacher-roster-item${checked ? ' is-selected' : ''}" data-search="${searchable}">
        <input type="checkbox" data-action="toggle-${kind}" data-teacher-id="${id}" ${checked ? 'checked' : ''} ${disabled ? 'disabled' : ''}>
        <span class="teacher-roster-avatar" aria-hidden="true">${scheduleEscapeHTML(name.charAt(0).toUpperCase())}</span>
        <span class="teacher-roster-copy"><strong>${scheduleEscapeHTML(name)}</strong><small>${scheduleEscapeHTML(detail)}</small></span>
        <span class="teacher-roster-check" aria-hidden="true">✓</span>
    </label>`;
}

function teacherStatusCard(teacher) {
    const state = teacherShiftManagerState;
    const status = state.statuses[teacher.id] || { type: 'ACTIVE', reason: '', reportedAt: new Date().toISOString() };
    const type = status.type || 'ACTIVE';
    const id = scheduleEscapeAttr(teacher.id);
    const absence = type !== 'ACTIVE';
    const replacements = teacherManagerSubEntries().filter(sub => (sub.replacesTeacherIds || []).includes(teacher.id));
    const coverage = absence
        ? (replacements.length
            ? `<span class="coverage-pill is-covered">Đã có GV thay · ${scheduleEscapeHTML(replacements.map(item => item.name).join(', '))}</span>`
            : '<span class="coverage-pill is-pending">Đang tìm GV thay</span>')
        : '<span class="coverage-pill is-active">Sẵn sàng đứng lớp</span>';
    const coverageActions = absence ? `<div class="coverage-decision-actions" role="group" aria-label="Điều phối giáo viên thay cho ${scheduleEscapeAttr(teacher.name)}">
            <button type="button" data-action="mark-pending" data-teacher-id="${id}" class="${replacements.length ? '' : 'is-active'}">Chưa có GV thay</button>
            <button type="button" data-action="pick-replacement" data-teacher-id="${id}" class="is-pick">${replacements.length ? 'Đổi / thêm GV thay' : 'Chọn GV thay'}</button>
        </div>` : '';
    return `<article class="teacher-status-card status-${type.toLowerCase()}" data-main-card="${id}">
        <div class="teacher-status-card-head">
            <div><strong>${scheduleEscapeHTML(teacher.name)}</strong><span>GV chính</span></div>
            ${coverage}
        </div>
        <div class="teacher-status-segment" role="group" aria-label="Trạng thái của ${scheduleEscapeAttr(teacher.name)}">
            <button type="button" data-action="set-status" data-teacher-id="${id}" data-status="ACTIVE" class="${type === 'ACTIVE' ? 'is-active' : ''}">Đang dạy</button>
            <button type="button" data-action="set-status" data-teacher-id="${id}" data-status="VP" class="${type === 'VP' ? 'is-active' : ''}">Vắng có phép</button>
            <button type="button" data-action="set-status" data-teacher-id="${id}" data-status="VDX" class="${type === 'VDX' ? 'is-active' : ''}">Vắng đột xuất</button>
        </div>
        ${absence ? `<div class="teacher-absence-fields">
            <label><span>Thời điểm báo</span><input type="datetime-local" data-action="reported-at" data-teacher-id="${id}" value="${scheduleEscapeAttr(toLocalDateTimeInput(status.reportedAt))}"></label>
            <label class="reason-field"><span>Lý do / ghi chú điều phối</span><input type="text" maxlength="300" data-action="absence-reason" data-teacher-id="${id}" value="${scheduleEscapeAttr(status.reason || '')}" placeholder="Ví dụ: báo bệnh, việc gia đình..."></label>
        </div>${coverageActions}${substituteAbsentShortcut(teacher, replacements)}` : ''}
    </article>`;
}

// 07/10: chủ trung tâm muốn ghi "Thùy (GV dạy thay) vắng đột xuất" nhưng bấm nhầm nút trạng thái
// của GV chính (Phương) ngay phía trên — nút đó chỉ đổi loại vắng của GV chính. Đặt lối tắt ghi
// vắng cho chính GV thay ngay trong thẻ, ghi rõ tên từng người.
function substituteAbsentShortcut(teacher, replacements) {
    if (!replacements.length) return '';
    return `<div class="substitute-dropout-actions substitute-dropout-shortcut">
        <span>Các nút phía trên là trạng thái của <b>${scheduleEscapeHTML(teacher.name)}</b> (GV chính). Nếu GV dạy thay cũng vắng:</span>
        ${replacements.map(sub => `<span class="substitute-dropout-shortcut-row"><b>${scheduleEscapeHTML(sub.name)}</b>
            <button type="button" data-action="substitute-dropout" data-teacher-id="${scheduleEscapeAttr(sub.id)}" data-status="VP">${scheduleEscapeHTML(sub.name)} vắng có phép</button>
            <button type="button" data-action="substitute-dropout" data-teacher-id="${scheduleEscapeAttr(sub.id)}" data-status="VDX">${scheduleEscapeHTML(sub.name)} vắng đột xuất</button></span>`).join('')}
    </div>`;
}

function replacementTargetPickerMarkup() {
    const state = teacherShiftManagerState;
    const target = teacherManagerReplacementTarget();
    if (!state || !target) return '';
    const candidates = sortTeachersByGivenName(state.teachers
        .filter(teacher => teacher?.id && !state.mainIds.includes(String(teacher.id))));
    // Ô tìm gắn với đúng GV nghỉ đang chọn người thay; đổi sang GV khác thì bắt đầu lại từ ô trống.
    const query = state.search?.replacementFor === String(target.id) ? (state.search.replacement || '') : '';
    const busy = scheduleBusyTeachersDuring(state.dayData, state.originalRow, { section: state.caType, index: state.index });
    let visible = 0;
    const cards = candidates.map(teacher => {
        const substitute = state.substituteById.get(String(teacher.id));
        const alreadyAssigned = (substitute?.replacesTeacherIds || []).map(String).includes(String(target.id));
        const name = teacher.name || teacher.username || 'Chưa đặt tên';
        const searchable = normalizeTeacherRosterSearch(`${name} ${teacher.username || ''}`);
        const show = scheduleSearchMatches(searchable, query);
        if (show) visible += 1;
        const busyAt = busy.get(String(teacher.id));
        const detail = [getTeachingRoleLabel(teacher), busyAt ? `⚠ Trùng giờ: ${busyAt}` : ''].filter(Boolean).join(' · ');
        return `<button type="button" class="replacement-candidate${alreadyAssigned ? ' is-selected' : ''}" data-action="assign-replacement" data-substitute-id="${scheduleEscapeAttr(teacher.id)}" data-main-id="${scheduleEscapeAttr(target.id)}" data-search="${scheduleEscapeAttr(searchable)}" ${show ? '' : 'hidden'}>
            <span><strong>${scheduleEscapeHTML(name)}</strong><small${busyAt ? ' class="is-busy"' : ''}>${scheduleEscapeHTML(detail)}</small></span>
            <b>${alreadyAssigned ? 'Đã chọn' : 'Chọn'}</b>
        </button>`;
    }).join('');
    return `<section class="replacement-target-panel" aria-live="polite">
        <div class="replacement-target-head"><div><strong>Chọn GV thay cho ${scheduleEscapeHTML(target.name)}</strong><span>Người được chọn sẽ được gắn đúng ca nghỉ này.</span></div><button type="button" data-action="cancel-replacement-target">Hủy</button></div>
        ${candidates.length ? `<label class="teacher-search replacement-search"><span aria-hidden="true">⌕</span><input type="search" data-action="replacement-search" data-main-id="${scheduleEscapeAttr(target.id)}" value="${scheduleEscapeAttr(query)}" placeholder="Gõ tên GV thay để tìm nhanh…" autocomplete="off" spellcheck="false"></label>` : ''}
        <div class="replacement-candidate-list">${cards || '<div class="no-absence-hint">Không còn GV giảng dạy nào để chọn trong danh sách này. Hãy giữ trạng thái “Chưa có GV thay” và lưu ca.</div>'}${candidates.length ? `<div class="no-absence-hint" data-replacement-empty ${visible ? 'hidden' : ''}>Không tìm thấy GV khớp. Thử gõ ít chữ hơn.</div>` : ''}</div>
    </section>`;
}

function substituteCoverageCard(substitute) {
    const absent = teacherManagerAbsentMainEntries();
    const id = scheduleEscapeAttr(substitute.id);
    return `<article class="substitute-coverage-card">
        <div><strong>${scheduleEscapeHTML(substitute.name)}</strong><span>Chọn GV chính mà người này sẽ thay</span></div>
        <div class="replacement-map-options">
            ${absent.length ? absent.map(main => {
                const selected = (substitute.replacesTeacherIds || []).includes(main.id);
                return `<button type="button" data-action="toggle-map" data-substitute-id="${id}" data-main-id="${scheduleEscapeAttr(main.id)}" class="${selected ? 'is-active' : ''}">${selected ? '✓ ' : ''}${scheduleEscapeHTML(main.name)}</button>`;
            }).join('') : '<span class="no-absence-hint">Hãy chọn trạng thái nghỉ cho GV chính trước.</span>'}
        </div>
        <div class="substitute-dropout-actions" role="group" aria-label="${scheduleEscapeAttr(substitute.name)} báo bận">
            <span><b>${scheduleEscapeHTML(substitute.name)}</b> (GV dạy thay) vắng / báo bận, không dạy được:</span>
            <button type="button" data-action="substitute-dropout" data-teacher-id="${id}" data-status="VP">Vắng có phép</button>
            <button type="button" data-action="substitute-dropout" data-teacher-id="${id}" data-status="VDX">Vắng đột xuất</button>
        </div>
    </article>`;
}

function substituteDropoutCard(dropout) {
    const id = scheduleEscapeAttr(dropout.id);
    const state = teacherShiftManagerState;
    const covered = (dropout.replacesTeacherIds || [])
        .map(mainId => state.teacherById.get(mainId)?.name || '').filter(Boolean).join(', ');
    return `<article class="substitute-dropout-card">
        <div><strong>${scheduleEscapeHTML(dropout.name)}</strong><span>Đã nhận dạy thay${covered ? ` cho ${scheduleEscapeHTML(covered)}` : ''} rồi báo bận · Bảng Công ghi vắng ca này</span></div>
        <div class="teacher-status-segment" role="group" aria-label="Loại vắng của ${scheduleEscapeAttr(dropout.name)}">
            <button type="button" data-action="substitute-dropout-type" data-teacher-id="${id}" data-status="VP" class="${dropout.type === 'VP' ? 'is-active' : ''}">Vắng có phép</button>
            <button type="button" data-action="substitute-dropout-type" data-teacher-id="${id}" data-status="VDX" class="${dropout.type === 'VDX' ? 'is-active' : ''}">Vắng đột xuất</button>
            <button type="button" data-action="substitute-dropout-undo" data-teacher-id="${id}">Hoàn tác</button>
        </div>
    </article>`;
}

function attendanceAdminEntryList() {
    const state = teacherShiftManagerState;
    return Array.from(state?.attendance?.entries?.values?.() || []);
}

function selectedAttendanceAdminEntry() {
    const state = teacherShiftManagerState;
    if (!state?.attendance?.selectedId) return null;
    return state.attendance.entries.get(state.attendance.selectedId) || null;
}

function isAttendanceSaveInFlight(state = teacherShiftManagerState) {
    return !!state?.attendance?.savingId;
}

function attendanceEntryHasWorkedEvidence(entry) {
    if (!entry || entry.sourceWasAbsent) return false;
    return ['open', 'closed'].includes(String(entry.draft?.mode || ''));
}

function attendanceAbsenceConflict(state = teacherShiftManagerState, teacherId = '') {
    if (!state?.attendance?.entries) return null;
    const ids = teacherId ? [String(teacherId)] : (state.mainIds || []).map(String);
    for (const id of ids) {
        if ((state.statuses?.[id]?.type || 'ACTIVE') === 'ACTIVE') continue;
        const entry = state.attendance.entries.get(id);
        if (entry?.resolution?.status === 'ambiguous' || attendanceEntryHasWorkedEvidence(entry)) return entry;
    }
    return null;
}

function attendanceConcurrentSubjectSet(entry) {
    const state = teacherShiftManagerState;
    const early10 = window.Early10;
    if (!entry || !state?.dayData || !early10 || !window.TeacherShiftState) {
        return { ids: [], error: 'Chưa tải được đầy đủ các ca trùng giờ để kiểm tra +10 phút.' };
    }
    const staffId = String(entry.staffId || '');
    const cancelledShiftKeys = Array.isArray(entry.source?.cancelledShiftKeys)
        ? entry.source.cancelledShiftKeys
        : [];
    const rows = SECTIONS.flatMap(section => Array.isArray(state.dayData?.[section.key])
        ? state.dayData[section.key].map((row, rowIndex) => ({ row, rowIndex, section: section.key }))
        : []
    ).filter(candidate => {
        const { row, rowIndex, section } = candidate;
        if (!row || row.isClosed === true || String(row.start || '') !== String(state.originalRow.start || '') ||
            String(row.end || '') !== String(state.originalRow.end || '')) return false;
        const legacyCancelledKey = `${state.compositeKey}_${section}_${rowIndex}`;
        const persistedShiftId = String(row.shiftId || '').trim();
        if (cancelledShiftKeys.includes(legacyCancelledKey) ||
            (persistedShiftId && cancelledShiftKeys.includes(`shift:${persistedShiftId}`))) return false;
        const isActiveMain = TeacherShiftState.getMainTeachers(row)
            .some(item => String(item?.id || '') === staffId) &&
            !TeacherShiftState.isMainTeacherAbsent(row, staffId);
        const isSubstitute = TeacherShiftState.getSubstituteTeachers(row)
            .some(item => String(item?.id || '') === staffId);
        return isActiveMain || isSubstitute;
    }).map(candidate => candidate.row);
    const ids = new Set();
    const subjects = Array.isArray(state.attendanceContext?.subjects)
        ? state.attendanceContext.subjects
        : [];
    for (const row of rows) {
        const explicitIds = early10.splitSubjectIds(row.lopId)
            .map(value => String(value || '').trim())
            .filter(Boolean);
        if (explicitIds.length) {
            explicitIds.forEach(id => ids.add(id));
            continue;
        }
        const name = String(row.lop || '').trim();
        const matches = subjects.filter(subject => String(subject?.name || '').trim() === name);
        if (!name || matches.length !== 1 || !String(matches[0]?.id || '').trim()) {
            return {
                ids: [],
                error: matches.length > 1
                    ? `Môn/Lớp “${name || '?'}” trong ca ghép đang trùng tên dữ liệu.`
                    : `Môn/Lớp “${name || '?'}” trong ca ghép chưa có mã dữ liệu duy nhất.`
            };
        }
        ids.add(String(matches[0].id).trim());
    }
    if (!ids.size) early10.splitSubjectIds(state.subjectId).forEach(id => ids.add(id));
    return { ids: Array.from(ids).sort(), error: '' };
}

function attendancePenaltyTimestampLabel(value) {
    const date = value?.toDate?.() || (Number.isFinite(Number(value?.seconds))
        ? new Date(Number(value.seconds) * 1000)
        : (value ? new Date(value) : null));
    if (!(date instanceof Date) || Number.isNaN(date.getTime())) return '';
    return new Intl.DateTimeFormat('vi-VN', {
        day: '2-digit', month: '2-digit', year: 'numeric',
        hour: '2-digit', minute: '2-digit'
    }).format(date);
}

function attendancePenaltyMessage(entry) {
    const marker = entry?.bonus10PenaltyState;
    if (marker?.active === true) {
        const details = [
            marker.lastDateKey ? `ca ngày ${marker.lastDateKey}` : '',
            marker.updatedBy ? `người ghi ${marker.updatedBy}` : '',
            attendancePenaltyTimestampLabel(marker.updatedAt)
        ].filter(Boolean).join(' · ');
        return `Khóa +10p cả tháng do một yêu cầu bị từ chối${details ? ` (${details})` : ''}. Chỉ gỡ khóa có audit tại Bảng Công.`;
    }
    if (entry?.legacyRejectedBonusRequest) {
        return `Khóa +10p cả tháng theo yêu cầu cũ bị từ chối ngày ${entry.legacyRejectedBonusRequest.dateKey || 'không rõ'}. Gỡ khóa tại Bảng Công sẽ giữ nguyên dấu vết này.`;
    }
    return 'Phụ cấp +10 phút và lớp đông của tháng này đang bị khóa do trạng thái sĩ số/phụ cấp bị từ chối.';
}

function attendanceEarly10Verdict(entry) {
    const state = teacherShiftManagerState;
    if (state?.subjectResolutionError) {
        return { ok: false, message: state.subjectResolutionError };
    }
    if (!entry || !state?.attendanceContext || !window.Early10) {
        return { ok: false, message: 'Chưa tải được quy định +10 phút.' };
    }
    if (entry.penaltyActive) {
        return { ok: false, message: attendancePenaltyMessage(entry) };
    }
    const concurrentSubjects = attendanceConcurrentSubjectSet(entry);
    if (concurrentSubjects.error || !concurrentSubjects.ids.length) {
        return { ok: false, message: concurrentSubjects.error || 'Ca này chưa có mã Môn/Lớp hợp lệ.' };
    }
    return Early10.evaluateEarly10Request({
        sessionRole: concurrentSubjects.ids.join('+'),
        subjectIds: concurrentSubjects.ids,
        subjects: state.attendanceContext.subjects,
        user: entry.profile,
        checkIn: entry.draft.checkIn,
        classStart: state.originalRow.start
    });
}

function attendanceEntryBlockedReason(entry, validation, bonusVerdict) {
    const state = teacherShiftManagerState;
    if (!entry) return 'Chưa chọn nhân sự.';
    if (state.attendanceShiftClosed) return 'Ca/lớp đang tắt. Hãy mở lại ca trên lịch trước khi ghi công.';
    if (state.subjectResolutionError) return state.subjectResolutionError;
    if (entry.payrollLocked) return 'Phiếu lương giảng dạy tháng này đã phát hành/đã nhận nên đang khóa nguồn công.';
    if (entry.resolution.status === 'ambiguous') return entry.resolution.error || 'Có nhiều phiên công trùng ca; hãy xử lý trong Bảng Công.';
    if (entry.isMain && (entry.originalAbsent || (state.statuses[entry.staffId]?.type || 'ACTIVE') !== 'ACTIVE')) {
        return 'GV chính đang ở trạng thái nghỉ. Hãy khôi phục “Đang dạy”, lưu điều phối ca rồi mở lại popup trước khi ghi công.';
    }
    if ((entry.draft.mode || 'none') === 'none') return 'Hãy chọn “Đã vào ca” hoặc “Đủ vào/ra” trước khi lưu.';
    if (!validation?.ok) return validation?.error || validation?.errors?.[0] || 'Dữ liệu giờ công chưa hợp lệ.';
    if (entry.draft.bonus10 && !bonusVerdict?.ok && (entry.bonus10Dirty || entry.bonus10Status === 'approved')) {
        return bonusVerdict?.message || 'Chưa đủ điều kiện +10 phút.';
    }
    return '';
}

function attendanceAdminPanelMarkup() {
    const state = teacherShiftManagerState;
    if (!state?.canEditAttendance) {
        if (!state?.likelyPrimaryAdmin || !state.attendanceAuthorizationError) return '';
        const retrying = state.attendanceAuthorizationRetrying === true;
        const message = state.attendanceAuthorizationError?.message || 'Không thể xác minh quyền Admin trực tiếp từ Firebase.';
        return `<section class="attendance-admin-panel attendance-auth-warning" aria-live="polite">
            <div class="attendance-admin-head"><div><h4>3 · Công & chip nhân viên</h4><p>Chức năng nhạy cảm đang khóa an toàn vì chưa xác minh được quyền Admin từ máy chủ.</p></div><span class="section-count has-alert">ĐÃ KHÓA</span></div>
            <div class="attendance-admin-error">${scheduleEscapeHTML(message)}</div>
            <button type="button" class="btn-attendance-save" data-action="attendance-auth-retry" ${retrying ? 'disabled' : ''}>${retrying ? 'Đang xác minh lại…' : 'Xác minh lại quyền Admin'}</button>
        </section>`;
    }
    const attendance = state.attendance;
    if (attendance.loading) {
        return `<section class="attendance-admin-panel"><div class="attendance-admin-head"><div><h4>3 · Công & chip nhân viên</h4><p>Chỉ Admin · giờ, +10 phút và sĩ số dùng chung nguồn với Bảng Công/Bảng Lương.</p></div><span class="section-count">ADMIN</span></div><div class="attendance-admin-loading">Đang tải dữ liệu công mới nhất từ Firebase…</div></section>`;
    }
    if (attendance.error) {
        return `<section class="attendance-admin-panel"><div class="attendance-admin-head"><div><h4>3 · Công & chip nhân viên</h4><p>Không tạo dữ liệu thay thế khi đọc Firebase thất bại.</p></div><span class="section-count has-alert">ADMIN</span></div><div class="attendance-admin-error">${scheduleEscapeHTML(attendance.error)}</div><button type="button" class="btn-attendance-save" data-action="attendance-retry">Tải lại dữ liệu công</button></section>`;
    }

    const entries = attendanceAdminEntryList();
    if (!entries.length) {
        return `<section class="attendance-admin-panel"><div class="attendance-admin-head"><div><h4>3 · Công & chip nhân viên</h4><p>Chỉ chỉnh công cho nhân sự đã được lưu trong ca hiện tại.</p></div><span class="section-count">ADMIN</span></div><div class="teacher-empty-state compact">Hãy lưu GV chính/GV thay trước, sau đó mở lại popup để chỉnh công.</div></section>`;
    }
    const entry = selectedAttendanceAdminEntry() || entries[0];
    const shiftWindow = state.shiftWindow;
    const validation = ScheduleAttendanceAdmin.validateDraft(entry.draft, shiftWindow, { now: new Date() });
    const bonusVerdict = attendanceEarly10Verdict(entry);
    const blockedReason = attendanceEntryBlockedReason(entry, validation, bonusVerdict);
    const preview = ScheduleAttendanceAdmin.previewState(entry.draft, validation);
    const mode = entry.draft.mode || 'none';
    const hasSession = !!entry.sessionId;
    const savingLocked = isAttendanceSaveInFlight(state);
    const mainStatusBlocked = entry.isMain && (entry.originalAbsent || (state.statuses[entry.staffId]?.type || 'ACTIVE') !== 'ACTIVE');
    const editorLocked = savingLocked || state.attendanceShiftClosed || entry.payrollLocked ||
        entry.resolution.status === 'ambiguous' || mainStatusBlocked || !!state.subjectResolutionError;
    const fieldsDisabled = mode === 'none' || editorLocked;
    const bonusDisabled = fieldsDisabled || (!entry.draft.bonus10 && !bonusVerdict.ok);
    const tabs = entries.map(item => {
        const selected = item.staffId === entry.staffId;
        const tabToken = scheduleIdentityHash(item.staffId);
        const stateLabel = item.resolution.status === 'ambiguous'
            ? 'Cần xử lý'
            : (item.bonus10Status === 'pending' && !item.bonus10Dirty
                ? 'Chờ +10p'
                : (item.draft.mode === 'closed' ? 'Đủ vào/ra' : (item.draft.mode === 'open' ? 'Đã vào ca' : 'Chưa có công')));
        return `<button type="button" id="attendance-tab-${tabToken}" class="attendance-person-tab${selected ? ' is-active' : ''}" data-action="attendance-select" data-teacher-id="${scheduleEscapeAttr(item.staffId)}" role="tab" aria-selected="${selected}" aria-controls="attendance-editor-panel" tabindex="${selected ? '0' : '-1'}" ${savingLocked ? 'disabled' : ''}>${scheduleEscapeHTML(item.name)} · ${scheduleEscapeHTML(stateLabel)}</button>`;
    }).join('');
    const plannedCount = Number(state.originalRow.soHS);
    const policyClass = bonusVerdict.ok ? ' is-eligible' : '';
    const policyState = bonusVerdict.ok ? 'eligible' : 'blocked';
    const previewClass = preview?.className || (mode === 'none' ? 'is-warning' : '');
    const panelToken = scheduleIdentityHash(entry.staffId);
    const pendingBonus = entry.bonus10Status === 'pending' && !entry.bonus10Dirty;
    const bonusDecisionText = entry.bonus10Dirty
        ? (entry.draft.bonus10 ? 'Sẽ duyệt và áp dụng khi lưu.' : 'Sẽ hủy yêu cầu, không kích hoạt phạt tháng.')
        : (entry.bonus10Status === 'approved'
            ? 'Đã duyệt và đang áp dụng.'
            : (pendingBonus ? 'Yêu cầu đang chờ Admin quyết định; lưu giờ/sĩ số sẽ không tự hủy.' : 'Chưa áp dụng.'));
    const pendingApproveDisabled = fieldsDisabled || !bonusVerdict.ok;
    const pendingCancelDisabled = fieldsDisabled;
    const studentCountStatus = String(entry.draft.studentCountStatus || '').toLowerCase();
    const studentCountDecisionText = entry.studentCountDirty || entry.draft.studentCountDirty
        ? (entry.draft.studentCount == null
            ? 'Sẽ xóa sĩ số và trạng thái duyệt khi lưu.'
            : 'Sẽ lưu sĩ số ở trạng thái Đã duyệt khi lưu.')
        : (studentCountStatus
            ? `Chưa thay đổi; giữ nguyên trạng thái ${studentCountStatus === 'approved' ? 'Đã duyệt' : (studentCountStatus === 'pending' ? 'Chờ duyệt' : 'Đã từ chối')}.`
            : 'Chưa thay đổi sĩ số.');
    const bonusControl = pendingBonus || (entry.bonus10Status === 'pending' && entry.bonus10Dirty)
        ? `<div class="attendance-bonus-status is-pending" role="status">Yêu cầu +10p đang chờ duyệt</div>
            <div class="attendance-bonus-actions" role="group" aria-label="Quyết định yêu cầu cộng 10 phút">
                <button type="button" data-action="attendance-bonus-set" data-desired="true" class="${entry.bonus10Dirty && entry.draft.bonus10 ? 'is-active' : ''}" aria-pressed="${entry.bonus10Dirty && entry.draft.bonus10}" ${pendingApproveDisabled ? 'disabled' : ''}>Duyệt +10p</button>
                <button type="button" data-action="attendance-bonus-set" data-desired="false" class="${entry.bonus10Dirty && !entry.draft.bonus10 ? 'is-active is-negative' : ''}" aria-pressed="${entry.bonus10Dirty && !entry.draft.bonus10}" ${pendingCancelDisabled ? 'disabled' : ''}>Không áp dụng · không phạt tháng</button>
            </div>`
        : `<label class="attendance-bonus-toggle"><input type="checkbox" data-action="attendance-bonus10" ${entry.draft.bonus10 ? 'checked' : ''} ${bonusDisabled ? 'disabled' : ''}><span>${entry.draft.bonus10 ? 'Đang áp dụng' : 'Chưa áp dụng'}</span></label>`;

    return `<section class="attendance-admin-panel">
        <div class="attendance-admin-head">
            <div><h4>3 · Công & chip nhân viên</h4><p>Chỉ Admin · chỉnh đúng dữ liệu nguồn; chip sẽ tự đổi và Bảng Lương đọc lại cùng một phiên công.</p></div>
            <span class="section-count">ADMIN</span>
        </div>
        <div class="attendance-person-tabs" role="tablist" aria-label="Nhân sự trong ca">${tabs}</div>
        <article id="attendance-editor-panel" class="attendance-editor-card" data-attendance-editor="${scheduleEscapeAttr(entry.staffId)}" role="tabpanel" aria-labelledby="attendance-tab-${panelToken}" ${savingLocked ? 'aria-busy="true"' : ''}>
            <div class="attendance-chip-preview ${scheduleEscapeAttr(previewClass)}">${scheduleEscapeHTML(preview?.label || 'Chưa xác minh chấm công')}</div>
            <div class="attendance-state-segment" role="group" aria-label="Trạng thái công của ${scheduleEscapeAttr(entry.name)}">
                <button type="button" data-action="attendance-mode" data-state="none" class="${mode === 'none' ? 'is-active' : ''}" aria-pressed="${mode === 'none'}" ${hasSession || editorLocked ? 'disabled title="Không xóa phiên công từ popup lịch; dùng Bảng Công để xử lý có kiểm soát."' : ''}>Chưa có công</button>
                <button type="button" data-action="attendance-mode" data-state="open" class="${mode === 'open' ? 'is-active' : ''}" aria-pressed="${mode === 'open'}" ${editorLocked ? 'disabled' : ''}>Đã vào ca</button>
                <button type="button" data-action="attendance-mode" data-state="closed" class="${mode === 'closed' ? 'is-active' : ''}" aria-pressed="${mode === 'closed'}" ${editorLocked ? 'disabled' : ''}>Đủ vào / ra</button>
            </div>
            <div class="attendance-time-grid">
                <label><span>Giờ vào chính xác</span><input type="datetime-local" step="1" data-action="attendance-check-in" value="${scheduleEscapeAttr(entry.draft.checkIn || '')}" ${fieldsDisabled ? 'disabled' : ''}></label>
                <label><span>Giờ ra chính xác</span><input type="datetime-local" step="1" data-action="attendance-check-out" value="${scheduleEscapeAttr(entry.draft.checkOut || '')}" ${fieldsDisabled || mode !== 'closed' ? 'disabled' : ''}></label>
            </div>
            <div class="attendance-extra-grid">
                <div class="attendance-extra-card">
                    <strong>Điền nhanh theo lịch</strong><small>${scheduleEscapeHTML(`${state.originalRow.start || '--:--'}–${state.originalRow.end || '--:--'}`)}. Admin vẫn phải kiểm tra giờ thực tế trước khi lưu.</small>
                    <button type="button" data-action="attendance-use-schedule" ${editorLocked ? 'disabled' : ''}>Dùng giờ của ca</button>
                </div>
                <div class="attendance-extra-card">
                    <label><span>Sĩ số thực tế tính lương</span><input type="number" min="1" max="500" step="1" data-action="attendance-student-count" value="${scheduleEscapeAttr(entry.draft.studentCount ?? '')}" placeholder="Để trống nếu không áp dụng" ${fieldsDisabled ? 'disabled' : ''}></label>
                    <small>${scheduleEscapeHTML(studentCountDecisionText)} Không tự ghi đè cột Số HS kế hoạch.</small>
                    ${Number.isInteger(plannedCount) && plannedCount > 0 ? `<button type="button" data-action="attendance-use-planned-count" ${fieldsDisabled ? 'disabled' : ''}>Dùng số đang xếp: ${plannedCount}</button>` : ''}
                </div>
                <div class="attendance-extra-card">
                    <strong>Phụ cấp vào sớm +10p</strong>
                    ${bonusControl}
                    <small>${scheduleEscapeHTML(bonusDecisionText)} Chỉ duyệt khi đúng môn, đúng chế độ GV, vào sớm đủ 10 phút và tháng không bị khóa.</small>
                    ${entry.penaltyActive ? `<div class="attendance-admin-error" role="alert">${scheduleEscapeHTML(attendancePenaltyMessage(entry))}</div>` : ''}
                </div>
            </div>
            <div class="attendance-policy-note${policyClass}" data-state="${policyState}">${scheduleEscapeHTML(bonusVerdict.message || (bonusVerdict.ok ? 'Đủ điều kiện +10 phút.' : 'Chưa đủ điều kiện +10 phút.'))}</div>
            ${entry.linkNote ? `<div class="attendance-policy-note">${scheduleEscapeHTML(entry.linkNote)}</div>` : ''}
            ${blockedReason ? `<div class="attendance-admin-error">${scheduleEscapeHTML(blockedReason)}</div>` : ''}
            <button type="button" class="btn-attendance-save" data-action="attendance-save" ${blockedReason || attendance.savingId ? 'disabled' : ''}>${attendance.savingId === entry.staffId ? 'Đang lưu nguyên tử…' : '✓ Lưu công & cập nhật chip'}</button>
        </article>
    </section>`;
}

async function loadAdminAttendanceEditor(state = teacherShiftManagerState) {
    if (!state?.canEditAttendance || teacherShiftManagerState !== state) return;
    if (!state.attendance.teacherIds.length) {
        state.attendance.loading = false;
        state.attendance.error = '';
        state.attendance.entries = new Map();
        renderTeacherShiftManager();
        return;
    }
    state.attendance.loading = true;
    state.attendance.error = '';
    renderTeacherShiftManager();
    try {
        const context = await DBService.getAdminTeachingAttendanceEditorContext({
            staffIds: state.attendance.teacherIds,
            dateKey: state.dateKey
        });
        if (teacherShiftManagerState !== state) return;
        state.attendanceContext = context;
        const serverSubjects = Array.isArray(context.subjects) ? context.subjects : [];
        const rowSubjectId = String(state.originalRow.lopId || '').trim();
        const normalizedSubjectName = normalizedScheduleSubjectName(state.originalRow.lop);
        const subjectsByName = normalizedSubjectName
            ? serverSubjects.filter(subject => normalizedScheduleSubjectName(subject?.name) === normalizedSubjectName)
            : [];
        const serverSubjectIds = new Set(serverSubjects.map(subject => String(subject?.id || '').trim()).filter(Boolean));
        if (rowSubjectId) {
            const rowSubjectIds = Array.from(new Set(Early10.splitSubjectIds(rowSubjectId)));
            const missingSubjectIds = rowSubjectIds.filter(subjectId => !serverSubjectIds.has(subjectId));
            state.subjectId = rowSubjectIds.length && missingSubjectIds.length === 0
                ? rowSubjectIds.join('+')
                : '';
            state.subjectResolutionError = state.subjectId
                ? ''
                : `Mã Môn/Lớp trên dòng lịch không còn hợp lệ trên Firebase${missingSubjectIds.length ? `: ${missingSubjectIds.join(', ')}` : ''}. Đã khóa lưu công để tránh sai chip và đơn giá.`;
        } else {
            const resolvedSubject = subjectsByName.length === 1 ? subjectsByName[0] : null;
            state.subjectId = String(resolvedSubject?.id || '').trim();
            state.subjectResolutionError = state.subjectId
                ? ''
                : (subjectsByName.length > 1
                    ? 'Có nhiều Môn/Lớp trùng tên trên Firebase. Hãy gắn đúng mã Môn/Lớp vào dòng lịch trước khi ghi công.'
                    : 'Không xác minh được mã Môn/Lớp trên Firebase. Đã khóa lưu công để tránh chip “Role?” và sai đơn giá.');
        }
        const entries = new Map();
        state.attendance.teacherIds.forEach(staffId => {
            const teacher = state.teacherById.get(staffId) || { id: staffId, name: 'Nhân sự' };
            const source = context.entries.find(item => item.staffId === staffId) || {
                staffId, attendance: null, profile: teacher, monthlySettings: {}, monthlyBonusRequests: []
            };
            const hasCanonicalSessions = Array.isArray(source.attendance?.sessions) && source.attendance.sessions.length > 0;
            const sessions = hasCanonicalSessions
                ? source.attendance.sessions
                : (source.attendance?.checkIn ? [{
                    id: '',
                    checkIn: source.attendance.checkIn,
                    checkOut: source.attendance.checkOut || null,
                    start: source.attendance.checkIn
                }] : []);
            const resolution = ScheduleAttendanceAdmin.resolveSessionForShift(sessions, {
                dateKey: state.dateKey,
                start: state.originalRow.start,
                end: state.originalRow.end,
                shiftId: state.shiftId,
                subjectId: state.subjectId,
                compositeKey: state.compositeKey,
                section: state.caType
            }, state.shiftWindow);
            const session = resolution.status === 'matched' ? resolution.session : null;
            const draft = ScheduleAttendanceAdmin.createDraft(session, state.shiftWindow);
            // The schedule's VP/VĐX controls own absence state. This editor's
            // open/closed modes are explicit "worked" targets, so saving an
            // attendance session previously marked absent must clear that flag.
            if (session?.isAbsent) draft.isAbsent = false;
            const monthlyBonusRequests = Array.isArray(source.monthlyBonusRequests) ? source.monthlyBonusRequests : [];
            const matchingBonusRequests = session
                ? monthlyBonusRequests.filter(item => String(item.sessionId || '') === String(session.id || ''))
                : [];
            // Từ 16/10/2026 bỏ chế độ +10p: yêu cầu cũ của ngày này không còn hiệu lực,
            // không hiện "Đang áp dụng" và không chặn việc lưu giờ công.
            const early10DateActive = !window.Early10?.isEarly10ActiveOnDate || window.Early10.isEarly10ActiveOnDate(state.dateKey);
            const approvedBonus = early10DateActive ? (matchingBonusRequests.find(item => item.status === 'approved') || null) : null;
            const pendingBonus = early10DateActive ? (matchingBonusRequests.find(item => item.status === 'pending') || null) : null;
            const legacyRejectedBonusRequest = monthlyBonusRequests.find(item => item.status === 'rejected') || null;
            const bonus10PenaltyState = source.monthlySettings?.bonus10PenaltyState &&
                typeof source.monthlySettings.bonus10PenaltyState === 'object'
                ? source.monthlySettings.bonus10PenaltyState
                : null;
            if (approvedBonus) draft.bonus10 = true;
            const isMain = state.originalMainIds.includes(staffId);
            entries.set(staffId, {
                staffId,
                name: teacher.name || teacher.username || 'Nhân sự',
                profile: { ...teacher, ...(source.profile || {}) },
                source,
                resolution,
                draft,
                initialDraftFingerprint: teacherAttendanceDraftFingerprint(draft),
                sourceWasAbsent: !!session?.isAbsent,
                sessionId: session && hasCanonicalSessions ? String(session.id || '') : '',
                expectedFingerprint: session && hasCanonicalSessions ? ScheduleAttendanceAdmin.fingerprintSession(session) : '',
                bonus10Status: approvedBonus ? 'approved' : (pendingBonus ? 'pending' : 'none'),
                bonus10RequestId: approvedBonus?.id || pendingBonus?.id || '',
                bonus10Dirty: false,
                bonus10PenaltyState,
                legacyRejectedBonusRequest,
                studentCountDirty: false,
                isMain,
                originalAbsent: isMain && isRowMainTeacherAbsent(state.originalRow, staffId),
                payrollLocked: !!DBService.getPayslipDraftLockState(source.monthlySettings?.published || {}, 'gv').locked,
                penaltyActive: Early10.isMonthlyBonusPenaltyActive(
                    source.monthlySettings || {},
                    [
                        ...monthlyBonusRequests.map(request => ({ bonus10Status: request.status })),
                        ...sessions.map(candidate => ({ studentCountStatus: candidate?.studentCountStatus }))
                    ]
                ),
                linkNote: [
                    session?.isAbsent
                        ? 'Phiên nguồn đang được đánh dấu vắng; khi Admin lưu giờ vào/ra, hệ thống sẽ chuyển phiên này thành có mặt và ghi lịch sử.'
                        : '',
                    session && !hasCanonicalSessions
                        ? 'Đây là dữ liệu công đời cũ. Khi Admin lưu, hệ thống sẽ chuẩn hóa thành phiên có ID và ghi lịch sử; không tự đổi nếu bạn chưa bấm lưu.'
                        : (session?.linkedClassStart && session.linkedClassStart !== state.originalRow.start
                            ? `Phiên này đang gắn ca ${session.linkedClassStart}; popup giữ nguyên liên kết để không làm sai lịch sử lương.`
                            : (resolution.method === 'overlap' && session
                                ? 'Đã ghép theo khung giờ trùng duy nhất; liên kết lịch cũ (nếu có) sẽ được giữ nguyên.'
                                : ''))
                ].filter(Boolean).join(' ')
            });
        });
        state.attendance.entries = entries;
        if (!entries.has(state.attendance.selectedId)) state.attendance.selectedId = entries.keys().next().value || '';
        state.attendance.loading = false;
        state.attendance.error = '';
        renderTeacherShiftManager();
    } catch (error) {
        if (teacherShiftManagerState !== state) return;
        console.error('Không tải được dữ liệu công cho popup lịch:', error);
        state.attendance.loading = false;
        state.attendance.error = error?.message || 'Không tải được dữ liệu công mới nhất.';
        renderTeacherShiftManager();
    }
}

async function saveAdminAttendanceEntry() {
    const state = teacherShiftManagerState;
    const entry = selectedAttendanceAdminEntry();
    if (!state?.canEditAttendance || !entry || state.attendance.savingId) return;
    const validation = ScheduleAttendanceAdmin.validateDraft(entry.draft, state.shiftWindow, { now: new Date() });
    const blockedReason = attendanceEntryBlockedReason(entry, validation, attendanceEarly10Verdict(entry));
    if (blockedReason) {
        UIService.toast(blockedReason, 'error');
        return;
    }
    state.attendance.savingId = entry.staffId;
    renderTeacherShiftManager();
    try {
        const bonus10Mutation = {
            dirty: entry.bonus10Dirty === true,
            desired: entry.draft.bonus10 === true
        };
        const studentCountMutation = {
            dirty: entry.studentCountDirty === true || entry.draft.studentCountDirty === true,
            value: validation.studentCount
        };
        await DBService.saveAdminTeachingAttendanceCorrection({
            staffId: entry.staffId,
            staffName: entry.name,
            dateKey: state.dateKey,
            sessionId: entry.sessionId,
            expectedFingerprint: entry.expectedFingerprint,
            scheduledStart: state.originalRow.start,
            scheduledEnd: state.originalRow.end,
            subjectId: state.subjectId,
            subjectName: state.originalRow.lop,
            shiftId: state.shiftId,
            compositeKey: state.compositeKey,
            section: state.caType,
            scheduleIndex: state.index,
            expectedScheduleSignature: state.signature,
            expectedStaffingUpdatedAt: state.expectedStaffingUpdatedAt,
            bonus10Dirty: bonus10Mutation.dirty,
            studentCountDirty: studentCountMutation.dirty,
            scheduleIdentity: {
                compositeKey: state.compositeKey,
                section: state.caType,
                index: state.index,
                shiftId: state.shiftId,
                persistedShiftId: String(state.originalRow.shiftId || ''),
                isInherited: state.originalRow._isInheritedSchedule === true,
                sourceDocId: String(state.originalRow._inheritedFromScheduleDocId || ''),
                sourceIndex: Number.isInteger(state.originalRow._inheritedIndex)
                    ? state.originalRow._inheritedIndex
                    : state.index,
                signature: state.signature,
                expectedStaffingUpdatedAt: state.expectedStaffingUpdatedAt,
                staffId: entry.staffId,
                scheduledStart: state.originalRow.start,
                scheduledEnd: state.originalRow.end,
                subjectId: state.subjectId
            },
            bonus10Mutation,
            studentCountMutation,
            draft: {
                ...entry.draft,
                bonus10Dirty: bonus10Mutation.dirty,
                studentCountDirty: studentCountMutation.dirty
            }
        });
        UIService.toast(`Đã lưu công của ${entry.name}; chip và nguồn Bảng Lương đã đồng bộ.`, 'success');
        if (teacherShiftManagerState === state) {
            state.attendance.savingId = '';
            await loadAdminAttendanceEditor(state);
        }
        await renderTable();
    } catch (error) {
        console.error('Lỗi lưu công từ popup lịch:', error);
        UIService.toast(error?.message || 'Không thể lưu công.', 'error');
        if (teacherShiftManagerState === state) {
            state.attendance.savingId = '';
            renderTeacherShiftManager();
        }
    }
}

function teacherShiftManagerMarkup() {
    const state = teacherShiftManagerState;
    const mains = teacherManagerMainEntries();
    const substitutes = teacherManagerSubEntries();
    const absent = teacherManagerAbsentMainEntries();
    const dropouts = teacherManagerDropoutEntries(state);
    // Xếp theo tên (chữ cuối) cho dễ dò bằng mắt; ô tìm phía trên vẫn lọc như cũ.
    const rosterTeachers = sortTeachersByGivenName(state.teachers);
    const primaryRoster = rosterTeachers.map(teacher => teacherRosterItem(
        teacher,
        'main',
        state.mainIds.includes(teacher.id),
        state.isPast
    )).join('');
    const substituteRoster = rosterTeachers
        .filter(teacher => !state.mainIds.includes(teacher.id))
        .map(teacher => teacherRosterItem(teacher, 'substitute', state.substituteIds.includes(teacher.id), false))
        .join('');
    return `<div class="teacher-shift-workspace">
        <section class="teacher-command-column">
            <div class="teacher-command-section-head">
                <div><span class="step-number">1</span><h4>GV chính & trạng thái</h4></div>
                <span class="section-count">${mains.length} GV chính</span>
            </div>
            <div class="teacher-status-list">
                ${mains.length ? mains.map(teacherStatusCard).join('') : '<div class="teacher-empty-state">Chưa có GV chính. Chọn một người ở danh sách bên cạnh.</div>'}
            </div>
            <div class="teacher-command-section-head replacement-head">
                <div><span class="step-number">2</span><h4>Điều phối GV dạy thay</h4></div>
                <span class="section-count ${absent.length ? 'has-alert' : ''}">${absent.length ? `${absent.length} ca nghỉ` : 'Không có ca nghỉ'}</span>
            </div>
            <div class="substitute-coverage-list">
                ${substitutes.length ? substitutes.map(substituteCoverageCard).join('') : `<div class="teacher-empty-state compact">${absent.length ? 'Chưa chọn GV thay — ca sẽ được lưu ở trạng thái “Đang tìm GV thay”.' : 'Khi GV chính báo nghỉ, chọn người dạy thay ở danh sách bên cạnh.'}</div>`}
            </div>
            ${dropouts.length ? `<div class="substitute-dropout-list">
                <div class="substitute-dropout-head">GV dạy thay đã báo bận (${dropouts.length})</div>
                ${dropouts.map(substituteDropoutCard).join('')}
            </div>` : ''}
            ${attendanceAdminPanelMarkup()}
        </section>
        <aside class="teacher-roster-column">
            <div class="roster-tabs" role="tablist">
                <button type="button" role="tab" data-action="roster-tab" data-tab="main" class="${state.activeTab === 'main' ? 'is-active' : ''}">GV chính <span>${state.mainIds.length}</span></button>
                <button type="button" role="tab" data-action="roster-tab" data-tab="substitute" class="${state.activeTab === 'substitute' ? 'is-active' : ''}">GV hỗ trợ / dạy thay <span>${state.substituteIds.length}</span></button>
            </div>
            <div class="roster-directory-toolbar${state.directoryError ? ' has-error' : ''}" role="status">
                <span>${state.directoryRefreshing
                    ? 'Đang tải danh bạ mới nhất từ máy chủ…'
                    : (state.directoryError
                        ? `Đang giữ danh sách cũ · ${scheduleEscapeHTML(state.directoryError)}`
                        : `${Number(state.directorySourceCount || 0)} nhân sự giảng dạy · dữ liệu máy chủ`)}</span>
                <button type="button" data-action="refresh-roster" ${state.directoryRefreshing ? 'disabled' : ''}>${state.directoryRefreshing ? 'Đang tải…' : '<svg class="ui-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/></svg> Làm mới'}</button>
            </div>
            <div class="roster-pane ${state.activeTab === 'main' ? 'is-active' : ''}" data-roster-pane="main">
                <label class="teacher-search"><span aria-hidden="true">⌕</span><input type="search" data-action="roster-search" data-kind="main" value="${scheduleEscapeAttr(state.search.main)}" placeholder="Tìm GV chính..."></label>
                ${state.isPast
                    ? '<div class="roster-lock-note">Ca đã bắt đầu nên danh sách GV chính được khóa. Nếu cần bổ sung người thực tế đã hỗ trợ/dạy thay, chọn tab “GV hỗ trợ / dạy thay”, tích đúng người rồi bấm “Lưu điều phối ca”. Sau khi lưu, bước 3 sẽ hiện người đó để Admin nhập công.</div>'
                    : '<div class="roster-help-note">Đổi GV chính: tích người mới trước, sau đó bỏ người cũ. Hệ thống không cho lưu ca không có GV chính.</div>'}
                <div class="teacher-roster-list" data-roster-list="main">${primaryRoster}<div class="teacher-roster-empty" data-roster-empty="main" hidden>Không tìm thấy nhân sự giảng dạy phù hợp. Hãy bấm “Làm mới”; nếu vẫn không có, kiểm tra vai trò Giáo viên/Trợ giảng tại trang Nhân sự.</div></div>
            </div>
            <div class="roster-pane ${state.activeTab === 'substitute' ? 'is-active' : ''}" data-roster-pane="substitute">
                ${replacementTargetPickerMarkup()}
                <label class="teacher-search"><span aria-hidden="true">⌕</span><input type="search" data-action="roster-search" data-kind="substitute" value="${scheduleEscapeAttr(state.search.substitute)}" placeholder="Tìm GV hỗ trợ / dạy thay..."></label>
                <div class="teacher-roster-list" data-roster-list="substitute">${substituteRoster}<div class="teacher-roster-empty" data-roster-empty="substitute" hidden>Không tìm thấy nhân sự giảng dạy phù hợp. Hãy bấm “Làm mới”; nếu vẫn không có, kiểm tra vai trò Giáo viên/Trợ giảng tại trang Nhân sự.</div></div>
            </div>
        </aside>
    </div>`;
}

function applyTeacherRosterFilter(kind) {
    const state = teacherShiftManagerState;
    const query = normalizeTeacherRosterSearch(state?.search?.[kind] || '');
    const list = document.querySelector(`[data-roster-list="${kind}"]`);
    if (!list) return;
    let visibleCount = 0;
    list.querySelectorAll('.teacher-roster-item').forEach(item => {
        item.hidden = !!query && !String(item.dataset.search || '').includes(query);
        if (!item.hidden) visibleCount += 1;
    });
    const empty = list.querySelector(`[data-roster-empty="${kind}"]`);
    if (empty) empty.hidden = visibleCount > 0;
}

function applyReplacementCandidateFilter(input) {
    const panel = input?.closest?.('.replacement-target-panel');
    if (!panel) return;
    let visible = 0;
    let first = null;
    panel.querySelectorAll('.replacement-candidate').forEach(card => {
        card.hidden = !scheduleSearchMatches(card.dataset.search, input.value);
        card.classList.remove('kn-active');
        if (!card.hidden) { visible += 1; if (!first) first = card; }
    });
    const empty = panel.querySelector('[data-replacement-empty]');
    if (empty) empty.hidden = visible > 0;
    // Gõ tên → người đầu tiên sáng sẵn, Enter là chọn (giống các ô tìm khác trong app).
    if (first && String(input.value || '').trim()) first.classList.add('kn-active');
}

function handleReplacementSearchKeydown(event) {
    const input = event.target;
    if (input?.dataset?.action !== 'replacement-search') return false;
    if (event.isComposing || event.keyCode === 229) return true;
    if (event.key === 'Escape') {
        // Esc lần 1 xóa chữ đang gõ; ô đã trống thì Esc hoạt động như cũ (đóng popup).
        if (!input.value) return false;
        event.preventDefault();
        event.stopPropagation();
        input.value = '';
        input.dispatchEvent(new Event('input', { bubbles: true }));
        return true;
    }
    if (!['ArrowDown', 'ArrowUp', 'Enter'].includes(event.key)) return false;
    const panel = input.closest('.replacement-target-panel');
    const cards = Array.from(panel?.querySelectorAll('.replacement-candidate') || []).filter(card => !card.hidden);
    event.preventDefault();
    event.stopPropagation();
    if (!cards.length) return true;
    const current = cards.findIndex(card => card.classList.contains('kn-active'));
    if (event.key === 'Enter') {
        const target = current >= 0 ? cards[current] : (cards.length === 1 ? cards[0] : null);
        if (target) target.click();
        return true;
    }
    const step = event.key === 'ArrowDown' ? 1 : -1;
    const next = current === -1 ? (step > 0 ? 0 : cards.length - 1) : (current + step + cards.length) % cards.length;
    cards.forEach(card => card.classList.remove('kn-active'));
    cards[next].classList.add('kn-active');
    cards[next].scrollIntoView?.({ block: 'nearest' });
    return true;
}

function syncTeacherShiftManagerChrome() {
    const state = teacherShiftManagerState;
    const overlay = document.getElementById('gv-picker-overlay');
    if (!state || !overlay) return;
    const attendanceLocked = isAttendanceSaveInFlight(state);
    const interactionLocked = attendanceLocked || state.saving === true;
    const dialog = overlay.querySelector('.teacher-shift-dialog');
    if (dialog) {
        dialog.classList.toggle('is-saving-attendance', attendanceLocked);
        dialog.setAttribute('aria-busy', interactionLocked ? 'true' : 'false');
    }
    overlay.querySelectorAll('[data-action="close-manager"], [data-action="save-manager"]').forEach(control => {
        control.disabled = interactionLocked;
    });
    if (interactionLocked) {
        overlay.querySelectorAll('#teacher-shift-manager-body button, #teacher-shift-manager-body input, #teacher-shift-manager-body select, #teacher-shift-manager-body textarea')
            .forEach(control => { control.disabled = true; });
    }
}

function renderTeacherShiftManager() {
    const body = document.getElementById('teacher-shift-manager-body');
    if (!body || !teacherShiftManagerState) return;
    const commandColumn = body.querySelector('.teacher-command-column');
    const personTabs = body.querySelector('.attendance-person-tabs');
    const active = body.contains(document.activeElement) ? document.activeElement : null;
    const activeKey = active?.dataset?.action ? {
        action: active.dataset.action,
        teacherId: active.dataset.teacherId || '',
        kind: active.dataset.kind || '',
        state: active.dataset.state || '',
        desired: active.dataset.desired || ''
    } : null;
    const selectionStart = Number.isInteger(active?.selectionStart) ? active.selectionStart : null;
    const viewport = {
        bodyTop: body.scrollTop,
        commandTop: commandColumn?.scrollTop || 0,
        tabsLeft: personTabs?.scrollLeft || 0,
        roster: Array.from(body.querySelectorAll('[data-roster-list]')).map(list => ({
            kind: list.dataset.rosterList,
            top: list.scrollTop
        }))
    };
    body.innerHTML = teacherShiftManagerMarkup();
    applyTeacherRosterFilter('main');
    applyTeacherRosterFilter('substitute');
    const mains = teacherManagerMainEntries().length;
    const absent = teacherManagerAbsentMainEntries().length;
    const subs = teacherManagerSubEntries().length;
    const summary = document.getElementById('teacher-shift-manager-summary');
    const dropoutCount = teacherManagerDropoutEntries().length;
    if (summary) summary.textContent = `${mains} GV chính · ${absent ? `${absent} GV nghỉ` : 'đủ nhân sự'} · ${subs} GV thay${dropoutCount ? ` · ${dropoutCount} GV thay báo bận` : ''}`;
    body.scrollTop = viewport.bodyTop;
    const nextCommandColumn = body.querySelector('.teacher-command-column');
    if (nextCommandColumn) nextCommandColumn.scrollTop = viewport.commandTop;
    const nextPersonTabs = body.querySelector('.attendance-person-tabs');
    if (nextPersonTabs) nextPersonTabs.scrollLeft = viewport.tabsLeft;
    viewport.roster.forEach(saved => {
        const list = Array.from(body.querySelectorAll('[data-roster-list]'))
            .find(item => item.dataset.rosterList === saved.kind);
        if (list) list.scrollTop = saved.top;
    });
    if (activeKey) {
        const nextActive = Array.from(body.querySelectorAll('[data-action]')).find(element =>
            element.dataset.action === activeKey.action &&
            (element.dataset.teacherId || '') === activeKey.teacherId &&
            (element.dataset.kind || '') === activeKey.kind &&
            (element.dataset.state || '') === activeKey.state &&
            (element.dataset.desired || '') === activeKey.desired
        );
        if (nextActive && !nextActive.disabled) {
            try { nextActive.focus({ preventScroll: true }); } catch (_error) { nextActive.focus(); }
            if (selectionStart !== null && typeof nextActive.setSelectionRange === 'function') {
                try { nextActive.setSelectionRange(selectionStart, selectionStart); } catch (_error) {}
            }
            body.scrollTop = viewport.bodyTop;
            if (nextCommandColumn) nextCommandColumn.scrollTop = viewport.commandTop;
        }
    }
    syncTeacherShiftManagerChrome();
}

// ===== Ô chọn người có tìm kiếm (chị Diễm 15/12/2026: "cho chị nút tra… lướt tên loạn não") =====
// Gõ vài chữ (không dấu cũng được, thứ tự từ tùy ý: "giau", "ngoc giau", "dung39") là lọc ngay.
// Danh sách xếp theo TÊN (chữ cuối) như cách gọi ở trung tâm: Anh, Dũng, Giàu, Huy…
function scheduleSearchMatches(searchText, query) {
    const tokens = normalizeTeacherRosterSearch(query).split(/\s+/).filter(Boolean);
    const haystack = String(searchText || '');
    return tokens.every(token => haystack.includes(token));
}

function scheduleGivenNameKey(teacher) {
    const name = String(teacher?.name || teacher?.username || '').trim();
    const words = name.split(/\s+/);
    return normalizeTeacherRosterSearch(`${words[words.length - 1] || ''} ${name}`);
}

function sortTeachersByGivenName(list) {
    return (Array.isArray(list) ? list : []).slice().sort((a, b) =>
        scheduleGivenNameKey(a).localeCompare(scheduleGivenNameKey(b), 'vi'));
}

// GV đang có lịch ở một ca khác trùng giờ với ca đang xử lý → id → "E8 18:00–19:30".
// Chỉ để NHẮC khi chọn người (không chặn), vì có thể người đó cũng đang được chuyển đi.
function scheduleBusyTeachersDuring(dayData, sourceRow, skip = {}) {
    const busy = new Map();
    if (!dayData || !sourceRow || !window.TeacherShiftState) return busy;
    SECTIONS.forEach(section => {
        const rows = Array.isArray(dayData?.[section.key]) ? dayData[section.key] : [];
        rows.forEach((row, index) => {
            if (!row || (section.key === skip.section && index === skip.index)) return;
            if (row.isClosed === true) return;
            if (!_windowsOverlap(sourceRow.start, sourceRow.end, row.start, row.end)) return;
            const people = [
                ...window.TeacherShiftState.getMainTeachers(row),
                ...window.TeacherShiftState.getSubstituteTeachers(row)
            ];
            people.forEach(person => {
                const id = String(person?.id || '');
                if (id && !busy.has(id)) busy.set(id, `${row.lop || 'Lớp khác'} ${row.start || '--:--'}–${row.end || '--:--'}`);
            });
        });
    });
    return busy;
}

function transferPickerMarkup(key, { placeholder, items, selected = null, disabled = false, emptyText }) {
    const listId = `transfer-picker-list-${key}`;
    const options = items.map(item => `<button type="button" role="option" tabindex="-1" class="transfer-picker-item" data-action="transfer-picker-pick" data-picker="${key}" data-value="${scheduleEscapeAttr(item.value)}" data-label="${scheduleEscapeAttr(item.label)}" data-search="${scheduleEscapeAttr(normalizeTeacherRosterSearch(item.search || item.label))}">
            <strong>${scheduleEscapeHTML(item.label)}</strong>${item.detail ? `<small>${scheduleEscapeHTML(item.detail)}</small>` : ''}${item.warn ? `<em>${scheduleEscapeHTML(item.warn)}</em>` : ''}
        </button>`).join('');
    return `<div class="transfer-picker${selected ? ' is-picked' : ''}${disabled ? ' is-disabled' : ''}" data-transfer-picker="${key}">
        <input type="hidden" data-action="transfer-${key}" value="${scheduleEscapeAttr(selected?.value || '')}">
        <div class="transfer-picker-box">
            <span class="transfer-picker-icon" aria-hidden="true">⌕</span>
            <input type="search" data-action="transfer-picker-search" data-picker="${key}" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="${listId}" autocomplete="off" spellcheck="false" enterkeyhint="search" placeholder="${scheduleEscapeAttr(placeholder)}" data-placeholder="${scheduleEscapeAttr(placeholder)}" value="${scheduleEscapeAttr(selected?.label || '')}" data-picked-label="${scheduleEscapeAttr(selected?.label || '')}" ${disabled ? 'disabled' : ''}>
            <button type="button" class="transfer-picker-clear" data-action="transfer-picker-clear" data-picker="${key}" aria-label="Bỏ chọn" ${selected && !disabled ? '' : 'hidden'}>×</button>
        </div>
        <div class="transfer-picker-status" data-picker-status aria-live="polite"></div>
        <div class="transfer-picker-list" id="${listId}" role="listbox" data-picker-list hidden>${options}<div class="transfer-picker-empty" data-picker-empty hidden>${scheduleEscapeHTML(emptyText || 'Không tìm thấy. Thử gõ ít chữ hơn.')}</div></div>
    </div>`;
}

function transferPickerParts(scope, key) {
    const root = scope?.querySelector?.(`[data-transfer-picker="${key}"]`);
    if (!root) return null;
    return {
        root,
        key,
        hidden: root.querySelector(`[data-action="transfer-${key}"]`),
        search: root.querySelector('[data-action="transfer-picker-search"]'),
        clear: root.querySelector('[data-action="transfer-picker-clear"]'),
        list: root.querySelector('[data-picker-list]'),
        empty: root.querySelector('[data-picker-empty]'),
        status: root.querySelector('[data-picker-status]'),
        items: Array.from(root.querySelectorAll('.transfer-picker-item'))
    };
}

function transferPickerVisibleItems(parts) {
    return parts.items.filter(item => !item.hidden);
}

function setTransferPickerActive(parts, item, scroll = true) {
    parts.items.forEach(other => {
        const active = other === item;
        other.classList.toggle('is-active', active);
        other.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    if (item) {
        if (!item.id) item.id = `transfer-pick-${parts.key}-${parts.items.indexOf(item)}`;
        parts.search.setAttribute('aria-activedescendant', item.id);
        if (scroll && typeof item.scrollIntoView === 'function') item.scrollIntoView({ block: 'nearest' });
    } else {
        parts.search.removeAttribute('aria-activedescendant');
    }
}

function filterTransferPicker(parts) {
    const typed = parts.search.value;
    // Vừa chọn xong (ô đang hiện đúng tên đã chọn) thì mở lại là thấy cả danh sách, không chỉ 1 người.
    const query = parts.hidden.value && typed === parts.search.dataset.pickedLabel ? '' : typed;
    let visible = 0;
    parts.items.forEach(item => {
        const show = scheduleSearchMatches(item.dataset.search, query);
        item.hidden = !show;
        item.classList.toggle('is-selected', !!parts.hidden.value && item.dataset.value === parts.hidden.value);
        if (show) visible += 1;
    });
    if (parts.empty) parts.empty.hidden = visible > 0;
    const visibleItems = transferPickerVisibleItems(parts);
    const selectedItem = visibleItems.find(item => item.dataset.value === parts.hidden.value);
    setTransferPickerActive(parts, query.trim() ? visibleItems[0] || null : selectedItem || null);
    if (parts.status) {
        parts.status.textContent = query.trim()
            ? (visible ? `${visible} kết quả · ↑ ↓ để chọn, Enter để lấy` : '')
            : `${parts.items.length} lựa chọn · gõ vài chữ để lọc nhanh`;
    }
}

function openTransferPicker(parts) {
    if (!parts || parts.search.disabled) return;
    parts.list.hidden = false;
    parts.search.setAttribute('aria-expanded', 'true');
    parts.root.classList.add('is-open');
    filterTransferPicker(parts);
}

function closeTransferPicker(parts) {
    if (!parts) return;
    parts.list.hidden = true;
    parts.search.setAttribute('aria-expanded', 'false');
    parts.root.classList.remove('is-open');
    if (parts.status) parts.status.textContent = '';
    setTransferPickerActive(parts, null, false);
    // Đã chọn người mà gõ dở rồi bỏ đi → trả lại đúng tên đã chọn, không để ô hiện chữ lạ.
    if (parts.hidden.value) parts.search.value = parts.search.dataset.pickedLabel || '';
}

function pickTransferPickerItem(parts, item) {
    if (!parts || !item || parts.search.disabled) return;
    parts.hidden.value = item.dataset.value || '';
    parts.search.value = item.dataset.label || '';
    parts.search.dataset.pickedLabel = item.dataset.label || '';
    parts.root.classList.add('is-picked');
    if (parts.clear) parts.clear.hidden = false;
    closeTransferPicker(parts);
    const warn = item.querySelector('em')?.textContent || '';
    if (parts.status) parts.status.textContent = warn ? `Lưu ý: ${warn}` : '';
    parts.root.classList.toggle('has-warning', !!warn);
    // Điện thoại: chọn xong thì cất bàn phím để thấy phần còn lại của form.
    if (window.matchMedia?.('(pointer: coarse)')?.matches) parts.search.blur();
    parts.hidden.dispatchEvent(new Event('change', { bubbles: true }));
}

function clearTransferPicker(parts) {
    if (!parts) return;
    const had = !!parts.hidden.value;
    parts.hidden.value = '';
    parts.search.value = '';
    parts.search.dataset.pickedLabel = '';
    parts.root.classList.remove('is-picked', 'has-warning');
    if (parts.clear) parts.clear.hidden = true;
    if (parts.status) parts.status.textContent = '';
    if (had) parts.hidden.dispatchEvent(new Event('change', { bubbles: true }));
}

function setTransferPickerDisabled(parts, disabled, disabledPlaceholder) {
    if (!parts) return;
    if (disabled) {
        closeTransferPicker(parts);
        clearTransferPicker(parts);
    }
    parts.search.disabled = disabled;
    parts.root.classList.toggle('is-disabled', disabled);
    parts.search.placeholder = disabled && disabledPlaceholder ? disabledPlaceholder : (parts.search.dataset.placeholder || '');
}

function handleTransferPickerKeydown(event, parts) {
    if (event.isComposing || event.keyCode === 229) return; // bộ gõ Telex/VNI đang ghép chữ
    const key = event.key;
    if (key === 'Escape') {
        if (!parts.list.hidden) {
            event.preventDefault();
            event.stopPropagation();
            closeTransferPicker(parts);
        }
        return;
    }
    if (key === 'Tab') { closeTransferPicker(parts); return; }
    if (key !== 'ArrowDown' && key !== 'ArrowUp' && key !== 'Enter') return;
    event.preventDefault();
    event.stopPropagation();
    if (parts.list.hidden) {
        if (key !== 'Enter') openTransferPicker(parts);
        return;
    }
    const items = transferPickerVisibleItems(parts);
    const current = items.findIndex(item => item.classList.contains('is-active'));
    if (key === 'Enter') {
        const target = current >= 0 ? items[current] : (items.length === 1 ? items[0] : null);
        if (target) pickTransferPickerItem(parts, target);
        return;
    }
    if (!items.length) return;
    const step = key === 'ArrowDown' ? 1 : -1;
    const next = current === -1 ? (step > 0 ? 0 : items.length - 1) : (current + step + items.length) % items.length;
    setTransferPickerActive(parts, items[next]);
}

function bindTransferPickers(overlay) {
    const partsFor = element => {
        const key = element?.closest?.('[data-transfer-picker]')?.dataset?.transferPicker;
        return key ? transferPickerParts(overlay, key) : null;
    };
    // Bấm vào danh sách không làm ô tìm kiếm mất focus (để danh sách không tự đóng giữa chừng).
    overlay.addEventListener('mousedown', event => {
        if (event.target.closest?.('[data-picker-list]')) event.preventDefault();
    });
    overlay.addEventListener('click', event => {
        const pick = event.target.closest?.('[data-action="transfer-picker-pick"]');
        if (pick) { pickTransferPickerItem(partsFor(pick), pick); return; }
        const clear = event.target.closest?.('[data-action="transfer-picker-clear"]');
        if (clear) {
            const parts = partsFor(clear);
            clearTransferPicker(parts);
            parts?.search.focus();
            openTransferPicker(parts);
            return;
        }
        const search = event.target.closest?.('[data-action="transfer-picker-search"]');
        if (search) openTransferPicker(partsFor(search));
    });
    overlay.addEventListener('focusin', event => {
        if (event.target?.dataset?.action !== 'transfer-picker-search') return;
        const parts = partsFor(event.target);
        openTransferPicker(parts);
        if (parts?.hidden.value) { try { event.target.select(); } catch (_error) {} }
    });
    overlay.addEventListener('focusout', event => {
        const parts = partsFor(event.target);
        if (!parts) return;
        setTimeout(() => {
            if (!parts.root.isConnected || parts.root.contains(document.activeElement)) return;
            closeTransferPicker(parts);
        }, 120);
    });
    overlay.addEventListener('input', event => {
        if (event.target?.dataset?.action !== 'transfer-picker-search') return;
        const parts = partsFor(event.target);
        if (!parts) return;
        // Gõ chữ khác tên đã chọn = đang tìm người khác → bỏ lựa chọn cũ, tránh lưu nhầm người.
        if (parts.hidden.value && parts.search.value !== parts.search.dataset.pickedLabel) {
            parts.hidden.value = '';
            parts.search.dataset.pickedLabel = '';
            parts.root.classList.remove('is-picked', 'has-warning');
            if (parts.clear) parts.clear.hidden = true;
            parts.hidden.dispatchEvent(new Event('change', { bubbles: true }));
        }
        openTransferPicker(parts);
    });
    overlay.addEventListener('keydown', event => {
        if (event.target?.dataset?.action !== 'transfer-picker-search') return;
        const parts = partsFor(event.target);
        if (parts) handleTransferPickerKeydown(event, parts);
    });
}

let teacherTransferModalState = null;

function getScheduleDateKeysInclusive(fromKey, toKey) {
    const fromParts = String(fromKey || '').split('-').map(Number);
    const toParts = String(toKey || '').split('-').map(Number);
    if (fromParts.length !== 3 || toParts.length !== 3 || fromParts.some(Number.isNaN) || toParts.some(Number.isNaN)) return [];
    const from = new Date(fromParts[0], fromParts[1] - 1, fromParts[2]);
    const to = new Date(toParts[0], toParts[1] - 1, toParts[2]);
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || to < from) return [];
    const result = [];
    for (let cursor = new Date(from); cursor <= to; cursor.setDate(cursor.getDate() + 1)) {
        result.push(getLocalDateKey(cursor));
        if (result.length > 31) return [];
    }
    return result;
}

function getTransferTargetOptions(state) {
    const options = [];
    SECTIONS.forEach(section => {
        const rows = Array.isArray(state?.dayData?.[section.key]) ? state.dayData[section.key] : [];
        rows.forEach((row, index) => {
            if (section.key === state.caType && index === state.index) return;
            const teachers = window.TeacherShiftState
                ? window.TeacherShiftState.getMainTeachers(row).map(item => item.name).filter(Boolean).join(', ')
                : String(row.gv || '');
            options.push({
                value: `${section.key}::${index}`,
                section: section.key,
                index,
                row,
                label: `${section.label} · ${row.start || '--:--'}–${row.end || '--:--'} · ${row.lop || 'Chưa chọn lớp'}${row.phong ? ` · P.${row.phong}` : ''}${teachers ? ` · GV: ${teachers}` : ''}`
            });
        });
    });
    return options;
}

function closeTeacherTransferModal() {
    document.getElementById('teacher-transfer-overlay')?.remove();
    teacherTransferModalState = null;
}

function updateTeacherTransferModeHint() {
    const modal = document.getElementById('teacher-transfer-overlay');
    if (!modal) return;
    const mode = modal.querySelector('[data-action="transfer-mode"]')?.value || 'temporary';
    const sourceAction = modal.querySelector('[data-action="transfer-source-action"]')?.value || '';
    const toLabel = modal.querySelector('[data-transfer-scope-label-text]');
    const hint = modal.querySelector('[data-transfer-mode-hint]');
    const replacementTitle = modal.querySelector('[data-transfer-replacement-title]');
    const replacementPicker = transferPickerParts(modal, 'replacement');
    if (toLabel) toLabel.textContent = mode === 'permanent'
        ? 'Ngày cuối cập nhật các lịch đang có (bản ghi không hết hạn)'
        : 'Ngày kết thúc tạm thời';
    if (replacementPicker) {
        const isHandoff = sourceAction === 'handoff';
        setTransferPickerDisabled(replacementPicker, !isHandoff, sourceAction
            ? 'Không cần khi ghi Vắng'
            : 'Chọn “Bàn giao cho GV tiếp quản” trước');
    }
    if (replacementTitle) replacementTitle.textContent = sourceAction === 'handoff'
        ? 'GV tiếp quản lớp nguồn '
        : 'GV tiếp quản lớp nguồn (không dùng khi ghi Vắng) ';
    const periodHint = mode === 'permanent'
        ? '“Chuyển hẳn” không tạo ngày kết thúc. Ngày cuối ở trên chỉ giới hạn các lịch đã tồn tại được cập nhật trong lượt này để tránh tự ý sửa hàng loạt.'
        : 'Các ngày trong khoảng này sẽ được cập nhật cùng một giao dịch.';
    const sourceHint = sourceAction === 'handoff'
        ? 'Bàn giao: GV chuyển sẽ rời lớp nguồn và trở thành GV chính ở lớp đích. Nếu lớp nguồn chỉ có một GV chính, bắt buộc chọn người tiếp quản.'
        : sourceAction === 'absence-vp'
            ? 'Vắng có phép: GV chuyển vẫn được giữ ở lớp nguồn nhưng được ghi Vắng có phép/chờ GV thay; đồng thời trở thành GV chính ở lớp đích.'
            : sourceAction === 'absence-vdx'
                ? 'Vắng đột xuất: GV chuyển vẫn được giữ ở lớp nguồn nhưng được ghi Vắng đột xuất/chờ GV thay; đồng thời trở thành GV chính ở lớp đích.'
                : 'Hãy chọn cách xử lý lớp nguồn. Nếu GV đang là hỗ trợ ở lớp đích, hệ thống sẽ chuyển người đó thành GV chính sau khi lưu.';
    if (hint) hint.textContent = `${sourceHint} ${periodHint}`;
}

function handleTeacherTransferModalChange(event) {
    if (['transfer-mode', 'transfer-source-action', 'transfer-teacher'].includes(event.target?.dataset?.action)) {
        updateTeacherTransferModeHint();
    }
    // Vừa chọn "Bàn giao" → đưa con trỏ sang ô GV tiếp quản để gõ tên luôn (máy tính; điện thoại
    // không tự bật bàn phím).
    if (event.target?.dataset?.action === 'transfer-source-action' && event.target.value === 'handoff' &&
        !window.matchMedia?.('(pointer: coarse)')?.matches) {
        const modal = document.getElementById('teacher-transfer-overlay');
        const parts = transferPickerParts(modal, 'replacement');
        if (parts && !parts.hidden.value) parts.search.focus();
    }
}

function openTeacherTransferModal(state) {
    if (!state?.canTransfer || state.isPast) return;
    const existing = document.getElementById('teacher-transfer-overlay');
    if (existing) existing.remove();
    const targets = getTransferTargetOptions(state);
    if (!targets.length) {
        UIService.toast('Ngày đang xem chưa có lớp đích để điều chuyển.', 'warning');
        return;
    }
    const mains = (state.mainIds || []).map(id => ({
        id,
        name: state.teacherById.get(id)?.name || id
    }));
    if (!mains.length) {
        UIService.toast('Ca nguồn chưa có GV chính để điều chuyển.', 'warning');
        return;
    }
    teacherTransferModalState = { state, targets };
    const targetItems = targets.map(item => {
        const row = item.row || {};
        const teachers = window.TeacherShiftState
            ? window.TeacherShiftState.getMainTeachers(row).map(person => person.name).filter(Boolean).join(', ')
            : String(row.gv || '');
        const sectionLabel = SECTIONS.find(section => section.key === item.section)?.label || '';
        return {
            value: item.value,
            label: `${row.lop || 'Chưa chọn lớp'} · ${row.start || '--:--'}–${row.end || '--:--'}`,
            detail: [sectionLabel, row.phong ? `P.${row.phong}` : '', teachers ? `GV: ${teachers}` : 'Chưa có GV'].filter(Boolean).join(' · '),
            search: `${item.label} ${row.lop || ''} ${row.phong || ''} ${teachers}`
        };
    });
    // Chỉ có một lớp đích thì chọn sẵn; nhiều lớp thì bắt buộc tự chọn để không chuyển nhầm lớp đầu danh sách.
    const preselectedTarget = targetItems.length === 1 ? targetItems[0] : null;
    const busyDuringSource = scheduleBusyTeachersDuring(state.dayData, state.originalRow, { section: state.caType, index: state.index });
    const replacementItems = sortTeachersByGivenName(state.teachers
        .filter(item => !state.mainIds.includes(item.id) && !state.substituteIds.includes(item.id)))
        .map(item => {
            const username = String(item.username || '').trim();
            const busy = busyDuringSource.get(String(item.id));
            return {
                value: item.id,
                label: item.name || item.username || item.id,
                detail: [getTeachingRoleLabel(item), username ? `@${username}` : ''].filter(Boolean).join(' · '),
                warn: busy ? `Đang có lịch trùng giờ: ${busy}` : '',
                search: `${item.name || ''} ${username}`
            };
        });
    const todayKey = getLocalDateKey(new Date());
    const defaultFrom = state.dateKey >= todayKey ? state.dateKey : todayKey;
    const defaultTo = defaultFrom;
    const overlay = document.createElement('div');
    overlay.id = 'teacher-transfer-overlay';
    overlay.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,.62);z-index:10020;display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box;';
    overlay.innerHTML = `<div role="dialog" aria-modal="true" aria-labelledby="teacher-transfer-title" style="background:#fff;border-radius:18px;max-width:640px;width:100%;max-height:92vh;overflow:auto;box-shadow:0 24px 80px rgba(15,23,42,.3);padding:22px;box-sizing:border-box;">
        <div style="display:flex;justify-content:space-between;gap:12px;align-items:flex-start;margin-bottom:8px;">
            <div><div style="font-size:.72rem;text-transform:uppercase;letter-spacing:.08em;color:#059669;font-weight:800;">Điều chuyển có kiểm soát</div><h3 id="teacher-transfer-title" style="margin:4px 0;font-size:1.2rem;color:#0f172a;">Đổi lớp / Chuyển giáo viên</h3><p style="margin:0;color:#64748b;font-size:.84rem;">Nguồn: ${scheduleEscapeHTML(state.originalRow.lop || 'Ca dạy')} · ${scheduleEscapeHTML(state.dateKey)} · ${scheduleEscapeHTML(`${state.originalRow.start || '--:--'}–${state.originalRow.end || '--:--'}`)}</p></div>
            <button type="button" data-action="close-transfer" aria-label="Đóng" style="border:0;background:#F1F5F9;border-radius:10px;width:34px;height:34px;font-size:1.2rem;cursor:pointer;">×</button>
        </div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px;margin-top:16px;">
            <label style="font-size:.78rem;color:#334155;font-weight:700;">GV chuyển
                <select data-action="transfer-teacher" style="display:block;width:100%;margin-top:5px;height:40px;border:1px solid #CBD5E1;border-radius:9px;padding:0 8px;background:#fff;">${mains.map(item => `<option value="${scheduleEscapeAttr(item.id)}">${scheduleEscapeHTML(item.name)}</option>`).join('')}</select>
            </label>
            <div style="font-size:.78rem;color:#334155;font-weight:700;">Lớp đích <span style="color:#DC2626;">*</span>
                ${transferPickerMarkup('target', {
                    placeholder: 'Gõ tên lớp, giờ, phòng hoặc GV…',
                    items: targetItems,
                    selected: preselectedTarget,
                    emptyText: 'Không có lớp nào khớp. Thử gõ tên lớp (vd: E8) hoặc giờ (vd: 18:00).'
                })}
            </div>
        </div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px;margin-top:12px;">
            <label style="font-size:.78rem;color:#334155;font-weight:700;">Xử lý lớp nguồn <span style="color:#DC2626;">*</span>
                <select data-action="transfer-source-action" style="display:block;width:100%;margin-top:5px;height:40px;border:1px solid #CBD5E1;border-radius:9px;padding:0 8px;background:#fff;"><option value="">— Chọn cách xử lý —</option><option value="handoff">Bàn giao cho GV tiếp quản</option><option value="absence-vp">Giữ lịch nguồn · Vắng có phép</option><option value="absence-vdx">Giữ lịch nguồn · Vắng đột xuất</option></select>
            </label>
            <div style="font-size:.78rem;color:#334155;font-weight:700;"><span data-transfer-replacement-title>GV tiếp quản lớp nguồn</span>
                ${transferPickerMarkup('replacement', {
                    placeholder: 'Gõ tên GV để tìm (vd: giau, ngan)…',
                    items: replacementItems,
                    disabled: true,
                    emptyText: 'Không tìm thấy GV này. Thử gõ ít chữ hơn hoặc bấm “Làm mới” danh bạ ở popup lịch.'
                })}
            </div>
        </div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px;margin-top:12px;">
            <label style="font-size:.78rem;color:#334155;font-weight:700;">Loại điều chuyển
                <select data-action="transfer-mode" style="display:block;width:100%;margin-top:5px;height:40px;border:1px solid #CBD5E1;border-radius:9px;padding:0 8px;background:#fff;"><option value="temporary">Tạm thời</option><option value="permanent">Chuyển hẳn</option></select>
            </label>
            <label style="font-size:.78rem;color:#334155;font-weight:700;">Ngày bắt đầu hiệu lực
                <input data-action="transfer-from" type="date" value="${scheduleEscapeAttr(defaultFrom)}" min="${scheduleEscapeAttr(todayKey)}" style="display:block;width:100%;margin-top:5px;height:40px;border:1px solid #CBD5E1;border-radius:9px;padding:0 8px;box-sizing:border-box;">
            </label>
        </div>
        <label style="display:block;margin-top:12px;font-size:.78rem;color:#334155;font-weight:700;" data-transfer-scope-label><span data-transfer-scope-label-text>Ngày cuối cập nhật các lịch đang có</span>
            <input data-action="transfer-scope-to" type="date" value="${scheduleEscapeAttr(defaultTo)}" min="${scheduleEscapeAttr(defaultFrom)}" style="display:block;width:100%;margin-top:5px;height:40px;border:1px solid #CBD5E1;border-radius:9px;padding:0 8px;box-sizing:border-box;">
        </label>
        <div data-transfer-mode-hint style="margin-top:10px;background:#F0FDF4;border:1px solid #BBF7D0;border-radius:10px;padding:10px;color:#166534;font-size:.78rem;line-height:1.45;"></div>
        <label style="display:block;margin-top:12px;font-size:.78rem;color:#334155;font-weight:700;">Lý do bắt buộc
            <textarea data-action="transfer-reason" rows="3" maxlength="300" placeholder="Ví dụ: GV chuyển sang lớp khác trong tuần 1–7/9 theo phân công..." style="display:block;width:100%;margin-top:5px;border:1px solid #CBD5E1;border-radius:9px;padding:9px;box-sizing:border-box;resize:vertical;"></textarea>
        </label>
        <div data-transfer-preview style="margin-top:12px;color:#64748b;font-size:.78rem;">Hệ thống sẽ kiểm tra từng ngày và chỉ lưu khi tất cả ca nguồn/đích còn đúng.</div>
        <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:18px;">
            <button type="button" data-action="close-transfer" style="border:1px solid #CBD5E1;background:#fff;color:#334155;border-radius:9px;padding:10px 14px;cursor:pointer;">Hủy</button>
            <button type="button" data-action="submit-transfer" style="border:0;background:#059669;color:#fff;border-radius:9px;padding:10px 16px;font-weight:800;cursor:pointer;">Kiểm tra & lưu điều chuyển</button>
        </div>
    </div>`;
    overlay.addEventListener('click', event => {
        if (event.target === overlay || event.target.closest('[data-action="close-transfer"]')) closeTeacherTransferModal();
        if (event.target.closest('[data-action="submit-transfer"]')) submitTeacherTransferModal();
    });
    overlay.addEventListener('change', handleTeacherTransferModalChange);
    bindTransferPickers(overlay);
    document.body.appendChild(overlay);
    updateTeacherTransferModeHint();
}

function findTransferRowIndex(dayData, endpoint) {
    const rows = Array.isArray(dayData?.[endpoint.section]) ? dayData[endpoint.section] : [];
    const locator = endpoint.locator || {};
    const signatureOf = row => scheduleRowSignature(row);
    if (locator.shiftId) {
        const byId = rows.findIndex(row => String(row?.shiftId || '') === locator.shiftId);
        if (byId >= 0) return byId;
    }
    if (Number.isInteger(locator.index) && rows[locator.index] &&
        (!locator.signature || signatureOf(rows[locator.index]) === locator.signature)) return locator.index;
    const matches = rows.map((row, index) => ({ row, index }))
        .filter(item => locator.signature && signatureOf(item.row) === locator.signature);
    return matches.length === 1 ? matches[0].index : -1;
}

function transferEndpoint(compositeKey, section, index, row, fallbackData) {
    return {
        compositeKey,
        section,
        locator: {
            index,
            shiftId: String(row?.shiftId || ''),
            signature: scheduleRowSignature(row)
        },
        fallbackData
    };
}

async function submitTeacherTransferModal() {
    const modal = document.getElementById('teacher-transfer-overlay');
    const modalState = teacherTransferModalState;
    if (!modal || !modalState?.state) return;
    const state = modalState.state;
    // Gõ tên vào ô tìm nhưng chưa bấm chọn → đừng lưu như thể ô đó để trống (dễ bàn giao thiếu người).
    const unpicked = ['target', 'replacement']
        .map(key => transferPickerParts(modal, key))
        .find(parts => parts && !parts.search.disabled && !parts.hidden.value && parts.search.value.trim());
    if (unpicked) {
        UIService.toast(unpicked.key === 'target'
            ? 'Ô “Lớp đích” mới gõ chữ, chưa bấm chọn lớp trong danh sách.'
            : 'Ô “GV tiếp quản” mới gõ chữ, chưa bấm chọn tên trong danh sách.', 'warning');
        unpicked.search.focus();
        openTransferPicker(unpicked);
        return;
    }
    const mode = modal.querySelector('[data-action="transfer-mode"]')?.value || 'temporary';
    const teacherId = modal.querySelector('[data-action="transfer-teacher"]')?.value || '';
    const targetValue = modal.querySelector('[data-action="transfer-target"]')?.value || '';
    const sourceAction = modal.querySelector('[data-action="transfer-source-action"]')?.value || '';
    const replacementId = modal.querySelector('[data-action="transfer-replacement"]')?.value || '';
    const fromKey = modal.querySelector('[data-action="transfer-from"]')?.value || '';
    const scopeToKey = modal.querySelector('[data-action="transfer-scope-to"]')?.value || '';
    const reason = modal.querySelector('[data-action="transfer-reason"]')?.value.trim() || '';
    const target = modalState.targets.find(item => item.value === targetValue);
    const teacher = state.teacherById.get(teacherId);
    const sourceDisposition = sourceAction === 'handoff'
        ? 'handoff'
        : ['absence-vp', 'absence-vdx'].includes(sourceAction) ? 'absence' : '';
    const sourceAbsenceType = sourceAction === 'absence-vp' ? 'VP'
        : sourceAction === 'absence-vdx' ? 'VDX' : '';
    const replacement = sourceDisposition === 'handoff' && replacementId
        ? state.teacherById.get(replacementId)
        : null;
    const dateKeys = getScheduleDateKeysInclusive(fromKey, scopeToKey);
    if (!teacher || !target || !sourceDisposition || !dateKeys.length || reason.length < 3) {
        // Nói đúng ô còn thiếu và đưa con trỏ tới đó, thay vì liệt kê chung chung.
        const missing = !teacher ? { text: 'Chọn GV chuyển.', selector: '[data-action="transfer-teacher"]' }
            : !target ? { text: 'Chọn lớp đích (gõ tên lớp để tìm).', selector: '[data-transfer-picker="target"] [data-action="transfer-picker-search"]' }
                : !sourceDisposition ? { text: 'Chọn cách xử lý lớp nguồn.', selector: '[data-action="transfer-source-action"]' }
                    : !dateKeys.length ? { text: 'Khoảng ngày chưa hợp lệ: ngày kết thúc phải từ ngày bắt đầu trở đi và không quá 31 ngày.', selector: '[data-action="transfer-scope-to"]' }
                        : { text: 'Nhập lý do điều chuyển (ít nhất 3 ký tự).', selector: '[data-action="transfer-reason"]' };
        UIService.toast(missing.text, 'warning');
        const field = modal.querySelector(missing.selector);
        if (field && !field.disabled) { try { field.focus(); } catch (_error) {} }
        return;
    }
    const sourceHasAnotherMain = state.mainIds.some(id => String(id) !== String(teacherId));
    if (sourceDisposition === 'handoff' && !sourceHasAnotherMain && !replacement) {
        UIService.toast('Lớp nguồn chỉ có GV này. Hãy chọn GV tiếp quản hoặc chọn Vắng có phép/Vắng đột xuất.', 'warning');
        const parts = transferPickerParts(modal, 'replacement');
        if (parts && !parts.search.disabled) { parts.search.focus(); openTransferPicker(parts); }
        return;
    }
    if (dateKeys.length > 31) {
        UIService.toast('Mỗi giao dịch tối đa 31 ngày để tránh sửa nhầm hàng loạt.', 'warning');
        return;
    }
    const submitButton = modal.querySelector('[data-action="submit-transfer"]');
    if (submitButton) { submitButton.disabled = true; submitButton.textContent = 'Đang kiểm tra lịch...'; }
    const preview = modal.querySelector('[data-transfer-preview]');
    try {
        const branch = String(state.compositeKey || '').split('__')[0] || 'cs1';
        const transferId = `transfer_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
        const sourceTemplate = { section: state.caType, index: state.index, row: state.originalRow };
        const targetTemplate = { section: target.section, index: target.index, row: target.row };
        const sourceAbsence = sourceDisposition === 'absence' ? {
            type: sourceAbsenceType,
            reason: `Điều chuyển sang ${target.row?.lop || 'lớp đích'}: ${reason}`.slice(0, 300)
        } : null;
        const operations = [];
        for (const dateKey of dateKeys) {
            const compositeKey = `${branch}__${dateKey}`;
            const dayData = dateKey === state.dateKey
                ? state.dayData
                : await DBService.getSchedule(compositeKey, { source: 'server' });
            if (!dayData || !Object.keys(dayData).length) {
                throw new Error(`Ngày ${dateKey} chưa có lịch cụ thể để điều chuyển.`);
            }
            const sourceIndex = findTransferRowIndex(dayData, {
                section: sourceTemplate.section,
                locator: {
                    index: sourceTemplate.index,
                    shiftId: String(sourceTemplate.row?.shiftId || ''),
                    signature: scheduleRowSignature(sourceTemplate.row)
                }
            });
            const targetIndex = findTransferRowIndex(dayData, {
                section: targetTemplate.section,
                locator: {
                    index: targetTemplate.index,
                    shiftId: String(targetTemplate.row?.shiftId || ''),
                    signature: scheduleRowSignature(targetTemplate.row)
                }
            });
            if (sourceIndex < 0 || targetIndex < 0) {
                throw new Error(`Ngày ${dateKey} không tìm thấy đúng ca nguồn/đích (có thể lịch đã thay đổi).`);
            }
            const sourceRow = dayData[sourceTemplate.section][sourceIndex];
            const targetRow = dayData[targetTemplate.section][targetIndex];
            if (!window.TeacherShiftState.getMainTeachers(sourceRow).some(item => item.id === teacherId)) {
                throw new Error(`Ngày ${dateKey}: GV được chọn không còn ở ca nguồn.`);
            }
            operations.push({
                transferId,
                mode,
                effectiveFrom: fromKey,
                effectiveTo: mode === 'temporary' ? scopeToKey : '',
                teacherId,
                replacementTeacher: replacement ? { id: replacement.id, name: replacement.name } : null,
                sourceDisposition,
                sourceAbsence,
                reason,
                source: transferEndpoint(compositeKey, sourceTemplate.section, sourceIndex, sourceRow, dayData),
                target: transferEndpoint(compositeKey, targetTemplate.section, targetIndex, targetRow, dayData)
            });
        }
        const sourceSummary = sourceDisposition === 'absence'
            ? `${teacher.name || 'GV chuyển'} sẽ được ghi ${sourceAbsenceType === 'VP' ? 'Vắng có phép' : 'Vắng đột xuất'} ở lớp nguồn`
            : replacement
                ? `${replacement.name || 'GV tiếp quản'} sẽ tiếp quản lớp nguồn`
                : 'lớp nguồn vẫn còn GV chính khác';
        if (preview) preview.textContent = `Đã kiểm tra ${operations.length} ngày. ${sourceSummary}; ${teacher.name || 'GV chuyển'} sẽ là GV chính ở lớp đích. Đang lưu nguyên tử...`;
        const result = await DBService.transferTeacherBetweenShiftsAtomic(operations);
        closeTeacherTransferModal();
        closeTeacherShiftManager();
        const completedSource = sourceDisposition === 'absence'
            ? `đã ghi ${sourceAbsenceType === 'VP' ? 'Vắng có phép' : 'Vắng đột xuất'} ở lớp nguồn`
            : 'đã bàn giao lớp nguồn';
        UIService.toast(`Đã ${mode === 'temporary' ? 'điều chuyển tạm thời' : 'ghi nhận chuyển hẳn'} ${result.count} ngày: ${completedSource}; ${teacher.name || 'GV chuyển'} là GV chính ở lớp đích.`, 'success');
        await renderTable();
    } catch (error) {
        console.error('Lỗi điều chuyển giáo viên:', error);
        UIService.toast(error?.message || 'Không thể điều chuyển giáo viên.', 'error');
        if (submitButton) { submitButton.disabled = false; submitButton.textContent = 'Kiểm tra & lưu điều chuyển'; }
        if (preview) preview.textContent = 'Chưa lưu: hệ thống đã dừng trước khi ghi để bảo toàn lịch.';
    }
}

async function retryTeacherAttendanceAuthorization(state = teacherShiftManagerState) {
    if (!state || teacherShiftManagerState !== state || state.attendanceAuthorizationRetrying) return;
    state.attendanceAuthorizationRetrying = true;
    renderTeacherShiftManager();
    try {
        const authorization = await DBService.getAuthenticatedAuthorizationContext(true);
        if (teacherShiftManagerState !== state) return;
        if (!Array.isArray(authorization.roles) || !authorization.roles.includes('admin')) {
            const error = new Error('Firebase không xác nhận vai trò Admin cho tài khoản đang đăng nhập.');
            error.code = 'auth/admin-required';
            throw error;
        }
        state.strictAuthorization = authorization;
        state.canEditAttendance = true;
        state.attendanceAuthorizationError = null;
        state.attendanceAuthorizationRetrying = false;
        if (!state.shiftWindow) {
            state.shiftWindow = ScheduleAttendanceAdmin.buildShiftWindow(
                state.dateKey, state.originalRow.start, state.originalRow.end
            );
        }
        state.attendance.loading = true;
        renderTeacherShiftManager();
        await loadAdminAttendanceEditor(state);
    } catch (error) {
        if (teacherShiftManagerState !== state) return;
        state.canEditAttendance = false;
        state.attendanceAuthorizationError = error;
        state.attendanceAuthorizationRetrying = false;
        renderTeacherShiftManager();
    }
}

function handleTeacherShiftManagerClick(event) {
    const button = event.target.closest('[data-action]');
    if (!button || !teacherShiftManagerState) return;
    const state = teacherShiftManagerState;
    const action = button.dataset.action;
    if (action === 'close-manager') return closeTeacherShiftManager();
    if (state.saving) return;
    if (action === 'attendance-auth-retry') return retryTeacherAttendanceAuthorization(state);
    if (isAttendanceSaveInFlight(state)) {
        UIService.toast('Đang lưu công nguyên tử. Các thao tác khác tạm khóa để tránh lệch dữ liệu.', 'warning');
        return;
    }
    if (action === 'open-transfer' && state.canTransfer && !state.isPast) {
        return openTeacherTransferModal(state);
    }
    if (action === 'save-manager') return saveTeacherShiftCommand();
    if (action === 'attendance-retry' && state.canEditAttendance) return loadAdminAttendanceEditor(state);
    if (action === 'attendance-select' && state.canEditAttendance) {
        const teacherId = String(button.dataset.teacherId || '');
        if (state.attendance.entries.has(teacherId)) state.attendance.selectedId = teacherId;
        return renderTeacherShiftManager();
    }
    if (action === 'attendance-mode' && state.canEditAttendance) {
        const entry = selectedAttendanceAdminEntry();
        if (!entry) return;
        const nextMode = ['none', 'open', 'closed'].includes(button.dataset.state) ? button.dataset.state : 'none';
        if (nextMode === 'none' && entry.sessionId) return;
        entry.draft.mode = nextMode;
        if (nextMode === 'open') entry.draft.checkOut = '';
        if (nextMode !== 'none' && !entry.draft.checkIn) {
            entry.draft.checkIn = ScheduleAttendanceAdmin.toDateTimeLocal(state.shiftWindow.start);
        }
        if (nextMode === 'closed' && !entry.draft.checkOut) {
            entry.draft.checkOut = ScheduleAttendanceAdmin.toDateTimeLocal(state.shiftWindow.end);
        }
        return renderTeacherShiftManager();
    }
    if (action === 'attendance-use-schedule' && state.canEditAttendance) {
        const entry = selectedAttendanceAdminEntry();
        if (!entry) return;
        entry.draft.mode = 'closed';
        entry.draft.checkIn = ScheduleAttendanceAdmin.toDateTimeLocal(state.shiftWindow.start);
        entry.draft.checkOut = ScheduleAttendanceAdmin.toDateTimeLocal(state.shiftWindow.end);
        return renderTeacherShiftManager();
    }
    if (action === 'attendance-use-planned-count' && state.canEditAttendance) {
        const entry = selectedAttendanceAdminEntry();
        const count = Number(state.originalRow.soHS);
        if (entry && Number.isInteger(count) && count > 0 && count <= 500) {
            entry.draft.studentCount = count;
            entry.draft.studentCountDirty = true;
            entry.studentCountDirty = true;
        }
        return renderTeacherShiftManager();
    }
    if (action === 'attendance-bonus-set' && state.canEditAttendance) {
        const entry = selectedAttendanceAdminEntry();
        if (!entry) return;
        const desired = button.dataset.desired === 'true';
        if (desired) {
            const verdict = attendanceEarly10Verdict(entry);
            if (!verdict.ok) {
                UIService.toast(verdict.message || 'Chưa đủ điều kiện +10 phút.', 'error');
                return;
            }
        }
        entry.draft.bonus10 = desired;
        entry.bonus10Dirty = true;
        return renderTeacherShiftManager();
    }
    if (action === 'attendance-save' && state.canEditAttendance) return saveAdminAttendanceEntry();
    if (action === 'roster-tab') {
        state.activeTab = button.dataset.tab === 'substitute' ? 'substitute' : 'main';
        if (state.activeTab !== 'substitute') state.replacementTargetId = '';
        return renderTeacherShiftManager();
    }
    if (action === 'refresh-roster') {
        return refreshTeacherDirectoryForManager(state, true);
    }
    const teacherId = button.dataset.teacherId;
    if (action === 'set-status' && state.statuses[teacherId]) {
        const nextType = ['ACTIVE', 'VP', 'VDX'].includes(button.dataset.status) ? button.dataset.status : 'ACTIVE';
        const attendanceEntry = state.attendance?.entries?.get?.(String(teacherId));
        if (nextType !== 'ACTIVE' && state.canEditAttendance &&
            (state.attendance.loading || state.attendance.error || !attendanceEntry)) {
            UIService.toast('Chưa đối chiếu xong dữ liệu công của nhân sự này. Hãy tải lại dữ liệu công trước khi ghi nhận nghỉ.', 'warning');
            return;
        }
        if (nextType !== 'ACTIVE' && attendanceEntry?.resolution?.status === 'ambiguous') {
            UIService.toast('Có nhiều phiên công cùng khớp ca của nhân sự này. Hãy đối chiếu trong Bảng Công trước khi ghi nhận nghỉ.', 'error');
            return;
        }
        if (nextType !== 'ACTIVE' && attendanceEntryHasWorkedEvidence(attendanceEntry)) {
            UIService.toast(`${attendanceEntry.name} đang có phiên công vào/ra. Hãy xử lý phiên công trong Bảng Công trước khi chuyển sang trạng thái nghỉ.`, 'error');
            return;
        }
        state.statuses[teacherId].type = nextType;
        if (nextType !== 'ACTIVE' && !state.statuses[teacherId].reportedAt) state.statuses[teacherId].reportedAt = new Date().toISOString();
        if (nextType === 'ACTIVE') {
            clearTeacherReplacementMappings(state, teacherId);
        }
        return renderTeacherShiftManager();
    }
    if (action === 'mark-pending') {
        if ((state.statuses?.[teacherId]?.type || 'ACTIVE') === 'ACTIVE') return;
        clearTeacherReplacementMappings(state, teacherId);
        UIService.toast('Đã đánh dấu “Chưa có GV thay”. Bấm Lưu điều phối ca để xác nhận.', 'info');
        return renderTeacherShiftManager();
    }
    if (action === 'pick-replacement') {
        if ((state.statuses?.[teacherId]?.type || 'ACTIVE') === 'ACTIVE') return;
        state.replacementTargetId = teacherId;
        state.activeTab = 'substitute';
        state.search.substitute = '';
        return renderTeacherShiftManager();
    }
    if (action === 'cancel-replacement-target') {
        state.replacementTargetId = '';
        return renderTeacherShiftManager();
    }
    if (action === 'assign-replacement') {
        const mainId = String(button.dataset.mainId || '');
        const substituteId = String(button.dataset.substituteId || '');
        const main = state.teacherById.get(mainId);
        const substitute = state.teacherById.get(substituteId);
        if (!assignTeacherReplacement(state, substituteId, mainId)) {
            UIService.toast('Không thể chọn GV thay cho trạng thái ca hiện tại. Hãy tải lại ca và thử lại.', 'error');
            return;
        }
        state.activeTab = 'main';
        UIService.toast(`Đã chọn ${substitute?.name || 'giáo viên này'} dạy thay cho ${main?.name || 'GV chính'}. Bấm Lưu điều phối ca để xác nhận.`, 'info');
        return renderTeacherShiftManager();
    }
    if (action === 'substitute-dropout') {
        const substitute = state.substituteById.get(String(teacherId));
        const type = button.dataset.status === 'VP' ? 'VP' : 'VDX';
        if (!substitute || !state.substituteIds.includes(String(teacherId))) return;
        const attendanceEntry = state.attendance?.entries?.get?.(String(teacherId));
        if (attendanceEntryHasWorkedEvidence(attendanceEntry)) {
            UIService.toast(`${substitute.name || 'GV này'} đang có phiên công vào/ra ở ca này. Hãy xử lý phiên công trong Bảng Công trước khi ghi báo bận.`, 'error');
            return;
        }
        if (!state.substituteDropouts) state.substituteDropouts = new Map();
        state.substituteDropouts.set(String(teacherId), {
            id: String(teacherId),
            name: substitute.name || state.teacherById.get(String(teacherId))?.name || '',
            type,
            reportedAt: new Date().toISOString(),
            replacesTeacherIds: Array.from(new Set(substitute.replacesTeacherIds || []))
        });
        state.substituteIds = state.substituteIds.filter(value => value !== String(teacherId));
        state.substituteById.delete(String(teacherId));
        UIService.toast(`Đã ghi ${substitute.name || 'GV thay'} báo bận (${type === 'VP' ? 'Vắng có phép' : 'Vắng đột xuất'}). Nếu có GV khác dạy thì chọn GV thay, rồi bấm Lưu điều phối ca.`, 'info');
        return renderTeacherShiftManager();
    }
    if (action === 'substitute-dropout-type') {
        const dropout = state.substituteDropouts?.get(String(teacherId));
        if (!dropout) return;
        dropout.type = button.dataset.status === 'VP' ? 'VP' : 'VDX';
        return renderTeacherShiftManager();
    }
    if (action === 'substitute-dropout-undo') {
        const dropout = state.substituteDropouts?.get(String(teacherId));
        if (!dropout) return;
        state.substituteDropouts.delete(String(teacherId));
        const absentIds = new Set(teacherManagerAbsentMainEntries().map(item => item.id));
        const replacesTeacherIds = (dropout.replacesTeacherIds || []).filter(id => absentIds.has(id));
        if (replacesTeacherIds.length && !state.substituteIds.includes(dropout.id)) {
            state.substituteIds.push(dropout.id);
            state.substituteById.set(dropout.id, { id: dropout.id, name: dropout.name, replacesTeacherIds });
        }
        return renderTeacherShiftManager();
    }
    if (action === 'toggle-fixed' && state.mainMeta[teacherId]) {
        state.mainMeta[teacherId].pendingFixed = !state.mainMeta[teacherId].pendingFixed;
        return renderTeacherShiftManager();
    }
    if (action === 'toggle-map') {
        const sub = state.substituteById.get(button.dataset.substituteId);
        const mainId = button.dataset.mainId;
        if (!sub || !mainId) return;
        const ids = new Set(sub.replacesTeacherIds || []);
        if (ids.has(mainId)) ids.delete(mainId); else ids.add(mainId);
        sub.replacesTeacherIds = Array.from(ids);
        return renderTeacherShiftManager();
    }
}

function handleTeacherShiftManagerChange(event) {
    const input = event.target;
    const state = teacherShiftManagerState;
    if (!state || !input?.dataset?.action) return;
    if (isAttendanceSaveInFlight(state)) return;
    const id = input.dataset.teacherId;
    if (state.canEditAttendance && input.dataset.action.startsWith('attendance-')) {
        const entry = selectedAttendanceAdminEntry();
        if (!entry) return;
        if (input.dataset.action === 'attendance-check-in') entry.draft.checkIn = input.value;
        if (input.dataset.action === 'attendance-check-out') entry.draft.checkOut = input.value;
        if (input.dataset.action === 'attendance-student-count') {
            entry.draft.studentCount = input.value === '' ? null : Number(input.value);
            entry.draft.studentCountDirty = true;
            entry.studentCountDirty = true;
        }
        if (input.dataset.action === 'attendance-bonus10') {
            entry.draft.bonus10 = input.checked === true;
            entry.bonus10Dirty = true;
        }
        return renderTeacherShiftManager();
    }
    if (input.dataset.action === 'toggle-main') {
        if (state.isPast) return;
        if (input.checked) {
            if (!state.mainIds.includes(id)) state.mainIds.push(id);
            state.mainMeta[id] = state.mainMeta[id] || {};
            state.statuses[id] = state.statuses[id] || { type: 'ACTIVE', reason: '', reportedAt: new Date().toISOString() };
            if (state.substituteIds.includes(id)) {
                state.substituteIds = state.substituteIds.filter(value => value !== id);
                state.substituteById.delete(id);
            }
        } else {
            if (state.mainIds.length === 1) {
                input.checked = true;
                UIService.toast('Không thể bỏ GV chính cuối cùng. Hãy tích GV mới trước, sau đó bỏ GV cũ.', 'warning');
                return;
            }
            state.mainIds = state.mainIds.filter(value => value !== id);
            delete state.mainMeta[id];
            delete state.statuses[id];
            if (String(state.replacementTargetId || '') === String(id)) state.replacementTargetId = '';
            state.substituteById.forEach(item => {
                item.replacesTeacherIds = (item.replacesTeacherIds || []).filter(value => value !== id);
            });
        }
        return renderTeacherShiftManager();
    }
    if (input.dataset.action === 'toggle-substitute') {
        if (input.checked) {
            if (!state.substituteIds.includes(id)) state.substituteIds.push(id);
            const absentIds = teacherManagerAbsentMainEntries().map(item => item.id);
            state.substituteById.set(id, {
                id,
                name: state.teacherById.get(id)?.name || '',
                replacesTeacherIds: absentIds.length === 1 ? absentIds : []
            });
        } else {
            state.substituteIds = state.substituteIds.filter(value => value !== id);
            state.substituteById.delete(id);
        }
        return renderTeacherShiftManager();
    }
    if (input.dataset.action === 'absence-reason' && state.statuses[id]) {
        state.statuses[id].reason = input.value.slice(0, 300);
    }
    if (input.dataset.action === 'reported-at' && state.statuses[id]) {
        const date = new Date(input.value);
        if (!Number.isNaN(date.getTime())) state.statuses[id].reportedAt = date.toISOString();
    }
}

function handleTeacherShiftManagerInput(event) {
    const input = event.target;
    if (!teacherShiftManagerState) return;
    if (isAttendanceSaveInFlight(teacherShiftManagerState)) return;
    if (teacherShiftManagerState.canEditAttendance && input.dataset.action?.startsWith('attendance-')) {
        const entry = selectedAttendanceAdminEntry();
        if (!entry) return;
        if (input.dataset.action === 'attendance-check-in') entry.draft.checkIn = input.value;
        if (input.dataset.action === 'attendance-check-out') entry.draft.checkOut = input.value;
        if (input.dataset.action === 'attendance-student-count') {
            entry.draft.studentCount = input.value === '' ? null : Number(input.value);
            entry.draft.studentCountDirty = true;
            entry.studentCountDirty = true;
        }
        return;
    }
    if (input.dataset.action === 'absence-reason') {
        const status = teacherShiftManagerState.statuses[input.dataset.teacherId];
        if (status) status.reason = input.value.slice(0, 300);
        return;
    }
    if (input.dataset.action === 'replacement-search') {
        teacherShiftManagerState.search.replacement = input.value;
        teacherShiftManagerState.search.replacementFor = String(input.dataset.mainId || '');
        applyReplacementCandidateFilter(input);
        return;
    }
    if (input.dataset.action !== 'roster-search') return;
    const kind = input.dataset.kind === 'substitute' ? 'substitute' : 'main';
    teacherShiftManagerState.search[kind] = input.value;
    applyTeacherRosterFilter(kind);
}

function trapTeacherManagerFocus(event) {
    if (handleReplacementSearchKeydown(event)) return;
    if (event.target?.matches?.('.attendance-person-tab[role="tab"]') && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
        const tabs = Array.from(event.currentTarget.querySelectorAll('.attendance-person-tab[role="tab"]:not([disabled])'));
        const currentIndex = tabs.indexOf(event.target);
        if (currentIndex >= 0 && tabs.length > 0) {
            event.preventDefault();
            let nextIndex = currentIndex;
            if (event.key === 'ArrowLeft') nextIndex = (currentIndex - 1 + tabs.length) % tabs.length;
            if (event.key === 'ArrowRight') nextIndex = (currentIndex + 1) % tabs.length;
            if (event.key === 'Home') nextIndex = 0;
            if (event.key === 'End') nextIndex = tabs.length - 1;
            const nextTeacherId = String(tabs[nextIndex].dataset.teacherId || '');
            if (teacherShiftManagerState?.attendance?.entries?.has(nextTeacherId)) {
                teacherShiftManagerState.attendance.selectedId = nextTeacherId;
                renderTeacherShiftManager();
                const nextTab = Array.from(event.currentTarget.querySelectorAll('.attendance-person-tab[role="tab"]'))
                    .find(tab => String(tab.dataset.teacherId || '') === nextTeacherId);
                nextTab?.focus?.({ preventScroll: true });
            }
        }
        return;
    }
    if (event.key === 'Escape') {
        event.preventDefault();
        closeTeacherShiftManager();
        return;
    }
    if (event.key !== 'Tab') return;
    const dialog = event.currentTarget.querySelector('.teacher-shift-dialog');
    const focusable = Array.from(dialog.querySelectorAll('button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])'))
        .filter(element => !element.hidden && element.offsetParent !== null);
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
    }
}

window.openGVPicker = async function (compositeKey, caType, index, fieldType, triggerEl) {
    if (isAttendanceSaveInFlight()) {
        UIService.toast('Đang lưu công. Vui lòng chờ hoàn tất trước khi mở ca khác.', 'warning');
        return;
    }
    if (closeTeacherShiftManager() === false) return;
    const pickerGeneration = teacherPickerGeneration;
    const pickerScheduleGeneration = scheduleRenderGeneration;
    const renderedLocator = triggerEl?.closest?.('tr')?.dataset.rowLocator;
    try {
        const [dayData, strictAuthorizationResult, teacherDirectoryResult] = await Promise.all([
            DBService.getSchedule(compositeKey, { source: 'server' }),
            DBService.getAuthenticatedAuthorizationContext(true)
                .then(value => ({ value, error: null }))
                .catch(error => ({ value: { roles: [] }, error })),
            loadTeacherListForSchedule({ forceRefresh: true, throwOnError: true })
                .then(value => ({ value, error: null }))
                .catch(error => ({
                    value: Array.isArray(window._teacherList) ? window._teacherList.slice() : [],
                    error
                }))
        ]);
        if (pickerGeneration !== teacherPickerGeneration || pickerScheduleGeneration !== scheduleRenderGeneration) return;
        const target = resolveScheduleEditTarget(dayData, caType, index, renderedLocator);
        const row = target.row;
        index = target.locator.index;
        if (!row) throw new Error('Ca dạy không còn tồn tại. Hãy tải lại lịch.');
        if (!String(row.lop || '').trim()) {
            throw new Error('Vui lòng chọn Môn / Lớp trước khi điều phối giáo viên để hệ thống tính lương đúng.');
        }
        if (!window.TeacherShiftState) throw new Error('Không tải được mô-đun trạng thái ca dạy. Vui lòng tải lại trang.');

        const mains = TeacherShiftState.getMainTeachers(row).filter(item => item.id);
        const substitutes = TeacherShiftState.getSubstituteTeachers(row).filter(item => item.id);
        const directory = buildTeachingDirectory(teacherDirectoryResult.value, [...mains, ...substitutes]);
        const teachers = directory.teachers;
        const teacherById = directory.teacherById;

        const statuses = {};
        const mainMeta = {};
        mains.forEach(main => {
            const record = TeacherShiftState.getAbsenceRecord(row, main.id);
            const isUnambiguousLegacyAbsence = !Array.isArray(row.teacherAbsences) && mains.length === 1 && substitutes.length > 0;
            statuses[main.id] = {
                type: record
                    ? TeacherShiftState.normalizeAbsenceType(record.type)
                    : (isUnambiguousLegacyAbsence
                        ? (classifyAbsenceByLeadTime(
                            compositeKey.includes('__') ? compositeKey.split('__').slice(1).join('__') : compositeKey,
                            row.start,
                            row.gvThayTheAt
                        )?.type || 'VDX')
                        : 'ACTIVE'),
                reason: record?.reason || '',
                reportedAt: record?.reportedAt || new Date().toISOString()
            };
            mainMeta[main.id] = { pendingFixed: !!main.pendingFixed };
        });
        const absentIds = mains.filter(main => statuses[main.id].type !== 'ACTIVE').map(main => main.id);
        const substituteById = new Map(substitutes.map(sub => {
            let replacesTeacherIds = Array.isArray(sub.replacesTeacherIds) ? sub.replacesTeacherIds.slice() : [];
            if (!replacesTeacherIds.length) {
                replacesTeacherIds = absentIds.filter(mainId => TeacherShiftState.getReplacementIdsForTeacher(row, mainId).includes(sub.id));
            }
            if (!replacesTeacherIds.length && absentIds.length === 1) replacesTeacherIds = absentIds.slice();
            return [sub.id, { ...sub, replacesTeacherIds }];
        }));

        const strictAuthorization = strictAuthorizationResult.value || { roles: [] };
        const canEditAttendance = Array.isArray(strictAuthorization.roles) && strictAuthorization.roles.includes('admin');
        const likelyPrimaryAdmin = locallyClaimedScheduleRoles().includes('admin');
        const originalMainIds = mains.map(item => String(item.id));
        const originalSubstituteIds = substitutes.map(item => String(item.id));
        const attendanceTeacherIds = Array.from(new Set([...originalMainIds, ...originalSubstituteIds]));
        const dateKey = compositeKey.includes('__') ? compositeKey.split('__').slice(1).join('__') : compositeKey;
        const shiftWindow = window.ScheduleAttendanceAdmin?.buildShiftWindow(dateKey, row.start, row.end);
        if (canEditAttendance && !shiftWindow) throw new Error('Khung giờ ca dạy không hợp lệ nên không thể mở trình chỉnh công.');

        if (pickerGeneration !== teacherPickerGeneration || pickerScheduleGeneration !== scheduleRenderGeneration) return;
        teacherShiftManagerState = {
            compositeKey,
            caType,
            index,
            dayData: JSON.parse(JSON.stringify(dayData)),
            originalRow: JSON.parse(JSON.stringify(row)),
            shiftId: stableScheduleShiftLocatorId(compositeKey, caType, row, index),
            expectedStaffingUpdatedAt: row.staffingUpdatedAt || '',
            signature: scheduleRowSignature(row),
            isPast: isScheduleTimePast(compositeKey, row.start),
            attendanceShiftClosed: row.isClosed === true || isCenterClosed(dateKey, caType, window.centerClosures),
            dateKey,
            shiftWindow,
            subjectId: String(
                row.lopId ||
                (window.Early10?.resolveScheduleSubjectIdByName
                    ? window.Early10.resolveScheduleSubjectIdByName(row.lop, window._subjectList || [])
                    : '') ||
                (window._subjectList || []).find(subject => subject.name === row.lop)?.id || ''
            ),
            subjectResolutionError: '',
            triggerEl: triggerEl || document.activeElement,
            teachers,
            teacherById,
            mainIds: mains.map(item => item.id),
            mainMeta,
            statuses,
            substituteIds: substitutes.map(item => item.id),
            substituteById,
            substituteDropouts: new Map((window.TeacherShiftState.getSubstituteAbsences?.(row) || []).map(item => {
                const id = String(item.teacherId || item.id);
                return [id, {
                    id,
                    name: item.teacherName || teacherById.get(id)?.name || '',
                    type: item.type === 'VP' ? 'VP' : 'VDX',
                    reason: item.reason || '',
                    reportedAt: item.reportedAt || '',
                    replacesTeacherIds: Array.isArray(item.replacedTeacherIds) ? item.replacedTeacherIds.map(String) : []
                }];
            })),
            originalMainIds,
            originalSubstituteIds,
            activeTab: fieldType === 'gvThayTe' ? 'substitute' : 'main',
            replacementTargetId: '',
            search: { main: '', substitute: '', replacement: '', replacementFor: '' },
            directoryRefreshing: false,
            directoryError: teacherDirectoryResult.error?.message || '',
            directoryLoadedAt: teacherDirectoryResult.error ? 0 : Date.now(),
            directorySourceCount: teachers.filter(teacher => !teacher._preservedScheduleAssignment).length,
            strictAuthorization,
            canEditAttendance,
            canTransfer: Array.isArray(strictAuthorization.roles) && strictAuthorization.roles.some(role =>
                ['admin', 'senior_assistant', 'assistant'].includes(role)
            ),
            likelyPrimaryAdmin,
            attendanceAuthorizationError: strictAuthorizationResult.error || null,
            attendanceAuthorizationRetrying: false,
            attendanceContext: null,
            attendance: {
                teacherIds: attendanceTeacherIds,
                selectedId: attendanceTeacherIds[0] || '',
                entries: new Map(),
                loading: canEditAttendance,
                error: '',
                savingId: ''
            },
            saving: false
        };
        teacherShiftManagerState.initialStaffingFingerprint = teacherShiftManagerStaffingFingerprint(teacherShiftManagerState);

        const branchLabel = ({ cs1: 'Cơ sở 1', cs2: 'Cơ sở 2', cs3: 'Cơ sở 3' })[compositeKey.split('__')[0]] || 'Cơ sở 1';
        const overlay = document.createElement('div');
        overlay.id = 'gv-picker-overlay';
        overlay.className = 'teacher-shift-overlay';
        overlay.innerHTML = `<div class="teacher-shift-dialog" role="dialog" aria-modal="true" aria-labelledby="teacher-shift-manager-title">
            <header class="teacher-shift-header">
                <div class="teacher-shift-title-wrap">
                    <span class="teacher-shift-kicker">Bảng điều khiển ca dạy</span>
                    <h3 id="teacher-shift-manager-title">${scheduleEscapeHTML(row.lop || 'Ca dạy')}</h3>
                    <div class="teacher-shift-context">
                        <span>${scheduleEscapeHTML(branchLabel)}</span><span>${scheduleEscapeHTML(dateKey)}</span><span>${scheduleEscapeHTML(`${row.start || '--:--'}–${row.end || '--:--'}`)}</span><span>Phòng ${scheduleEscapeHTML(row.phong || '—')}</span>
                    </div>
                </div>
                <button type="button" class="teacher-shift-close" data-action="close-manager" aria-label="Đóng bảng điều phối">×</button>
            </header>
            ${teacherShiftManagerState.isPast ? '<div class="teacher-shift-alert"><strong>Ca đã bắt đầu hoặc đã qua.</strong> Bạn vẫn có thể ghi nhận Vắng đột xuất, khôi phục trạng thái và điều phối GV thay; danh sách GV chính được khóa để bảo toàn lịch sử.</div>' : ''}
            <div id="teacher-shift-manager-body" class="teacher-shift-body"></div>
            <footer class="teacher-shift-footer">
                <div><span class="save-state-dot" aria-hidden="true"></span><strong id="teacher-shift-manager-summary"></strong><small>Mọi thay đổi trạng thái đều được lưu lịch sử.</small></div>
                <div class="teacher-shift-footer-actions">
                    ${teacherShiftManagerState.canTransfer && !teacherShiftManagerState.isPast
                        ? '<button type="button" class="btn-manager-cancel" data-action="open-transfer">↔ Đổi lớp / Chuyển GV</button>'
                        : ''}
                    <button type="button" class="btn-manager-cancel" data-action="close-manager">Hủy</button>
                    <button type="button" class="btn-manager-save" data-action="save-manager"><span>✓</span> Lưu điều phối ca</button>
                </div>
            </footer>
        </div>`;
        overlay.addEventListener('click', event => {
            if (event.target === overlay) closeTeacherShiftManager();
            else handleTeacherShiftManagerClick(event);
        });
        overlay.addEventListener('change', handleTeacherShiftManagerChange);
        overlay.addEventListener('input', handleTeacherShiftManagerInput);
        overlay.addEventListener('keydown', trapTeacherManagerFocus);
        if (pickerGeneration !== teacherPickerGeneration) return;
        document.getElementById('gv-picker-overlay')?.remove();
        document.body.appendChild(overlay);
        document.body.classList.add('teacher-shift-modal-open');
        renderTeacherShiftManager();
        if (teacherShiftManagerState.canEditAttendance) loadAdminAttendanceEditor(teacherShiftManagerState);
        requestAnimationFrame(() => overlay.querySelector('[data-action="close-manager"]')?.focus());
    } catch (error) {
        if (pickerGeneration !== teacherPickerGeneration) return;
        console.error('Không mở được bảng điều phối ca:', error);
        if (window.UIService?.toast) UIService.toast(error.message || 'Không mở được ca dạy.', 'error');
        else alert(error.message || error);
    }
};

// Lớp gộp: cùng cơ sở, cùng ngày, cùng giờ bắt đầu/kết thúc và cùng GV chính (vd. EMNGT + UP 2
// 18:00–19:30 phòng P03). Báo vắng / đổi loại vắng / xếp GV thay ở một lớp thì hỏi để ghi
// giống hệt cho các lớp còn lại — trước đây lớp kia vẫn "Chưa xác minh" và Bảng Công ra (V).
function combinedClassAbsenceKey(row, teacherId) {
    const record = window.TeacherShiftState?.getAbsenceRecord?.(row, teacherId);
    const type = record ? String(record.type || '').toUpperCase() : 'ACTIVE';
    const subs = (window.TeacherShiftState?.getReplacementIdsForTeacher?.(row, teacherId) || []).map(String).sort();
    return JSON.stringify([type, String(record?.reason || '').trim(), record ? subs : []]);
}

async function syncCombinedClassAbsences(state, beforeRow, committedRow, actor) {
    const TS = window.TeacherShiftState;
    const result = { updated: '', failed: '' };
    if (!TS?.buildCombinedClassAbsenceCommand || !committedRow?.start || !committedRow?.end || !state?.dayData) return result;
    const changedIds = TS.getMainTeachers(committedRow).map(item => item.id).filter(id => id &&
        combinedClassAbsenceKey(beforeRow || {}, id) !== combinedClassAbsenceKey(committedRow, id));
    if (!changedIds.length) return result;
    const targets = [];
    ['morning1', 'morning2', 'afternoon1', 'afternoon2', 'evening1', 'evening2'].forEach(section => {
        (Array.isArray(state.dayData[section]) ? state.dayData[section] : []).forEach((row, index) => {
            if (!row || row.isClosed === true || row.start !== committedRow.start || row.end !== committedRow.end) return;
            if (section === state.caType && (index === state.index ||
                (row.shiftId && String(row.shiftId) === String(committedRow.shiftId || '')))) return;
            const teacherIds = changedIds.filter(id => TS.buildCombinedClassAbsenceCommand(row, id, committedRow));
            if (teacherIds.length) targets.push({ section, index, row, teacherIds });
        });
    });
    if (!targets.length) return result;
    const names = Array.from(new Set(targets.flatMap(item => item.teacherIds)))
        .map(id => TS.getMainTeachers(committedRow).find(item => item.id === id)?.name || 'GV')
        .join(', ');
    const lops = targets.map(item => item.row.lop || 'lớp chưa đặt tên').join(', ');
    const agreed = await UIService.confirm(
        `<b>${scheduleEscapeHTML(names)}</b> cũng là GV chính lớp <b>${scheduleEscapeHTML(lops)}</b> cùng giờ ` +
        `${scheduleEscapeHTML(committedRow.start)}–${scheduleEscapeHTML(committedRow.end)} (lớp gộp).<br><br>` +
        'Ghi cùng trạng thái vắng và GV dạy thay cho lớp đó? (Bảng Công chỉ tính 1 ca vắng cho lớp gộp.)'
    );
    if (!agreed) return result;
    const done = [];
    const failed = [];
    for (const target of targets) {
        try {
            const nowISO = new Date().toISOString();
            const guardIds = target.teacherIds.filter(id => ['VP', 'VDX'].includes(
                String(TS.getAbsenceRecord(committedRow, id)?.type || '').toUpperCase()));
            const saved = await DBService.updateScheduleRowAtomic(
                state.compositeKey,
                target.section,
                {
                    index: target.index,
                    shiftId: target.row.shiftId || '',
                    signature: scheduleRowSignature(target.row),
                    // Ghi trạng thái nghỉ phải đối chiếu công trong cùng giao dịch (như lớp gốc).
                    ...(guardIds.length ? {
                        attendanceAbsenceGuard: {
                            staffIds: guardIds,
                            dateKey: state.dateKey,
                            compositeKey: state.compositeKey,
                            section: target.section,
                            start: target.row.start,
                            end: target.row.end,
                            persistedShiftId: target.row.shiftId || '',
                            resolverShiftId: stableScheduleShiftLocatorId(state.compositeKey, target.section, target.row, target.index),
                            signature: scheduleRowSignature(target.row)
                        }
                    } : {})
                },
                latestRow => target.teacherIds.reduce((row, teacherId) => {
                    const command = TS.buildCombinedClassAbsenceCommand(row, teacherId, committedRow);
                    return command ? TS.applyStaffingCommand(row, command, actor, nowISO) : row;
                }, latestRow),
                state.dayData
            );
            if (state.dayData?.[target.section]?.[target.index]) {
                state.dayData[target.section][target.index] = JSON.parse(JSON.stringify(saved));
            }
            done.push(target.row.lop || 'lớp gộp');
        } catch (error) {
            console.error('Không đồng bộ được lớp gộp:', error);
            failed.push(target.row.lop || 'lớp gộp');
        }
    }
    result.updated = done.join(', ');
    result.failed = failed.join(', ');
    return result;
}

window.saveTeacherShiftCommand = async function () {
    const state = teacherShiftManagerState;
    if (!state) return;
    if (isAttendanceSaveInFlight(state)) {
        UIService.toast('Đang lưu công nguyên tử. Hãy chờ hoàn tất trước khi lưu điều phối ca.', 'warning');
        return;
    }
    if (state.saving) return;
    if (teacherShiftManagerHasUnsavedAttendance(state)) {
        UIService.toast('Phần nhập công đang có thay đổi chưa lưu. Hãy bấm “Lưu công & cập nhật chip” trước khi lưu điều phối ca.', 'warning');
        return;
    }
    const newlyAbsentId = (state.mainIds || []).find(id =>
        (state.statuses?.[id]?.type || 'ACTIVE') !== 'ACTIVE' &&
        !isRowMainTeacherAbsent(state.originalRow, id)
    );
    if (state.canEditAttendance && newlyAbsentId &&
        (state.attendance.loading || state.attendance.error || !state.attendance.entries.has(String(newlyAbsentId)))) {
        UIService.toast('Chưa đối chiếu được dữ liệu công của GV sắp chuyển sang nghỉ. Hãy tải dữ liệu công rồi thử lại.', 'error');
        return;
    }
    const attendanceConflict = attendanceAbsenceConflict(state);
    if (attendanceConflict) {
        const conflictMessage = attendanceConflict.resolution?.status === 'ambiguous'
            ? `${attendanceConflict.name} có nhiều phiên công cùng khớp ca. Hãy đối chiếu trong Bảng Công trước khi lưu trạng thái nghỉ.`
            : `${attendanceConflict.name} đang có phiên công vào/ra nhưng lại được đặt trạng thái nghỉ. Hãy xử lý phiên công hoặc khôi phục “Đang dạy” trước khi lưu.`;
        UIService.toast(conflictMessage, 'error');
        return;
    }
    const saveButton = document.querySelector('[data-action="save-manager"]');
    const hadStaffingChanges = state.initialStaffingFingerprint !== teacherShiftManagerStaffingFingerprint(state);
    let staffingCommitted = false;
    let refreshAttendance = false;
    state.saving = true;
    if (saveButton) {
        saveButton.disabled = true;
        saveButton.innerHTML = '<span class="manager-spinner"></span> Đang lưu...';
    }
    syncTeacherShiftManagerChrome();
    try {
        const mains = state.mainIds.map(id => ({
            id,
            name: state.teacherById.get(id)?.name || ''
        }));
        const substitutes = state.substituteIds.map(id => {
            const item = state.substituteById.get(id);
            return {
                id,
                name: item?.name || state.teacherById.get(id)?.name || '',
                replacesTeacherIds: Array.from(new Set(item?.replacesTeacherIds || []))
            };
        });
        const statuses = Object.fromEntries(state.mainIds.map(id => [id, { ...state.statuses[id] }]));
        const guardedAbsenceStaffIds = state.mainIds.filter(id =>
            ['VP', 'VDX'].includes(String(statuses[id]?.type || '').toUpperCase())
        );
        const actor = {
            id: localStorage.getItem('currentUserId') || '',
            name: localStorage.getItem('userFullName') || localStorage.getItem('currentUser') || ''
        };
        const substituteAbsences = teacherManagerDropoutEntries(state).map(item => ({
            id: item.id,
            name: item.name,
            type: item.type,
            reason: item.reason || '',
            reportedAt: item.reportedAt || '',
            replacedTeacherIds: item.replacesTeacherIds || []
        }));
        const command = { shiftId: state.shiftId, mains, substitutes, statuses, substituteAbsences };
        const nowISO = new Date().toISOString();
        const committedRow = await DBService.updateScheduleRowAtomic(
            state.compositeKey,
            state.caType,
            {
                index: state.index,
                shiftId: state.originalRow.shiftId || '',
                signature: state.signature,
                expectedStaffingUpdatedAt: state.expectedStaffingUpdatedAt,
                ...(guardedAbsenceStaffIds.length ? {
                    attendanceAbsenceGuard: {
                        staffIds: guardedAbsenceStaffIds,
                        dateKey: state.dateKey,
                        compositeKey: state.compositeKey,
                        section: state.caType,
                        start: state.originalRow.start,
                        end: state.originalRow.end,
                        persistedShiftId: state.originalRow.shiftId || '',
                        resolverShiftId: state.shiftId || '',
                        signature: state.signature
                    }
                } : {})
            },
            latestRow => {
                const expected = String(state.expectedStaffingUpdatedAt || '');
                const actual = String(latestRow.staffingUpdatedAt || '');
                if (expected !== actual) {
                    const conflict = new Error('Một người xếp lịch khác vừa cập nhật ca này. Hãy tải lại dữ liệu trước khi lưu tiếp.');
                    conflict.code = 'schedule/staffing-conflict';
                    throw conflict;
                }
                return TeacherShiftState.applyStaffingCommand(latestRow, command, actor, nowISO);
            },
            state.dayData
        );
        staffingCommitted = true;
        scheduleLastMutationFailed = false;
        // The primary write is durable even while a follow-up confirmation or
        // attendance refresh is pending. Rebase before either can wait/fail.
        const beforeRow = state.originalRow;
        state.originalRow = JSON.parse(JSON.stringify(committedRow));
        state.originalMainIds = mains.map(item => String(item.id));
        state.originalSubstituteIds = substitutes.map(item => String(item.id));
        state.expectedStaffingUpdatedAt = committedRow.staffingUpdatedAt || '';
        state.signature = scheduleRowSignature(committedRow);
        state.shiftId = stableScheduleShiftLocatorId(state.compositeKey, state.caType, committedRow, state.index);
        if (state.dayData?.[state.caType]?.[state.index]) {
            state.dayData[state.caType][state.index] = JSON.parse(JSON.stringify(committedRow));
        }
        state.initialStaffingFingerprint = teacherShiftManagerStaffingFingerprint(state);
        if (saveButton) saveButton.innerHTML = '<span>✓</span> Đã lưu ca · đang đối chiếu lớp gộp';
        const combinedSync = await syncCombinedClassAbsences(state, beforeRow, committedRow, actor);
        if (combinedSync.failed) {
            UIService.toast(`Đã lưu ca này nhưng chưa cập nhật được lớp gộp ${combinedSync.failed}. Hãy mở lớp đó và lưu lại trạng thái vắng.`, 'warning');
        } else if (combinedSync.updated) {
            UIService.toast(`Đã cập nhật cùng trạng thái cho lớp gộp: ${combinedSync.updated}.`, 'success');
        }
        state.saving = false;
        if (teacherShiftManagerState === state && state.canEditAttendance && hadStaffingChanges) {
            const newlyAssignedIds = [...state.originalMainIds, ...state.originalSubstituteIds]
                .filter(id => !state.attendance.teacherIds.includes(id));
            state.attendance.teacherIds = Array.from(new Set([...state.originalMainIds, ...state.originalSubstituteIds]));
            state.attendance.selectedId = newlyAssignedIds[0] || state.attendance.selectedId || state.attendance.teacherIds[0] || '';
            state.initialStaffingFingerprint = teacherShiftManagerStaffingFingerprint(state);
            UIService.toast('Đã lưu phân công. Bạn có thể nhập công ngay cho nhân sự vừa thêm ở bước 3.', 'success');
            refreshAttendance = true;
        } else {
            if (teacherShiftManagerState === state) closeTeacherShiftManager(true);
            UIService.toast('Đã lưu điều phối ca và đồng bộ trạng thái GV.', 'success');
        }
    } catch (error) {
        console.error('Lỗi lưu điều phối ca:', error);
        scheduleLastMutationFailed = !staffingCommitted;
        UIService.toast(staffingCommitted
            ? 'Đã lưu ca này, nhưng chưa hoàn tất đối chiếu lớp gộp hoặc tải lại giao diện. Hãy tải lại lịch để kiểm tra.'
            : (error.message || 'Không thể lưu điều phối ca.'), staffingCommitted ? 'warning' : 'error');
    } finally {
        state.saving = false;
        if (teacherShiftManagerState === state && saveButton) {
            saveButton.disabled = false;
            saveButton.innerHTML = '<span>✓</span> Lưu điều phối ca';
        }
        if (teacherShiftManagerState === state) renderTeacherShiftManager();
    }
    // Read-only refreshes run after releasing this write's controls; an older
    // refresh must never unlock a newer save in its finally block.
    if (staffingCommitted) {
        if (refreshAttendance && teacherShiftManagerState === state) await loadAdminAttendanceEditor(state);
        await renderTable();
    }
};

// Compatibility aliases for old inline calls and cached HTML during a rolling deploy.
window.saveGVPickerResult = window.saveTeacherShiftCommand;
window.filterGVPicker = function (query) {
    if (!teacherShiftManagerState) return;
    teacherShiftManagerState.search[teacherShiftManagerState.activeTab] = query || '';
    applyTeacherRosterFilter(teacherShiftManagerState.activeTab);
};
window.toggleCBCDBadge = function () {};

window.showGVPopup = function (triggerEl, encodedList) {
    const existing = document.getElementById('gv-popup');
    if (existing) { existing.remove(); return; }
    let gvList;
    try { gvList = JSON.parse(decodeURIComponent(encodedList)); } catch { return; }
    if (!gvList || gvList.length === 0) return;
    const popup = document.createElement('div');
    popup.id = 'gv-popup';
    popup.style.cssText = 'position:fixed;background:white;border:1px solid #E5E7EB;border-radius:10px;padding:0.5rem 0.75rem;box-shadow:0 8px 24px rgba(0,0,0,0.15);z-index:9998;min-width:140px;';
    gvList.forEach(g => {
        const item = document.createElement('div');
        item.style.cssText = 'padding:0.3rem 0;font-size:0.85rem;border-bottom:1px solid #F3F4F6;';
        item.appendChild(document.createTextNode(String(g?.name || '')));
        popup.appendChild(item);
    });
    const rect = triggerEl.getBoundingClientRect();
    const top = Math.min(rect.bottom + 4, window.innerHeight - 160);
    popup.style.top = top + 'px';
    popup.style.left = Math.max(4, rect.left - 30) + 'px';
    document.body.appendChild(popup);
    setTimeout(() => document.addEventListener('click', function h() { popup.remove(); document.removeEventListener('click', h); }, { once: true }), 50);
};

// "Sao Chép Tuần" đã bỏ ở v292 (08/12/2026): sao chép biến cả tuần đích thành lịch riêng nên
// mọi chỉnh sửa sau đó ở tuần trước không còn sang tuần sau. Các tuần sau tự kế thừa lịch;
// cần kéo dài thì dùng "Kế thừa lịch", ngày đã lệch thì dùng "Lấy lịch tuần trước".

// ================= HELPERS =================

function formatDateShort(date) {
    return `${date.getDate()}/${date.getMonth() + 1}`;
}

function formatDateDayOnly(date) {
    return `${date.getDate()}/${date.getMonth() + 1}`;
}

function formatDateFull(date) {
    return `Ngày ${date.getDate()} tháng ${date.getMonth() + 1} năm ${date.getFullYear()}`;
}

function syncDatePickerValue() {
    const dateInput = document.getElementById('schedule-date-picker');
    if (dateInput) {
        const currentDate = new Date(currentWeekStart);
        currentDate.setDate(currentDate.getDate() + selectedDayIndex);
        const y = currentDate.getFullYear();
        const m = String(currentDate.getMonth() + 1).padStart(2, '0');
        const d = String(currentDate.getDate()).padStart(2, '0');
        dateInput.value = `${y}-${m}-${d}`;
    }
}

window.goToDatePickerDate = function(dateVal) {
    if (!dateVal) return;
    const selectedDate = new Date(dateVal);
    if (isNaN(selectedDate.getTime())) return;
    
    // Find its Monday (start of the week)
    const day = selectedDate.getDay();
    const diff = selectedDate.getDate() - day + (day === 0 ? -6 : 1);
    
    currentWeekStart = new Date(selectedDate);
    currentWeekStart.setDate(diff);
    currentWeekStart.setHours(0, 0, 0, 0);
    
    // Find selectedDayIndex (0 = Mon, 6 = Sun)
    selectedDayIndex = day === 0 ? 6 : day - 1;
    
    // Sync the input value
    const dateInput = document.getElementById('schedule-date-picker');
    if (dateInput) dateInput.value = dateVal;
    
    renderWeekPicker();
    renderDayTabs();
    renderTable();
};

window.filterScheduleShifts = function(filterVal) {
    currentShiftFilter = filterVal;
    renderTable();
};

// ================= VẮNG GV (Trợ lý kiểm/chỉnh Vắng phép - Vắng đột xuất) =================
// Nguồn sự thật: daily_notes/{gvId}[dateKey]. classifyAbsentChip (report.js) đọc note này:
// chứa "đột xuất/vdx" → VĐX, chứa "phép/vp" → VP, không có → VKP. Ghi đúng chuẩn text ở đây
// thì Bảng Công / tiền phạt / PDF tự khớp — không đụng vào logic lương hay dữ liệu chấm công.
//
// TỰ ĐỘNG: khi trợ lý xếp GV thay thế cho một ca, hệ thống lưu mốc giờ thao tác
// (row.gvThayTheAt) rồi so với GIỜ BẮT ĐẦU của chính ca đó:
//   - báo trước >= 24h  → Vắng phép
//   - báo trước < 24h   → Vắng đột xuất
// Chỉ ghi khi ghi chú ngày còn TRỐNG, nên đánh dấu tay của trợ lý/admin luôn được giữ nguyên
// (trợ lý thao tác chậm làm sai trạng thái thì vẫn sửa lại bằng tay được).

const AUTO_ABSENCE_LEAD_MINUTES = 24 * 60; // báo trước đủ 24h mới tính là Vắng phép

function classifyAbsenceNote(noteText) {
    const t = (noteText || '').toLowerCase().trim();
    if (!t) return null;
    if (t.includes('đột xuất') || t.includes('vdx') || t.includes('đx')) return 'VDX';
    if (t.includes('phép') || t.includes('vp') || t.includes(' p ') || t.endsWith(' p') || t.startsWith('p ')) return 'VP';
    return null; // note tự do, không phải đánh dấu vắng
}

function getShiftStartDate(dateKey, startStr) {
    if (!dateKey || !startStr) return null;
    const [y, m, d] = String(dateKey).split('-').map(Number);
    const [hh, mm] = String(startStr).split(':').map(Number);
    if ([y, m, d, hh, mm].some(v => isNaN(v))) return null;
    return new Date(y, m - 1, d, hh, mm, 0, 0);
}

// Trả về { type: 'VP'|'VDX', leadMinutes } — leadMinutes là số phút báo trước giờ vào ca.
function classifyAbsenceByLeadTime(dateKey, startStr, markedAtISO) {
    const shiftStart = getShiftStartDate(dateKey, startStr);
    if (!shiftStart || !markedAtISO) return null;
    const markedAt = new Date(markedAtISO);
    if (isNaN(markedAt.getTime())) return null;
    const leadMinutes = Math.round((shiftStart.getTime() - markedAt.getTime()) / 60000);
    return { type: leadMinutes >= AUTO_ABSENCE_LEAD_MINUTES ? 'VP' : 'VDX', leadMinutes };
}

function formatLeadTime(leadMinutes) {
    if (leadMinutes === null || leadMinutes === undefined) return '';
    const abs = Math.abs(leadMinutes);
    const h = Math.floor(abs / 60);
    const m = abs % 60;
    const txt = h > 0 ? `${h}h${m > 0 ? ` ${m}p` : ''}` : `${m}p`;
    return leadMinutes >= 0 ? `báo trước ${txt}` : `báo trễ ${txt} sau giờ vào ca`;
}

// ===== KHÔNG ĐÁNH VẮNG NGƯỜI ĐANG ĐI LÀM (quy tắc Giám đốc: một giờ một lớp) =====
// Ca có GV thay thế KHÔNG đồng nghĩa GV chính nghỉ. Kiểu hay gặp nhất là ĐỔI LỚP: lớp của
// thầy A được người khác dạy vì cùng khung giờ đó thầy A được mượn sang dạy lớp khác.
// Trước đây hệ thống cứ thấy có người dạy thay là ghi "Vắng đột xuất" vào ghi chú ngày —
// mà ghi chú ngày chính là nguồn phân loại vắng phép/đột xuất khi tính lương.

function _hmToMinutes(t) {
    const p = String(t || '').split(':');
    const h = Number(p[0]), m = Number(p[1]);
    return (isNaN(h) || isNaN(m)) ? null : h * 60 + m;
}

function _windowsOverlap(aStart, aEnd, bStart, bEnd) {
    const a1 = _hmToMinutes(aStart), a2 = _hmToMinutes(aEnd);
    const b1 = _hmToMinutes(bStart), b2 = _hmToMinutes(bEnd);
    if ([a1, a2, b1, b2].some(v => v === null)) return false;
    return a1 < b2 && b1 < a2;
}

// GV này có được xếp DẠY THAY một lớp khác trùng khung giờ không? Biết ngay lúc xếp lịch,
// không cần chờ tới giờ chấm công.
function isTeacherCoveringElsewhere(dayData, teacherId, start, end) {
    if (!dayData || !teacherId) return false;
    const sections = ['morning1', 'morning2', 'afternoon1', 'afternoon2', 'evening1', 'evening2'];
    return sections.some(sec => (dayData[sec] || []).some(r => {
        if (!r || !r.start || !r.end) return false;
        if (!_windowsOverlap(start, end, r.start, r.end)) return false;
        return getGVList(r, 'gvThayTe').some(g => g.id === teacherId);
    }));
}

// GV này có chấm công phủ lên khung giờ đó không (đi làm thật)?
async function teacherWorkedDuring(teacherId, dateKey, start, end) {
    const s = _hmToMinutes(start), e = _hmToMinutes(end);
    if (s === null || e === null) return false;
    let rec = null;
    try { rec = await DBService.getPersonalAttendance(dateKey, teacherId); } catch (err) { return false; }
    const sessions = (rec && rec.sessions) || [];
    return sessions.some(x => {
        if (!x || x.isAbsent) return false;
        const ci = x.checkIn || x.start;
        if (!ci) return false;
        const inD = new Date(ci);
        const outD = x.checkOut ? new Date(x.checkOut) : null;
        if (isNaN(inD.getTime())) return false;
        const inMin = inD.getHours() * 60 + inD.getMinutes();
        const outMin = outD && !isNaN(outD.getTime()) ? outD.getHours() * 60 + outD.getMinutes() : inMin;
        return Math.min(e, outMin) - Math.max(s, inMin) >= 10; // phủ >= 10 phút
    });
}

// Ghi đánh dấu vắng cho GV chính của ca vừa được xếp GV thay thế.
// Chỉ ghi khi ghi chú ngày còn trống → không bao giờ đè lên đánh dấu/ghi chú đã có.
async function autoMarkAbsenceForMainTeachers(row, info, dayData) {
    const verdict = classifyAbsenceByLeadTime(info.dateKey, info.start, info.markedAt);
    if (!verdict) return [];
    const canonical = verdict.type === 'VP' ? 'Vắng phép' : 'Vắng đột xuất';
    const subIds = new Set(getGVList(row, 'gvThayTe').map(g => g.id).filter(Boolean));
    const replacements = getGVList(row, 'gvThayTe');
    const marked = [];
    if (!Array.isArray(row.teacherAbsences)) row.teacherAbsences = [];

    for (const g of getGVList(row, 'gv')) {
        if (!g.id) continue;
        if (subIds.has(g.id)) continue; // vừa là GV chính vừa là người dạy thay → không vắng
        // Đổi lớp: cùng giờ đó GV đang dạy thay lớp khác → đi làm, không phải vắng.
        if (isTeacherCoveringElsewhere(dayData, g.id, info.start, row.end)) continue;
        // Đã có chấm công phủ lên khung giờ đó → đi làm, không phải vắng.
        if (await teacherWorkedDuring(g.id, info.dateKey, info.start, row.end)) continue;
        try {
            const existingIndex = row.teacherAbsences.findIndex(item =>
                String(item?.teacherId || item?.id || '') === String(g.id)
            );
            const existing = existingIndex >= 0 ? row.teacherAbsences[existingIndex] : null;
            const record = {
                ...(existing || {}),
                teacherId: g.id,
                teacherName: g.name,
                type: existing?.type || verdict.type,
                status: 'covered',
                reportedAt: existing?.reportedAt || info.markedAt,
                replacementIds: replacements.map(item => item.id).filter(Boolean),
                replacementNames: replacements.map(item => item.name).filter(Boolean),
                updatedAt: new Date().toISOString()
            };
            if (existingIndex >= 0) row.teacherAbsences[existingIndex] = record;
            else row.teacherAbsences.push(record);

            const notes = { ...(await DBService.getDailyNotes(g.id) || {}) };
            if (!(notes[info.dateKey] || '').trim()) {
                notes[info.dateKey] = existing?.type === 'VP' ? 'Vắng phép' :
                    (existing?.type === 'VDX' ? 'Vắng đột xuất' : canonical);
                await DBService.saveDailyNotes(g.id, notes);
            }
            marked.push({ id: g.id, name: g.name, type: record.type });
        } catch (e) {
            console.warn('Không tự đánh dấu vắng được cho', g.name, e);
        }
    }
    return marked;
}

function absenceStatusBadge(status, noteText) {
    if (status === 'VDX') return `<span style="background:#FFEDD5;color:#9A3412;border-radius:99px;padding:3px 10px;font-size:0.72rem;font-weight:700;">Vắng đột xuất</span>`;
    if (status === 'VP') return `<span style="background:#D1FAE5;color:#065F46;border-radius:99px;padding:3px 10px;font-size:0.72rem;font-weight:700;">Vắng phép</span>`;
    if (noteText) return `<span title="${scheduleEscapeAttr(noteText)}" style="background:#F3F4F6;color:#6B7280;border-radius:99px;padding:3px 10px;font-size:0.72rem;font-weight:600;">Có ghi chú khác</span>`;
    return `<span style="background:#F3F4F6;color:#9CA3AF;border-radius:99px;padding:3px 10px;font-size:0.72rem;font-weight:600;">Chưa đánh dấu</span>`;
}

window.openGVAbsenceModal = async function () {
    const existing = document.getElementById('gv-absence-overlay');
    if (existing) existing.remove();

    const dayDate = new Date(currentWeekStart);
    dayDate.setDate(dayDate.getDate() + selectedDayIndex);
    const dateKey = getLocalDateKey(dayDate);
    const compositeKey = getCompositeKey(dateKey);

    const overlay = document.createElement('div');
    overlay.id = 'gv-absence-overlay';
    overlay.style.cssText = 'position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.45);z-index:9999;display:flex;align-items:center;justify-content:center;padding:1rem;box-sizing:border-box;';
    overlay.onclick = e => { if (e.target === overlay) overlay.remove(); };
    overlay.innerHTML = `
<div style="background:white;border-radius:18px;max-width:760px;width:100%;box-shadow:0 20px 60px rgba(0,0,0,0.3);overflow:hidden;max-height:92vh;display:flex;flex-direction:column;">
  <div style="background:linear-gradient(135deg,#F97316,#EA580C);padding:1.1rem 1.4rem;display:flex;justify-content:space-between;align-items:center;gap:0.75rem;">
    <div style="min-width:0;">
      <h3 style="color:white;margin:0;font-size:1.15rem;font-weight:700;">Vắng GV — ${DAYS[selectedDayIndex]}, ${formatDateShort(dayDate)}</h3>
      <div style="color:rgba(255,255,255,0.9);font-size:0.75rem;margin-top:2px;">Ghi nhận nghỉ theo từng ca · có thể lưu “chưa tìm được người thay” · báo trước ≥ 24h = Vắng phép</div>
    </div>
    <button onclick="document.getElementById('gv-absence-overlay').remove()" style="background:rgba(255,255,255,0.22);border:none;color:white;width:36px;height:36px;border-radius:50%;cursor:pointer;font-size:1.2rem;flex-shrink:0;">✕</button>
  </div>
  <div id="gv-absence-list" style="padding:0.9rem 1.1rem;overflow-y:auto;flex:1;">
    <div style="text-align:center;color:#9CA3AF;padding:2rem;">Đang tải danh sách GV của ngày...</div>
  </div>
  <div style="padding:0.75rem 1.1rem;border-top:1px solid #E5E7EB;font-size:0.75rem;color:#6B7280;line-height:1.6;">
    Trạng thái nghỉ được quản lý <b>theo từng ca và từng giáo viên</b>. Mở một ca để chọn Vắng có phép, Vắng đột xuất, người dạy thay hoặc khôi phục đi dạy.
  </div>
</div>`;
    document.body.appendChild(overlay);

    // Gom GV được xếp trong ngày (GV chính + GV thay thế, mọi ca) — chỉ cơ sở đang xem
    const dayData = await DBService.getSchedule(compositeKey) || {};
    const sections = ['morning1', 'morning2', 'afternoon1', 'afternoon2', 'evening1', 'evening2'];
    const seen = new Map(); // id -> { id, name, classes, scheduledShifts, absentShifts }
    sections.forEach(sec => {
        (dayData[sec] || []).forEach((row, rowIndex) => {
            const mains = getGVList(row, 'gv');
            const subs = getGVList(row, 'gvThayTe');
            const subIds = new Set(subs.map(g => g.id).filter(Boolean));

            [...mains, ...subs].forEach(g => {
                if (!g.id) return; // không có ID thì không ghi note được — bỏ qua
                if (!seen.has(g.id)) seen.set(g.id, { id: g.id, name: g.name, classes: [], scheduledShifts: [], absentShifts: [] });
                if (row.lop && !seen.get(g.id).classes.includes(row.lop)) seen.get(g.id).classes.push(row.lop);
            });

            mains.forEach(g => {
                if (!g.id || subIds.has(g.id)) return;
                const explicit = getRowTeacherAbsence(row, g.id);
                const legacyImplicit = !Array.isArray(row.teacherAbsences) && subs.length > 0;
                const absence = explicit || (legacyImplicit ? {
                    teacherId: g.id,
                    teacherName: g.name,
                    type: classifyAbsenceByLeadTime(dateKey, row.start, row.gvThayTheAt)?.type || 'VDX',
                    status: 'covered',
                    reportedAt: row.gvThayTheAt || ''
                } : null);
                const shiftInfo = {
                    compositeKey,
                    section: sec,
                    index: rowIndex,
                    start: row.start || '',
                    end: row.end || '',
                    lop: row.lop || '',
                    subNames: subs.map(s => s.name).filter(Boolean).join(', '),
                    absence,
                    verdict: absence
                        ? { type: absence.type || 'VDX', leadMinutes: classifyAbsenceByLeadTime(dateKey, row.start, absence.reportedAt || row.gvThayTheAt)?.leadMinutes }
                        : null
                };
                seen.get(g.id).scheduledShifts.push(shiftInfo);
                if (absence) seen.get(g.id).absentShifts.push(shiftInfo);
            });
        });
    });

    const listEl = document.getElementById('gv-absence-list');
    if (!listEl) return;
    if (seen.size === 0) {
        listEl.innerHTML = '<div style="text-align:center;color:#9CA3AF;padding:2rem;">Ngày này chưa xếp GV nào (cơ sở đang xem).</div>';
        return;
    }

    // Modal danh sách chỉ đọc/điều hướng. Việc mở modal tuyệt đối không được tự ghi
    // daily_notes hoặc thay đổi lương; nguồn sự thật là teacherAbsences theo từng ca.
    const teachers = Array.from(seen.values());
    const rows = await Promise.all(teachers.map(async t => {
        let noteText = '';
        try {
            const notes = await DBService.getDailyNotes(t.id);
            noteText = (notes && notes[dateKey]) || '';
        } catch (e) { console.warn('Không đọc được ghi chú của', t.name, e); }

        // Bỏ khỏi danh sách nghi vắng những ca mà GV thực tế ĐANG LÀM VIỆC: cùng giờ đó
        // đang dạy thay lớp khác (đổi lớp), hoặc đã có chấm công phủ lên khung giờ.
        const stillAbsent = [];
        for (const s of (t.absentShifts || [])) {
            if (isTeacherCoveringElsewhere(dayData, t.id, s.start, s.end)) continue;
            if (await teacherWorkedDuring(t.id, dateKey, s.start, s.end)) continue;
            stillAbsent.push(s);
        }
        t.absentShifts = stillAbsent;

        const suggestion = pickAbsenceSuggestion(t.absentShifts);
        return { ...t, noteText, status: classifyAbsenceNote(noteText), suggestion };
    }));

    // Nhóm GV nghi vắng (có ca đã xếp người thay) lên đầu cho dễ thao tác
    const absentRows = rows.filter(r => r.absentShifts.length > 0);
    const otherRows = rows.filter(r => r.absentShifts.length === 0);

    const groupHeader = (text, color) =>
        `<div style="font-size:0.75rem;font-weight:700;color:${color};text-transform:uppercase;letter-spacing:0.03em;margin:0.5rem 0 0.35rem;">${text}</div>`;

    listEl.innerHTML =
        (absentRows.length ? groupHeader(`Có xếp GV thay thế (${absentRows.length})`, '#9A3412') + absentRows.map(t => renderGVAbsenceRow(t, dateKey)).join('') : '') +
        (otherRows.length ? groupHeader(`GV còn lại trong ngày (${otherRows.length})`, '#6B7280') + otherRows.map(t => renderGVAbsenceRow(t, dateKey)).join('') : '');
};

// Trong 1 ngày GV có thể nghỉ nhiều ca; ghi chú ngày chỉ có 1 dòng nên lấy trường hợp
// NGHIÊM HƠN (Vắng đột xuất thắng Vắng phép) để không bỏ sót vi phạm báo trễ.
function pickAbsenceSuggestion(absentShifts) {
    const verdicts = (absentShifts || []).map(s => s.verdict).filter(Boolean);
    if (verdicts.length === 0) return null;
    return verdicts.find(v => v.type === 'VDX') || verdicts[0];
}

function renderTeacherShiftAbsenceActions(t, dateKey) {
    const shifts = Array.isArray(t.scheduledShifts) ? t.scheduledShifts : [];
    if (shifts.length === 0) return '';

    return '<div style="margin-top:8px;display:flex;flex-direction:column;gap:6px;">' + shifts.map(s => {
        const label = [s.lop || 'Ca dạy', s.start && s.end ? `${s.start}–${s.end}` : ''].filter(Boolean).join(' ');
        const absence = s.absence || null;
        const replacementNames = Array.isArray(absence?.replacementNames)
            ? absence.replacementNames.filter(Boolean)
            : [];
        const covered = !!absence && replacementNames.length > 0;
        const status = absence
            ? (covered
                ? `<span style="color:#065F46;font-weight:700;">${absence.type === 'VP' ? 'Vắng có phép' : 'Vắng đột xuất'} · GV thay: ${scheduleEscapeHTML(replacementNames.join(', '))}</span>`
                : `<span style="color:#9A3412;font-weight:700;">${absence.type === 'VP' ? 'Vắng có phép' : 'Vắng đột xuất'} · Đang tìm GV thay</span>`)
            : '<span style="color:#6B7280;">Đang đi dạy</span>';

        return `<div style="background:#F9FAFB;border:1px solid #E5E7EB;border-radius:9px;padding:7px 8px;">
            <div style="font-size:0.74rem;color:#374151;font-weight:600;">${scheduleEscapeHTML(label)}</div>
            <div style="font-size:0.7rem;margin-top:2px;">${status}</div>
            <div style="display:flex;gap:5px;flex-wrap:wrap;margin-top:6px;">
                <button onclick="document.getElementById('gv-absence-overlay')?.remove();openGVPicker('${scheduleEscapeAttr(s.compositeKey)}','${scheduleEscapeAttr(s.section)}',${s.index},'gv',this)" style="padding:6px 10px;border-radius:8px;border:1px solid #6EE7B7;background:#ECFDF5;color:#047857;font-size:0.7rem;font-weight:700;cursor:pointer;">Mở bảng điều phối ca</button>
            </div>
        </div>`;
    }).join('') + '</div>';
}

window.openReplacementPickerFromAbsence = function (compositeKey, section, index) {
    document.getElementById('gv-absence-overlay')?.remove();
    openGVPicker(compositeKey, section, index, 'gvThayTe');
};

function renderGVAbsenceRow(t, dateKey) {
    const cls = t.classes.length ? `<div style="font-size:0.72rem;color:#9CA3AF;margin-top:2px;">${scheduleEscapeHTML(t.classes.join(', '))}</div>` : '';

    const shiftsHtml = renderTeacherShiftAbsenceActions(t, dateKey);

    const shiftsData = encodeURIComponent(JSON.stringify(t.absentShifts || []));
    const scheduledShiftsData = encodeURIComponent(JSON.stringify(t.scheduledShifts || []));

    return `<div id="gv-abs-row-${scheduleEscapeAttr(t.id)}" data-note="${scheduleEscapeAttr(t.noteText || '')}" data-classes="${scheduleEscapeAttr(t.classes.join(', '))}" data-shifts="${shiftsData}" data-scheduled-shifts="${scheduledShiftsData}"
        style="display:flex;align-items:flex-start;gap:0.6rem;padding:0.7rem 0.4rem;border-bottom:1px solid #F3F4F6;flex-wrap:wrap;">
        <div style="flex:1;min-width:180px;">
            <div style="font-size:0.92rem;font-weight:600;display:flex;align-items:center;gap:0.4rem;flex-wrap:wrap;">${scheduleEscapeHTML(t.name)} ${absenceStatusBadge(t.status, t.noteText)}</div>
            ${cls}
            ${shiftsHtml}
        </div>
    </div>`;
}

window.setGVAbsence = async function (teacherId, teacherName, dateKey, type) {
    const rowEl = document.getElementById(`gv-abs-row-${teacherId}`);
    const currentNote = rowEl ? (rowEl.dataset.note || '') : '';
    const canonical = type === 'VP' ? 'Vắng phép' : (type === 'VDX' ? 'Vắng đột xuất' : '');

    // An toàn dữ liệu: note ngày có thể do admin/GV ghi nội dung khác — hỏi trước khi ghi đè/xoá.
    const isPlainMark = !currentNote || classifyAbsenceNote(currentNote) !== null;
    if (type === 'CLEAR') {
        if (!currentNote) return; // không có gì để xoá
        if (!await UIService.confirm(`Xoá ghi chú ngày ${dateKey} của ${teacherName}?\n(Hiện tại: "${currentNote}")`)) return;
    } else if (!isPlainMark) {
        if (!await UIService.confirm(`${teacherName} đã có ghi chú khác ngày ${dateKey}:\n"${currentNote}"\n\nThay bằng "${canonical}"?`)) return;
    }

    try {
        // Clone để không sửa trực tiếp object trong cache; chỉ đụng đúng 1 ngày.
        const notes = { ...(await DBService.getDailyNotes(teacherId) || {}) };
        if (type === 'CLEAR') delete notes[dateKey];
        else notes[dateKey] = canonical;
        await DBService.saveDailyNotes(teacherId, notes);

        // Cập nhật lại đúng dòng trong modal (giữ nguyên phần mô tả ca đã xếp người thay)
        if (rowEl) {
            const noteText = type === 'CLEAR' ? '' : canonical;
            let absentShifts = [];
            let scheduledShifts = [];
            try { absentShifts = JSON.parse(decodeURIComponent(rowEl.dataset.shifts || '%5B%5D')); } catch (e) { absentShifts = []; }
            try { scheduledShifts = JSON.parse(decodeURIComponent(rowEl.dataset.scheduledShifts || '%5B%5D')); } catch (e) { scheduledShifts = []; }
            const t = {
                id: teacherId, name: teacherName,
                classes: (rowEl.dataset.classes || '').split(', ').filter(Boolean),
                absentShifts,
                scheduledShifts,
                noteText, status: classifyAbsenceNote(noteText)
            };
            rowEl.outerHTML = renderGVAbsenceRow(t, dateKey);
        }
    } catch (e) {
        console.error('Lỗi lưu đánh dấu vắng:', e);
        alert('Có lỗi khi lưu đánh dấu vắng: ' + (e.message || e));
    }
};

function getScheduleRows(dayData) {
    return ['morning1', 'morning2', 'afternoon1', 'afternoon2', 'evening1', 'evening2']
        .flatMap(section => (dayData?.[section] || []));
}

async function hasRemainingTeacherAbsence(dateKey, teacherId) {
    const schedules = await Promise.all(['cs1', 'cs2', 'cs3'].map(branch =>
        DBService.getSchedule(`${branch}__${dateKey}`).catch(() => ({}))
    ));
    return schedules.some(dayData => getScheduleRows(dayData).some(row => {
        if (!getGVList(row, 'gv').some(g => String(g.id) === String(teacherId))) return false;
        return Array.isArray(row.teacherAbsences)
            ? !!getRowTeacherAbsence(row, teacherId)
            : getGVList(row, 'gvThayTe').length > 0;
    }));
}

async function syncTeacherDailyAbsenceNote(teacherId, dateKey, type, restoring) {
    const notes = { ...(await DBService.getDailyNotes(teacherId) || {}) };
    const current = String(notes[dateKey] || '').trim();
    const currentType = classifyAbsenceNote(current);

    if (!restoring) {
        // Không đè ghi chú tự do. Nếu ngày đã là VĐX thì không hạ xuống VP chỉ
        // vì ca mới được báo sớm hơn.
        if (!current || currentType === 'VP') {
            notes[dateKey] = type === 'VDX' ? 'Vắng đột xuất' : 'Vắng phép';
            await DBService.saveDailyNotes(teacherId, notes);
        }
        return;
    }

    if (currentType && !(await hasRemainingTeacherAbsence(dateKey, teacherId))) {
        delete notes[dateKey];
        await DBService.saveDailyNotes(teacherId, notes);
    }
}

window.setTeacherShiftAbsence = async function (compositeKey, section, index, teacherId, encodedTeacherName, dateKey, action) {
    const teacherName = decodeURIComponent(encodedTeacherName || '');
    const dayData = await DBService.getSchedule(compositeKey);
    const row = dayData?.[section]?.[index];
    if (!row) return;
    if (!getGVList(row, 'gv').some(g => String(g.id) === String(teacherId))) {
        alert('Giáo viên không còn được xếp ở ca này. Hãy tải lại lịch.');
        return;
    }

    const shiftLabel = `${row.lop || 'Ca dạy'} ${row.start || ''}–${row.end || ''}`.trim();
    const existing = getRowTeacherAbsence(row, teacherId);
    if (action === 'PENDING' && isScheduleTimePast(compositeKey, row.start)) {
        alert('Ca đã bắt đầu hoặc đã qua. Chỉ có thể ghi nhận báo nghỉ sớm cho ca chưa diễn ra.');
        return;
    }

    const confirmed = await UIService.confirm(action === 'RESTORE'
        ? `Khôi phục ${shiftLabel} cho ${teacherName}?\n\nNếu ca này chỉ có một người báo nghỉ, GV thay thế đã xếp cũng sẽ được gỡ khỏi ca.`
        : `Ghi nhận ${teacherName} báo nghỉ ${shiftLabel}?\n\nTrạng thái sẽ là “Chưa tìm được người thay” và có thể khôi phục bất cứ lúc nào.`);
    if (!confirmed) return;

    try {
        const nowISO = new Date().toISOString();
        if (!Array.isArray(row.teacherAbsences)) row.teacherAbsences = [];

        if (action === 'RESTORE') {
            row.teacherAbsences = row.teacherAbsences.filter(item =>
                String(item?.teacherId || item?.id || '') !== String(teacherId)
            );
            if (row.teacherAbsences.length === 0) {
                row.gvThayTeList = [];
                row.gvThayTheList = [];
                row.gvThayThe = '';
                row.gvThayTheId = '';
                row.gvThayTe = '';
                row.gvThayTeId = '';
                row.gvThayTheAt = '';
            }
            await DBService.saveSchedule(compositeKey, dayData);
            await syncTeacherDailyAbsenceNote(teacherId, dateKey, existing?.type || 'VP', true);
            UIService.toast(`Đã khôi phục ca cho ${teacherName}.`, 'success');
        } else {
            const verdict = classifyAbsenceByLeadTime(dateKey, row.start, nowISO) || { type: 'VP' };
            row.teacherAbsences.push({
                teacherId,
                teacherName,
                type: verdict.type,
                status: 'pending',
                reportedAt: nowISO,
                reportedById: localStorage.getItem('currentUserId') || '',
                reportedByName: localStorage.getItem('userFullName') || localStorage.getItem('currentUser') || '',
                replacementIds: [],
                replacementNames: [],
                updatedAt: nowISO
            });
            await DBService.saveSchedule(compositeKey, dayData);
            await syncTeacherDailyAbsenceNote(teacherId, dateKey, verdict.type, false);
            UIService.toast(`${teacherName}: đã lưu “Chưa tìm được người thay”.`, 'success');
        }

        await renderTable();
        await openGVAbsenceModal();
    } catch (error) {
        console.error('Lỗi cập nhật nghỉ theo ca:', error);
        alert('Không thể cập nhật trạng thái nghỉ: ' + (error.message || error));
    }
};

// Rolling-deploy compatibility: old cached buttons may still call the former
// quick actions. Route them into the canonical per-shift controller so every
// VP/VĐX/restoration change uses the same transaction, mapping and audit trail.
window.setGVAbsence = async function () {
    if (typeof UIService !== 'undefined') {
        UIService.toast('Trạng thái nghỉ được quản lý theo từng ca dạy.', 'info');
    }
    return openGVAbsenceModal();
};

window.setTeacherShiftAbsence = async function (compositeKey, section, index) {
    document.getElementById('gv-absence-overlay')?.remove();
    return openGVPicker(compositeKey, section, index, 'gv');
};
