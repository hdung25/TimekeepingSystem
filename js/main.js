window.__TDT_CORE_BOOTSTRAP_STARTED__ = true;
function signalCoreBootstrapReady() {
    if (window.__TDT_CORE_BOOTSTRAP_READY__) return;
    window.__TDT_CORE_BOOTSTRAP_READY__ = true;
    if (typeof window.dispatchEvent === 'function' && typeof Event === 'function') {
        window.dispatchEvent(new Event('tdt:app-core-ready'));
    }
}

const APP_VERSION = '20260921-meeting-review-v2';

// Quyền truy cập và loại công việc tính lương là hai khái niệm riêng.
// Trợ lý cấp cao có quyền hỗ trợ Admin nhưng mặc định làm việc như Tiếp tân;
// chỉ tính lương dạy khi hồ sơ có thêm một vai trò dạy học riêng.
if (!window.RolePolicy) {
    const receptionistRoles = new Set([
        'receptionist', 'receptionist_assistant', 'receptionist_lead',
        'receptionist_staff', 'tiep-tan', 'tiep_tan', 'senior_assistant',
        'office_staff', 'van-phong', 'van_phong'
    ]);
    const officeRoles = new Set(['office_staff', 'van-phong', 'van_phong']);
    const teachingRoles = new Set([
        'teacher', 'giao-vien', 'giao_vien', 'teaching_assistant',
        'assistant', 'staff', 'tro-giang', 'tro_giang'
    ]);
    const managementRoles = new Set(['admin', 'senior_assistant']);
    const getRoles = value => {
        if (Array.isArray(value)) return value.map(String);
        if (typeof value === 'string') return [value];
        if (!value) return [];
        if (Array.isArray(value.roles) && value.roles.length) return value.roles.map(String);
        return value.role ? [String(value.role)] : [];
    };
    const hasAny = (value, roleSet) => getRoles(value)
        .some(role => roleSet.has(String(role || '').trim()));

    window.RolePolicy = Object.freeze({
        getRoles,
        hasManagementAccess: value => hasAny(value, managementRoles),
        hasReceptionistEmploymentRole: value => hasAny(value, receptionistRoles),
        hasOfficeEmploymentRole: value => hasAny(value, officeRoles),
        hasTeachingEmploymentRole: value => hasAny(value, teachingRoles)
    });
}

// Bộ icon SVG nội tuyến (nét lucide) dùng cho giao diện thay emoji: hiển thị giống nhau trên
// mọi điện thoại, không phụ thuộc thư viện icon tải chậm từ CDN.
const TDT_ICON_PATHS = Object.freeze({
    menu: '<line x1="4" x2="20" y1="6" y2="6"/><line x1="4" x2="20" y1="12" y2="12"/><line x1="4" x2="20" y1="18" y2="18"/>',
    x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    home: '<path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/>',
    clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
    calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>',
    clipboard: '<path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><rect x="8" y="2" width="8" height="4" rx="1"/>',
    report: '<rect x="4" y="2" width="16" height="20" rx="2"/><line x1="8" y1="6" x2="16" y2="6"/><line x1="16" y1="10" x2="16" y2="18"/><line x1="8" y1="10" x2="12" y2="10"/><line x1="8" y1="14" x2="12" y2="14"/><line x1="8" y1="18" x2="12" y2="18"/>',
    users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    history: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/>',
    briefcase: '<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>',
    bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
    bellOff: '<path d="M8.7 3A6 6 0 0 1 18 8a21.3 21.3 0 0 0 .6 5"/><path d="M17 17H3s3-2 3-9a4.67 4.67 0 0 1 .3-1.7"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/><path d="m2 2 20 20"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    checkCircle: '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>',
    alert: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
    info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
    share: '<path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><polyline points="16 6 12 2 8 6"/><line x1="12" x2="12" y1="2" y2="15"/>',
    plusSquare: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M8 12h8"/><path d="M12 8v8"/>',
    external: '<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
    key: '<circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6"/><path d="m15.5 7.5 3 3L22 7l-3-3"/>',
    pie: '<path d="M21.21 15.89A10 10 0 1 1 8 2.83"/><path d="M22 12A10 10 0 0 0 12 2v10z"/>',
    trending: '<polyline points="22 7 13.5 15.5 8.5 10.5 2 17"/><polyline points="16 7 22 7 22 13"/>',
    chevronRight: '<path d="m9 18 6-6-6-6"/>',
    mapPin: '<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
    door: '<path d="M13 4h3a2 2 0 0 1 2 2v14"/><path d="M2 20h3"/><path d="M13 20h9"/><path d="M10 12v.01"/><path d="M13 4.562v16.157a1 1 0 0 1-1.242.97L5 20V5.562a2 2 0 0 1 1.515-1.94l4-1A2 2 0 0 1 13 4.561Z"/>',
    flag: '<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" x2="4" y1="22" y2="15"/>',
    pin: '<line x1="12" x2="12" y1="17" y2="22"/><path d="M5 17h14v-1.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6h1a2 2 0 0 0 0-4H8a2 2 0 0 0 0 4h1v4.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24Z"/>',
    timer: '<line x1="10" x2="14" y1="2" y2="2"/><line x1="12" x2="15" y1="14" y2="11"/><circle cx="12" cy="14" r="8"/>',
    star: '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>',
    pencil: '<path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/><path d="m15 5 4 4"/>',
    note: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>',
    logIn: '<path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><polyline points="10 17 15 12 10 7"/><line x1="15" x2="3" y1="12" y2="12"/>',
    logOut: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" x2="9" y1="12" y2="12"/>',
    wifiOff: '<path d="M12 20h.01"/><path d="M8.5 16.43a5 5 0 0 1 7 0"/><path d="M2 8.82a15 15 0 0 1 4.17-2.65"/><path d="M10.66 5c4.01-.36 8.14.9 11.34 3.76"/><path d="M16.85 11.25a10 10 0 0 1 2.22 1.68"/><path d="M5 13a10 10 0 0 1 5.24-2.76"/><path d="m2 2 20 20"/>'
});
function tdtIcon(name, size = 20, extraClass = '') {
    const body = TDT_ICON_PATHS[name];
    if (!body) return '';
    const px = Number(size) || 20;
    return `<svg class="ui-icon${extraClass ? ' ' + extraClass : ''}" width="${px}" height="${px}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`;
}
window.tdtIcon = tdtIcon;

(function setupAppAutoUpdate() {
    if (!('serviceWorker' in navigator)) return;

    let refreshing = false;
    let formEdited = false;
    const hasPendingWrite = () => window.__attendanceCheckInPending || window.__attendanceCheckOutPending || window.__autoCheckoutPending ||
        window.__adminPayrollSavePending || window.__classClosurePending ||
        window.__payrollWritePending || window.__scheduleMutationPending;
    // A cache update must not discard a payroll/schedule draft or interrupt
    // a check-in transaction. The new worker is installed; reload can wait.
    document.addEventListener('input', () => { formEdited = true; }, true);
    document.addEventListener('change', () => { formEdited = true; }, true);
    const reloadOnceForVersion = (announcedVersion = APP_VERSION) => {
        if (refreshing) return;
        const reloadKey = 'tdt-app-reloaded-version';
        // Dùng version DO service worker thông báo. Trước đây chỉ so APP_VERSION
        // đang chạy nên tab cũ có thể bỏ qua chính bản cập nhật mới cần tải.
        const targetVersion = String(announcedVersion || APP_VERSION);
        try { if (sessionStorage.getItem(reloadKey) === targetVersion) return; } catch (_) { /* restricted storage */ }

        if (formEdited || hasPendingWrite()) {
            let notice = document.getElementById('app-update-ready');
            if (!notice) {
                notice = document.createElement('button');
                notice.id = 'app-update-ready';
                notice.type = 'button';
                notice.textContent = 'Có bản mới · Lưu xong rồi bấm tải lại';
                notice.style.cssText = 'position:fixed;bottom:12px;left:12px;z-index:9999;padding:12px;border:0;border-radius:8px;background:#047857;color:white;max-width:calc(100vw - 24px)';
                notice.onclick = () => {
                    if (hasPendingWrite()) return;
                    window.location.reload();
                };
                document.body?.appendChild(notice);
            }
            return;
        }

        refreshing = true;
        try { sessionStorage.setItem(reloadKey, targetVersion); } catch (_) { /* restricted storage */ }
        window.location.reload();
    };

    navigator.serviceWorker.addEventListener('controllerchange', () => reloadOnceForVersion());
    navigator.serviceWorker.addEventListener('message', event => {
        if (event.data && event.data.type === 'APP_UPDATED') {
            reloadOnceForVersion(event.data.version);
        }
    });

    window.addEventListener('load', () => {
        navigator.serviceWorker.getRegistration()
            .then(registration => {
                if (registration) return registration.update();
            })
            .catch(err => console.warn('Service worker update check failed:', err));
    });
})();

// Main Logic for Timekeeping System

function parseRoles(roleStr) {
    try {
        const parsed = JSON.parse(roleStr);
        return Array.isArray(parsed) ? parsed : [parsed];
    } catch(e) {
        return roleStr ? [roleStr] : [];
    }
}
function hasRole(roleStr, targetRole) {
    return parseRoles(roleStr).includes(targetRole);
}
function hasAnyRole(roleStr, targetRoles) {
    return parseRoles(roleStr).some(r => targetRoles.includes(r));
}

const AUTH_SESSION_STORAGE_KEYS = Object.freeze([
    'currentUser',
    'currentRole',
    'currentUserId',
    'currentAuthUid',
    'userFullName',
    'currentUserName'
]);

function clearAuthSessionStorage() {
    AUTH_SESSION_STORAGE_KEYS.forEach(key => localStorage.removeItem(key));
}
window.clearAuthSessionStorage = clearAuthSessionStorage;

function persistAuthenticatedSession(user, authUid) {
    const username = String(user?.username || '').trim();
    const userId = String(user?.id || '').trim();
    const resolvedAuthUid = String(authUid || user?.authUid || '').trim();
    if (!username || !userId || !resolvedAuthUid) {
        throw new Error('Không thể lưu phiên đăng nhập vì thiếu định danh tài khoản.');
    }

    const roles = Array.isArray(user?.roles) && user.roles.length
        ? user.roles.map(role => String(role || '').trim()).filter(Boolean)
        : [String(user?.role || 'staff').trim() || 'staff'];
    const uniqueRoles = [...new Set(roles)];
    const displayName = String(user?.name || user?.username || '').trim();

    localStorage.setItem('currentUser', username);
    localStorage.setItem('currentRole', uniqueRoles.length === 1
        ? uniqueRoles[0]
        : JSON.stringify(uniqueRoles));
    localStorage.setItem('currentUserId', userId);
    localStorage.setItem('currentAuthUid', resolvedAuthUid);
    localStorage.setItem('userFullName', displayName);
    // Older reporting/audit code reads this alias.
    localStorage.setItem('currentUserName', displayName);
}

async function signOutAndClearSession() {
    try {
        const primaryAuth = window.auth
            || (typeof firebase !== 'undefined' && firebase.auth ? firebase.auth() : null);
        if (primaryAuth) await primaryAuth.signOut();
    } catch (error) {
        console.warn('Không thể xác nhận đăng xuất Firebase:', error);
    } finally {
        clearAuthSessionStorage();
    }
}

// Chỉ lỗi KẾT NỐI mới được coi là tạm thời. Mọi lỗi xác thực/hồ sơ (sai UID, hồ sơ không khớp,
// thiếu phân quyền…) vẫn đăng xuất như cũ.
function isTransientSessionVerificationError(error) {
    const code = String(error?.code || '').toLowerCase();
    const message = String(error?.message || '').toLowerCase();
    if (['unavailable', 'deadline-exceeded', 'resource-exhausted', 'auth/network-request-failed', 'auth/database-unavailable'].includes(code)) return true;
    if (code.startsWith('auth/') || code === 'permission-denied' || code === 'unauthenticated') return false;
    return (typeof navigator !== 'undefined' && navigator.onLine === false) ||
        message.includes('client is offline') || message.includes('network');
}

function showSessionRetryScreen() {
    if (document.getElementById('session-retry-screen')) return;
    const screen = document.createElement('div');
    screen.id = 'session-retry-screen';
    screen.className = 'session-retry-screen';
    screen.setAttribute('role', 'alert');
    screen.innerHTML = `<div class="session-retry-card">
        <div class="session-retry-icon">${tdtIcon('wifiOff', 28)}</div>
        <h2>Chưa kết nối được máy chủ</h2>
        <p>Mạng đang yếu hoặc máy chủ đang bận. Bạn vẫn đang đăng nhập — kiểm tra Wifi/4G rồi bấm Thử lại.</p>
        <button type="button" class="btn btn-primary">Thử lại</button>
    </div>`;
    screen.querySelector('button').addEventListener('click', () => window.location.reload());
    document.body.appendChild(screen);
    window.addEventListener('online', () => window.location.reload(), { once: true });
}

let loginInFlight = false;
let logoutInFlight = false;

// SELF-XSS WARNING
console.log("%cDừng lại!", "color: red; font-size: 50px; font-weight: bold; text-shadow: 1px 1px 5px black;");
console.log("%cĐây là tính năng của trình duyệt dành cho các nhà phát triển. Nếu ai đó bảo bạn sao chép-dán nội dung nào đó vào đây để bật một tính năng hoặc 'hack' tài khoản của người khác, thì đó là hành vi lừa đảo và sẽ khiến họ có thể truy cập vào tài khoản của bạn.", "font-size: 18px; color: #333;");


async function loadDashboardStats() {
    // Only run on admin page (where stats exist)
    const elTotalUsers = document.getElementById('stat-total-users');
    // If element doesn't exist, we are likely not on admin.html
    if (!elTotalUsers) return;

    try {
        // Show loading state if needed, or keep "..."
        if (typeof DBService === 'undefined' || typeof DBService.getDashboardStats !== 'function') {
            console.warn("DBService not ready");
            return;
        }

        const stats = await DBService.getDashboardStats();

        // Update DOM
        if (elTotalUsers) elTotalUsers.innerText = stats.totalUsers || 0;

        const activeToday = document.getElementById('stat-active-today');
        if (activeToday) activeToday.innerText = stats.checkedInCount || 0;

        // Render Recent Activity
        const tbody = document.getElementById('recent-activity-body');
        if (tbody && stats.recentActivity) {
            if (stats.recentActivity.length === 0) {
                tbody.innerHTML = '<tr><td colspan="3" style="text-align:center; padding: 1rem; color: var(--text-muted);">Chưa có hoạt động hôm nay</td></tr>';
            } else {
                tbody.innerHTML = stats.recentActivity.map(act => {
                    const timeStr = new Date(act.time).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });

                    let statusColor = 'var(--text-color)';
                    if (act.status === 'Đúng giờ') statusColor = 'var(--secondary-color)';
                    if (act.status === 'Đang làm việc') statusColor = 'var(--primary-color)';
                    if (act.status === 'Hết ca theo lịch') statusColor = '#059669';

                    return `
                        <tr style="border-bottom: 1px solid var(--border-color);">
                            <td style="padding: 1rem 0;">${act.user}</td>
                            <td style="padding: 1rem 0;">${timeStr}</td>
                            <td style="padding: 1rem 0; color: ${statusColor}; font-weight: 500;">${act.status}</td>
                        </tr>
                    `;
                }).join('');
            }
        }
    } catch (e) {
        console.error("Failed to load dashboard stats", e);
        if (elTotalUsers) elTotalUsers.innerText = '-';
        const activeToday = document.getElementById('stat-active-today');
        if (activeToday) activeToday.innerText = '-';
        const tbody = document.getElementById('recent-activity-body');
        if (tbody) tbody.innerHTML = '<tr><td colspan="3" style="text-align:center; padding: 1rem; color: #EF4444;">Lỗi tải dữ liệu: ' + e.message + '</td></tr>';
    }

    // Also load unregistered alerts
    loadUnregisteredAlerts();
}

async function loadUnregisteredAlerts() {
    const container = document.getElementById('unregistered-alerts-body');
    const badge = document.getElementById('alert-count-badge');
    if (!container) return;

    try {
        // Fetch tăng ca + sớm 10p pending song song
        const [overtimeRequests, bonus10Requests] = await Promise.all([
            DBService.getPendingOvertimeRequests().catch(() => []),
            DBService.getPendingBonus10Requests().catch(() => [])
        ]);

        const totalCount = overtimeRequests.length + bonus10Requests.length;

        if (totalCount === 0) {
            container.innerHTML = `<p style="color: var(--text-muted); text-align: center; padding: 1rem; display:flex; align-items:center; justify-content:center; gap:6px;">${window.getIconHtml('check-circle', {width: '18', height: '18'})} Không có yêu cầu nào chờ duyệt.</p>`;
            if (badge) badge.style.display = 'none';
            return;
        }

        if (badge) {
            badge.innerText = totalCount;
            badge.style.display = 'inline';
        }

        let html = '';

        // Render Sớm 10p requests
        bonus10Requests.forEach(req => {
            html += `
                <div style="display:flex;justify-content:space-between;align-items:center;padding:0.75rem;border-bottom:1px solid var(--border-color);background:#F5F3FF;">
                    <div>
                        <span style="background:#7C3AED;color:white;padding:3px 6px;border-radius:4px;font-size:0.75rem;font-weight:700;margin-right:0.5rem;display:inline-flex;align-items:center;gap:3px;">${window.getIconHtml('star', {width: '12', height: '12'})} SỚM 10P</span>
                        <strong>${req.staffName || 'N/A'}</strong>
                        <span style="color:var(--text-muted);margin-left:0.5rem;">Ngày ${req.dateKey || ''}</span>
                    </div>
                    <div style="display:flex;gap:0.5rem;">
                        <button class="btn" onclick="rejectBonus10FromDashboard('${req.id}', this)"
                            style="background:#FEE2E2;color:#DC2626;border:1px solid #FECACA;padding:0.4rem 0.75rem;font-size:0.85rem;cursor:pointer;border-radius:4px;display:inline-flex;align-items:center;">
                            ${window.getIconHtml('x-circle', {width: '14', height: '14', style: 'display:inline-block; vertical-align:middle; margin-right:3px;'})} Từ Chối
                        </button>
                        <button class="btn" onclick="approveBonus10FromDashboard('${req.id}', '${req.staffId}', '${req.dateKey}', '${req.sessionId || ''}', this)"
                            style="background:#10B981;color:white;border:none;padding:0.4rem 0.75rem;font-size:0.85rem;cursor:pointer;border-radius:4px;display:inline-flex;align-items:center;">
                            ${window.getIconHtml('check-circle', {width: '14', height: '14', style: 'display:inline-block; vertical-align:middle; margin-right:3px;'})} Duyệt
                        </button>
                        <a href="bao-cao.html?staffId=${req.staffId}&date=${req.dateKey}" class="btn"
                            style="background:#7C3AED;color:white;padding:0.4rem 0.75rem;font-size:0.85rem;text-decoration:none;border-radius:4px;display:inline-flex;align-items:center;">
                            Xem
                        </a>
                    </div>
                </div>
            `;
        });

        // Render Tăng ca requests
        overtimeRequests.forEach(ot => {
            html += `
                <div style="display:flex;justify-content:space-between;align-items:center;padding:0.75rem;border-bottom:1px solid var(--border-color);background:#FFFBEB;">
                    <div>
                        <span style="background:#F59E0B;color:white;padding:3px 6px;border-radius:4px;font-size:0.75rem;font-weight:700;margin-right:0.5rem;display:inline-flex;align-items:center;gap:3px;">${window.getIconHtml('clock', {width: '12', height: '12'})} TĂNG CA</span>
                        <strong>${ot.staffName || 'N/A'}</strong>
                        <span style="color:var(--text-muted);margin-left:0.5rem;">Ngày ${ot.dateKey} — +${ot.duration}</span>
                    </div>
                    <div style="display:flex;gap:0.5rem;">
                        <button class="btn" onclick="rejectOvertimeFromDashboard('${ot.id}', this)"
                            style="background:#FEE2E2;color:#DC2626;border:1px solid #FECACA;padding:0.4rem 0.75rem;font-size:0.85rem;cursor:pointer;border-radius:4px;display:inline-flex;align-items:center;">
                            ${window.getIconHtml('x-circle', {width: '14', height: '14', style: 'display:inline-block; vertical-align:middle; margin-right:3px;'})} Từ Chối
                        </button>
                        <button class="btn" onclick="approveOvertimeFromDashboard('${ot.id}', this)"
                            style="background:#10B981;color:white;border:none;padding:0.4rem 0.75rem;font-size:0.85rem;cursor:pointer;border-radius:4px;display:inline-flex;align-items:center;">
                            ${window.getIconHtml('check-circle', {width: '14', height: '14', style: 'display:inline-block; vertical-align:middle; margin-right:3px;'})} Duyệt
                        </button>
                        <a href="bao-cao.html?staffId=${ot.staffId}&date=${ot.dateKey}" class="btn"
                            style="background:#F59E0B;color:white;padding:0.4rem 0.75rem;font-size:0.85rem;text-decoration:none;border-radius:4px;display:inline-flex;align-items:center;">
                            Xem
                        </a>
                    </div>
                </div>
            `;
        });

        container.innerHTML = html;

    } catch (e) {
        console.warn('[Alerts] Error loading:', e);
        container.innerHTML = '<p style="color:var(--text-muted);text-align:center;padding:1rem;">Không tải được yêu cầu.</p>';
    }
}

// Auto-refresh alerts every 30 seconds on admin dashboard
if (document.getElementById('unregistered-alerts-body')) {
    setInterval(() => loadUnregisteredAlerts(), 30000);
}

window.resolveAlertBtn = async function (alertId, btn) {
    if (btn) btn.disabled = true;
    const adminName = localStorage.getItem('userFullName') || localStorage.getItem('currentUser') || 'Admin';
    try {
        await DBService.resolveAlert(alertId, adminName);
        // Reload alerts (await để đảm bảo refresh sau khi Firestore write xong)
        await loadUnregisteredAlerts();
    } catch (e) {
        alert("Lỗi: " + e.message);
        if (btn) btn.disabled = false;
    }
};

window.rejectOvertimeFromDashboard = async function(requestId, btn) {
    if (btn) btn.disabled = true;
    const adminName = localStorage.getItem('userFullName') || localStorage.getItem('currentUser') || 'Admin';
    try {
        await DBService.rejectOvertimeRequest(requestId, adminName);
        await loadUnregisteredAlerts(); // await để đảm bảo refresh sau khi Firestore write xong
        if (typeof UIService !== 'undefined') UIService.toast('Đã từ chối yêu cầu tăng ca.', 'info');
    } catch(e) {
        if (btn) btn.disabled = false;
        if (typeof UIService !== 'undefined') UIService.toast('Lỗi: ' + e.message, 'error');
    }
};

window.approveOvertimeFromDashboard = async function(requestId, btn) {
    if (btn) btn.disabled = true;
    const adminName = localStorage.getItem('userFullName') || localStorage.getItem('currentUser') || 'Admin';
    try {
        await DBService.approveOvertimeRequest(requestId, adminName);
        await loadUnregisteredAlerts();
        if (typeof UIService !== 'undefined') UIService.toast('Đã duyệt yêu cầu tăng ca.', 'success');
    } catch(e) {
        if (btn) btn.disabled = false;
        if (typeof UIService !== 'undefined') UIService.toast('Lỗi: ' + e.message, 'error');
    }
};

function chooseBonus10ApprovalCandidate(candidates) {
    return new Promise(resolve => {
        const items = Array.isArray(candidates) ? candidates : [];
        if (items.length === 0) return resolve('');

        const backdrop = document.createElement('div');
        backdrop.className = 'custom-modal-backdrop';
        backdrop.innerHTML = `
            <div class="custom-modal-box" style="max-width:520px;">
                <h3 style="margin-bottom:0.5rem;color:var(--primary-color);">Chọn đúng ca để duyệt +10 phút</h3>
                <p style="color:var(--text-muted);margin-bottom:0.9rem;line-height:1.45;">
                    Yêu cầu cũ chưa lưu mã ca. Hãy đối chiếu giờ và môn trước khi cộng vào lương.
                </p>
                <select id="bonus10-legacy-target-select" class="table-select" style="width:100%;margin-bottom:1rem;"></select>
                <div class="custom-modal-actions">
                    <button type="button" class="btn bonus10-cancel" style="background:#E5E7EB;color:#374151;">Hủy bỏ</button>
                    <button type="button" class="btn btn-primary bonus10-confirm">Duyệt ca đã chọn</button>
                </div>
            </div>`;
        const select = backdrop.querySelector('#bonus10-legacy-target-select');
        items.forEach(candidate => {
            const option = document.createElement('option');
            option.value = String(candidate.targetShiftKey || '');
            const subject = candidate.className || candidate.subjectName || 'Chưa rõ môn';
            const branch = String(candidate.branch || '').toUpperCase();
            option.textContent = `${candidate.classStart || '??:??'}–${candidate.classEnd || '??:??'} · ${subject}` +
                (branch ? ` · ${branch}` : '');
            select.appendChild(option);
        });
        document.body.appendChild(backdrop);

        const close = value => {
            backdrop.remove();
            resolve(value || '');
        };
        backdrop.querySelector('.bonus10-confirm').onclick = () => close(select.value);
        backdrop.querySelector('.bonus10-cancel').onclick = () => close('');
        backdrop.onclick = event => {
            if (event.target === backdrop) close('');
        };
    });
}

window.approveBonus10FromDashboard = async function(requestId, staffId, dateKey, sessionId, btn) {
    if (btn) btn.disabled = true;
    const adminName = localStorage.getItem('userFullName') || localStorage.getItem('currentUser') || 'Admin';
    try {
        await DBService.approveBonus10Request(requestId, adminName, staffId, dateKey, sessionId);
        await loadUnregisteredAlerts();
        if (typeof UIService !== 'undefined') UIService.toast('Đã duyệt yêu cầu sớm 10p.', 'success');
    } catch(e) {
        if (e?.code === 'bonus10/ambiguous-legacy-target' && Array.isArray(e.candidates) && e.candidates.length > 1) {
            const selectedTarget = await chooseBonus10ApprovalCandidate(e.candidates);
            if (!selectedTarget) {
                if (btn) btn.disabled = false;
                return;
            }
            try {
                await DBService.approveBonus10Request(
                    requestId, adminName, staffId, dateKey, sessionId, selectedTarget
                );
                await loadUnregisteredAlerts();
                if (typeof UIService !== 'undefined') UIService.toast('Đã duyệt đúng ca sớm 10p đã chọn.', 'success');
                return;
            } catch (selectedError) {
                e = selectedError;
            }
        }
        if (btn) btn.disabled = false;
        if (typeof UIService !== 'undefined') UIService.toast('Lỗi: ' + e.message, 'error');
    }
};

window.rejectBonus10FromDashboard = async function(requestId, btn) {
    if (btn) btn.disabled = true;
    const adminName = localStorage.getItem('userFullName') || localStorage.getItem('currentUser') || 'Admin';
    try {
        await DBService.rejectBonus10Request(requestId, adminName);
        await loadUnregisteredAlerts();
        if (typeof UIService !== 'undefined') UIService.toast('Đã từ chối yêu cầu sớm 10p.', 'info');
    } catch(e) {
        if (btn) btn.disabled = false;
        if (typeof UIService !== 'undefined') UIService.toast('Lỗi: ' + e.message, 'error');
    }
};

// DEDUPLICATE bonus10_requests — Chạy từ console trên bất kỳ trang nào:
// window._deduplicateBonus10Requests()
window._deduplicateBonus10Requests = async function () {
    try {
        console.log('[Dedup] Đang tải danh sách bonus10 pending...');
        const snap = await db.collection('bonus10_requests')
            .where('status', '==', 'pending')
            .get();
        if (snap.empty) {
            console.log('[Dedup] ✅ Không có pending nào cần kiểm tra.');
            return;
        }
        const seen = new Map();
        const toDelete = [];
        snap.docs.forEach(doc => {
            const d = doc.data();
            const key = `${d.staffId}_${d.dateKey}_${d.sessionId}`;
            if (seen.has(key)) toDelete.push(doc.ref);
            else seen.set(key, doc.id);
        });
        if (toDelete.length === 0) {
            console.log('[Dedup] ✅ Không có bản ghi trùng nào. Dữ liệu sạch!');
            return;
        }
        console.log(`[Dedup] Tìm thấy ${toDelete.length} bản duplicate. Đang xóa...`);
        const batch = db.batch();
        toDelete.forEach(ref => batch.delete(ref));
        await batch.commit();
        console.log(`[Dedup] ✅ Đã xóa ${toDelete.length} bản trùng lặp! Reload trang để thấy kết quả.`);
    } catch (e) {
        console.error('[Dedup] ❌ Lỗi:', e);
    }
};

// DEDUPLICATE overtime_requests — Chạy từ console: window._deduplicateOvertimeRequests()
window._deduplicateOvertimeRequests = async function () {
    try {
        console.log('[Dedup-OT] Đang tải danh sách overtime pending...');
        const snap = await db.collection('overtime_requests')
            .where('status', '==', 'pending')
            .get();
        if (snap.empty) {
            console.log('[Dedup-OT] ✅ Không có pending nào cần kiểm tra.');
            return;
        }
        console.log(`[Dedup-OT] Tổng pending: ${snap.size}`);
        const seen = new Map();
        const toDelete = [];
        snap.docs.forEach(doc => {
            const d = doc.data();
            const key = `${d.staffId}_${d.dateKey}_${d.sessionId}`;
            if (seen.has(key)) toDelete.push(doc.ref);
            else seen.set(key, doc.id);
        });
        if (toDelete.length === 0) {
            console.log('[Dedup-OT] ✅ Không có bản ghi trùng nào. Dữ liệu sạch!');
            return;
        }
        console.log(`[Dedup-OT] Tìm thấy ${toDelete.length} bản duplicate. Đang xóa...`);
        const batch = db.batch();
        toDelete.forEach(ref => batch.delete(ref));
        await batch.commit();
        console.log(`[Dedup-OT] ✅ Đã xóa ${toDelete.length} bản trùng! Reload trang để thấy kết quả.`);
    } catch (e) {
        console.error('[Dedup-OT] ❌ Lỗi:', e);
    }
};

document.addEventListener('DOMContentLoaded', async () => {
    // Login Handling
    const loginForm = document.getElementById('login-form');
    if (loginForm) {
        console.log('Timekeeping System Loaded (Login Page)');
        loginForm.addEventListener('submit', handleLogin);
        signalCoreBootstrapReady();
        resumeSavedSession();
    } else {
        // Wait for Firebase Auth to restore session (critical for Firestore permissions)
        let firebaseUser = null;
        if (window.waitAuth) {
            firebaseUser = await window.waitAuth();
        } else if (window.auth) {
            firebaseUser = window.auth.currentUser;
        }

        let currentUser = localStorage.getItem('currentUser');
        const currentUserId = localStorage.getItem('currentUserId');

        // AUTH GUARD: a browser role/user id is only a cache. Resolve the
        // profile again through the authenticated UID before rendering.
        if (!firebaseUser && currentUser && currentUserId && window.__tdtAuthRestorePending) {
            // Mạng chậm: Firebase chưa khôi phục xong phiên sau 15 giây. Trước đây nhánh dưới
            // đăng xuất HẲN nhân viên (lý do nhiều người phải nhập lại mật khẩu). Nay chờ kết quả
            // thật: còn phiên → tải lại trang; hết phiên thật → về trang đăng nhập như cũ.
            console.warn('Auth restore is slow; waiting instead of signing out.');
            showSessionRetryScreen();
            window.addEventListener('tdt:auth-restored', async event => {
                if (event.detail?.user) { window.location.reload(); return; }
                await signOutAndClearSession();
                window.location.replace('index.html');
            }, { once: true });
            return;
        }
        if (!currentUser || !currentUserId || !firebaseUser) {
            console.warn("Auth session missing or mismatched. Redirecting to login.");
            await signOutAndClearSession();
            window.location.replace('index.html');
            return;
        }

        try {
            if (typeof DBService === 'undefined'
                || typeof DBService.getAuthenticatedProfile !== 'function') {
                throw new Error('Dịch vụ xác thực hồ sơ chưa sẵn sàng.');
            }

            const verifiedProfile = await DBService.getAuthenticatedProfile(firebaseUser, {
                userId: currentUserId,
                username: currentUser
            });
            const storedAuthUid = localStorage.getItem('currentAuthUid');
            if (storedAuthUid && storedAuthUid !== firebaseUser.uid) {
                throw new Error('UID Firebase không khớp phiên đã lưu.');
            }

            persistAuthenticatedSession(verifiedProfile, firebaseUser.uid);
            currentUser = verifiedProfile.username;
        } catch (error) {
            console.error('Auth profile verification failed:', error);
            // Mạng yếu / Firestore tạm quá tải không có nghĩa là phiên sai. Trước đây mọi lỗi đều
            // đăng xuất hẳn → nhân viên mạng chập chờn bị buộc nhập lại mật khẩu. Lỗi kết nối chỉ
            // chặn màn hình và cho thử lại; giao diện không vẽ bằng quyền chưa xác minh.
            if (isTransientSessionVerificationError(error)) {
                showSessionRetryScreen();
                return;
            }
            await signOutAndClearSession();
            window.location.replace('index.html');
            return;
        }

        console.log('Timekeeping System Loaded');

        // We are inside the app, render sidebar
        renderSidebar();
        signalCoreBootstrapReady();
        loadDashboardStats(); // Fetch real data
        
        // Refresh alerts khi user quay lại tab/window này
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible') {
                if (document.getElementById('unregistered-alerts-body')) {
                    loadUnregisteredAlerts();
                }
            }
        });

        // ===== STAFF NOTIFICATION BELL =====
        const roleRaw = localStorage.getItem('currentRole') || 'staff';
        const roles = parseRoles(roleRaw);
        if (!roles.some(r => r === 'admin' || r === 'senior_assistant')) {
            loadStaffNotifications();
            // Tuần tự để biểu đồ dùng lại dữ liệu tháng vừa đọc (không đọc Firestore hai lần).
            loadStaffPersonalOverview().finally(() => loadStaffPersonalCharts());
            loadStaffPersonalSalary();
        }
        // Senior assistant uses admin dashboard, no personal charts needed

        // Check if "Back to Admin" button should be shown
        if (currentUser === 'admin') {
            const btnBack = document.getElementById('btn-back-admin');
            if (btnBack) {
                btnBack.style.display = 'inline-flex';
                btnBack.style.setProperty('display', 'inline-flex', 'important');
            }
        }

        // Live Clock
        const clockElement = document.getElementById('live-clock');
        if (clockElement) {
            updateClock();
            setInterval(updateClock, 1000);
        }

        // Check for openTab param
        const urlParams = new URLSearchParams(window.location.search);
        const tab = urlParams.get('openTab');
        if (tab && typeof switchTab === 'function') {
            setTimeout(() => switchTab(tab), 100);
        }

        // Check and render periodic meeting banner
        setTimeout(() => {
            checkAndRenderMeetingBanner();
        }, 1000);

        // ===== GLOBAL AUTO-CHECKOUT (runs on ALL pages) =====
        // Ensures receptionist/teacher shifts are auto-closed even if user
        // navigates away from the Chấm Công page.
        setTimeout(() => {
            globalCheckAutoCheckout(); // Run once after 5s
            setInterval(globalCheckAutoCheckout, 60 * 1000); // Then every 60s
            console.log('[Global] Auto-checkout interval started');
        }, 5000);

        // Điện thoại đóng băng setInterval khi app chạy nền/tắt màn hình, nên mốc tan ca
        // có thể trôi qua mà không ai ra ca. Mở lại app là kiểm tra ngay bằng dữ liệu mới,
        // không chờ lượt 60 giây kế tiếp (lúc đó nhân viên đã kịp bấm RA CA với giờ trễ).
        const runFreshAutoCheckout = () => globalCheckAutoCheckout({ fresh: true });
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible') runFreshAutoCheckout();
        });
        window.addEventListener('pageshow', event => {
            if (event.persisted) runFreshAutoCheckout();
        });
        window.addEventListener('online', runFreshAutoCheckout);

        // Initialize PWA System Notifications
        setTimeout(() => {
            if (typeof initPWANotifications === 'function') {
                initPWANotifications();
            }
        }, 3000);
    }
});

// ================= MỐC TỰ RA CA LƯU TRÊN MÁY =================
// Điện thoại khoá màn hình / tắt app đúng lúc tan ca thì không có JavaScript nào chạy để ra
// ca. Mở lại app sau đó (ví dụ 14:00, ca sáng tan 10:45), khung chấm công trước đây hiện RA CA
// của ca sáng suốt 4–5 giây trong lúc đọc lịch 3 cơ sở rồi mới tự ra ca. Nay mỗi lần tính được
// mốc tan ca của ca đang mở thì lưu lại trên máy; lần mở sau khung đọc ngay mốc này để hiện
// đúng VÀO CA. Chỉ phục vụ hiển thị: việc GHI giờ ra vẫn đọc lịch mới từ máy chủ và kiểm tra
// đúng ca trong transaction như trước (xem runGlobalAutoCheckout / checkOutPersonal).
const SHIFT_END_HINT_KEY = 'tdt_shift_end_hint_v1';
function shiftEndHintSessionKey(session) {
    if (!session) return '';
    return `${session.id || 'legacy'}|${session.checkIn || session.start || ''}`;
}
function saveShiftEndHint(userId, session, end) {
    try {
        const endMs = end instanceof Date ? end.getTime() : NaN;
        localStorage.setItem(SHIFT_END_HINT_KEY, JSON.stringify({
            userId: String(userId || ''),
            session: shiftEndHintSessionKey(session),
            // null = ca không khớp lịch nào → không tự ra, khung giữ RA CA.
            end: Number.isFinite(endMs) ? new Date(endMs).toISOString() : null,
            savedAt: Date.now()
        }));
    } catch (_) { /* bộ nhớ đầy/bị chặn: chỉ mất phần hiển thị nhanh */ }
}
function clearShiftEndHint() {
    try { localStorage.removeItem(SHIFT_END_HINT_KEY); } catch (_) { /* không sao */ }
}
// { end: Date | null } nếu đã lưu mốc cho ĐÚNG ca này của ĐÚNG người này; còn lại undefined.
function readShiftEndHint(userId, session) {
    let hint = null;
    try { hint = JSON.parse(localStorage.getItem(SHIFT_END_HINT_KEY) || 'null'); } catch (_) { return undefined; }
    if (!hint || typeof hint !== 'object' || !session) return undefined;
    if (String(hint.userId) !== String(userId || '') || hint.session !== shiftEndHintSessionKey(session)) return undefined;
    if (hint.end === null) return { end: null };
    const end = new Date(hint.end);
    return Number.isFinite(end.getTime()) ? { end } : undefined;
}
if (typeof window !== 'undefined') window.readShiftEndHint = readShiftEndHint;

// RA CA trước giờ tan theo lịch: hỏi lại trước khi ghi. Một chạm nhầm (VD mở app lúc 19:30 để
// "chấm ca 2" của hai lớp nối liền 18:00–19:30 + 19:30–21:00) từng ra ca lúc 19:40 và mất công
// 19:40–21:00 (Lê Thị Khánh Ly, 22/09/2026). Chỉ hỏi khi còn hơn EARLY_CHECKOUT_CONFIRM_MS.
const EARLY_CHECKOUT_CONFIRM_MS = 5 * 60 * 1000;
function earlyCheckoutConfirmMessage(end, now) {
    const endMs = end instanceof Date ? end.getTime() : NaN;
    const nowMs = now instanceof Date ? now.getTime() : NaN;
    if (!Number.isFinite(endMs) || !Number.isFinite(nowMs) || endMs - nowMs <= EARLY_CHECKOUT_CONFIRM_MS) return null;
    const label = d => d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Ho_Chi_Minh' });
    return `Theo lịch, ca của bạn kéo dài tới <b>${label(end)}</b> và hệ thống sẽ tự ra ca lúc đó — không cần bấm RA CA.<br><br>` +
        `Nếu ra ca bây giờ (${label(now)}), thời gian sau ${label(now)} sẽ <b>không được tính công</b>. Bạn vẫn muốn ra ca?`;
}
// Mốc tan vừa được closeOverdueSessionBeforeAttendanceAction tính lại từ máy chủ (≤ 2 phút trước).
// Không có mốc mới (lỗi mạng, ca không khớp lịch) → không hỏi, giữ cách ra ca như cũ.
function readFreshShiftEnd(userId) {
    let hint = null;
    try { hint = JSON.parse(localStorage.getItem(SHIFT_END_HINT_KEY) || 'null'); } catch (_) { return null; }
    if (!hint || String(hint.userId) !== String(userId || '') || !hint.end) return null;
    if (!(Date.now() - Number(hint.savedAt) <= 2 * 60 * 1000)) return null;
    const end = new Date(hint.end);
    return Number.isFinite(end.getTime()) ? end : null;
}

// App đang mở đúng lúc tan ca: hẹn một lượt kiểm tra ngay mốc đó (interval 60 giây vẫn là lưới
// an toàn). Chỉ hẹn mốc trong 12 giờ tới; mỗi lần tính lại mốc thì hẹn lại, không chồng timer.
let exactAutoCheckoutTimer = null;
function scheduleExactAutoCheckout(end) {
    if (exactAutoCheckoutTimer) {
        clearTimeout(exactAutoCheckoutTimer);
        exactAutoCheckoutTimer = null;
    }
    const delay = end instanceof Date ? end.getTime() - Date.now() : NaN;
    if (!Number.isFinite(delay) || delay <= 0 || delay > 12 * 60 * 60 * 1000) return;
    exactAutoCheckoutTimer = setTimeout(() => {
        exactAutoCheckoutTimer = null;
        globalCheckAutoCheckout({ fresh: true });
    }, delay + 1500);
}

// ================= GLOBAL AUTO-CHECKOUT FUNCTION =================
// Runs on ALL pages. Checks if user has an open session and their shift/class has ended.
// Trả về true nếu vừa ra ca. options.fresh: bỏ cache chấm công trước khi đọc (mở lại app);
// options.refreshUi === false: người gọi tự vẽ lại giao diện.
let globalAutoCheckoutInFlight = null;
// Only one user's open workday is retained. Idle staff never load rosters, and an
// active tab reuses its snapshot for five minutes. A due cutoff is revalidated.
let globalAutoCheckoutScheduleSnapshot = null;
const AUTO_CHECKOUT_SCHEDULE_TTL_MS = 5 * 60 * 1000;
async function globalCheckAutoCheckout(options = {}) {
    // Interval, lúc mở lại app, lúc vẽ khung chấm công và lúc bấm VÀO/RA CA đều gọi hàm
    // này; chỉ cho một lượt chạy tại một thời điểm để không bắn transaction ra ca chồng nhau.
    while (globalAutoCheckoutInFlight) {
        const closed = await globalAutoCheckoutInFlight.catch(() => false);
        if (closed || !options.fresh) return closed;
    }
    const run = runGlobalAutoCheckout(options);
    globalAutoCheckoutInFlight = run;
    let closed = false;
    try {
        closed = await run;
    } finally {
        if (globalAutoCheckoutInFlight === run) globalAutoCheckoutInFlight = null;
    }
    // Vẽ lại SAU khi nhả lượt chạy: renderGlobalCheckIn cũng gọi hàm này, vẽ lại trong
    // lúc còn giữ lượt sẽ khiến hai bên chờ nhau mãi.
    if (closed && options.refreshUi !== false) {
        if (typeof renderGlobalCheckIn === 'function') await renderGlobalCheckIn();
        if (typeof renderTodayChips === 'function') renderTodayChips();
    }
    return closed;
}

async function runGlobalAutoCheckout(options = {}) {
    const currentUserId = localStorage.getItem('currentUserId');
    if (!currentUserId) return false;
    if (typeof DBService === 'undefined') return false;

    const now = new Date();
    const todayDateKey = getLocalDateKeyFromDate(now);
    const previousDateKey = getLocalDateKeyFromDate(new Date(now.getTime() - 24 * 60 * 60 * 1000));
    const invalidateAttendance = () => {
        if (typeof DBService._invalidateAttendance !== 'function') return;
        DBService._invalidateAttendance(todayDateKey, currentUserId);
        DBService._invalidateAttendance(previousDateKey, currentUserId);
    };
    // Cache chấm công trong bộ nhớ không hết hạn: một trang mở từ sáng có thể giữ trạng
    // thái cũ. Lúc mở lại app / bấm VÀO-RA CA thì đọc mới; interval 60s vẫn dùng cache.
    if (options.fresh) invalidateAttendance();

    try {
        // 1. A session opened before midnight remains anchored in yesterday's
        // attendance document. Search both documents and pick the newest open one.
        const attendanceEntries = await Promise.all([
            DBService.getPersonalAttendance(todayDateKey, currentUserId, options.fresh ? { source: 'server' } : {}),
            DBService.getPersonalAttendance(previousDateKey, currentUserId, options.fresh ? { source: 'server' } : {})
        ]);
        const openCandidates = [];
        attendanceEntries.forEach((attendance, index) => {
            if (!attendance) return;
            const sessions = Array.isArray(attendance.sessions)
                ? attendance.sessions
                : (attendance.checkIn ? [{ checkIn: attendance.checkIn, start: attendance.checkIn, checkOut: attendance.checkOut || null }] : []);
            sessions.forEach(session => {
                if (session?.checkOut || session?.isAbsent || !(session?.checkIn || session?.start)) return;
                const startedAt = new Date(session.checkIn || session.start).getTime();
                if (!Number.isFinite(startedAt)) return;
                openCandidates.push({
                    session,
                    startedAt,
                    dateKey: index === 0 ? todayDateKey : previousDateKey
                });
            });
        });
        openCandidates.sort((left, right) => right.startedAt - left.startedAt);
        const selectedOpen = openCandidates[0];
        if (!selectedOpen) {
            globalAutoCheckoutScheduleSnapshot = null;
            if (typeof clearShiftEndHint === 'function') clearShiftEndHint();
            return false; // No open session → do not load schedules.
        }
        const openSession = selectedOpen.session;
        const dateKey = selectedOpen.dateKey;
        // An administrator may deliberately leave a corrected session open.
        // Preserve that explicit decision, including when another page resumes.
        if (openSession.isAdminEdited) {
            if (typeof clearShiftEndHint === 'function') clearShiftEndHint();
            return false;
        }

        // 2. Determine when the user's current shift/class ends
        const checkInTime = new Date(openSession.checkIn || openSession.start);

        // NGÀY LÀM 2 CHỨC NĂNG (vừa tiếp tân vừa dạy):
        // Trước đây code chọn MỘT nhánh theo vai trò chính, nên người vừa trực tiếp tân
        // 07:00–11:00 vừa có lớp 07:30–09:00 bị tự động RA CA lúc 09:00 (hết lớp) dù vẫn
        // đang trong ca trực → phải bấm vào ca lần 2. Nay gom CẢ HAI nguồn lịch (ca trực +
        // lớp dạy) rồi nối thành MỘT MẠCH LÀM VIỆC LIỀN từ lúc vào ca.
        let scheduleRefreshed = false;
        const loadWorkBlocks = async (force) => {
            const cached = globalAutoCheckoutScheduleSnapshot;
            if (!force && cached?.userId === currentUserId && cached.dateKey === dateKey &&
                Date.now() - cached.loadedAt < AUTO_CHECKOUT_SCHEDULE_TTL_MS) return cached.blocks;
            const [cancelledShifts, settings] = await Promise.all([
                DBService.getCancelledShifts(dateKey.slice(0, 7), currentUserId, { strict: true }),
                DBService.getSystemSettings({ source: 'server' })
            ]);
            const closures = settings?.centerClosures || {};
            const readOptions = { source: 'server', settings, readCache: new Map() };
            const [recepBlocks, classBlocks] = await Promise.all([
                findReceptionistShiftBlocks(currentUserId, dateKey, cancelledShifts, closures, readOptions),
                findTeachingBlocks(currentUserId, dateKey, cancelledShifts, closures, readOptions)
            ]);
            const blocks = [...recepBlocks, ...classBlocks];
            globalAutoCheckoutScheduleSnapshot = { userId: currentUserId, dateKey, loadedAt: Date.now(), blocks };
            scheduleRefreshed = true;
            return blocks;
        };
        // Mỗi mốc vừa tính được lưu lại cho khung chấm công (hiển thị nhanh lần mở sau) và
        // hẹn lượt kiểm tra đúng giờ nếu mốc còn ở phía trước.
        const rememberWorkEnd = end => {
            if (typeof saveShiftEndHint === 'function') saveShiftEndHint(currentUserId, openSession, end);
            if (end && now < end && typeof scheduleExactAutoCheckout === 'function') scheduleExactAutoCheckout(end);
        };
        let finalEnd = resolveWorkChainEnd(await loadWorkBlocks(options.fresh === true), checkInTime);
        rememberWorkEnd(finalEnd);
        if (!finalEnd || now < finalEnd) return false;
        // Admin may extend/cancel a shift after this tab's previous check. Never
        // persist an automatic cutoff based only on the reusable memory snapshot.
        if (!scheduleRefreshed) {
            finalEnd = resolveWorkChainEnd(await loadWorkBlocks(true), checkInTime);
            rememberWorkEnd(finalEnd);
            if (!finalEnd || now < finalEnd) return false;
        }
        if (localStorage.getItem('currentUserId') !== currentUserId) return false;

        console.log(`[GlobalAutoCheckout] Ngày làm kết thúc lúc ${finalEnd.toLocaleTimeString()}. Auto checking out...`);
        // Truyền đúng mốc tan ca để không ghi nhận dư phút sau khi hết ca
        if (typeof window !== 'undefined') window.__autoCheckoutPending = true;
        try {
            await DBService.checkOutPersonal(currentUserId, finalEnd, {
                expectedSession: {
                    dateKey,
                    id: openSession.id || 'legacy',
                    checkIn: openSession.checkIn || openSession.start,
                    start: openSession.start || openSession.checkIn
                }
            });
        } finally {
            if (typeof window !== 'undefined') window.__autoCheckoutPending = false;
        }
        globalAutoCheckoutScheduleSnapshot = null;
        if (typeof clearShiftEndHint === 'function') clearShiftEndHint();
        if (typeof UIService !== 'undefined' && UIService.toast) {
            // Ghi rõ mốc: chiều còn ca thì "hết giờ làm hôm nay" (câu cũ) dễ gây hiểu nhầm.
            const endLabel = finalEnd.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
            UIService.toast(`Đã tự động ra ca lúc ${endLabel} (hết giờ theo lịch)`, 'success');
        }
        return true;
    } catch (e) {
        // Cache cũ (ca đã được ra ở máy khác) làm transaction báo "đã ra ca"; bỏ cache để
        // lượt sau đọc lại đúng trạng thái thay vì lặp lại cùng một lỗi mỗi phút.
        invalidateAttendance();
        globalAutoCheckoutScheduleSnapshot = null;
        console.warn("[GlobalAutoCheckout] Error:", e);
        return false;
    }
}

// Khoảng nghỉ TỐI ĐA giữa hai khúc việc mà vẫn coi là làm liền một mạch: 0 — chỉ các ca
// SÁT NHAU (ca sau bắt đầu đúng lúc/trước khi ca trước hết) mới chấm vào ca 1 lần. Hai ca
// cách nhau dù chỉ 15p (07:30–09:00 rồi 09:15–10:45) là hai lần làm riêng: nhân viên tự
// ra ca và tự bấm vào ca lại (yêu cầu của Giám đốc, 03/10/2026).
const AUTO_CHECKOUT_GAP_MS = 0;

// Từ danh sách các khúc việc trong ngày (ca trực + lớp dạy), tìm mốc tan của MẠCH LÀM VIỆC
// chứa giờ vào ca. Nối tiếp chừng nào khúc sau bắt đầu trước/ngay sau mốc đang có, gặp
// khoảng trống dài hơn AUTO_CHECKOUT_GAP_MS thì dừng.
function resolveWorkChainEnd(blocks, checkInTime) {
    const list = (blocks || []).filter(b => b && b.start && b.end && b.end > b.start);
    if (list.length === 0) return null;

    const checkInMs = checkInTime instanceof Date ? checkInTime.getTime() : NaN;
    if (!Number.isFinite(checkInMs)) return null;

    // Khúc "khớp" giờ vào ca: có thể vào sớm tối đa 60 phút hoặc vào giữa
    // khúc, nhưng tuyệt đối không ghép một khúc đã kết thúc trước lúc check-in.
    const matched = list.filter(b =>
        checkInMs >= b.start.getTime() - 60 * 60 * 1000 &&
        checkInMs < b.end.getTime()
    );
    if (matched.length === 0) return null;

    let end = new Date(Math.max(...matched.map(b => b.end.getTime())));
    let extended = true;
    while (extended) {
        extended = false;
        list.forEach(b => {
            if (b.end <= end) return;
            if (b.start - end > AUTO_CHECKOUT_GAP_MS) return; // nghỉ dài → hết mạch
            end = b.end;
            extended = true;
        });
    }
    return end.getTime() > checkInMs ? end : null;
}

// Trả về các khúc ca vận hành (Tiếp tân + Văn phòng) trong ngày.
function isAutoCheckoutShiftClosed(dateKey, shiftKey, closures) {
    const dayClosures = Array.isArray(closures?.[dateKey]) ? closures[dateKey] : [];
    if (dayClosures.includes('all') || dayClosures.includes(shiftKey)) return true;
    if (shiftKey.startsWith('morning') && dayClosures.includes('morning')) return true;
    if (shiftKey.startsWith('afternoon') && dayClosures.includes('afternoon')) return true;
    if (shiftKey.startsWith('evening') && dayClosures.includes('evening')) return true;
    return false;
}

async function findReceptionistShiftBlocks(userId, dateKey, cancelledShifts = [], closures = {}, options = {}) {
    try {
        const SHIFT_KEYS = ['morning', 'afternoon', 'evening'];
        const DAY_KEYS_MAP = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
        const BRANCHES = ['cs1', 'cs2', 'cs3'];

        const getMonday = (d) => {
            const date = new Date(d);
            const day = date.getDay();
            const diff = date.getDate() - day + (day === 0 ? -6 : 1);
            date.setDate(diff);
            date.setHours(0, 0, 0, 0);
            return date;
        };

        const [_acY, _acM, _acD] = dateKey.split('-').map(Number);
        const dayDate = new Date(_acY, _acM - 1, _acD);
        const monday = getMonday(dayDate);
        const mondayKey = `${monday.getFullYear()}-${String(monday.getMonth() + 1).padStart(2, '0')}-${String(monday.getDate()).padStart(2, '0')}`;
        const dayOfWeek = dayDate.getDay();
        const dayIdx = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
        const dayKey = DAY_KEYS_MAP[dayIdx];

        // Tìm TẤT CẢ shifts của nhân viên hôm nay
        let allShifts = []; // [{ shiftStart, shiftEnd }]

        // Đọc lịch 3 cơ sở song song (trước đây chờ lần lượt từng cơ sở nên khung chấm
        // công mở chậm). Kết quả vẫn duyệt theo đúng thứ tự cơ sở như cũ.
        const defaultConfig = {
            morning: { start: '07:00', end: '11:30' },
            afternoon: { start: '14:00', end: '18:00' },
            evening: { start: '17:30', end: '21:30' }
        };
        const branchSources = await Promise.all(BRANCHES.map(branch => {
            const compositeKey = `${branch}__${mondayKey}`;
            return Promise.all([
                Promise.all([
                    DBService.getReceptionistSchedule(compositeKey, options),
                    options.settings ? (options.settings[`receptionistShifts_${branch}`] || options.settings.receptionistShifts || defaultConfig)
                        : DBService.getReceptionistShiftConfig(branch)
                ]).then(([weekData, config]) => ({ weekData, config, kind: 'tiep-tan' })),
                Promise.all([
                    DBService.getOfficeSchedule(compositeKey, options),
                    options.settings ? (options.settings[`officeShifts_${branch}`] || options.settings.officeShifts || defaultConfig)
                        : DBService.getOfficeShiftConfig(branch)
                ]).then(([weekData, config]) => ({ weekData, config, kind: 'van-phong' }))
            ]).then(sources => ({ compositeKey, sources }));
        }));

        for (const { compositeKey, sources } of branchSources) {
            for (const source of sources) {
                const weekData = source.weekData;
                if (!weekData) continue;
                for (const shiftKey of SHIFT_KEYS) {
                    if (isAutoCheckoutShiftClosed(dateKey, shiftKey, closures)) continue;
                    const shiftData = weekData[shiftKey];
                    if (!shiftData || !shiftData[dayKey]) continue;

                    const staffEntry = shiftData[dayKey].find(s => String(s.id) === String(userId));
                    if (!staffEntry) continue;
                    const normalizedComposite = String(compositeKey).replace('__', '_');
                    const cancelKey = `${source.kind === 'van-phong' ? 'office_' : ''}${normalizedComposite}_${shiftKey}_${dayKey}`;
                    if (cancelledShifts.includes(cancelKey)) continue;

                    const weekShiftCfg = weekData._shiftConfig?.[shiftKey];
                    const startStr = staffEntry.customStart || weekShiftCfg?.start || source.config?.[shiftKey]?.start || '07:00';
                    const endStr = staffEntry.customEnd || weekShiftCfg?.end || source.config?.[shiftKey]?.end || '11:30';
                    const shiftStart = getVietnamDateFromHM(dateKey, startStr);
                    let shiftEnd = getVietnamDateFromHM(dateKey, endStr);
                    if (shiftStart && shiftEnd && shiftEnd <= shiftStart) {
                        shiftEnd = new Date(shiftEnd.getTime() + 24 * 60 * 60 * 1000);
                    }

                    allShifts.push({ shiftStart, shiftEnd, startStr, endStr, kind: source.kind });
                }
            }
        }

        // Việc nối các khúc liền nhau do resolveWorkChainEnd lo — ở đây chỉ trả dữ liệu thô.
        return allShifts
            .filter(s => s.shiftStart && s.shiftEnd)
            .map(s => ({ start: s.shiftStart, end: s.shiftEnd, kind: s.kind }));
    } catch (e) {
        console.warn('[GlobalAutoCheckout] Receptionist error:', e);
        if (options.source === 'server') throw e;
        return [];
    }
}

// Trả về danh sách khúc LỚP DẠY nhân viên được xếp trong ngày ([] nếu không có).
async function findTeachingBlocks(userId, dateKey, cancelledShifts = [], closures = {}, options = {}) {
    try {
        const BRANCHES = ['cs1', 'cs2', 'cs3'];
        const sections = ['morning1', 'morning2', 'afternoon1', 'afternoon2', 'evening1', 'evening2'];
        const [_tcy, _tcm, _tcd] = dateKey.split('-').map(Number);

        // Thu thập TẤT CẢ lớp user đã nhận hôm nay (mọi branch)
        const allClasses = [];
        // Đọc song song, duyệt theo thứ tự cơ sở như trước.
        const branchSchedules = await Promise.all(BRANCHES.map(branch => DBService.getSchedule(`${branch}__${dateKey}`, options)));
        for (const [branchIndex, branch] of BRANCHES.entries()) {
            const compositeKey = `${branch}__${dateKey}`;
            const schedule = branchSchedules[branchIndex];
            if (!schedule) continue;
            sections.forEach(sec => {
                if (!schedule[sec]) return;
                schedule[sec].forEach((cls, classIndex) => {
                    if (!cls || cls.isClosed === true || isAutoCheckoutShiftClosed(dateKey, sec, closures)) return;
                    const isSubstitute = isScheduledSubstitute(cls, userId);
                    const isMain = isScheduledMainTeacher(cls, userId);
                    const isReportedAbsent = isMain && isMainTeacherAbsentFromClass(cls, userId);
                    const isSelfRegistered = (cls.registeredTeachers || []).some(item => item.id === userId);
                    const isAssigned = isSubstitute || (!isReportedAbsent && (isMain || isSelfRegistered));
                    if (!isAssigned) return;
                    const legacyCancelKey = `${compositeKey}_${sec}_${classIndex}`;
                    const stableCancelKey = cls.shiftId ? `shift:${cls.shiftId}` : '';
                    if (cancelledShifts.includes(legacyCancelKey) || (stableCancelKey && cancelledShifts.includes(stableCancelKey))) return;
                    allClasses.push({ start: cls.start, end: cls.end, branch });
                });
            });
        }

        // Nối chuỗi lớp liền nhau do resolveWorkChainEnd lo — ở đây chỉ trả dữ liệu thô.
        return allClasses
            .map(cls => {
                const start = getVietnamDateFromHM(dateKey, cls.start);
                let end = getVietnamDateFromHM(dateKey, cls.end);
                if (start && end && end <= start) {
                    end = new Date(end.getTime() + 24 * 60 * 60 * 1000);
                }
                return { start, end, kind: 'day' };
            })
            .filter(b => b.start && b.end);
    } catch (e) {
        console.warn("[GlobalAutoCheckout] Teacher error:", e);
        if (options.source === 'server') throw e;
        return [];
    }
}

// ================= STAFF NOTIFICATIONS =================
async function loadStaffNotifications() {
    const staffId = localStorage.getItem('currentUserId');

    if (!staffId || typeof DBService === 'undefined') {
        return;
    }

    // Nghe thông báo chưa đọc theo thời gian thực: quản lý từ chối chấm bù, gửi bảng lương…
    // thì chuông cập nhật ngay và điện thoại hiện thông báo hệ thống (nếu đã bật thông báo).
    // Thông báo tạo lúc app đang đóng sẽ hiện ra ở lần mở app kế tiếp, mỗi thông báo một lần.
    if (typeof db !== 'undefined' && db.collection && !window.__staffNotificationWatch) {
        const seenKey = `notif_seen_${staffId}`;
        let seen = [];
        try { seen = JSON.parse(localStorage.getItem(seenKey) || '[]'); } catch (_) { seen = []; }
        // Chỉ nghe 20 thông báo chưa đọc MỚI NHẤT (index staffId+read+createdAt). Trước đây
        // mỗi lần chuyển trang đọc lại TẤT CẢ thông báo chưa đọc (có người 40–50 cái).
        // "Đã đọc tất cả" vẫn đánh dấu toàn bộ trên máy chủ. Thiếu index → nghe như cũ.
        const unreadQuery = db.collection('admin_notifications')
            .where('staffId', '==', staffId).where('read', '==', false);
        const watch = (limited) => (limited
            ? unreadQuery.orderBy('createdAt', 'desc').limit(STAFF_NOTIFICATION_WATCH_LIMIT)
            : unreadQuery)
            .onSnapshot(snapshot => {
                const notifications = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }))
                    .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
                renderStaffNotificationBell(notifications, limited && snapshot.size >= STAFF_NOTIFICATION_WATCH_LIMIT);
                const recentSeconds = Date.now() / 1000 - 3 * 24 * 3600;
                notifications.filter(n => !seen.includes(n.id) && (n.createdAt?.seconds || Date.now() / 1000) >= recentSeconds)
                    .slice(0, 5).reverse().forEach(n => {
                        // Thiết bị đã bật thông báo đẩy: máy chủ đã hiện thông báo hệ thống → chỉ toast.
                        if (isPushActiveOnThisDevice()) {
                            if (document.visibilityState === 'visible' && typeof UIService !== 'undefined') UIService.toast(stripNotificationHtml(n.details), 'info');
                        } else {
                            window.showLocalNotification(n.title || staffNotificationTitle(n), stripNotificationHtml(n.details),
                                `staff_notif_${n.id}`, n.link || '');
                        }
                        seen.push(n.id);
                    });
                seen = seen.slice(-200);
                try { localStorage.setItem(seenKey, JSON.stringify(seen)); } catch (_) { /* best effort */ }
            }, error => {
                if (limited && error?.code === 'failed-precondition') {
                    window.__staffNotificationWatch = watch(false);
                    return;
                }
                console.warn('[Notif Bell] Không nghe được thông báo mới:', error?.message || error);
                window.__staffNotificationWatch = null;
            });
        window.__staffNotificationWatch = watch(true);
        return;
    }

    try {
        renderStaffNotificationBell(await DBService.getStaffNotifications(staffId));
    } catch (e) {
        console.error('[Notif Bell] Error:', e);
    }
}

function stripNotificationHtml(value) {
    const box = document.createElement('div');
    box.innerHTML = String(value || '');
    return (box.textContent || '').trim();
}

function staffNotificationTitle(n) {
    return ({
        add_session: 'Quản lý đã thêm ca làm', edit_session: 'Quản lý đã sửa giờ làm', delete_session: 'Quản lý đã xoá ca',
        select_role: 'Quản lý đã chọn vai trò ca', makeup_approved: 'Chấm bù đã được duyệt', makeup_rejected: 'Chấm bù bị từ chối',
        makeup_covered: 'Ca đã có công', payslip_published: 'Đã có bảng lương', overtime_approved: 'Tăng ca được duyệt',
        overtime_rejected: 'Tăng ca không được duyệt', bonus10_approved: '+10 phút được duyệt',
        revoke_makeup_approval: 'Chấm bù đã bị huỷ duyệt', makeup_deleted: 'Đơn chấm bù đã bị xóa', announcement: 'Thông báo'
    })[n.action] || 'Thông báo mới';
}

var STAFF_NOTIFICATION_WATCH_LIMIT = 20;

function renderStaffNotificationBell(notifications, hasMore = false) {
    document.getElementById('notif-bell')?.remove();
    try {
        if (!notifications.length) return;
        const countLabel = hasMore ? `${notifications.length}+` : (notifications.length > 99 ? '99+' : String(notifications.length));

        // Chuông: trên điện thoại nằm gọn trong thanh trên (không che nội dung), máy tính nổi góc phải.
        const bell = document.createElement('button');
        bell.type = 'button';
        bell.id = 'notif-bell';
        bell.className = 'notif-bell';
        bell.setAttribute('aria-label', `${countLabel} thông báo mới`);
        bell.innerHTML = `${tdtIcon('bell', 22)}<span id="notif-badge" class="notif-badge">${countLabel}</span>`;
        bell.onclick = () => showNotificationPopup(notifications, countLabel);
        const headerSlot = document.getElementById('mobile-header-actions');
        const profileWidget = document.querySelector('.sidebar .user-profile-widget');
        if (headerSlot && _isDrawerNav()) {
            bell.classList.add('notif-bell--inline');
            headerSlot.appendChild(bell);
        } else if (profileWidget) {
            // Máy tính: đặt trong ô chào ở thanh bên — chuông nổi góc phải từng đè lên nút/đồng hồ của trang.
            bell.classList.add('notif-bell--sidebar');
            profileWidget.appendChild(bell);
        } else {
            document.body.appendChild(bell);
        }

        // Pulse animation
        bell.animate([
            { transform: 'scale(1)' },
            { transform: 'scale(1.15)' },
            { transform: 'scale(1)' }
        ], { duration: 600, iterations: 3 });

    } catch (e) {
        console.error('[Notif Bell] Error:', e);
    }
}

function showNotificationPopup(notifications, countLabel = String(notifications.length)) {
    // Remove existing popup
    const existing = document.getElementById('notif-popup-overlay');
    if (existing) existing.remove();

    const actionLabels = {
        'add_session': 'Thêm ca',
        'edit_session': 'Sửa giờ',
        'delete_session': 'Xóa ca',
        'select_role': 'Chọn vai trò'
    };

    // Điện thoại: bảng trượt từ dưới lên (vùng ngón cái); máy tính: hộp giữa màn hình.
    const overlay = document.createElement('div');
    overlay.id = 'notif-popup-overlay';
    overlay.className = 'notif-sheet-overlay';
    overlay.onclick = (e) => { if (e.target === overlay) overlay.remove(); };

    const popup = document.createElement('div');
    popup.className = 'notif-sheet';
    popup.setAttribute('role', 'dialog');
    popup.setAttribute('aria-label', 'Thông báo');

    const header = `
        <div class="notif-sheet-head">
            <span class="notif-sheet-grip" aria-hidden="true"></span>
            <h3>${tdtIcon('bell', 20)} Thông báo</h3>
            <span class="notif-sheet-count">${countLabel} mới</span>
            <button type="button" class="notif-sheet-close" aria-label="Đóng">${tdtIcon('x', 20)}</button>
        </div>
    `;

    const items = notifications.map(n => {
        const timeStr = n.createdAt ? new Date(n.createdAt.seconds * 1000).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }) : '';

        // Thông báo nội bộ (admin soạn gửi nhóm) — hiển thị theo màu + icon đã chọn
        if (n.action === 'announcement') {
            const colorHex = ({ blue: '#3B82F6', green: '#10B981', amber: '#F59E0B', red: '#EF4444', violet: '#8B5CF6' })[n.color] || '#3B82F6';
            const esc = s => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
            return `
            <div class="notif-item" style="--notif-accent:${colorHex}">
                <div class="notif-item-head">
                    <span class="notif-item-title">${window.getIconHtml(n.icon || 'bell', { width: '15', height: '15', stroke: colorHex })} ${esc(n.title) || 'Thông báo'}</span>
                    <span class="notif-item-time">${timeStr}</span>
                </div>
                <div class="notif-item-body" style="white-space:pre-wrap">${esc(n.details)}</div>
                <div class="notif-item-meta">Từ: ${esc(n.adminName) || 'Admin'}</div>
            </div>`;
        }
        const esc = s => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
        const label = actionLabels[n.action] || esc(n.title || staffNotificationTitle(n));
        const isWarning = ['makeup_rejected', 'makeup_deleted', 'overtime_rejected', 'revoke_makeup_approval'].includes(n.action);
        const safeLink = /^[a-z0-9-]+\.html$/i.test(String(n.link || '')) ? n.link : '';
        return `
            <div class="notif-item${isWarning ? ' notif-item--warning' : ''}">
                <div class="notif-item-head">
                    <span class="notif-item-title">${label}</span>
                    <span class="notif-item-time">${timeStr}</span>
                </div>
                <div class="notif-item-body">${n.details || ''}</div>
                <div class="notif-item-meta">Ngày: ${esc(n.dateKey)} · Bởi: ${esc(n.adminName || 'Admin')}</div>
                ${safeLink ? `<a href="${safeLink}" class="notif-item-link">Mở trang liên quan ${tdtIcon('chevronRight', 16)}</a>` : ''}
            </div>
        `;
    }).join('');

    const footer = `
        <div class="notif-sheet-foot">
            <button id="btn-mark-all-read" type="button" class="btn btn-primary">${tdtIcon('checkCircle', 18)} Đã đọc tất cả</button>
        </div>
    `;

    popup.innerHTML = header + '<div class="notif-sheet-list">' + items + '</div>' + footer;
    overlay.appendChild(popup);
    document.body.appendChild(overlay);
    popup.querySelector('.notif-sheet-close').onclick = () => overlay.remove();

    document.getElementById('btn-mark-all-read').onclick = async () => {
        const staffId = localStorage.getItem('currentUserId');
        await DBService.markAllNotificationsRead(staffId);
        overlay.remove();
        const bell = document.getElementById('notif-bell');
        if (bell) bell.remove();
    };
}

// ================= STAFF PERSONAL OVERVIEW (Bảng Cá Nhân) =================
// Ba ô thống kê + "Lịch sử chấm công gần đây" trước đây không có code nào điền nên luôn hiện
// "--" / "Chưa có dữ liệu". Dùng lại đúng dữ liệu tháng mà biểu đồ đã đọc (ChartService có
// bộ nhớ đệm) → không tốn thêm lượt đọc Firestore. Chỉ hiển thị, không ghi gì.
async function loadStaffPersonalOverview() {
    const nameEl = document.getElementById('user-display-name');
    if (nameEl) nameEl.textContent = localStorage.getItem('userFullName') || localStorage.getItem('currentUser') || 'bạn';
    const workdaysEl = document.getElementById('p-stat-workdays');
    const historyBody = document.getElementById('personal-history-tbody');
    if ((!workdaysEl && !historyBody) || typeof ChartService === 'undefined') return;
    const userId = localStorage.getItem('currentUserId');
    if (!userId) return;
    const now = new Date();
    const monthStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    try {
        const { allLogs, schedules } = await ChartService.loadMonthData(monthStr, userId);
        const logs = (allLogs || []).filter(log => log._userId === userId && String(log.date || '').startsWith(monthStr));
        const worked = logs.filter(log => (log.sessions || []).some(session => session && !session.isAbsent && (session.checkIn || session.start)));
        const hours = ChartService.getWeeklyHours(allLogs, monthStr, userId).reduce((sum, week) => sum + (week.hours || 0), 0);
        const late = ChartService.getStaffPunctuality(allLogs, schedules || {}, userId).late || 0;
        const setText = (id, value) => { const el = document.getElementById(id); if (el) el.textContent = value; };
        setText('p-stat-workdays', `${worked.length} ngày`);
        setText('p-stat-late', `${late} lần`);
        setText('p-stat-hours', `${Math.round(hours * 10) / 10} giờ`);

        if (historyBody) {
            const fmt = value => value ? new Date(value).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) : '';
            const rows = worked.slice().sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 6).map(log => {
                const sessions = (log.sessions || []).filter(session => session && !session.isAbsent && (session.checkIn || session.start))
                    .sort((a, b) => new Date(a.checkIn || a.start) - new Date(b.checkIn || b.start));
                const first = sessions[0];
                const last = sessions[sessions.length - 1];
                const open = sessions.some(session => !session.checkOut);
                const [y, m, d] = String(log.date).split('-');
                const isToday = log.date === (typeof getLocalDateKeyFromDate === 'function' ? getLocalDateKeyFromDate(now) : '');
                const status = open ? (isToday ? '<span class="nv-status nv-status--live">Đang trong ca</span>' : '<span class="nv-status nv-status--open">Chưa ra ca</span>')
                    : `<span class="nv-status nv-status--done">${sessions.length > 1 ? `${sessions.length} lượt` : 'Đã ra ca'}</span>`;
                return `<tr><td data-label="Ngày">${d}/${m}${y === String(now.getFullYear()) ? '' : '/' + y}</td>`
                    + `<td data-label="Giờ vào">${fmt(first.checkIn || first.start)}</td>`
                    + `<td data-label="Giờ ra">${open ? '—' : fmt(last.checkOut)}</td>`
                    + `<td data-label="Trạng thái">${status}</td></tr>`;
            });
            if (rows.length) historyBody.innerHTML = rows.join('');
        }
    } catch (error) {
        console.warn('[StaffOverview] Không tải được thống kê cá nhân:', error?.code || error?.message || error);
    }
}

// ================= STAFF PERSONAL CHARTS =================
async function loadStaffPersonalCharts() {
    const punctCanvas = document.getElementById('staff-chart-punctuality');
    const weeklyCanvas = document.getElementById('staff-chart-weekly');
    if (!punctCanvas || !weeklyCanvas) return;
    // Chart.js tải bất đồng bộ từ CDN; trước đây nếu chưa tải xong thì biểu đồ không bao giờ hiện.
    for (let waited = 0; typeof Chart === 'undefined' && waited < 12000; waited += 300) {
        await new Promise(resolve => setTimeout(resolve, 300));
    }
    if (typeof Chart === 'undefined' || typeof ChartService === 'undefined') return;

    const userId = localStorage.getItem('currentUserId');
    if (!userId) return;

    const now = new Date();
    const monthStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

    try {
        // Single batch fetch, then synchronous processing
        const { allLogs, schedules } = await ChartService.loadMonthData(monthStr, userId);
        const punctData = ChartService.getStaffPunctuality(allLogs, schedules, userId);
        const weeklyData = ChartService.getWeeklyHours(allLogs, monthStr, userId);

        // Punctuality Doughnut
        if (punctData.total > 0) {
            new Chart(punctCanvas, {
                type: 'doughnut',
                data: {
                    labels: ['Đúng giờ', 'Trễ', 'Vắng'],
                    datasets: [{
                        data: [punctData.ontime, punctData.late, punctData.absent],
                        backgroundColor: ['rgba(16,185,129,0.8)', 'rgba(245,158,11,0.85)', 'rgba(156,163,175,0.8)'],
                        borderWidth: 3, borderColor: '#fff', hoverOffset: 8
                    }]
                },
                options: {
                    responsive: true, maintainAspectRatio: false, cutout: '62%',
                    plugins: {
                        legend: { position: 'bottom', labels: { usePointStyle: true, padding: 16 } },
                        tooltip: {
                            backgroundColor: 'rgba(17,24,39,0.9)', padding: 12, cornerRadius: 8,
                            callbacks: {
                                label: (ctx) => {
                                    const pct = Math.round(ctx.raw / punctData.total * 100);
                                    return `  ${ctx.label}: ${ctx.raw} ca (${pct}%)`;
                                }
                            }
                        }
                    }
                }
            });
        }

        // Weekly Hours Bar
        if (weeklyData.length > 0 && weeklyData.some(d => d.hours > 0)) {
            const avg = weeklyData.reduce((a, b) => a + b.hours, 0) / weeklyData.length;
            new Chart(weeklyCanvas, {
                type: 'bar',
                data: {
                    labels: weeklyData.map(d => d.week),
                    datasets: [{
                        label: 'Giờ làm',
                        data: weeklyData.map(d => d.hours),
                        backgroundColor: weeklyData.map(d => d.hours >= avg ? 'rgba(16,185,129,0.8)' : 'rgba(245,158,11,0.85)'),
                        borderRadius: 10, borderSkipped: false, barThickness: 36
                    }]
                },
                options: {
                    responsive: true, maintainAspectRatio: false,
                    plugins: {
                        legend: { display: false },
                        tooltip: {
                            backgroundColor: 'rgba(17,24,39,0.9)', padding: 12, cornerRadius: 8,
                            callbacks: { label: (ctx) => `  ${ctx.raw} giờ` }
                        }
                    },
                    scales: {
                        y: { beginAtZero: true, title: { display: true, text: 'Giờ', font: { size: 11 }, color: '#9CA3AF' }, grid: { color: 'rgba(0,0,0,0.04)', drawBorder: false } },
                        x: { grid: { display: false } }
                    }
                }
            });
        }
    } catch (e) {
        console.warn('[StaffCharts] Error:', e);
    }
}
// ================= AUTH LOGIC =================

async function handleLogin(e) {
    e.preventDefault();
    if (loginInFlight) return;

    const username = document.getElementById('username').value.trim();
    // Do not trim passwords: whitespace can be part of a valid credential.
    const password = document.getElementById('password').value;
    const btn = e.submitter || e.currentTarget.querySelector('button[type="submit"]');
    console.log("Login button clicked");

    // UI Loading State
    const originalText = btn?.innerText || 'Đăng Nhập';
    let redirecting = false;
    loginInFlight = true;
    setLoginButtonLoading(btn, 'Đang xác thực…');

    // Hide previous error
    const errorDiv = document.getElementById('login-error');
    if (errorDiv) errorDiv.style.display = 'none';

    try {
        if (!window.db || !window.auth || typeof DBService === 'undefined') {
            throw new Error('Kết nối hệ thống chưa sẵn sàng. Vui lòng kiểm tra mạng và thử lại!');
        }

        // Call Secure Cloud Login
        // DBService.loginUser now throws Error if fail
        const user = await DBService.loginUser(username, password);

        if (user) {
            persistAuthenticatedSession(user, window.auth.currentUser?.uid || user.authUid);

            // Redirect
            const loginRoles = Array.isArray(user.roles) && user.roles.length > 0 ? user.roles : [user.role];
            const target = loginRoles.some(r => r === 'admin' || r === 'senior_assistant') ? 'admin.html' : 'nhan-vien.html';
            redirecting = true;
            setLoginButtonLoading(btn, 'Đang mở hệ thống…');
            showLoginTransition(user.name || user.fullName || '');
            window.location.href = target;
        }
    } catch (error) {
        console.error(error);
        // DBService already performs this cleanup after authentication errors;
        // repeat defensively for failures that happen before DBService is called.
        await signOutAndClearSession();
        // Show red error message inline
        if (errorDiv) {
            errorDiv.innerText = error.message;
            errorDiv.style.display = 'block';
        }
    } finally {
        loginInFlight = false;
        // Khi đang chuyển trang thì giữ nguyên trạng thái chờ — trả nút về "Đăng Nhập"
        // ngay trước khi trang mới hiện ra trông như đăng nhập thất bại.
        if (btn && !redirecting) {
            btn.classList.remove('is-loading');
            btn.textContent = originalText;
            btn.disabled = false;
        }
    }
}

// App cài lên màn hình chính (PWA) luôn mở ở start_url = index.html. Firebase vẫn giữ phiên
// đăng nhập, nhưng trang này trước đây luôn hiện form → nhân viên phải đăng nhập lại mỗi lần
// mở app. Nay: còn phiên hợp lệ thì xác minh lại hồ sơ qua UID và vào thẳng trang chính.
function loginHomeFor(roles) {
    const list = Array.isArray(roles) && roles.length ? roles : [];
    return list.some(r => r === 'admin' || r === 'senior_assistant') ? 'admin.html' : 'nhan-vien.html';
}

async function resumeSavedSession(restoredUser = null) {
    if (!window.waitAuth || typeof DBService === 'undefined' || typeof DBService.getAuthenticatedProfile !== 'function') return;
    const hintedUser = localStorage.getItem('currentUser');
    const hintedId = localStorage.getItem('currentUserId');
    // Có dấu phiên đã lưu → che form ngay để không nhấp nháy form rồi mới chuyển trang.
    if (hintedUser && hintedId) showLoginTransition(localStorage.getItem('userFullName') || '', 'Đang mở lại phiên đăng nhập…');
    try {
        const firebaseUser = restoredUser || await window.waitAuth();
        if (!firebaseUser && window.__tdtAuthRestorePending && !lateSessionRestoreWatched) {
            // Mạng chậm: hiện form để ai cần có thể đăng nhập, nhưng nếu Firebase khôi phục xong
            // phiên cũ mà người dùng chưa bấm Đăng nhập thì vẫn tự vào app như bình thường.
            lateSessionRestoreWatched = true;
            window.addEventListener('tdt:auth-restored', event => {
                if (event.detail?.user && !loginInFlight) resumeSavedSession(event.detail.user);
            }, { once: true });
        }
        if (!firebaseUser || loginInFlight) throw new Error('no-session');
        const profile = await DBService.getAuthenticatedProfile(firebaseUser, hintedUser && hintedId ? { userId: hintedId, username: hintedUser } : {});
        if (loginInFlight) throw new Error('no-session');
        persistAuthenticatedSession(profile, firebaseUser.uid);
        const roles = Array.isArray(profile.roles) && profile.roles.length ? profile.roles : [profile.role];
        window.location.replace(loginHomeFor(roles));
    } catch (error) {
        if (error?.message !== 'no-session') console.warn('[Login] Không mở lại được phiên đã lưu:', error?.message || error);
        document.querySelector('.login-transition')?.remove();
    }
}
let lateSessionRestoreWatched = false;

function setLoginButtonLoading(btn, label) {
    if (!btn) return;
    btn.disabled = true;
    btn.classList.add('is-loading');
    btn.setAttribute('aria-busy', 'true');
    btn.innerHTML = '<span class="login-spinner" aria-hidden="true"></span><span></span>';
    btn.lastChild.textContent = label;
}

function showLoginTransition(name, subtitle) {
    if (document.querySelector('.login-transition')) return;
    const overlay = document.createElement('div');
    overlay.className = 'login-transition';
    overlay.setAttribute('role', 'status');
    overlay.innerHTML = '<img src="images/logo-192.webp" alt=""><div class="login-transition-title"></div>'
        + '<div class="login-transition-sub"></div>'
        + '<div class="login-progress" aria-hidden="true"><span></span></div>';
    overlay.querySelector('.login-transition-title').textContent = name ? `Xin chào, ${name}!` : 'Đăng nhập thành công!';
    overlay.querySelector('.login-transition-sub').textContent = subtitle || 'Đang mở hệ thống, vui lòng chờ…';
    document.body.appendChild(overlay);
    requestAnimationFrame(() => overlay.classList.add('show'));
}

// Quay lại trang đăng nhập bằng nút Back (trang lấy từ bfcache) thì bỏ lớp chờ cũ.
window.addEventListener('pageshow', event => {
    if (!event.persisted) return;
    document.querySelector('.login-transition')?.remove();
    const btn = document.querySelector('#login-form .login-btn');
    if (btn) { btn.classList.remove('is-loading'); btn.removeAttribute('aria-busy'); btn.textContent = 'Đăng Nhập'; btn.disabled = false; }
});

async function handleLogout(event, trigger) {
    if (event) event.preventDefault();
    if (logoutInFlight) return false;

    // Đăng xuất gỡ mã nhận thông báo của máy này (đúng: máy đã đăng xuất không được nhận thông báo
    // của người vừa dùng). Nhiều người quen bấm Đăng xuất sau mỗi ca nên mất nhắc vào ca → hỏi lại.
    if (isPushActiveOnThisDevice() && typeof UIService !== 'undefined' && typeof UIService.confirm === 'function') {
        const confirmed = await UIService.confirm('Đăng xuất sẽ TẮT nhắc vào ca trên điện thoại này. Chỉ nên đăng xuất khi đưa máy cho người khác dùng. Vẫn đăng xuất?');
        if (!confirmed) return false;
    }

    logoutInFlight = true;
    if (trigger) {
        trigger.setAttribute('aria-disabled', 'true');
        trigger.style.pointerEvents = 'none';
    }

    // Thiết bị đã đăng xuất không được nhận thông báo đẩy của người vừa dùng nó.
    await unregisterPushNotifications();
    await signOutAndClearSession();
    window.location.replace('index.html');
    return false;
}
window.handleLogout = handleLogout;



// Mở Sổ ghi chú từ menu ở BẤT KỲ trang nào: trang chưa có staff-notes.js thì nạp lúc bấm.
const STAFF_NOTES_ASSET_VERSION = '20261003-owner-v3';
let staffNotesLoading = null;
function openStaffNotes(event) {
    if (event?.preventDefault) event.preventDefault();
    if (typeof _closeMobileSidebar === 'function') {
        try { _closeMobileSidebar(); } catch (_) { /* menu đóng không được cũng không sao */ }
    }
    if (window.StaffNotes) { window.StaffNotes.open(); return false; }
    if (!staffNotesLoading) {
        staffNotesLoading = new Promise((resolve, reject) => {
            if (!document.querySelector('link[href^="css/staff-notes.css"]')) {
                const link = document.createElement('link');
                link.rel = 'stylesheet';
                link.href = `css/staff-notes.css?v=${STAFF_NOTES_ASSET_VERSION}`;
                document.head.appendChild(link);
            }
            const script = document.createElement('script');
            script.src = `js/staff-notes.js?v=${STAFF_NOTES_ASSET_VERSION}`;
            script.onload = resolve;
            script.onerror = reject;
            document.body.appendChild(script);
        });
    }
    staffNotesLoading.then(() => window.StaffNotes?.open()).catch(() => {
        staffNotesLoading = null;
        if (typeof UIService !== 'undefined') UIService.toast('Chưa mở được sổ ghi chú. Kiểm tra mạng rồi thử lại.', 'error');
    });
    return false;
}
window.openStaffNotes = openStaffNotes;

function renderSidebar() {
    const sidebarNav = document.getElementById('sidebar-nav') || document.querySelector('.sidebar nav');
    if (!sidebarNav) return;

    const roleRaw = localStorage.getItem('currentRole') || 'staff';
    const roles = parseRoles(roleRaw);
    // Compat: role = role ưu tiên cao nhất (admin > senior_assistant > assistant > teaching_assistant > receptionist > receptionist_assistant > staff)
    const ROLE_PRIORITY = ['admin','senior_assistant','assistant','teaching_assistant','receptionist','receptionist_assistant','office_staff','staff'];
    const role = ROLE_PRIORITY.find(r => roles.includes(r)) || roles[0] || 'staff';

    // Dynamic Naming logic
    let scheduleName = 'Lịch Làm';
    let reportName = 'Bảng Công';

    if (roles.some(r => ['admin', 'assistant', 'senior_assistant'].includes(r))) {
        scheduleName = 'Xếp Lịch';
    } else if (!roles.some(r => ['staff', 'teaching_assistant'].includes(r)) &&
        roles.some(r => ['receptionist', 'receptionist_assistant', 'receptionist_lead', 'receptionist_staff'].includes(r))) {
        // Tiếp tân không dạy: trang này chỉ để XEM lịch lớp và xuất bảng lịch.
        scheduleName = 'Lịch Lớp Học';
    }
    if (roles.some(r => ['admin', 'senior_assistant'].includes(r))) {
        reportName = 'Tính Lương';
    }

    // Define Menu Items
    const menuItems = [
        { name: 'Tổng Quan', link: 'admin.html', icon: '<rect x="3" y="3" width="7" height="7"></rect><rect x="14" y="3" width="7" height="7"></rect><rect x="14" y="14" width="7" height="7"></rect><rect x="3" y="14" width="7" height="7"></rect>', roles: ['admin', 'senior_assistant'] },
        { name: 'Nhân Sự', link: 'nhan-su.html', icon: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M23 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path>', roles: ['admin', 'senior_assistant'] },
        { name: 'Họp Định Kỳ', link: 'hop-dinh-ky.html', icon: '<rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line><path d="M9 16l2 2 4-4"></path>', roles: ['admin', 'senior_assistant'] },
        { name: 'Bảng Cá Nhân', link: 'nhan-vien.html', icon: '<rect x="3" y="3" width="7" height="7"></rect><rect x="14" y="3" width="7" height="7"></rect><rect x="14" y="14" width="7" height="7"></rect><rect x="3" y="14" width="7" height="7"></rect>', roles: ['staff', 'assistant', 'receptionist', 'receptionist_assistant', 'office_staff', 'teaching_assistant', 'senior_assistant', 'admin'] },
        { name: 'Họp Của Tôi', link: 'hop-cua-toi.html', icon: '<rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line><path d="M9 16l2 2 4-4"></path>', roles: ['staff', 'assistant', 'receptionist', 'receptionist_assistant', 'office_staff', 'teaching_assistant', 'senior_assistant', 'admin'] },
        // Chấm Công: Visible for Staff, Assistant, Receptionist
        { name: 'Chấm Công', link: 'cham-cong.html', icon: '<circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline>', roles: ['staff', 'assistant', 'receptionist', 'receptionist_assistant', 'office_staff', 'senior_assistant', 'teaching_assistant'] },
        { name: scheduleName, link: 'lich-lam.html', icon: '<rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line>', roles: ['admin', 'senior_assistant', 'staff', 'assistant', 'receptionist', 'receptionist_assistant', 'receptionist_lead', 'receptionist_staff', 'teaching_assistant'] },
        // Sổ ghi chú cá nhân — mọi vai trò, mở ngay trên trang đang xem (js/staff-notes.js).
        { name: 'Ghi Chú', link: '#', id: 'nav-staff-notes', event: "return openStaffNotes(event);", icon: '<path d="M15.5 3H5a2 2 0 0 0-2 2v14c0 1.1.9 2 2 2h14a2 2 0 0 0 2-2V8.5L15.5 3Z"></path><path d="M15 3v6h6"></path><path d="M8 13h8"></path><path d="M8 17h5"></path>', roles: ['admin', 'senior_assistant', 'assistant', 'staff', 'teaching_assistant', 'receptionist', 'receptionist_assistant', 'receptionist_lead', 'receptionist_staff', 'office_staff'] },
        { name: 'Chấm Công Bù', link: 'cham-bu.html', icon: '<circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline>', roles: ['staff', 'assistant', 'receptionist', 'receptionist_assistant', 'office_staff', 'teaching_assistant'] },
        { name: 'Lịch Tiếp Tân', link: 'lich-tiep-tan.html', icon: '<path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"></path><rect x="8" y="2" width="8" height="4" rx="1" ry="1"></rect>', roles: ['admin', 'senior_assistant', 'receptionist', 'receptionist_assistant'] },
        { name: 'Lịch Văn Phòng', link: 'lich-van-phong.html', icon: '<rect x="3" y="7" width="18" height="13" rx="2"></rect><path d="M8 7V4h8v3"></path><path d="M3 12h18"></path>', roles: ['admin', 'senior_assistant', 'assistant', 'office_staff'] },
        { name: 'Quan Sát Ca', link: 'quan-sat-ca.html', icon: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12"></path><circle cx="12" cy="12" r="3"></circle>', roles: ['admin', 'senior_assistant', 'receptionist', 'receptionist_assistant', 'receptionist_lead', 'receptionist_staff'] },
        { name: 'Nhật Ký Ca', link: 'nhat-ky-ca.html', icon: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="8" y1="13" x2="16" y2="13"></line><line x1="8" y1="17" x2="16" y2="17"></line>', roles: ['admin', 'senior_assistant'] },
        { name: 'Tường Trình', link: 'tuong-trinh.html', icon: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="9" y1="15" x2="15" y2="15"></line>', roles: ['admin', 'senior_assistant'] },
        { name: reportName, link: 'bao-cao.html', icon: '<rect x="4" y="2" width="16" height="20" rx="2" ry="2"></rect><line x1="8" y1="6" x2="16" y2="6"></line><line x1="16" y1="10" x2="16" y2="18"></line><line x1="8" y1="10" x2="12" y2="10"></line><line x1="8" y1="14" x2="12" y2="14"></line><line x1="8" y1="18" x2="12" y2="18"></line>', roles: ['admin', 'senior_assistant', 'staff', 'assistant', 'receptionist', 'receptionist_assistant', 'office_staff', 'teaching_assistant'] },
        { name: 'Xét Tăng Lương', link: 'xet-tang-luong.html', icon: '<path d="M8 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-3"></path><path d="M13 3h8v8M21 3l-9 9"></path><path d="M7 13v4M11 15v2M15 13v4"></path>', roles: ['admin'] },
        { name: 'Môn Học', link: 'mon-hoc.html', icon: '<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"></path><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"></path>', roles: ['admin', 'senior_assistant', 'receptionist', 'receptionist_assistant', 'receptionist_lead', 'receptionist_staff'] },
        { name: 'Hệ Thống', link: 'he-thong.html', icon: '<circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path>', roles: ['admin', 'senior_assistant', 'assistant'] },
        // NEW: Maintenance
        {
            name: 'Bảo Trì',
            link: '#',
            id: 'nav-maintenance',
            event: "switchTab('tab-maintenance', event); return false;",
            icon: '<polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2-2v2"></path><line x1="10" y1="11" x2="10" y2="17"></line><line x1="14" y1="11" x2="14" y2="17"></line>',
            roles: ['admin', 'senior_assistant']
        },
        // NEW: Analytics
        {
            name: 'Thống Kê',
            link: '#',
            id: 'nav-analytics',
            event: "switchTab('tab-analytics', event); return false;",
            icon: '<line x1="18" y1="20" x2="18" y2="10"></line><line x1="12" y1="20" x2="12" y2="4"></line><line x1="6" y1="20" x2="6" y2="14"></line>',
            roles: ['admin', 'senior_assistant']
        }
    ];



    // Generate Profile Section
    const fullName = localStorage.getItem('userFullName') || 'Người Dùng';
    let displayRole = 'Nhân Viên';
    if (role === 'admin') displayRole = 'Quản Trị Viên';
    if (role === 'assistant') displayRole = 'Trợ Lý';
    if (role === 'receptionist') displayRole = 'Tiếp Tân';
    if (role === 'receptionist_assistant') displayRole = 'Trợ Lí Tiếp Tân';
    if (role === 'office_staff') displayRole = 'Nhân Viên Văn Phòng';
    if (role === 'teaching_assistant') displayRole = 'Trợ giảng/ GV TA';
    if (role === 'senior_assistant') displayRole = 'Trợ Lý Cấp Cao';

    // Nếu có nhiều role → ghép lại
    if (roles.length > 1) {
        const roleLabels = {
            'admin': 'Quản Trị Viên',
            'senior_assistant': 'Trợ Lý Cấp Cao',
            'assistant': 'Trợ Lý',
            'teaching_assistant': 'Trợ giảng/ GV TA',
            'receptionist': 'Tiếp Tân',
            'receptionist_assistant': 'Trợ Lí Tiếp Tân',
            'office_staff': 'Nhân Viên Văn Phòng',
            'staff': 'Nhân Viên'
        };
        displayRole = roles.map(r => roleLabels[r] || r).join(' · ');
    }

    const profileHtml = `
        <div class="user-profile-widget" style="
            padding: 1rem;
            margin-bottom: 1rem;
            background: linear-gradient(135deg, var(--bg-body) 0%, #FFFFFF 100%);
            border-radius: var(--radius-md);
            border: 1px solid var(--border-color);
            color: var(--text-main);
            box-shadow: var(--shadow-sm);
        ">
            <div style="font-size: 0.75rem; text-transform: uppercase; letter-spacing: 0.5px; opacity: 0.7; color: var(--text-muted);">Xin chào,</div>
            <div style="font-weight: 700; font-size: 1rem; margin: 0.25rem 0; color: var(--primary-color);">${fullName}</div>
            <div style="font-size: 0.75rem; background: rgba(5, 150, 105, 0.1); color: var(--primary-color); display: inline-block; padding: 2px 8px; border-radius: 12px; font-weight: 500;">
                ${displayRole}
            </div>
        </div>
    `;

    sidebarNav.innerHTML = profileHtml;

    // Ensure Back Button Visibility with a retry mechanism
    if (localStorage.getItem('currentUser') === 'admin') {
        const checkBtnInterval = setInterval(() => {
            const btnBack = document.getElementById('btn-back-admin');
            if (btnBack) {
                btnBack.style.setProperty('display', 'inline-flex', 'important');
                clearInterval(checkBtnInterval);
            }
        }, 500);
        // Clear interval after 5 seconds to avoid infinite loop
        setTimeout(() => clearInterval(checkBtnInterval), 5000);
    }

    const visibleMenuItems = menuItems.filter(item => item.roles.some(r => roles.includes(r)));
    menuItems.forEach(item => {
        if (item.roles.some(r => roles.includes(r))) {
            const isActive = window.location.pathname.includes(item.link);
            const clickAttr = item.event ? `onclick="${item.event}"` : '';
            const idAttr = item.id ? `id="${item.id}"` : '';

            sidebarNav.innerHTML += `
                <a href="${item.link}" class="nav-link ${isActive ? 'active' : ''}" ${idAttr} ${clickAttr}>
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        ${item.icon}
                    </svg>
                    ${item.name}
                </a>
            `;
        }
    });

    sidebarNav.innerHTML += `
        <a href="index.html" class="nav-link" style="margin-top: auto; color: #ef4444;" onclick="return handleLogout(event, this);">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path>
                <polyline points="16 17 21 12 16 7"></polyline>
                <line x1="21" y1="12" x2="9" y2="12"></line>
            </svg>
            Đăng Xuất
        </a>
        `;

    // ===== LOGO → HOMEPAGE LINK =====
    const logoArea = document.querySelector('.logo-area');
    if (logoArea) {
        const homePage = (role === 'admin' || role === 'assistant' || role === 'senior_assistant') ? 'admin.html' : 'nhan-vien.html';
        const logoImg = logoArea.querySelector('img');
        const logoText = logoArea.querySelector('span');

        // Wrap logo content in a link
        if (logoImg && !logoArea.querySelector('a.logo-link')) {
            const link = document.createElement('a');
            link.href = homePage;
            link.className = 'logo-link';
            link.style.cssText = 'display:flex; align-items:center; gap:0.5rem; text-decoration:none; color:inherit;';
            link.appendChild(logoImg.cloneNode(true));
            if (logoText) link.appendChild(logoText.cloneNode(true));

            // Clear and re-add
            logoArea.innerHTML = '';
            logoArea.appendChild(link);
        }
    }

    // ===== MOBILE: Header Bar + Slide-in Sidebar + Bottom Tabs =====
    _setupMobileNav(role, roles, visibleMenuItems);
    renderStaffQuickActions(role, roles, visibleMenuItems);

    // ===== Close sidebar when clicking a nav link on mobile =====
    document.querySelectorAll('.sidebar .nav-link').forEach(link => {
        link.addEventListener('click', () => {
            if (_isDrawerNav()) _closeMobileSidebar();
        });
    });
}

// ===== Mobile Nav Setup =====
// The sidebar becomes a slide-in drawer on portrait phones and on phones turned sideways
// (short landscape touch screens). Keep in sync with the PHONE LANDSCAPE block in css/style.css.
const DRAWER_NAV_QUERY = '(max-width: 768px), (orientation: landscape) and (max-height: 540px) and (pointer: coarse)';
function _isDrawerNav() {
    return window.matchMedia ? window.matchMedia(DRAWER_NAV_QUERY).matches : window.innerWidth <= 768;
}

function _currentPageName() {
    return (window.location.pathname.split('/').pop() || 'index.html').toLowerCase();
}

// Bốn đích đến chính theo vai trò cho thanh tab dưới đáy (vùng ngón cái). Chỉ lấy mục mà
// menu đầy đủ của người đó đã có, nên quyền truy cập không thay đổi.
function _primaryNavItems(role, roles, visibleItems) {
    const has = r => roles.includes(r);
    const byLink = new Map((visibleItems || []).filter(item => item.link && item.link !== '#').map(item => [item.link, item]));
    let plan;
    if (has('admin')) plan = [['admin.html', 'Tổng quan', 'grid'], ['lich-lam.html', 'Xếp lịch', 'calendar'], ['bao-cao.html', 'Tính lương', 'report'], ['nhan-su.html', 'Nhân sự', 'users']];
    else if (has('senior_assistant')) plan = [['admin.html', 'Tổng quan', 'grid'], ['cham-cong.html', 'Chấm công', 'clock'], ['lich-lam.html', 'Xếp lịch', 'calendar'], ['bao-cao.html', 'Tính lương', 'report']];
    else {
        const teaches = ['teaching_assistant', 'staff', 'assistant'].some(has);
        const scheduleLink = teaches ? 'lich-lam.html'
            : (byLink.has('lich-tiep-tan.html') ? 'lich-tiep-tan.html' : (byLink.has('lich-van-phong.html') ? 'lich-van-phong.html' : 'lich-lam.html'));
        const scheduleLabel = scheduleLink === 'lich-tiep-tan.html' ? 'Lịch trực' : (scheduleLink === 'lich-van-phong.html' ? 'Lịch VP' : (has('assistant') ? 'Xếp lịch' : 'Lịch làm'));
        plan = [['nhan-vien.html', 'Trang chủ', 'home'], ['cham-cong.html', 'Chấm công', 'clock'], [scheduleLink, scheduleLabel, 'calendar'], ['bao-cao.html', 'Bảng công', 'report']];
    }
    return plan.filter(([link]) => byLink.has(link)).map(([link, label, icon]) => ({ link, label, icon }));
}
window._primaryNavItems = _primaryNavItems;

function _setupMobileNav(role, roles = [role], visibleItems = []) {
    // Only create once
    if (document.querySelector('.mobile-header')) return;

    const homePage = (role === 'admin' || role === 'senior_assistant') ? 'admin.html' : 'nhan-vien.html';
    const pageName = _currentPageName();
    const activeItem = (visibleItems || []).find(item => item.link && item.link !== '#' && pageName === item.link.toLowerCase());
    const pageTitle = activeItem ? activeItem.name : (document.title.split(' - ')[0] || '').trim();
    document.body.dataset.page = pageName.replace(/\.html$/, '');

    // Create mobile header bar
    const header = document.createElement('div');
    header.className = 'mobile-header';
    header.style.display = 'none'; // CSS shows it on mobile via !important
    header.innerHTML = `
        <button type="button" class="hamburger-btn" onclick="_toggleMobileSidebar()" aria-label="Mở menu" aria-expanded="false">${tdtIcon('menu', 22)}</button>
        <a href="${homePage}" class="mobile-logo">
            <img src="images/logo-192.webp" alt="" width="32" height="32">
            <span class="mobile-logo-text"><span class="mobile-brand">Tư Duy Trẻ</span><strong class="mobile-page-title"></strong></span>
        </a>
        <div class="mobile-header-actions" id="mobile-header-actions"></div>
    `;
    header.querySelector('.mobile-page-title').textContent = pageTitle || 'Chấm Công';

    // Create overlay
    const overlay = document.createElement('div');
    overlay.className = 'sidebar-overlay';
    overlay.onclick = () => _closeMobileSidebar();

    // Insert before admin-container
    const container = document.querySelector('.admin-container');
    if (container) {
        container.parentNode.insertBefore(header, container);
        container.parentNode.insertBefore(overlay, container);
    }

    // Thanh tab dưới đáy: 4 mục chính + "Thêm" mở menu đầy đủ. CSS chỉ hiện trên điện thoại dọc.
    const primary = _primaryNavItems(role, roles, visibleItems);
    if (container && primary.length >= 2) {
        const nav = document.createElement('nav');
        nav.className = 'bottom-nav';
        nav.setAttribute('aria-label', 'Điều hướng nhanh');
        const isPrimaryPage = primary.some(item => item.link === pageName);
        nav.innerHTML = primary.map(item => {
            const active = item.link === pageName;
            return `<a href="${item.link}" class="bottom-nav-item${active ? ' active' : ''}"${active ? ' aria-current="page"' : ''}>${tdtIcon(item.icon, 22)}<span>${item.label}</span></a>`;
        }).join('') + `<button type="button" class="bottom-nav-item${isPrimaryPage ? '' : ' active'}" onclick="_toggleMobileSidebar()" aria-label="Mở menu đầy đủ">${tdtIcon('menu', 22)}<span>Thêm</span></button>`;
        document.body.appendChild(nav);
        document.body.classList.add('has-bottom-nav');
    }
}

// Lối tắt trên Bảng Cá Nhân: cùng đích đến với thanh tab (trừ Trang chủ) + Chấm Công Bù.
function renderStaffQuickActions(role, roles, visibleItems) {
    const box = document.getElementById('nv-quick-actions');
    if (!box) return;
    const items = _primaryNavItems(role, roles, visibleItems).filter(item => item.link !== 'nhan-vien.html');
    if ((visibleItems || []).some(item => item.link === 'cham-bu.html')) items.push({ link: 'cham-bu.html', label: 'Chấm bù', icon: 'history' });
    if (!items.length) return;
    box.innerHTML = items.slice(0, 4).map(item =>
        `<a href="${item.link}" class="nv-quick-item"><span class="nv-quick-icon">${tdtIcon(item.icon, 22)}</span><span>${item.label}</span></a>`).join('');
    box.style.gridTemplateColumns = `repeat(${Math.min(items.length, 4)}, minmax(0, 1fr))`;
    box.hidden = false;
    const today = document.getElementById('nv-today-label');
    if (today) {
        const d = new Date();
        const weekday = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'][d.getDay()];
        today.textContent = `${weekday}, ${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
    }
}

function _setMobileMenuButton(isOpen) {
    const btn = document.querySelector('.mobile-header .hamburger-btn');
    if (!btn) return;
    btn.innerHTML = tdtIcon(isOpen ? 'x' : 'menu', 22);
    btn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
    btn.setAttribute('aria-label', isOpen ? 'Đóng menu' : 'Mở menu');
}

function _toggleMobileSidebar() {
    const sidebar = document.querySelector('.sidebar');
    const overlay = document.querySelector('.sidebar-overlay');

    if (sidebar) {
        const isOpen = sidebar.classList.toggle('open');
        if (overlay) overlay.classList.toggle('active', isOpen);
        _setMobileMenuButton(isOpen);
    }
}

function _closeMobileSidebar() {
    const sidebar = document.querySelector('.sidebar');
    const overlay = document.querySelector('.sidebar-overlay');

    if (sidebar) sidebar.classList.remove('open');
    if (overlay) overlay.classList.remove('active');
    _setMobileMenuButton(false);
}


// ... (Rest of logic: updateClock, Global Check-in etc.) ...
// Note: Global Functions (confirmClass, globalCheckIn/Out) are mainly for Staff, 
// but we keep them here for consistency or testing.
// ================= UTILITIES =================

function updateClock() {
    const now = new Date();
    const clockElement = document.getElementById('live-clock');
    if (clockElement) {
        // Format: HH:MM:SS - DD/MM/YYYY
        const timeStr = now.toLocaleTimeString('vi-VN', { hour12: false });
        const dateStr = now.toLocaleDateString('vi-VN');
        // Trang Chấm Công đã có dòng ngày riêng → đồng hồ chỉ hiện giờ:phút cho gọn trên điện thoại.
        if (clockElement.dataset && clockElement.dataset.format === 'time') {
            clockElement.innerText = now.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', hour12: false });
            return;
        }
        clockElement.innerText = `${timeStr} - ${dateStr} `;
    }
}

function getLocalDateKey(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year} -${month} -${day} `;
}

window.confirmClass = async function (id) {
    if (!await UIService.confirm('Xác nhận nhận lớp này?')) return;
    const timesheetData = JSON.parse(localStorage.getItem('timesheet_data')) || {};
    const now = new Date();
    timesheetData[id] = {
        confirmedAt: now.toISOString(),
        type: 'confirmed'
    };
    localStorage.setItem('timesheet_data', JSON.stringify(timesheetData));
    if (window.location.pathname.includes('cham-cong.html')) {
        if (typeof renderTodayClasses === 'function') renderTodayClasses();
    } else if (window.location.pathname.includes('lich-lam.html')) {
        if (typeof renderTable === 'function') renderTable();
    } else {
        window.location.reload();
    }
};

function getStaffAttendanceErrorMessage(error) {
    if (error?.name === 'AttendanceLocationError') return error.message;
    const code = String(error?.code || '').toLowerCase();
    const rawMessage = String(error?.message || '').toLowerCase();
    // auth/network-request-failed is a connectivity failure, not a bad login.
    if (code.includes('unavailable') || code.includes('deadline-exceeded') ||
        code.includes('network') || rawMessage.includes('network')) {
        return 'Kết nối mạng chấm công không ổn định. Vui lòng kiểm tra đúng Wifi của cơ sở rồi thử lại.';
    }
    if (code === 'permission-denied' || code.includes('permission-denied') ||
        code.startsWith('auth/') || code.includes('session') || code.includes('token') ||
        rawMessage.includes('missing or insufficient permissions')) {
        return 'Phiên đăng nhập hoặc quyền chấm công chưa được xác nhận. Vui lòng tải lại trang hoặc đăng nhập lại rồi thử lại.';
    }
    return 'Không thể chấm công lúc này. Vui lòng tải lại trang và thử lại.';
}

async function refreshAttendanceAfterCommit() {
    try {
        if (typeof renderGlobalCheckIn === 'function') await renderGlobalCheckIn();
        if (typeof renderTodayChips === 'function') await renderTodayChips();
    } catch (error) {
        console.warn('[Attendance] Saved, but display refresh failed:', error?.code || 'DISPLAY_REFRESH_FAILED');
        alert('Đã lưu chấm công. Màn hình chưa cập nhật được, vui lòng tải lại để xem; không cần chấm lại.');
    }
}

function getStaffDataLoadErrorMessage(error, featureLabel = 'dữ liệu') {
    const code = String(error?.code || '').toLowerCase();
    const rawMessage = String(error?.message || '').toLowerCase();
    if (code === 'permission-denied' || code.includes('permission-denied') ||
        rawMessage.includes('missing or insufficient permissions')) {
        return 'Phiên đăng nhập hoặc quyền truy cập chưa được xác nhận. Vui lòng tải lại trang hoặc đăng nhập lại rồi thử lại.';
    }
    if (code.includes('unavailable') || code.includes('deadline-exceeded') ||
        code.includes('network') || rawMessage.includes('network')) {
        return 'Kết nối đang không ổn định. Vui lòng kiểm tra mạng rồi thử lại.';
    }
    return `Chưa thể tải ${featureLabel}. Vui lòng tải lại trang rồi thử lại.`;
}

// Ca trước đã quá mốc tan ca theo lịch nhưng chưa được tự ra (app chạy nền đúng lúc tan ca):
// khép ca đó đúng mốc tan ca trước khi VÀO/RA CA. Không khép được thì luồng cũ chạy như trước.
async function closeOverdueSessionBeforeAttendanceAction() {
    if (typeof globalCheckAutoCheckout !== 'function') return false;
    try {
        return await globalCheckAutoCheckout({ fresh: true, refreshUi: false });
    } catch (error) {
        return false;
    }
}

// 1. GLOBAL CHECK-IN/OUT (Cloud Isolated)
window.globalCheckIn = async function (btn) {
    if (window.__attendanceCheckInPending) return;
    window.__attendanceCheckInPending = true;
    if (btn) {
        btn.disabled = true;
        btn.innerText = "Đang xử lý...";
    }

    // Fallback if btn not passed (called from onclick="globalCheckIn()")
    // We try to find the button in DOM if argument missing
    if (!btn) {
        btn = document.querySelector('#global-checkin-container button');
        if (btn) btn.disabled = true;
    }

    const currentUserId = localStorage.getItem('currentUserId');
    const userFullName = localStorage.getItem('userFullName') || localStorage.getItem('currentUser');

    if (!currentUserId) {
        alert("Vui lòng đăng nhập lại!");
        if (btn) btn.disabled = false;
        window.__attendanceCheckInPending = false;
        return;
    }

    try {
        // iOS can discard the user gesture after a network await. Begin the
        // browser location request synchronously from this deliberate tap;
        // checkInPersonal still waits for, validates and gates the same fresh
        // location before any attendance transaction is allowed.
        const canBeginLocationAttempt = !!window.auth?.currentUser?.uid &&
            typeof DBService !== 'undefined' &&
            typeof DBService.beginAttendanceLocationAttempt === 'function';
        const locationAttempt = canBeginLocationAttempt
            ? DBService.beginAttendanceLocationAttempt()
            : null;
        // Nếu không, checkInPersonal chặn vì "còn ca chưa kết thúc" và nhân viên chỉ thấy
        // lỗi chung, phải chờ lượt tự ra ca kế tiếp mới vào ca được.
        await closeOverdueSessionBeforeAttendanceAction();
        // Do not race a Firestore mutation against a UI timeout: the underlying
        // write cannot be cancelled and could otherwise succeed after a false
        // timeout message. Location acquisition already has bounded timeouts.
        await DBService.checkInPersonal(currentUserId, userFullName, { locationAttempt });
        await refreshAttendanceAfterCommit();

        // Check if user has registered for any class today → alert Admin if not
        await checkAndAlertUnregistered(currentUserId, userFullName);
    } catch (e) {
        console.error('[Attendance] Check-in failed:', e);
        alert(getStaffAttendanceErrorMessage(e));
        if (btn) {
            btn.disabled = false;
            btn.innerText = "VÀO CA"; // Reset text
        }
    } finally {
        window.__attendanceCheckInPending = false;
    }
};

// Check if user registered for any class today. If not → create alert for Admin.
async function checkAndAlertUnregistered(userId, userName) {
    try {
        const now = new Date();
        const dateKey = getLocalDateKeyFromDate(now);
        console.log('[AlertCheck] Checking registration for', userName, 'on', dateKey);

        const BRANCHES = ['cs1', 'cs2', 'cs3'];
        let hasRegistered = false;
        let foundAnySchedule = false;

        const sections = ['morning1', 'morning2', 'afternoon1', 'afternoon2', 'evening1', 'evening2'];

        for (const branch of BRANCHES) {
            const compositeKey = `${branch}__${dateKey}`;
            const schedule = await DBService.getSchedule(compositeKey);
            if (schedule && Object.keys(schedule).length > 0) {
                foundAnySchedule = true;
                sections.forEach(sec => {
                    if (schedule[sec]) {
                        schedule[sec].forEach(cls => {
                            if (isAssignedToClass(cls, userId)) hasRegistered = true;
                        });
                    }
                });
            }
        }

        // Only alert if schedules exist across branches but they did not register or get assigned to any
        if (foundAnySchedule && !hasRegistered) {
            console.log('[AlertCheck] User NOT registered/assigned for any class across branches → creating alert');
            await DBService.createUnregisteredAlert(userId, userName, dateKey, now.toISOString());
        } else {
            console.log('[AlertCheck] User is registered/assigned or no schedules today → no alert');
        }
    } catch (e) {
        console.error('[AlertCheck] Error:', e);
    }
}

window.globalCheckOut = async function (btn) {
    if (window.__attendanceCheckOutPending) return;
    window.__attendanceCheckOutPending = true;
    if (btn) {
        btn.disabled = true;
        btn.innerText = "Đang xử lý...";
    }
    if (!btn) {
        btn = document.querySelector('#global-checkin-container button');
        if (btn) btn.disabled = true;
    }

    const currentUserId = localStorage.getItem('currentUserId');
    if (!currentUserId) {
        alert("Vui lòng đăng nhập lại!");
        if (btn) btn.disabled = false;
        window.__attendanceCheckOutPending = false;
        return;
    }

    try {
        // Ca đã quá mốc tan ca: ra ca đúng mốc đó (như Bảng Công đang tính) thay vì ghi
        // giờ bấm muộn. Chưa tới giờ tan ca thì ra ca bằng giờ hiện tại như cũ.
        if (await closeOverdueSessionBeforeAttendanceAction()) {
            await refreshAttendanceAfterCommit();
            return;
        }
        const earlyMessage = typeof earlyCheckoutConfirmMessage === 'function' && typeof readFreshShiftEnd === 'function'
            ? earlyCheckoutConfirmMessage(readFreshShiftEnd(currentUserId), new Date()) : null;
        if (earlyMessage && typeof UIService !== 'undefined' && UIService.confirm &&
            !await UIService.confirm(earlyMessage)) {
            if (btn) {
                btn.disabled = false;
                btn.innerText = "RA CA";
            }
            return;
        }
        // Like check-in, this write cannot be cancelled. Waiting for the actual
        // transaction result prevents a false timeout followed by a duplicate tap.
        await DBService.checkOutPersonal(currentUserId);
        // alert("Check-out thành công!");
        await refreshAttendanceAfterCommit();
    } catch (e) {
        alert(getStaffAttendanceErrorMessage(e));
        if (btn) {
            btn.disabled = false;
            btn.innerText = "RA CA";
        }
        try {
            if (typeof renderGlobalCheckIn === 'function') await renderGlobalCheckIn();
        } catch (refreshError) {
            console.warn('[Attendance] Retry display unavailable:', refreshError?.code || 'DISPLAY_REFRESH_FAILED');
        }
    } finally {
        window.__attendanceCheckOutPending = false;
    }
};

// 2. DASHBOARD STATS (Cloud Only)

// ================= ARCHIVER CONTROLLER (Maintenance Tab) =================var archiveCache = null; // Store scan results

window.runArchiveScan = async function () {
    const days = document.getElementById('archive-days').value;
    const btn = document.querySelector('button[onclick="runArchiveScan()"]');

    if (btn) {
        btn.disabled = true;
        btn.innerText = "Đang quét...";
    }

    try {
        const result = await Archiver.scanOldData(parseInt(days));
        archiveCache = result; // Store for export/delete

        // Update UI
        const resultArea = document.getElementById('archive-result');
        const countLabel = document.getElementById('archive-count');
        const deleteBtn = document.getElementById('btn-delete-archive');
        const hint = document.getElementById('delete-hint');

        if (resultArea) resultArea.style.display = 'block';
        if (countLabel) countLabel.innerText = `${result.count} bản ghi`;

        // Reset Delete Button state
        if (deleteBtn) {
            deleteBtn.disabled = true;
            deleteBtn.style.cursor = 'not-allowed';
            deleteBtn.style.background = '#ccc';
        }
        if (hint) hint.style.visibility = 'visible';

        if (result.count === 0) {
            UIService.toast("Không tìm thấy dữ liệu nào cũ hơn mốc thời gian này.", "info");
        } else {
            UIService.toast(`Tìm thấy ${result.count} bản ghi cũ. Vui lòng TẢI VỀ trước khi xóa.`, "success");
        }

    } catch (e) {
        alert("Lỗi quét dữ liệu: " + e.message);
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerText = "Quét Dữ Liệu";
        }
    }
};

window.runArchiveExport = function () {
    if (!archiveCache || archiveCache.count === 0) {
        alert("Chưa có dữ liệu để tải. Vui lòng quét trước!");
        return;
    }

    try {
        Archiver.exportToCSV(archiveCache.docs);

        // Enable Delete Button after successful export initiation
        const deleteBtn = document.getElementById('btn-delete-archive');
        const hint = document.getElementById('delete-hint');

        if (deleteBtn) {
            deleteBtn.disabled = false;
            deleteBtn.style.cursor = 'pointer';
            deleteBtn.style.background = '#EF4444'; // Red color

            // Auto unlock effect
            UIService.toast("Đã mở khóa tính năng XÓA DỮ LIỆU.", "warning");
        }
        if (hint) hint.style.visibility = 'hidden';

    } catch (e) {
        alert("Lỗi xuất file: " + e.message);
    }
};

window.runArchiveDelete = async function () {
    if (!archiveCache || archiveCache.count === 0) return;

    if (!confirm(`CẢNH BÁO: Hành động này sẽ XÓA VĨNH VIỄN ${archiveCache.count} bản ghi khỏi server.\n\nBạn chắc chắn đã kiểm tra file backup vừa tải về chưa?`)) {
        return;
    }

    // Double Confirm for safety
    const code = Math.floor(1000 + Math.random() * 9000);
    const userInput = prompt(`Nhập mã xác nhận "${code}" để tiến hành xóa:`);

    if (userInput != code) {
        alert("Mã xác nhận không đúng. Đã hủy thao tác.");
        return;
    }

    const btn = document.getElementById('btn-delete-archive');
    if (btn) {
        btn.disabled = true;
        btn.innerText = "Đang xóa...";
    }

    try {
        // Extract IDs
        const ids = archiveCache.docs.map(d => d.id);
        await Archiver.deleteData(ids);

        alert("Dọn dẹp thành công! Hệ thống đã nhẹ hơn.");
        window.location.reload(); // Refresh to clear state
    } catch (e) {
        alert("Lỗi xóa dữ liệu: " + e.message);
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = window.getIconHtml('trash-2', {style: 'display:inline-block; vertical-align:middle; margin-right:4px;'}) + ' Xóa Dữ Liệu Trên Cloud';
        }
    }
};

// ================= PERIODIC MEETING AUTOMATION =================

window.TTV_NAMES = [
    'NGUYỄN THỊ NGỌC GIÀU',
    'ĐẬU THỊ THUỶ HẰNG',
    'ĐẬU THỊ THỦY HẰNG',
    'PHẠM KIM KHÁNH QUỲNH',
    'NGUYỄN NGỌC MỸ SANG',
    'NGUYỄN THÚY NGÂN',
    'NGUYỄN THUÝ NGÂN',
    'LÊ VÕ THANH NGÂN',
    'NGUYỄN PHAN THANH NHÂN',
    'NGUYỄN PHAN THANH NHÀN',
    'PHẠM THỊ TRÚC MY',
    'PHẠM THỊ TRÚC MỸ',
    'ĐOÀN THỊ THU THÙY',
    'ĐOÀN THỊ THU THUÝ',
    'ĐOÀN THỊ THU THUY',
    'TRẦN VÂN KHÁNH',
    'VÕ MINH TRƯỜNG',
    'ĐẬU THỊ THÚY NA',
    'ĐẬU THỊ THUÝ NA',
    'HÀ HUY DŨNG',
    'VÕ QUANG MỸ',
    'VÕ QUANG MY',
    'PHÙNG THỊ THANH THẢO',
    'ĐẶNG THỊ NHƯ NGỌC',
    'LÊ NGỌC ANH'
];

window.TA_NAMES = [
    'TRẦN GIA BẢO',
    'TRẦN THỊ TRANG ANH',
    'QUANG HUY',
    'NGUYỄN HUỲNH UYÊN VY',
    'NGUYỄN THỊ NGỌC GIÀU',
    'PHẠM QUANG TIẾN',
    'PHAN MẠNH PHÁT',
    'NGUYỄN HOÀNG NGUYÊN',
    'NGUYỄN NGỌC MỸ SANG',
    'LÊ ĐĂNG KHOA',
    'PHẠM KHIẾT LINH',
    'VŨ LÊ ANH QUÂN',
    'VỦ LÊ ANH QUÂN',
    'LÊ MAI THANH NHÂN',
    'NGUYỄN NGỌC CÔNG',
    'THÁI NGUYỄN KIỀU MY',
    'THÁI NGUYỄN KIỀU MỸ',
    'PHẠM NGỌC SƠN',
    'ĐOÀN THỊ THU THÙY',
    'ĐOÀN THỊ THU THUY',
    'VŨ THỊ MAI LINH',
    'LÊ THỊ THANH TRÚC',
    'VÕ MINH TRƯỜNG',
    'NGUYỄN NGỌC MỸ YẾN',
    'NGUYỄN NGỌC MỸ YEN',
    'NGUYỄN TRÍ HẢI',
    'HÀ HUY DŨNG',
    'NGUYỄN LÊ MAI LINH',
    'LÊ THỊ PHƯƠNG THÙY',
    'LÊ THỊ PHƯƠNG THUY',
    'PHẠM THỊ PHƯƠNG THẢO',
    'PHÙNG THỊ THANH THẢO',
    'TRƯƠNG XUÂN NHI',
    'ĐINH THANH THẢO',
    'NGUYỄN THỊ TÂM ANH',
    'NGUYỄN THỊ TUYẾT MINH',
    'NGUYỄN THỊ THU PHƯƠNG',
    'TRẦN LÊ ANH',
    'NGUYỄN HOÀNG DIỄM MY',
    'DƯƠNG LÊ BẢO NGỌC',
    'NGUYỄN THỊ BÌNH PHƯƠNG',
    'TRẦN TIỂU NHI',
    'BÙI NHƯ QUỲNH',
    'NGUYỄN THỊ NHƯ QUỲNH'
];

window.formatUserSpecialty = function(user) {
    // Khối họp chọn ở Nhân sự (users.specialties) thắng mọi phỏng đoán bên dưới.
    const meetingGroups = ['TG TA', 'TG T-TV', 'TOÁN TƯ DUY', 'TIẾP TÂN'];
    const saved = Array.isArray(user?.specialties) ? meetingGroups.filter(g => user.specialties.includes(g)) : [];
    if (saved.length) return saved.join(' / ');
    const nameUpper = (user.name || '').trim().toUpperCase().replace(/\s+/g, ' ');
    const usernameLower = (user.username || '').trim().toLowerCase();
    
    const isTA = window.TA_NAMES.includes(nameUpper) || usernameLower === 'huy4';
    const isTTV = window.TTV_NAMES.includes(nameUpper);
    
    const userRolesArr = Array.isArray(user.roles) && user.roles.length > 0
        ? user.roles
        : (user.role ? [user.role] : ['staff']);
    
    const isOffice = window.RolePolicy.hasOfficeEmploymentRole?.(userRolesArr) || userRolesArr.includes('office_staff');
    const isReceptionist = userRolesArr.some(role => [
        'receptionist', 'receptionist_assistant', 'receptionist_lead',
        'receptionist_staff', 'senior_assistant', 'tiep-tan', 'tiep_tan'
    ].includes(role));
    const isOperational = isReceptionist || isOffice;
    const hasTeachingRole = window.RolePolicy.hasTeachingEmploymentRole(userRolesArr);
    
    let parts = [];
    if (hasTeachingRole && isTA) parts.push('TG TA');
    if (hasTeachingRole && isTTV) parts.push('TG T-TV');
    
    if (parts.length === 0 && hasTeachingRole && !isOperational) {
        parts.push('TG TA'); // Default to TG TA
    }
    
    if (isReceptionist) {
        parts.push('TIẾP TÂN');
    }
    if (isOffice) {
        parts.push('VĂN PHÒNG');
    }
    
    return parts.length > 0 ? parts.join(' / ') : 'TG TA';
};

// Quy tắc DUY NHẤT để nói "đã điểm danh họp", dùng chung cho banner chấm công,
// trang Họp Của Tôi và lưới họp của admin. Ưu tiên MeetingAttendancePolicy khi
// trang có nạp; bản dự phòng ở đây giữ nguyên cùng một luật.
window.isValidMeetingCheckIn = function(log, meeting) {
    if (window.MeetingAttendancePolicy?.isValidAttendance) {
        return window.MeetingAttendancePolicy.isValidAttendance(log, meeting);
    }
    if (!log || !log.status || log.status === 'Chưa điểm danh') return false;
    if (log.adminOverride === true || !log.checkInTime) return true;
    const parts = String(meeting?.date || '').split('-').map(Number);
    if (parts.length !== 3 || parts.some(value => !Number.isFinite(value))) return true;
    const time = String(meeting?.checkInStart || '00:00').split(':').map(Number);
    const openedAt = new Date(parts[0], parts[1] - 1, parts[2], time[0] || 0, time[1] || 0, 0);
    const recordedAt = new Date(log.checkInTime);
    return Number.isFinite(recordedAt.getTime()) && recordedAt >= openedAt;
};

window.checkAndRenderMeetingBanner = async function() {
    const container = document.getElementById('meeting-banner-container');
    if (!container) return;

    const currentUserId = localStorage.getItem('currentUserId');
    if (!currentUserId) return;

    try {
        const todayMeetings = await DBService.getTodayMeetings();
        if (todayMeetings.length === 0) {
            container.style.display = 'none';
            return;
        }

        const users = await DBService.getUsers();
        const currentUser = users.find(u => u.id === currentUserId);
        if (!currentUser) return;

        const now = new Date();
        const monthStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
        let specLabel = '';
        try {
            const loggedMeetings = await DBService.getMonthlyMeetings(monthStr);
            if (loggedMeetings?.records?.[currentUserId]?.chuyen_mon) {
                specLabel = loggedMeetings.records[currentUserId].chuyen_mon;
            }
        } catch(e) {
            console.warn("Could not load monthly meetings in banner check:", e);
        }
        if (!specLabel) {
            specLabel = window.formatUserSpecialty(currentUser);
        }

        const userSpecs = specLabel.toUpperCase();
        
        const matchingMeetings = todayMeetings.filter(m => {
            // Danh sách mời rỗng nghĩa là "cả tổ", không phải "không ai".
            if (Array.isArray(m.attendees) && m.attendees.length > 0) {
                return m.attendees.includes(currentUserId);
            }
            let deptKey = (m.department || '').toUpperCase();
            if (deptKey === 'TG TA') return userSpecs.includes('TG TA');
            if (deptKey === 'TG T-TV') return userSpecs.includes('TG T-TV');
            if (deptKey === 'TOÁN TƯ DUY' || deptKey === 'TTD') return userSpecs.includes('TOÁN TƯ DUY') || userSpecs.includes('TTD');
            if (deptKey === 'TIẾP TÂN' || deptKey === 'TT') return userSpecs.includes('TIẾP TÂN') || userSpecs.includes('TT');
            return false;
        });

        if (matchingMeetings.length === 0) {
            container.style.display = 'none';
            return;
        }

        let bannerHtml = '';
        const currentTime = new Date();
        
        for (const meeting of matchingMeetings) {
            const [_y, _m, _d] = meeting.date.split('-').map(Number);
            
            const [ciSH, ciSM] = meeting.checkInStart.split(':').map(Number);
            const ciStart = new Date(_y, _m - 1, _d, ciSH, ciSM, 0);
            
            const [eH, eM] = meeting.endTime.split(':').map(Number);
            const mEnd = new Date(_y, _m - 1, _d, eH, eM, 0);

            if (currentTime < ciStart || currentTime > mEnd) {
                continue;
            }

            const attendanceSnap = await db.collection('meeting_attendance').doc(`${meeting.id}_${currentUserId}`).get();
            const rawAttendance = attendanceSnap.exists ? attendanceSnap.data() : null;
            // Một tài liệu meeting_attendance KHÔNG đồng nghĩa với đã điểm danh:
            // bản ghi xác nhận tham gia (RSVP) chưa có trạng thái, và bản ghi
            // tạo trước giờ mở điểm danh không hợp lệ. Nếu coi mọi tài liệu là
            // "đã điểm danh", nút điểm danh biến mất và nhân viên bị tính vắng.
            const attendanceData = window.isValidMeetingCheckIn(rawAttendance, meeting)
                ? rawAttendance : null;
            const rsvpState = rawAttendance?.rsvp || '';

            container.style.display = 'block';
            
            const deptLabel = meeting.department === 'CUSTOM' ? 'Tự chọn thành viên' : meeting.department;
            const timeRange = `${meeting.startTime} - ${meeting.endTime}`;
            const ciRange = `${meeting.checkInStart} - ${meeting.checkInClose}`;

            if (attendanceData) {
                const checkInAt = attendanceData.checkInTime ? new Date(attendanceData.checkInTime) : null;
                const checkInTimeStr = checkInAt && Number.isFinite(checkInAt.getTime())
                    ? checkInAt.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
                    : '';
                const isLate = attendanceData.status === 'Trễ';
                const statusColor = isLate ? '#D97706' : '#059669';
                
                bannerHtml += `
                    <div class="glass-panel meeting-banner" style="
                        background: linear-gradient(135deg, rgba(243, 244, 246, 0.9) 0%, rgba(249, 250, 251, 0.95) 100%);
                        border-left: 5px solid #7C3AED;
                        padding: 1.25rem;
                        border-radius: 12px;
                        margin-bottom: 1rem;
                        display: flex;
                        justify-content: space-between;
                        align-items: center;
                        box-shadow: var(--shadow-md);
                        backdrop-filter: blur(8px);
                    ">
                        <div>
                            <h3 style="color: #4C1D95; font-size: 1.1rem; font-weight: 700; margin-bottom: 0.25rem; display: flex; align-items: center; gap: 8px;">
                                ${window.getIconHtml('calendar', {width: '18', height: '18', stroke: '#7C3AED'})}
                                Lịch Họp Định Kỳ: ${meeting.title || 'Họp bộ phận'}
                            </h3>
                            <div style="font-size: 0.85rem; color: #5B21B6; opacity: 0.9;">
                                <span style="display:inline-block; margin-right: 1.5rem;"><strong>Bộ phận:</strong> ${deptLabel}</span>
                                <span style="display:inline-flex; align-items:center; gap:4px; margin-right: 1.5rem;">${window.getIconHtml('clock', {width: '14', height: '14'})} ${timeRange}</span>
                            </div>
                        </div>
                        <div>
                            <span style="
                                display: inline-flex;
                                align-items: center;
                                gap: 6px;
                                background: ${isLate ? '#FEF3C7' : '#D1FAE5'};
                                color: ${statusColor};
                                padding: 6px 14px;
                                border-radius: 20px;
                                font-weight: 700;
                                font-size: 0.85rem;
                                border: 1.5px solid ${statusColor};
                            ">
                                ${window.getIconHtml('check-circle', {width: '16', height: '16', stroke: statusColor})}
                                Đã điểm danh (${attendanceData.status})${checkInTimeStr ? ' lúc ' + checkInTimeStr : ''}
                            </span>
                        </div>
                    </div>
                `;
            } else {
                bannerHtml += `
                    <div class="glass-panel meeting-banner" style="
                        background: linear-gradient(135deg, rgba(245, 243, 255, 0.9) 0%, rgba(255, 255, 255, 0.95) 100%);
                        border-left: 5px solid #7C3AED;
                        padding: 1.25rem;
                        border-radius: 12px;
                        margin-bottom: 1rem;
                        display: flex;
                        justify-content: space-between;
                        align-items: center;
                        box-shadow: var(--shadow-lg);
                        backdrop-filter: blur(8px);
                        animation: pulse-banner 2s infinite alternate;
                    ">
                        <div>
                            <h3 style="color: #4C1D95; font-size: 1.1rem; font-weight: 700; margin-bottom: 0.25rem; display: flex; align-items: center; gap: 8px;">
                                ${window.getIconHtml('calendar', {width: '18', height: '18', stroke: '#7C3AED'})}
                                Lịch Họp Định Kỳ: ${meeting.title || 'Họp bộ phận'}
                            </h3>
                            <div style="font-size: 0.85rem; color: #5B21B6; opacity: 0.9;">
                                <span style="display:inline-flex; align-items:center; gap:4px; margin-right: 1.25rem;"><strong>Bộ phận:</strong> ${deptLabel}</span>
                                <span style="display:inline-flex; align-items:center; gap:4px; margin-right: 1.25rem;">${window.getIconHtml('clock', {width: '14', height: '14'})} ${timeRange}</span>
                                <span style="display:inline-flex; align-items:center; gap:4px;">${window.getIconHtml('clock', {width: '14', height: '14'})} Điểm danh: ${ciRange}</span>
                            </div>
                            ${rsvpState === 'yes'
                                ? '<div style="margin-top:0.4rem; font-size:0.8rem; font-weight:600; color:#047857;">Bạn đã xác nhận tham gia — vẫn cần bấm điểm danh để được ghi nhận.</div>'
                                : (rsvpState === 'no'
                                    ? '<div style="margin-top:0.4rem; font-size:0.8rem; font-weight:600; color:#4338CA;">Bạn đã báo vắng (có phép). Nếu vẫn dự họp, hãy bấm điểm danh.</div>'
                                    : '')}
                        </div>
                        <div>
                            <button class="btn meeting-banner-btn" onclick="checkInToMeeting('${meeting.id}', this)" style="
                                background: linear-gradient(135deg, #7C3AED 0%, #6D28D9 100%);
                                color: white;
                                padding: 0.6rem 1.25rem;
                                border-radius: 8px;
                                font-weight: 700;
                                box-shadow: 0 4px 12px rgba(124, 58, 237, 0.3);
                                border: none;
                                display: inline-flex;
                                align-items: center;
                                gap: 6px;
                                cursor: pointer;
                                transition: all 0.2s;
                            " onmouseover="this.style.transform='translateY(-1px)'; this.style.boxShadow='0 6px 15px rgba(124, 58, 237, 0.45)';" onmouseout="this.style.transform='none'; this.style.boxShadow='0 4px 12px rgba(124, 58, 237, 0.3)';">
                                ${window.getIconHtml('check-circle', {width: '16', height: '16'})}
                                Điểm Danh Họp
                            </button>
                        </div>
                    </div>
                `;
            }
        }

        container.innerHTML = bannerHtml;
        if (bannerHtml === '') {
            container.style.display = 'none';
        } else {
            if (!document.getElementById('meeting-banner-animation-styles')) {
                const styleSheet = document.createElement("style");
                styleSheet.id = 'meeting-banner-animation-styles';
                styleSheet.innerText = `
                    @keyframes pulse-banner {
                        0% { box-shadow: 0 4px 10px rgba(124, 58, 237, 0.1); }
                        100% { box-shadow: 0 4px 18px rgba(124, 58, 237, 0.25); }
                    }
                `;
                document.head.appendChild(styleSheet);
            }
            if (window.lucide) window.lucide.createIcons();
        }

    } catch (error) {
        console.error("Error checking meeting banner:", error);
    }
};

window.checkInToMeeting = async function(meetingId, btn) {
    if (btn) btn.disabled = true;
    
    const currentUserId = localStorage.getItem('currentUserId');
    const userFullName = localStorage.getItem('userFullName') || localStorage.getItem('currentUser');
    
    if (!currentUserId) {
        alert("Vui lòng đăng nhập lại!");
        if (btn) btn.disabled = false;
        return;
    }

    try {
        const meetingDoc = await db.collection('meetings').doc(meetingId).get();
        if (!meetingDoc.exists) {
            alert("Cuộc họp không tồn tại!");
            if (btn) btn.disabled = false;
            return;
        }

        const meeting = meetingDoc.data();
        const now = new Date();
        const [_y, _m, _d] = meeting.date.split('-').map(Number);

        const [ciSH, ciSM] = (meeting.checkInStart || '00:00').split(':').map(Number);
        const ciStart = new Date(_y, _m - 1, _d, ciSH, ciSM, 0);
        const [ciCH, ciCM] = meeting.checkInClose.split(':').map(Number);
        const ciClose = new Date(_y, _m - 1, _d, ciCH, ciCM, 0);
        const [eH, eM] = (meeting.endTime || '23:59').split(':').map(Number);
        const mEnd = new Date(_y, _m - 1, _d, eH, eM, 0);

        // Cùng một cửa sổ thời gian với trang "Họp Của Tôi" — banner không được
        // là đường vòng để điểm danh sớm hoặc sau khi họp đã kết thúc.
        if (now < ciStart) {
            alert('Chưa tới giờ điểm danh.');
            if (btn) btn.disabled = false;
            return;
        }
        if (now > mEnd) {
            alert('Cuộc họp đã kết thúc, không thể điểm danh.');
            if (btn) btn.disabled = false;
            return;
        }

        // Và cùng một điều kiện mạng/cơ sở. Trước đây banner bỏ qua bước này nên
        // nhân viên vẫn điểm danh được từ xa dù admin đã bật "bắt buộc đúng IP mạng".
        if (meeting.requireNetwork !== false) {
            try {
                await DBService.assertMeetingLocationAllowed();
            } catch (gpsErr) {
                alert(gpsErr.message || 'IP Mạng không hợp lệ! Vui lòng kết nối đúng Wifi của cơ sở để điểm danh.');
                if (btn) btn.disabled = false;
                return;
            }
        }

        let status = 'Có';
        if (now > ciClose) {
            status = 'Trễ';
        }

        // Nhân viên tự điểm danh — chỉ ghi meeting_attendance (không đụng meetings_log của admin)
        await DBService.selfCheckInMeeting(meetingId, currentUserId, userFullName, status);

        if (typeof UIService !== 'undefined' && UIService.toast) {
            UIService.toast(`Điểm danh họp thành công! Trạng thái: ${status}`, "success");
        } else {
            alert(`Điểm danh họp thành công! Trạng thái: ${status}`);
        }

        await window.checkAndRenderMeetingBanner();
        
        if (window.location.pathname.includes('hop-dinh-ky.html') && typeof renderMeetingsGrid === 'function') {
            await renderMeetingsGrid();
        }
    } catch(err) {
        alert("Lỗi điểm danh: " + err.message);
        if (btn) btn.disabled = false;
    }
};

// ================= PASSWORD SELF-SERVICE =================

window.togglePasswordVisibility = function(inputId, btn) {
    const input = document.getElementById(inputId);
    if (!input) return;
    // Trang đăng nhập dùng SVG gắn sẵn (không tải thư viện icon) → chỉ đổi qua lại 2 hình.
    const inlineOpen = btn.querySelector('.eye-open');
    const inlineOff = btn.querySelector('.eye-off');
    if (inlineOpen && inlineOff) {
        const show = input.type === 'password';
        input.type = show ? 'text' : 'password';
        // SVG không có thuộc tính .hidden như phần tử HTML → phải đặt/bỏ thuộc tính thật.
        inlineOpen.toggleAttribute('hidden', show);
        inlineOff.toggleAttribute('hidden', !show);
        btn.setAttribute('aria-label', show ? 'Ẩn mật khẩu' : 'Hiện mật khẩu');
        return;
    }
    const icon = btn.querySelector('i');
    if (input.type === 'password') {
        input.type = 'text';
        if (icon) {
            icon.setAttribute('data-lucide', 'eye-off');
            if (window.lucide) window.lucide.createIcons({ root: btn });
        }
    } else {
        input.type = 'password';
        if (icon) {
            icon.setAttribute('data-lucide', 'eye');
            if (window.lucide) window.lucide.createIcons({ root: btn });
        }
    }
};

window.openChangePasswordModal = function() {
    const modal = document.getElementById('change-password-modal');
    if (!modal) return;
    
    // Clear old inputs
    document.getElementById('pwd-current').value = '';
    document.getElementById('pwd-new').value = '';
    document.getElementById('pwd-confirm').value = '';
    
    // Reset inputs type to password and reset eye icons
    ['pwd-current', 'pwd-new', 'pwd-confirm'].forEach(id => {
        const input = document.getElementById(id);
        if (input) input.type = 'password';
    });
    
    modal.querySelectorAll('button[type="button"] i').forEach(icon => {
        icon.setAttribute('data-lucide', 'eye');
        if (window.lucide) window.lucide.createIcons({ root: icon.parentElement });
    });
    
    modal.style.display = 'flex';
};

window.closeChangePasswordModal = function() {
    const modal = document.getElementById('change-password-modal');
    if (modal) modal.style.display = 'none';
};

window.handleChangePassword = async function(event) {
    if (event) event.preventDefault();
    
    const currentPassword = document.getElementById('pwd-current').value;
    const newPassword = document.getElementById('pwd-new').value;
    const confirmPassword = document.getElementById('pwd-confirm').value;
    const btnSubmit = document.getElementById('btn-submit-password');
    
    if (newPassword.length < 6) {
        if (typeof UIService !== 'undefined' && UIService.toast) {
            UIService.toast("Mật khẩu mới phải có ít nhất 6 ký tự!", "error");
        } else {
            alert("Mật khẩu mới phải có ít nhất 6 ký tự!");
        }
        return;
    }
    
    if (newPassword !== confirmPassword) {
        if (typeof UIService !== 'undefined' && UIService.toast) {
            UIService.toast("Mật khẩu mới và xác nhận mật khẩu không khớp nhau!", "error");
        } else {
            alert("Mật khẩu mới và xác nhận mật khẩu không khớp nhau!");
        }
        return;
    }
    
    const originalText = btnSubmit.innerText;
    btnSubmit.innerText = 'Đang xử lý...';
    btnSubmit.disabled = true;

    let authPasswordChanged = false;
    try {
        const user = firebase.auth().currentUser;
        if (!user) {
            throw new Error("Không tìm thấy phiên đăng nhập. Vui lòng đăng nhập lại!");
        }
        
        // Reauthenticate
        const email = user.email;
        const credential = firebase.auth.EmailAuthProvider.credential(email, currentPassword);
        await user.reauthenticateWithCredential(credential);
        
        // Update Auth Password
        await user.updatePassword(newPassword);
        authPasswordChanged = true;
        
        // Keep the compatibility credential in the restricted collection. Passwords
        // must never be written back into the broadly used staff profile document.
        const currentUserId = localStorage.getItem('currentUserId');
        if (!currentUserId || typeof DBService === 'undefined') {
            throw new Error('Không xác định được hồ sơ nhân sự để đồng bộ mật khẩu.');
        }
        await DBService.updateOwnCredentialPassword(currentUserId, newPassword);
        
        if (typeof UIService !== 'undefined' && UIService.toast) {
            UIService.toast("Đổi mật khẩu thành công!", "success");
        } else {
            alert("Đổi mật khẩu thành công!");
        }
        window.closeChangePasswordModal();
    } catch (error) {
        console.error("Change Password Error:", error);
        let errorMsg = error.message;
        if (authPasswordChanged) {
            try {
                const user = firebase.auth().currentUser;
                if (!user) throw new Error('Phiên đăng nhập đã mất.');
                await user.updatePassword(currentPassword);
                errorMsg += ' Thay đổi đã được hoàn tác, mật khẩu cũ vẫn còn hiệu lực.';
            } catch (rollbackError) {
                console.error('Password rollback failed:', rollbackError);
                errorMsg += ' Mật khẩu đăng nhập đã đổi nhưng hồ sơ xác thực chưa đồng bộ; hãy báo Admin ngay.';
            }
        }
        if (error.code === 'auth/wrong-password') {
            errorMsg = "Mật khẩu hiện tại không chính xác!";
        } else if (error.code === 'auth/weak-password') {
            errorMsg = "Mật khẩu mới quá yếu!";
        } else if (error.code === 'auth/requires-recent-login') {
            errorMsg = "Vui lòng đăng nhập lại trước khi đổi mật khẩu!";
        }
        
        if (typeof UIService !== 'undefined' && UIService.toast) {
            UIService.toast("Lỗi: " + errorMsg, "error");
        } else {
            alert("Lỗi: " + errorMsg);
        }
    } finally {
        btnSubmit.innerText = originalText;
        btnSubmit.disabled = false;
    }
};

// ================= PWA SYSTEM NOTIFICATIONS =================

function syncNotificationPermissionButton() {
    if (typeof renderNotificationStatusCard === 'function') renderNotificationStatusCard();
    const button = document.getElementById('btn-enable-notifications');
    if (!button) return;
    if (!('Notification' in window)) {
        button.hidden = true;
        return;
    }
    if (Notification.permission === 'granted') {
        button.hidden = true;
        return;
    }
    button.hidden = false;
    if (Notification.permission === 'denied') {
        button.disabled = true;
        button.textContent = 'Thông báo đã bị chặn';
        button.title = 'Thông báo đang bị chặn trong cài đặt trình duyệt.';
        return;
    }
    button.disabled = false;
    button.textContent = 'Bật thông báo';
    button.title = 'Bật thông báo hệ thống khi bạn chủ động chọn.';
}

// Trạng thái nhận thông báo của CHÍNH máy đang mở app — để nhân viên (và quản lý cầm máy họ)
// biết ngay vì sao máy chưa nhận nhắc vào ca và phải làm gì.
function getDeviceNotificationState() {
    const ua = navigator.userAgent || '';
    const isIOS = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const isStandalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
    if (/Zalo|FBAN|FBAV|FB_IAB|Instagram|Messenger|Line\//i.test(ua)) return 'inapp';
    if (isIOS && !isStandalone) return 'ios-install';
    if (!('Notification' in window) || !('serviceWorker' in navigator)) return 'unsupported';
    if (Notification.permission === 'denied') return 'blocked';
    if (Notification.permission !== 'granted') return 'off';
    return isPushActiveOnThisDevice() ? 'on' : 'partial';
}
window.getDeviceNotificationState = getDeviceNotificationState;

function renderNotificationStatusCard() {
    const card = document.getElementById('notif-status-card');
    if (!card) return;
    const state = getDeviceNotificationState();
    const isIOS = /iPhone|iPad|iPod/i.test(navigator.userAgent || '');
    const content = {
        on: ['Máy này đang nhận nhắc vào ca', 'Nhắc trước giờ vào ca 8 phút, kèm thông báo chấm bù, tăng ca, bảng lương — kể cả khi đã tắt app. Không cần bấm Đăng xuất sau mỗi ca.', []],
        partial: ['Mới nhận khi đang mở app', 'Máy đã cho phép thông báo nhưng chưa kết nối nhận thông báo khi tắt app. Bấm "Kết nối lại".', []],
        off: ['Chưa bật nhắc vào ca', 'Bật để được nhắc trước giờ vào ca 8 phút và biết ngay khi chấm bù, bảng lương có kết quả.', []],
        blocked: ['Thông báo đang bị chặn', 'Máy đã từ chối thông báo của app. Mở lại như sau:', isIOS
            ? ['Mở Cài đặt của iPhone → Thông báo', 'Chọn "Chấm Công TDT"', 'Bật "Cho phép thông báo" (và Màn hình khoá, Biểu ngữ)']
            : ['Bấm biểu tượng ổ khoá / cài đặt cạnh thanh địa chỉ (hoặc giữ biểu tượng app → Thông tin ứng dụng)', 'Chọn Thông báo → Cho phép', 'Mở lại app']],
        'ios-install': ['iPhone: cần thêm app ra màn hình chính', 'iPhone chỉ nhận thông báo và giữ đăng nhập khi mở bằng biểu tượng app. Làm 1 lần:', [
            'Mở trang này bằng Safari', 'Bấm nút Chia sẻ (ô vuông có mũi tên) ở thanh dưới', 'Chọn "Thêm vào MH chính" → Thêm',
            'Mở app bằng biểu tượng "Chấm Công TDT", đăng nhập rồi bấm Bật thông báo. Xoá bớt biểu tượng cũ nếu có nhiều cái']],
        inapp: ['Đang mở trong Zalo / Facebook', 'Trình duyệt trong Zalo, Facebook không nhận được thông báo và hay mất đăng nhập.', [
            'Bấm dấu ba chấm ở góc trên', 'Chọn "Mở bằng trình duyệt" (Safari / Chrome)', isIOS ? 'Sau đó thêm app ra màn hình chính để nhận thông báo' : 'Đăng nhập và bấm Bật thông báo']],
        unsupported: ['Trình duyệt này chưa hỗ trợ thông báo', 'Hãy dùng Chrome (Android) hoặc Safari rồi thêm app ra màn hình chính (iPhone).', []]
    }[state];
    card.hidden = false;
    card.dataset.state = state;
    const icon = card.querySelector('.nv-notif-icon');
    if (icon) icon.innerHTML = tdtIcon(state === 'on' ? 'checkCircle' : (state === 'blocked' ? 'bellOff' : (state === 'ios-install' ? 'plusSquare' : (state === 'inapp' ? 'external' : 'bell'))), 22);
    const title = card.querySelector('#notif-status-title');
    const text = card.querySelector('#notif-status-text');
    const steps = card.querySelector('#notif-status-steps');
    if (title) title.textContent = content[0];
    if (text) text.textContent = content[1];
    if (steps) {
        steps.innerHTML = '';
        content[2].forEach(step => { const li = document.createElement('li'); li.textContent = step; steps.appendChild(li); });
        steps.hidden = content[2].length === 0;
    }
    const retry = card.querySelector('#btn-reconnect-notifications');
    if (retry) retry.hidden = state !== 'partial';
    const test = card.querySelector('#btn-test-notification');
    if (test) test.hidden = !(state === 'on' || state === 'partial');
}
window.renderNotificationStatusCard = renderNotificationStatusCard;

window.reconnectPushNotifications = async function(button = null) {
    if (button) button.disabled = true;
    try {
        const ok = await window.registerPushNotifications();
        if (typeof UIService !== 'undefined' && UIService.toast) {
            UIService.toast(ok ? 'Đã kết nối: máy này sẽ nhận nhắc vào ca cả khi tắt app.' : 'Chưa kết nối được. Kiểm tra mạng rồi thử lại.', ok ? 'success' : 'warning');
        }
    } finally {
        if (button) button.disabled = false;
        renderNotificationStatusCard();
    }
};

// Hiện một thông báo NGAY TRÊN MÁY NÀY để kiểm tra điện thoại có cho hiện biểu ngữ/màn hình khoá
// hay không (Không làm phiền, Tập trung… sẽ chặn). Không gửi gì cho người khác.
window.sendTestNotification = function(button = null) {
    if (!('Notification' in window) || Notification.permission !== 'granted') { renderNotificationStatusCard(); return; }
    if (button) { button.disabled = true; setTimeout(() => { button.disabled = false; }, 4000); }
    window.showLocalNotification('Thông báo thử — Chấm Công TDT',
        'Nếu bạn thấy dòng này ở đầu màn hình hoặc màn hình khoá, nhắc vào ca đã hoạt động trên máy này.',
        'tdt_test_notification', 'nhan-vien.html');
};

// ================= WEB PUSH (FCM) =================
// Thông báo đẩy khi app đang TẮT: máy chủ (Cloud Functions) gửi qua FCM tới mã thiết bị lưu
// ở push_tokens. SDK Messaging chỉ tải khi người dùng đã cho phép thông báo.
const FIREBASE_MESSAGING_SDK = 'https://www.gstatic.com/firebasejs/12.18.0/firebase-messaging-compat.js';
let messagingSdkPromise = null;

function loadMessagingSdk() {
    if (typeof firebase !== 'undefined' && firebase.messaging) return Promise.resolve();
    if (messagingSdkPromise) return messagingSdkPromise;
    messagingSdkPromise = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = FIREBASE_MESSAGING_SDK;
        script.onload = resolve;
        script.onerror = () => { messagingSdkPromise = null; reject(new Error('Không tải được Firebase Messaging.')); };
        document.head.appendChild(script);
    });
    return messagingSdkPromise;
}

async function sha256Hex(text) {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return Array.from(new Uint8Array(digest)).map(byte => byte.toString(16).padStart(2, '0')).join('');
}

function isPushActiveOnThisDevice() {
    const staffId = localStorage.getItem('currentUserId');
    return !!staffId && localStorage.getItem('push_token_owner') === staffId && !!localStorage.getItem('push_token_id');
}
window.isPushActiveOnThisDevice = isPushActiveOnThisDevice;

window.registerPushNotifications = async function() {
    try {
        const staffId = localStorage.getItem('currentUserId');
        const authUid = window.auth?.currentUser?.uid;
        if (!staffId || !authUid || typeof db === 'undefined') return false;
        if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return false;
        if (Notification.permission !== 'granted') return false;
        await loadMessagingSdk();
        if (typeof firebase.messaging.isSupported === 'function' && !(await firebase.messaging.isSupported())) return false;
        const registration = await navigator.serviceWorker.ready;
        const token = await firebase.messaging().getToken({ serviceWorkerRegistration: registration });
        if (!token) return false;
        const tokenId = await sha256Hex(token);
        await db.collection('push_tokens').doc(tokenId).set({
            staffId, authUid, token, enabled: true,
            userAgent: String(navigator.userAgent || '').slice(0, 200),
            updatedAt: firebase.firestore.FieldValue.serverTimestamp()
        });
        localStorage.setItem('push_token_id', tokenId);
        localStorage.setItem('push_token_owner', staffId);
        return true;
    } catch (error) {
        console.warn('[Push] Chưa bật được thông báo đẩy:', error?.code || error?.message || error);
        return false;
    }
};

async function unregisterPushNotifications() {
    const tokenId = localStorage.getItem('push_token_id');
    localStorage.removeItem('push_token_id');
    localStorage.removeItem('push_token_owner');
    if (!tokenId || typeof db === 'undefined') return;
    try { await db.collection('push_tokens').doc(tokenId).delete(); }
    catch (error) { console.warn('[Push] Không gỡ được mã thiết bị:', error?.code || error); }
}

window.initPWANotifications = function() {
    const currentUser = localStorage.getItem('currentUser');
    const currentUserId = localStorage.getItem('currentUserId');
    if (!currentUser || !currentUserId) return;

    // Notification permission must be a separate, explicit user choice. An
    // automatic prompt on page load can be mistaken for attendance permission
    // and competes with a mobile browser's check-in location prompt.
    syncNotificationPermissionButton();
    // Đã cho phép từ trước → làm mới mã thiết bị (FCM có thể xoay mã) mà không hỏi lại.
    if ('Notification' in window && Notification.permission === 'granted') {
        window.registerPushNotifications().then(() => renderNotificationStatusCard());
    } else setTimeout(maybePromptNotifications, 2500);

    // Set up real-time listener for new meetings
    window.setupMeetingsNotificationListener();

    // Start periodic check for shift and meeting start reminders
    // First run after 5 seconds, then every 60 seconds
    setTimeout(window.checkUpcomingMeetingsAndShifts, 5000);
    setInterval(window.checkUpcomingMeetingsAndShifts, 60000);
    console.log('[Notification] System initialized');
};

// Nút "Bật thông báo" chỉ nằm ở trang Bảng Cá Nhân nên nhiều người không thấy. Mời một lần
// mỗi 3 ngày, ngay trên trang đang mở; trình duyệt bắt buộc phải bấm tay mới hỏi quyền.
function maybePromptNotifications() {
    if (!localStorage.getItem('currentUserId') || document.getElementById('notif-cta')) return;
    const state = getDeviceNotificationState();
    // 'off' → hỏi quyền ngay tại chỗ. iPhone chưa cài app / đang trong Zalo → không hỏi được quyền,
    // chỉ dẫn tới hướng dẫn trên Bảng Cá Nhân (trước đây nhóm này không hề thấy lời mời nào).
    if (!['off', 'ios-install', 'inapp'].includes(state)) return;
    const snoozed = Number(localStorage.getItem('notif_prompt_snoozed_at') || 0);
    if (Date.now() - snoozed < 3 * 24 * 3600 * 1000) return;
    const onGuidePage = !!document.getElementById('notif-status-card');
    if (state !== 'off' && onGuidePage) return; // thẻ hướng dẫn đã nằm ngay trên trang
    const box = document.createElement('div');
    box.id = 'notif-cta';
    box.className = 'notif-cta';
    box.setAttribute('role', 'dialog');
    const title = state === 'off' ? 'Bật nhắc vào ca' : (state === 'inapp' ? 'Mở bằng trình duyệt để nhận nhắc vào ca' : 'Thêm app ra màn hình chính');
    const text = state === 'off'
        ? 'Nhận nhắc trước giờ vào ca 8 phút và thông báo chấm bù, bảng lương — kể cả khi đã tắt app.'
        : 'Máy này chưa nhận được thông báo và dễ mất đăng nhập. Xem cách làm 1 lần (khoảng 30 giây).';
    box.innerHTML = `<div class="notif-cta-icon">${tdtIcon(state === 'off' ? 'bell' : (state === 'inapp' ? 'external' : 'plusSquare'), 22)}</div>
        <div class="notif-cta-body"><div class="notif-cta-title"></div><div class="notif-cta-text"></div>
        <div class="notif-cta-actions"><button type="button" data-act="on" class="btn btn-primary"></button>
        <button type="button" data-act="later" class="btn btn-ghost">Để sau</button></div></div>`;
    box.querySelector('.notif-cta-title').textContent = title;
    box.querySelector('.notif-cta-text').textContent = text;
    box.querySelector('[data-act="on"]').textContent = state === 'off' ? 'Bật thông báo' : 'Xem hướng dẫn';
    box.querySelector('[data-act="later"]').onclick = () => {
        localStorage.setItem('notif_prompt_snoozed_at', String(Date.now()));
        box.remove();
    };
    box.querySelector('[data-act="on"]').onclick = async () => {
        box.remove();
        localStorage.setItem('notif_prompt_snoozed_at', String(Date.now()));
        if (state === 'off') await window.requestNotificationPermission();
        else window.location.href = 'nhan-vien.html#notif-status-card';
    };
    document.body.appendChild(box);
}

window.requestNotificationPermission = async function(button = null) {
    if (!('Notification' in window)) {
        console.warn("Trình duyệt này không hỗ trợ thông báo.");
        syncNotificationPermissionButton();
        return false;
    }
    if (Notification.permission === 'granted') {
        syncNotificationPermissionButton();
        return true;
    }
    if (Notification.permission === 'denied') {
        syncNotificationPermissionButton();
        return false;
    }
    if (button) button.disabled = true;
    try {
        const permission = await Notification.requestPermission();
        const enabled = permission === 'granted';
        if (enabled) {
            const pushReady = await window.registerPushNotifications();
            if (typeof UIService !== 'undefined' && UIService.toast) {
                UIService.toast(pushReady
                    ? 'Đã bật thông báo: bạn sẽ nhận nhắc vào ca và thông báo cả khi đã tắt app.'
                    : 'Đã bật thông báo khi app đang mở. Máy này chưa hỗ trợ thông báo khi tắt app (iPhone cần cài app lên màn hình chính).',
                    pushReady ? 'success' : 'warning');
            }
        }
        return enabled;
    } catch (error) {
        console.warn('[Notification] Permission request failed:', error?.name || 'unknown');
        return false;
    } finally {
        syncNotificationPermissionButton();
    }
};

window.isUserMatchingMeeting = function(user, meeting) {
    if (!meeting || !user) return false;
    if (Array.isArray(meeting.attendees) && meeting.attendees.length > 0) {
        return meeting.attendees.includes(user.id);
    }
    const specLabel = window.formatUserSpecialty(user) || '';
    const userSpecs = specLabel.toUpperCase();
    let deptKey = (meeting.department || '').toUpperCase();
    if (deptKey === 'TG TA') return userSpecs.includes('TG TA');
    if (deptKey === 'TG T-TV') return userSpecs.includes('TG T-TV');
    if (deptKey === 'TOÁN TƯ DUY' || deptKey === 'TTD') return userSpecs.includes('TOÁN TƯ DUY') || userSpecs.includes('TTD');
    if (deptKey === 'TIẾP TÂN' || deptKey === 'TT') return userSpecs.includes('TIẾP TÂN') || userSpecs.includes('TT');
    return false;
};

window.showLocalNotification = function(title, body, tag, url) {
    if ('Notification' in window && Notification.permission === 'granted') {
        if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
            navigator.serviceWorker.ready.then(registration => {
                registration.showNotification(title, {
                    body: body,
                    icon: 'images/logo-192.webp',
                    badge: 'images/logo-192.webp',
                    tag: tag || undefined,
                    renotify: true,
                    vibrate: [200, 100, 200],
                    data: url ? { url } : undefined
                });
            }).catch(err => {
                console.warn("Service Worker notification failed, falling back to window Notification:", err);
                new Notification(title, { body: body, icon: 'images/logo-192.webp' });
            });
        } else {
            new Notification(title, { body: body, icon: 'images/logo-192.webp' });
        }
    }
    
    // Also show toast if the page is currently visible/active!
    if (document.visibilityState === 'visible' && typeof UIService !== 'undefined' && UIService.toast) {
        UIService.toast(body, 'info');
    }
};

window.setupMeetingsNotificationListener = function() {
    const currentUserId = localStorage.getItem('currentUserId');
    if (!currentUserId || typeof db === 'undefined') return;

    db.collection('users').doc(currentUserId).get().then(userDoc => {
        if (!userDoc.exists) return;
        const user = { id: userDoc.id, ...userDoc.data() };

        const now = new Date();
        const todayStr = getLocalDateKeyFromDate(now);

        let isInitialLoad = true;
        
        db.collection('meetings')
            .where('date', '==', todayStr)
            .onSnapshot(snapshot => {
                snapshot.docChanges().forEach(change => {
                    if (change.type === 'added') {
                        const meeting = { id: change.doc.id, ...change.doc.data() };
                        if (!isInitialLoad) {
                            if (window.isUserMatchingMeeting(user, meeting)) {
                                const notifiedKey = `notified_meeting_new_${meeting.id}`;
                                if (!localStorage.getItem(notifiedKey)) {
                                    window.showLocalNotification(
                                        `Lịch họp mới: ${meeting.title || 'Họp định kỳ'}`,
                                        `Cuộc họp diễn ra lúc ${meeting.startTime} hôm nay tại bộ phận ${meeting.department === 'CUSTOM' ? 'Tự chọn' : meeting.department}.`,
                                        `meeting_new_${meeting.id}`
                                    );
                                    localStorage.setItem(notifiedKey, 'true');
                                }
                            }
                        }
                    }
                });
                isInitialLoad = false;
            }, err => {
                console.warn("Error listening to meetings for notifications:", err);
            });
    }).catch(err => {
        console.warn("Error fetching user for meetings listener:", err);
    });
};

// Chỉ các ca ĐẦU CHUỖI mới cần nhắc: một ca nối tiếp ngay sau (hoặc chồng giờ với) ca trước
// của cùng người thì dùng chung một lần vào ca, giống cách Bảng Công ghép phiên.
function teachingShiftsNeedingCheckIn(classes) {
    const minutes = value => { const [h, m] = String(value || '').split(':').map(Number); return h * 60 + m; };
    const sorted = (classes || []).filter(item => item.start && item.end).slice()
        .sort((a, b) => minutes(a.start) - minutes(b.start) || minutes(a.end) - minutes(b.end));
    // Chuỗi chỉ nối trong CÙNG cơ sở: chuyển cơ sở là phải chấm công lại theo vị trí mới.
    const leaders = [];
    const chainEndByBranch = new Map();
    sorted.forEach(item => {
        const branch = item.branch || '';
        const chainEnd = chainEndByBranch.get(branch);
        if (chainEnd !== undefined && minutes(item.start) <= chainEnd) {
            chainEndByBranch.set(branch, Math.max(chainEnd, minutes(item.end)));
            return;
        }
        leaders.push(item);
        chainEndByBranch.set(branch, minutes(item.end));
    });
    return leaders;
}
window.teachingShiftsNeedingCheckIn = teachingShiftsNeedingCheckIn;

async function remindUpcomingTeachingShifts(userId, dateKey, now) {
    // Máy chủ đã nhắc qua thông báo đẩy cho thiết bị này.
    if (typeof isAssignedToClass !== 'function' || isPushActiveOnThisDevice()) return;
    const sections = ['morning1', 'morning2', 'afternoon1', 'afternoon2', 'evening1', 'evening2'];
    const days = await Promise.all(['cs1', 'cs2', 'cs3'].map(branch =>
        DBService.getSchedule(`${branch}__${dateKey}`).then(day => ({ branch, day: day || {} }), () => ({ branch, day: {} }))));
    const classes = [];
    days.forEach(({ branch, day }) => sections.forEach(section => (day[section] || []).forEach(row => {
        if (!row || row.isClosed === true || !isAssignedToClass(row, userId)) return;
        if (window.TeacherShiftState?.isMainTeacherAbsent?.(row, userId)) return;
        classes.push({ branch, start: row.start, end: row.end, lop: row.lop || 'Ca dạy' });
    })));
    const [y, m, d] = dateKey.split('-').map(Number);
    for (const item of teachingShiftsNeedingCheckIn(classes)) {
        const [h, min] = String(item.start).split(':').map(Number);
        const start = new Date(y, m - 1, d, h, min, 0, 0);
        const diffMins = (start.getTime() - now.getTime()) / 60000;
        if (diffMins > 8 || diffMins < -30) continue;
        const key = `notified_teaching_checkin_${dateKey}_${item.branch}_${item.start}`;
        if (localStorage.getItem(key)) continue;
        const attendance = await DBService.getPersonalAttendance(dateKey, userId);
        const checkedIn = (attendance?.sessions || []).some(session => session && !session.isAbsent && session.checkIn &&
            (!session.checkOut || new Date(session.checkOut).getTime() > start.getTime()));
        localStorage.setItem(key, 'true');
        if (checkedIn) continue;
        window.showLocalNotification(
            `Nhắc vào ca dạy lúc ${item.start}`,
            `${item.lop} · ${item.branch.toUpperCase()} (${item.start}–${item.end}). Vui lòng Chấm Công để Vào ca!`,
            `teaching_checkin_${dateKey}_${item.branch}_${item.start}`,
            'cham-cong.html'
        );
    }
}

window.checkUpcomingMeetingsAndShifts = async function() {
    const currentUserId = localStorage.getItem('currentUserId');
    if (!currentUserId || typeof db === 'undefined' || typeof DBService === 'undefined') return;

    try {
        const user = await DBService.getUser(currentUserId);
        if (!user) return;

        const now = new Date();
        const dateKey = getLocalDateKeyFromDate(now);

        // 1. Check meeting reminders (for everyone matching)
        const todayMeetings = await DBService.getTodayMeetings();
        for (const meeting of todayMeetings) {
            if (window.isUserMatchingMeeting(user, meeting)) {
                const [mSH, mSM] = meeting.startTime.split(':').map(Number);
                const [_y, _m, _d] = meeting.date.split('-').map(Number);
                const meetingStart = new Date(_y, _m - 1, _d, mSH, mSM, 0, 0);

                const diffMs = meetingStart.getTime() - now.getTime();
                const diffMins = Math.ceil(diffMs / (60 * 1000));

                if (diffMins > 0 && diffMins <= 10) {
                    const notifiedKey = `notified_meeting_soon_${meeting.id}`;
                    if (!localStorage.getItem(notifiedKey)) {
                        const attendanceSnap = await db.collection('meeting_attendance')
                            .doc(`${meeting.id}_${currentUserId}`).get();
                        if (!attendanceSnap.exists) {
                            window.showLocalNotification(
                                `Sắp đến giờ họp: ${meeting.title || 'Họp định kỳ'}`,
                                `Cuộc họp sẽ bắt đầu lúc ${meeting.startTime} (còn ${diffMins} phút). Vui lòng chuẩn bị vào họp!`,
                                `meeting_soon_${meeting.id}`
                            );
                            localStorage.setItem(notifiedKey, 'true');
                        }
                    }
                }
            }
        }

        // 1b. Nhắc vào ca DẠY. Chuỗi ca liên tiếp (18:00–19:30 rồi 19:30–21:00) hoặc hai lớp
        // cùng giờ chỉ cần vào ca MỘT lần → chỉ nhắc ca đầu chuỗi.
        await remindUpcomingTeachingShifts(currentUserId, dateKey, now);

        // 2. Check operational shift reminders (receptionist + office schedules)
        const userRolesArr = Array.isArray(user.roles) && user.roles.length > 0 ? user.roles : (user.role ? [user.role] : ['staff']);
        const isReceptionist = window.RolePolicy.hasReceptionistEmploymentRole(userRolesArr);
        const isOffice = window.RolePolicy.hasOfficeEmploymentRole(userRolesArr);

        if ((isReceptionist || isOffice) && !isPushActiveOnThisDevice()) {
            const SHIFT_KEYS = ['morning', 'afternoon', 'evening'];
            const DAY_KEYS_MAP = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
            const BRANCHES = ['cs1', 'cs2', 'cs3'];

            const getMonday = (d) => {
                const date = new Date(d);
                const day = date.getDay();
                const diff = date.getDate() - day + (day === 0 ? -6 : 1);
                date.setDate(diff);
                date.setHours(0, 0, 0, 0);
                return date;
            };

            const monday = getMonday(now);
            const mondayKey = `${monday.getFullYear()}-${String(monday.getMonth() + 1).padStart(2, '0')}-${String(monday.getDate()).padStart(2, '0')}`;
            const dayOfWeek = now.getDay();
            const dayIdx = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
            const dayKey = DAY_KEYS_MAP[dayIdx];

            for (const branch of BRANCHES) {
                const compositeKey = `${branch}__${mondayKey}`;
                const sources = await Promise.all([
                    Promise.all([
                        DBService.getReceptionistSchedule(compositeKey),
                        DBService.getReceptionistShiftConfig(branch)
                    ]).then(([weekData, config]) => ({ weekData, config, type: 'receptionist', label: 'trực ca' })),
                    Promise.all([
                        DBService.getOfficeSchedule(compositeKey),
                        DBService.getOfficeShiftConfig(branch)
                    ]).then(([weekData, config]) => ({ weekData, config, type: 'office', label: 'làm việc văn phòng' }))
                ]);

                for (const source of sources) {
                    const weekData = source.weekData;
                    if (!weekData) continue;
                    for (const shiftKey of SHIFT_KEYS) {
                        const shiftData = weekData[shiftKey];
                        if (!shiftData || !shiftData[dayKey]) continue;

                        const staffEntry = shiftData[dayKey].find(s => String(s.id) === String(currentUserId));
                        if (!staffEntry) continue;

                        const weekShiftCfg = weekData._shiftConfig?.[shiftKey];
                        const startStr = staffEntry.customStart || weekShiftCfg?.start || source.config?.[shiftKey]?.start || '07:00';
                        const endStr = staffEntry.customEnd || weekShiftCfg?.end || source.config?.[shiftKey]?.end || '11:30';

                        const [_acy, _acm, _acd] = dateKey.split('-').map(Number);
                        const [_ssh, _ssm] = startStr.split(':').map(Number);
                        const shiftStart = new Date(_acy, _acm - 1, _acd, _ssh, _ssm, 0, 0);
                        const timeDiffMins = (shiftStart.getTime() - now.getTime()) / (60 * 1000);

                        // Trigger if shift starts in 8 mins OR started but <= 30 mins ago
                        if (timeDiffMins <= 8 && timeDiffMins >= -30) {
                            const notifiedKey = `notified_shift_checkin_${source.type}_${dateKey}_${branch}_${shiftKey}`;
                            if (!localStorage.getItem(notifiedKey)) {
                                const attendance = await DBService.getPersonalAttendance(dateKey, currentUserId);
                                const hasOpenSession = attendance && attendance.sessions && attendance.sessions.some(s => s.checkIn && !s.checkOut);

                                if (!hasOpenSession) {
                                    window.showLocalNotification(
                                        `Nhắc ca làm việc: ${shiftKey === 'morning' ? 'Ca Sáng' : shiftKey === 'afternoon' ? 'Ca Chiều' : 'Ca Tối'}`,
                                        `Đã đến giờ ${source.label} của bạn (${startStr} - ${endStr}). Vui lòng Chấm Công để Vào ca!`,
                                        `shift_checkin_${source.type}_${dateKey}_${branch}_${shiftKey}`
                                    );
                                    localStorage.setItem(notifiedKey, 'true');
                                }
                            }
                        }
                    }
                }
            }
        }
    } catch (err) {
        console.warn("Error in checkUpcomingMeetingsAndShifts:", err);
    }
};

// ==========================================
// PERSONAL SALARY VIEWER & CASH RECEIPT (Item 1 & 2)
// ==========================================

let currentPersonalSalaryDate = new Date();
let personalSalaryLoadGeneration = 0;
let renderedPersonalSalaryMonth = '';
let renderedPersonalSalaryReceiptToken = null;
let personalSalaryWatchScope = '';
let personalSalaryWatchFingerprint = '';
let unsubscribePersonalSalary = null;

function formatNumberWithCommas(value) {
    if (value === undefined || value === null || value === '') return '';
    if (typeof value === 'number') {
        value = Math.round(value);
    } else {
        const cleanedStr = String(value).replace(/,/g, '');
        const parsedFloat = parseFloat(cleanedStr);
        if (!isNaN(parsedFloat)) {
            value = Math.round(parsedFloat);
        }
    }
    let clean = String(value).replace(/[^0-9-]/g, '');
    if (clean === '' || clean === '-') return clean;
    const num = parseInt(clean, 10);
    if (isNaN(num)) return '';
    return new Intl.NumberFormat('en-US').format(num);
}

function parseFormattedNumber(value) {
    if (!value) return 0;
    const cleaned = String(value).replace(/,/g, '');
    const num = parseFloat(cleaned);
    return isNaN(num) ? 0 : Math.round(num);
}


// Stylesheet đi kèm thẻ bảng lương. Có 2 việc:
//  1. Số tiền dùng tabular-nums để các cột tiền thẳng hàng nhau.
//  2. TRÊN ĐIỆN THOẠI: bảng 4 cột + ô "TIÊU CHÍ" rowspan=10 không thể vừa màn 375px —
//     trước đây nhân viên (và file xuất ra) phải cuộn ngang và bị CẮT MẤT SỐ TIỀN.
//     Nay bảng xếp dọc thành sổ ghi: nhãn một dòng, ghi chú dòng dưới, tiền căn phải
//     cùng hàng nhãn. Không cuộn ngang ở đâu.
// Kiểu inline trên từng ô vẫn giữ nguyên → bản máy tính KHÔNG đổi gì.
const PAYSLIP_CARD_CSS = `
<style>
.detailed-salary-card .ps-v,
.detailed-salary-card .ps-money { font-variant-numeric: tabular-nums; font-feature-settings: "tnum"; }
.detailed-salary-card .psc-head { gap: 0.9rem; }
.detailed-salary-card .psc-badges span { white-space: nowrap; }
/* Nhãn dọc ô "TIÊU CHÍ": mỗi chữ một dòng ở bản máy tính (thay cho <br>) */
.detailed-salary-card .ps-w { display: block; }
@media (max-width: 620px) {
  .detailed-salary-card { border-radius: 14px; }
  /* Đầu thẻ: tiêu đề xuống dòng đẹp, hai nhãn trạng thái không bị bó thành hình tròn */
  .detailed-salary-card .psc-head { flex-direction: column; align-items: flex-start !important; padding: 1rem 1.1rem !important; }
  .detailed-salary-card .psc-title { font-size: 1rem !important; letter-spacing: 0.01em !important; }
  .detailed-salary-card .psc-sub { font-size: 0.76rem !important; line-height: 1.55; }
  .detailed-salary-card .psc-badges { flex-wrap: wrap; gap: 0.4rem !important; }
  /* Bảng -> sổ ghi xếp dọc */
  .detailed-salary-card .ps-wrap { overflow-x: visible !important; padding: 0 !important; }
  .detailed-salary-card table { display: block; border: 0 !important; border-radius: 0 !important; }
  .detailed-salary-card colgroup { display: none; }
  .detailed-salary-card tbody { display: block; }
  .detailed-salary-card tr {
    display: grid; grid-template-columns: minmax(0, 1fr) auto;
    column-gap: 0.9rem; row-gap: 0.3rem; align-items: baseline;
    padding: 0.7rem 1.05rem; border-bottom: 1px solid #E4EAE7;
  }
  .detailed-salary-card td {
    display: block; padding: 0 !important; border: 0 !important;
    background: transparent !important; text-align: left;
  }
  /* order: trong bảng gốc thứ tự ô là NHÃN → GHI CHÚ → TIỀN, nên nếu để nguyên thì số tiền
     bị đẩy xuống dòng thứ ba. Xếp lại: nhãn và tiền cùng một hàng, ghi chú xuống dưới. */
  .detailed-salary-card .ps-spine { order: 0; }
  .detailed-salary-card .ps-k { order: 1; grid-column: 1; font-size: 0.8rem !important; line-height: 1.45; letter-spacing: 0.01em; }
  .detailed-salary-card .ps-v {
    order: 2; grid-column: 2; text-align: right !important; white-space: nowrap;
    font-size: 0.95rem !important; font-weight: 700 !important;
  }
  .detailed-salary-card .ps-note { order: 3; grid-column: 1 / -1; font-size: 0.76rem !important; color: #6B7280 !important; line-height: 1.5; }
  /* Ghi chú trống (chỉ có dấu gạch ngang) thì bỏ hẳn dòng — 7 dòng "—" liên tiếp nhìn rối.
     Bọc trong @supports để trình duyệt cũ không hiểu :has() vẫn hiển thị bình thường. */
  @supports selector(:has(*)) {
    .detailed-salary-card .ps-note:has(> .ps-dash:only-child) { display: none; }
    .detailed-salary-card tr:has(> .ps-note > .ps-dash:only-child) { row-gap: 0; }
  }
  /* Ô "TIÊU CHÍ ĐÁNH GIÁ" xoay ngang thành dải tiêu đề nhóm */
  .detailed-salary-card .ps-spine {
    grid-column: 1 / -1; text-align: left !important;
    margin: -0.7rem -1.05rem 0.45rem; padding: 0.45rem 1.05rem !important;
    background: #F1F5F3 !important; color: #374151 !important;
    font-size: 0.68rem !important; font-weight: 800 !important;
    letter-spacing: 0.09em; text-transform: uppercase;
  }
  /* ...còn trên điện thoại nằm ngang thành một dòng, có khoảng trắng giữa các chữ */
  .detailed-salary-card .ps-spine .ps-w { display: inline; }
  .detailed-salary-card .ps-spine .ps-w + .ps-w::before { content: " "; }
  .detailed-salary-card .ps-spine br { display: none; }
  .detailed-salary-card .ps-crit { font-weight: 700 !important; color: #374151 !important; }
  /* Form Tiếp Tân: nhãn tiêu chí nằm CHUNG ô với phần thống kê, nên cho ô đó xuống dòng
     thoải mái ở cột 1 (không phải nowrap như nhãn thường) và số tiền vẫn ở cột 2 cùng hàng. */
  .detailed-salary-card .ps-critblock { line-height: 1.55; }
  .detailed-salary-card .ps-critblock strong { display: block; margin-bottom: 2px; }
  /* Ba dòng tiền quan trọng: tô nền theo nghĩa, số Thực Lãnh là chữ lớn nhất trang */
  .detailed-salary-card .ps-row-total { background: #FFFBEB !important; }
  .detailed-salary-card .ps-row-total .ps-k { font-weight: 800 !important; color: #B45309 !important; font-size: 0.84rem !important; }
  .detailed-salary-card .ps-row-total .ps-v { color: #B45309 !important; font-size: 1.05rem !important; }
  .detailed-salary-card .ps-row-advance { background: #FDF2F8 !important; }
  .detailed-salary-card .ps-row-net {
    background: #ECFDF5 !important; border-top: 2px solid #10B981; border-bottom: 0;
    padding-top: 0.9rem; padding-bottom: 0.9rem;
  }
  .detailed-salary-card .ps-row-net .ps-k { font-weight: 800 !important; color: #065F46 !important; font-size: 0.86rem !important; }
  .detailed-salary-card .ps-row-net .ps-v { color: #065F46 !important; font-size: 1.5rem !important; font-weight: 800 !important; line-height: 1.15; }
  .detailed-salary-card .ps-foot { padding: 0.9rem 1.05rem !important; font-size: 0.78rem !important; }
}
@media print {
  .detailed-salary-card { box-shadow: none !important; border-color: #D1D5DB !important; }
  .detailed-salary-card tr { break-inside: avoid; }
}
</style>`;

function renderDetailedSalaryTable(details, status) {
    // Gach ngang cho o ghi chu de trong. Boc trong span de ban dien thoai an duoc ca dong
    // (7 dong gach ngang lien tiep chiem cho vo ich); ban may tinh van hien nhu cu.
    const NOTE_DASH = '<span class="ps-dash">—</span>';
    const fmt = (n) => n ? formatNumberWithCommas(Math.round(n)) + ' ₫' : '0 ₫';
    const formatHoursDecimal = (mins) => {
        const h = mins / 60;
        if (Number.isInteger(h)) return h.toString() + ' giờ';
        return h.toFixed(2).replace('.', ',') + ' giờ';
    };
    const formatLateHours = (mins) => {
        if (!mins) return '0';
        const hours = mins / 60;
        const formatted = hours.toFixed(2).replace('.', ',');
        return formatted.startsWith('0,') ? formatted.substring(1) : formatted;
    };

    let rowsHtml = '';
    const styleLabelCell = 'padding: 0.75rem; border-bottom: 1px solid #E5E7EB; font-weight: 600; color: #374151;';
    const styleValueCell = 'padding: 0.75rem; border-bottom: 1px solid #E5E7EB; text-align: right; font-weight: 600; color: #111827;';
    const styleHeaderCell = 'padding: 0.75rem; border-bottom: 2px solid #D1D5DB; background: #F3F4F6; font-weight: 700; color: #1F2937; text-transform: uppercase;';
    const styleHeaderValCell = 'padding: 0.75rem; border-bottom: 2px solid #D1D5DB; background: #F3F4F6; text-align: right; font-weight: 700; color: #1F2937;';
    
    if (details.role === 'tiep-tan') {
        const totalI = (details.baseSalary || 0) + (details.phiTuVan || 0) + (details.chamBaiPhatSinh || 0) + (details.troCapChucVu || 0) + (details.luongHieuSuat || 0) + (details.doanhThuTong || 0) + (details.doanhThuCs2 || 0) + (details.doanhThuCs3 || 0) + (details.phatSinh || 0) + (details.attendanceAdjustments || 0);
        const finalNetTT = totalI - (details.advance || 0) - (details.personalIncomeTaxDeduction || 0);
        
        rowsHtml = `
            <tr class="ps-row-total" style="background: #FFFBEB;">
                <td colspan="2" class="ps-k" style="${styleHeaderCell} color: #B45309;">TỔNG LƯƠNG (1)</td>
                <td class="ps-v" style="${styleHeaderValCell} color: #B45309; font-size: 1.05rem;">${fmt(totalI)}</td>
            </tr>
            <tr>
                <td colspan="2" class="ps-k" style="${styleLabelCell}">
                    TỔNG SỐ GIỜ: ${details.filteredMinutes > 0 ? formatHoursDecimal(details.filteredMinutes) : '0 giờ'}
                    <br>
                    <span style="font-weight: normal; font-size: 0.8rem; color: #6B7280;">LƯƠNG CƠ BẢN:</span>
                </td>
                <td class="ps-v" style="${styleValueCell} vertical-align: top; font-weight: 700;">${details.baseSalary > 0 ? fmt(details.baseSalary) : '—'}</td>
            </tr>
            <tr>
                <td colspan="2" class="ps-k" style="${styleLabelCell}">PHÍ TƯ VẤN:</td>
                <td class="ps-v" style="${styleValueCell}">${details.phiTuVan > 0 ? fmt(details.phiTuVan) : '—'}</td>
            </tr>
            <tr>
                <td colspan="2" class="ps-k" style="${styleLabelCell}">CHẤM BÀI / DẠY VẼ / ĐĂNG BÀI / SỰ KIỆN / PHÁT SINH:${details.chamBaiNote ? ' <span style="font-weight:normal; font-style:italic; color:#6B7280;">(' + details.chamBaiNote + ')</span>' : ''}</td>
                <td class="ps-v" style="${styleValueCell}">${details.chamBaiPhatSinh > 0 ? fmt(details.chamBaiPhatSinh) : '—'}</td>
            </tr>
            <tr>
                <td colspan="2" class="ps-k" style="${styleLabelCell}">TRỢ CẤP CHỨC VỤ:${details.troCapNote ? ' <span style="font-weight:normal; font-style:italic; color:#6B7280;">(' + details.troCapNote + ')</span>' : ''}</td>
                <td class="ps-v" style="${styleValueCell}">${details.troCapChucVu > 0 ? fmt(details.troCapChucVu) : '—'}</td>
            </tr>
            <tr>
                <td colspan="2" class="ps-k" style="${styleLabelCell}">LƯƠNG HIỆU SUẤT:${details.luongHieuSuatNote ? ' <span style="font-weight:normal; font-style:italic; color:#6B7280;">(' + details.luongHieuSuatNote + ')</span>' : ''}</td>
                <td class="ps-v" style="${styleValueCell}">${details.luongHieuSuat > 0 ? fmt(details.luongHieuSuat) : '—'}</td>
            </tr>
            <tr>
                <td colspan="2" class="ps-k" style="${styleLabelCell}">THU NHẬP TĂNG THÊM DOANH THU TỔNG:</td>
                <td class="ps-v" style="${styleValueCell}">${details.doanhThuTong > 0 ? fmt(details.doanhThuTong) : '—'}</td>
            </tr>
            <tr>
                <td colspan="2" class="ps-k" style="${styleLabelCell}">THU NHẬP TĂNG THÊM DOANH THU CS2:</td>
                <td class="ps-v" style="${styleValueCell}">${details.doanhThuCs2 > 0 ? fmt(details.doanhThuCs2) : '—'}</td>
            </tr>
            <tr>
                <td colspan="2" class="ps-k" style="${styleLabelCell}">THU NHẬP TĂNG THÊM DOANH THU CS3:</td>
                <td class="ps-v" style="${styleValueCell}">${details.doanhThuCs3 > 0 ? fmt(details.doanhThuCs3) : '—'}</td>
            </tr>
            <tr>
                <td colspan="2" class="ps-k" style="${styleLabelCell}">PHÁT SINH (I) + (II)</td>
                <td class="ps-v" style="${styleValueCell}">${details.phatSinh > 0 ? fmt(details.phatSinh) : '—'}</td>
            </tr>
            ${details.attendanceAdjustments !== 0 ? `
            <tr style="color: #DC2626; background: #FEF2F2;">
                <td colspan="2" class="ps-k" style="${styleLabelCell} color: #DC2626;">KHẤU TRỪ CHUYÊN CẦN:</td>
                <td class="ps-v" style="${styleValueCell} color: #DC2626; font-weight: 700;">${fmt(details.attendanceAdjustments)}</td>
            </tr>
            ` : ''}
            
            <!-- Criteria Section -->
            <tr>
                <td rowspan="2" class="ps-spine" style="padding: 0.75rem; border-bottom: 1px solid #E5E7EB; text-align: center; font-weight: 700; color: #4B5563; background: #F9FAFB; border-right: 1px solid #E5E7EB; font-size: 0.8rem;"><span class="ps-w">TIÊU</span><span class="ps-w">CHÍ</span><span class="ps-w">XÉT</span></td>
                <td class="ps-k ps-critblock" style="padding: 0.75rem; border-bottom: 1px solid #E5E7EB; color: #4B5563; font-size: 0.8rem; border-right: 1px solid #E5E7EB;">
                    <strong style="color: #374151;">(I) HIỆU SUẤT</strong><br>
                    Vắng phép: ${details.stats?.vpShifts || 0} &nbsp;&nbsp; Vắng đột xuất: ${details.stats?.vdxShifts || 0}<br>
                    Vắng không phép: ${details.stats?.vkpShifts || 0} &nbsp;&nbsp; Trễ: ${formatLateHours(details.stats?.totalLateMinutes || 0)} giờ
                </td>
                <td class="ps-v" style="${styleValueCell} font-size: 0.8rem; font-weight: normal; color: #4B5563;">
                    ${details.criteriaI?.amount ? fmt(details.criteriaI.amount) : '—'}
                </td>
            </tr>
            <tr>
                <td class="ps-k ps-critblock" style="padding: 0.75rem; border-bottom: 1px solid #E5E7EB; color: #4B5563; font-size: 0.8rem;">
                    <strong style="color: #374151;">(II) ĐÁNH GIÁ CỦA TỔ TRƯỞNG:</strong> ${details.criteriaV?.note || NOTE_DASH}
                </td>
                <td class="ps-v" style="${styleValueCell} font-size: 0.8rem; font-weight: normal; color: #4B5563;">
                    ${details.criteriaV?.amount ? fmt(details.criteriaV.amount) : '—'}
                </td>
            </tr>
            
            ${details.personalIncomeTaxAvailable ? `<tr><td colspan="2" class="ps-k" style="${styleLabelCell}">TNCN 10% ${details.personalIncomeTaxEnabled ? '(3) · Đã khấu trừ' : '· Không khấu trừ'}</td><td class="ps-v" style="${styleValueCell}">${details.personalIncomeTaxEnabled ? fmt(details.personalIncomeTax || 0) : ''}</td></tr>` : ''}
            <tr class="ps-row-advance" style="background: #FDF2F8;">
                <td colspan="2" class="ps-k" style="${styleLabelCell} color: #DB2777; font-weight: 700;">TẠM ỨNG (2)</td>
                <td class="ps-v" style="${styleValueCell} color: #DB2777; font-weight: 700;">${details.advance > 0 ? fmt(details.advance) : '—'}</td>
            </tr>
            <tr class="ps-row-net" style="background: #ECFDF5; border-top: 2px solid #10B981;">
                <td colspan="2" class="ps-k" style="${styleHeaderCell} background: #ECFDF5; color: #065F46; font-size: 1.1rem;">THỰC LÃNH (1)-(2)${details.personalIncomeTaxDeduction ? '-(3)' : ''}</td>
                <td class="ps-v" style="${styleHeaderValCell} background: #ECFDF5; color: #065F46; font-size: 1.3rem; font-weight: 800;">${fmt(finalNetTT)}</td>
            </tr>
        `;
    } else {
        // Older teacher snapshots copied criterion IV into troCapChucVu although IV is already
        // inside totalBonus, so adding it again overstated pay. Only snapshots built from the
        // dedicated admin "Trợ cấp chức vụ" field (positionAllowanceSeparate) add a separate amount.
        const hasPositionAllowance = details.positionAllowanceSeparate === true;
        const troCapChucVu = hasPositionAllowance ? (Number(details.troCapChucVu) || 0) : 0;
        const troCapNote = hasPositionAllowance ? (details.troCapNote || '') : '';
        const initialTotal = (details.totalBaseSalary || 0) + (details.totalTinHocSalary || 0) + (details.totalExtraSalary || 0) + (details.totalPreschoolSalary || 0) + (details.totalAffiliateSalary || 0) + (details.totalTutoringSalary || 0) + troCapChucVu + (details.totalBonus || 0) + (details.attendanceAdjustments || 0);
        const finalNet = initialTotal - (details.advance || 0) - (details.personalIncomeTaxDeduction || 0);
        
        const criteria0 = details.evalItems?.find(item => item.id === 0);
        const criteria1 = details.evalItems?.find(item => item.id === 1);
        const criteria2 = details.evalItems?.find(item => item.id === 2);
        const criteria3 = details.evalItems?.find(item => item.id === 3);
        const criteria4 = details.evalItems?.find(item => item.id === 4);
        const criteria5 = details.evalItems?.find(item => item.id === 5);
        const criteria6 = details.evalItems?.find(item => item.id === 6);
        const criteria7 = details.evalItems?.find(item => item.id === 7);
        const criteria8 = details.evalItems?.find(item => item.id === 8);
        const criteria9 = details.evalItems?.find(item => item.id === 9);

        rowsHtml = `
            <tr class="ps-row-total" style="background: #FFFBEB;">
                <td colspan="3" class="ps-k" style="${styleHeaderCell} color: #B45309;">TỔNG LƯƠNG (1)</td>
                <td class="ps-v" style="${styleHeaderValCell} color: #B45309; font-size: 1.05rem;">${fmt(initialTotal)}</td>
            </tr>
            <tr>
                <td colspan="3" class="ps-k" style="${styleLabelCell}">
                    TỔNG SỐ GIỜ: ${details.totalBaseMins > 0 ? formatHoursDecimal(details.totalBaseMins) : '0 giờ'}
                    <br>
                    <span style="font-weight: normal; font-size: 0.8rem; color: #6B7280;">LƯƠNG CƠ BẢN:</span>
                </td>
                <td class="ps-v" style="${styleValueCell} vertical-align: top; font-weight: 700;">${details.totalBaseSalary > 0 ? fmt(details.totalBaseSalary) : '—'}</td>
            </tr>
            <tr>
                <td colspan="3" class="ps-k" style="${styleLabelCell}">TỔNG SỐ GIỜ TIN HỌC: ${details.totalTinHocMins > 0 ? formatHoursDecimal(details.totalTinHocMins) : '0 giờ'}</td>
                <td class="ps-v" style="${styleValueCell}">${details.totalTinHocSalary > 0 ? fmt(details.totalTinHocSalary) : '—'}</td>
            </tr>
            <tr>
                <td colspan="3" class="ps-k" style="${styleLabelCell}">SOẠN BÀI / CHẤM BÀI / SỰ KIỆN / PHÁT SINH: ${details.totalExtraMins > 0 ? formatHoursDecimal(details.totalExtraMins) : '0 giờ'}</td>
                <td class="ps-v" style="${styleValueCell}">${details.totalExtraSalary > 0 ? fmt(details.totalExtraSalary) : '—'}</td>
            </tr>
            <tr>
                <td colspan="3" class="ps-k" style="${styleLabelCell}">TỔNG SỐ GIỜ MẦM NON: ${details.totalPreschoolMins > 0 ? formatHoursDecimal(details.totalPreschoolMins) : '0 giờ'}</td>
                <td class="ps-v" style="${styleValueCell}">${details.totalPreschoolSalary > 0 ? fmt(details.totalPreschoolSalary) : '—'}</td>
            </tr>
            <tr>
                <td colspan="3" class="ps-k" style="${styleLabelCell}">TỔNG SỐ GIỜ LIÊN KẾT: ${details.totalAffiliateMins > 0 ? formatHoursDecimal(details.totalAffiliateMins) : '0 giờ'}</td>
                <td class="ps-v" style="${styleValueCell}">${details.totalAffiliateSalary > 0 ? fmt(details.totalAffiliateSalary) : '—'}</td>
            </tr>
            <tr>
                <td colspan="3" class="ps-k" style="${styleLabelCell}">TỔNG SỐ GIỜ KÈM 1:1 (TẠI NHÀ): ${details.totalTutoringMins > 0 ? formatHoursDecimal(details.totalTutoringMins) : '0 giờ'}</td>
                <td class="ps-v" style="${styleValueCell}">${details.totalTutoringSalary > 0 ? fmt(details.totalTutoringSalary) : '—'}</td>
            </tr>
            <tr>
                <td colspan="3" class="ps-k" style="${styleLabelCell}">TRỢ CẤP CHỨC VỤ:${troCapNote ? ' <span style="font-weight:normal; font-style:italic; color:#6B7280;">(' + troCapNote + ')</span>' : ''}</td>
                <td class="ps-v" style="${styleValueCell}">${troCapChucVu > 0 ? fmt(troCapChucVu) : '—'}</td>
            </tr>
            ${details.attendanceAdjustments !== 0 ? `
            <tr style="color: #DC2626; background: #FEF2F2;">
                <td colspan="3" class="ps-k" style="${styleLabelCell} color: #DC2626;">KHẤU TRỪ CHUYÊN CẦN:</td>
                <td class="ps-v" style="${styleValueCell} color: #DC2626; font-weight: 700;">${fmt(details.attendanceAdjustments)}</td>
            </tr>
            ` : ''}
            <tr style="background: #F3F4F6;">
                <td colspan="3" class="ps-k" style="${styleLabelCell} font-weight: 700;">TỔNG THƯỞNG ĐÁNH GIÁ (I đến X):</td>
                <td class="ps-v" style="${styleValueCell} font-weight: 700; color: #10B981;">+${fmt(details.totalBonus)}</td>
            </tr>
            
            <!-- Evaluation Details -->
            <tr>
                <td rowspan="10" class="ps-spine" style="padding: 0.75rem; border-bottom: 1px solid #E5E7EB; text-align: center; font-weight: 700; color: #4B5563; background: #F9FAFB; border-right: 1px solid #E5E7EB; font-size: 0.8rem;"><span class="ps-w">TIÊU</span><span class="ps-w">CHÍ</span><span class="ps-w">ĐÁNH</span><span class="ps-w">GIÁ</span></td>
                <td class="ps-k ps-crit" style="padding: 0.75rem; border-bottom: 1px solid #E5E7EB; font-weight: 600; color: #4B5563; font-size: 0.8rem; border-right: 1px solid #E5E7EB;">(I) CHUYÊN CẦN</td>
                <td class="ps-note" style="padding: 0.75rem; border-bottom: 1px solid #E5E7EB; color: #4B5563; font-size: 0.8rem;">
                    Vắng phép: ${details.stats?.vpShifts || 0} &nbsp;&nbsp; Vắng đột xuất: ${details.stats?.vdxShifts || 0} &nbsp;&nbsp; Vắng KP: ${details.stats?.vkpShifts || 0}
                </td>
                <td class="ps-v" style="${styleValueCell} font-size: 0.8rem; font-weight: normal; color: #4B5563;">${criteria0?.amount ? fmt(criteria0.amount) : '—'}</td>
            </tr>
            <tr>
                <td class="ps-k ps-crit" style="padding: 0.75rem; border-bottom: 1px solid #E5E7EB; font-weight: 600; color: #4B5563; font-size: 0.8rem; border-right: 1px solid #E5E7EB;">(II) ĐÚNG GIỜ</td>
                <td class="ps-note" style="padding: 0.75rem; border-bottom: 1px solid #E5E7EB; color: #4B5563; font-size: 0.8rem;">
                    Trễ: ${details.stats?.totalLateMinutes ? (details.stats.totalLateMinutes / 60).toFixed(2).replace('.', ',') + ' giờ' : '0 giờ'} &nbsp;&nbsp; số lần trễ: ${details.stats?.lateCount || 0} lần
                </td>
                <td class="ps-v" style="${styleValueCell} font-size: 0.8rem; font-weight: normal; color: #4B5563;">${criteria1?.amount ? fmt(criteria1.amount) : '—'}</td>
            </tr>
            <tr>
                <td class="ps-k ps-crit" style="padding: 0.75rem; border-bottom: 1px solid #E5E7EB; font-weight: 600; color: #4B5563; font-size: 0.8rem; border-right: 1px solid #E5E7EB;">(III) TẬP TRUNG</td>
                <td class="ps-note" style="padding: 0.75rem; border-bottom: 1px solid #E5E7EB; color: #4B5563; font-size: 0.8rem;">${criteria2?.note || NOTE_DASH}</td>
                <td class="ps-v" style="${styleValueCell} font-size: 0.8rem; font-weight: normal; color: #4B5563;">${criteria2?.amount ? fmt(criteria2.amount) : '—'}</td>
            </tr>
            <tr>
                <td class="ps-k ps-crit" style="padding: 0.75rem; border-bottom: 1px solid #E5E7EB; font-weight: 600; color: #4B5563; font-size: 0.8rem; border-right: 1px solid #E5E7EB;">(IV) NHIỆT TÌNH</td>
                <td class="ps-note" style="padding: 0.75rem; border-bottom: 1px solid #E5E7EB; color: #4B5563; font-size: 0.8rem;">${criteria3?.note || NOTE_DASH}</td>
                <td class="ps-v" style="${styleValueCell} font-size: 0.8rem; font-weight: normal; color: #4B5563;">${criteria3?.amount ? fmt(criteria3.amount) : '—'}</td>
            </tr>
            <tr>
                <td class="ps-k ps-crit" style="padding: 0.75rem; border-bottom: 1px solid #E5E7EB; font-weight: 600; color: #4B5563; font-size: 0.8rem; border-right: 1px solid #E5E7EB;">(V) TRÁCH NHIỆM</td>
                <td class="ps-note" style="padding: 0.75rem; border-bottom: 1px solid #E5E7EB; color: #4B5563; font-size: 0.8rem;">${criteria4?.note || NOTE_DASH}</td>
                <td class="ps-v" style="${styleValueCell} font-size: 0.8rem; font-weight: normal; color: #4B5563;">${criteria4?.amount ? fmt(criteria4.amount) : '—'}</td>
            </tr>
            <tr>
                <td class="ps-k ps-crit" style="padding: 0.75rem; border-bottom: 1px solid #E5E7EB; font-weight: 600; color: #4B5563; font-size: 0.8rem; border-right: 1px solid #E5E7EB;">(VI) SOẠN BÀI</td>
                <td class="ps-note" style="padding: 0.75rem; border-bottom: 1px solid #E5E7EB; color: #4B5563; font-size: 0.8rem;">${criteria5?.note || NOTE_DASH}</td>
                <td class="ps-v" style="${styleValueCell} font-size: 0.8rem; font-weight: normal; color: #4B5563;">${criteria5?.amount ? fmt(criteria5.amount) : '—'}</td>
            </tr>
            <tr>
                <td class="ps-k ps-crit" style="padding: 0.75rem; border-bottom: 1px solid #E5E7EB; font-weight: 600; color: #4B5563; font-size: 0.8rem; border-right: 1px solid #E5E7EB;">(VII) CHUYÊN MÔN</td>
                <td class="ps-note" style="padding: 0.75rem; border-bottom: 1px solid #E5E7EB; color: #4B5563; font-size: 0.8rem;">${criteria6?.note || NOTE_DASH}</td>
                <td class="ps-v" style="${styleValueCell} font-size: 0.8rem; font-weight: normal; color: #4B5563;">${criteria6?.amount ? fmt(criteria6.amount) : '—'}</td>
            </tr>
            <tr>
                <td class="ps-k ps-crit" style="padding: 0.75rem; border-bottom: 1px solid #E5E7EB; font-weight: 600; color: #4B5563; font-size: 0.8rem; border-right: 1px solid #E5E7EB;">(VIII) SƯ PHẠM</td>
                <td class="ps-note" style="padding: 0.75rem; border-bottom: 1px solid #E5E7EB; color: #4B5563; font-size: 0.8rem;">${criteria7?.note || NOTE_DASH}</td>
                <td class="ps-v" style="${styleValueCell} font-size: 0.8rem; font-weight: normal; color: #4B5563;">${criteria7?.amount ? fmt(criteria7.amount) : '—'}</td>
            </tr>
            <tr>
                <td class="ps-k ps-crit" style="padding: 0.75rem; border-bottom: 1px solid #E5E7EB; font-weight: 600; color: #4B5563; font-size: 0.8rem; border-right: 1px solid #E5E7EB;">(IX) SỐ GIỜ LÀM</td>
                <td class="ps-note" style="padding: 0.75rem; border-bottom: 1px solid #E5E7EB; color: #4B5563; font-size: 0.8rem;">
                    Mốc xét thưởng: 50,65,80 ${criteria8?.note ? `<br style="margin-bottom:2px;">` + criteria8.note : ''}
                </td>
                <td class="ps-v" style="${styleValueCell} font-size: 0.8rem; font-weight: normal; color: #4B5563;">${criteria8?.amount ? fmt(criteria8.amount) : '—'}</td>
            </tr>
            <tr>
                <td class="ps-k ps-crit" style="padding: 0.75rem; border-bottom: 1px solid #E5E7EB; font-weight: 600; color: #4B5563; font-size: 0.8rem; border-right: 1px solid #E5E7EB;">(X) HỌP ĐỊNH KÌ</td>
                <td class="ps-note" style="padding: 0.75rem; border-bottom: 1px solid #E5E7EB; color: #4B5563; font-size: 0.8rem;">${criteria9?.note || NOTE_DASH}</td>
                <td class="ps-v" style="${styleValueCell} font-size: 0.8rem; font-weight: normal; color: #4B5563;">${criteria9?.amount ? fmt(criteria9.amount) : '—'}</td>
            </tr>
            
            ${details.personalIncomeTaxAvailable ? `<tr><td colspan="3" class="ps-k" style="${styleLabelCell}">TNCN 10% ${details.personalIncomeTaxEnabled ? '(3) · Đã khấu trừ' : '· Không khấu trừ'}</td><td class="ps-v" style="${styleValueCell}">${details.personalIncomeTaxEnabled ? fmt(details.personalIncomeTax || 0) : ''}</td></tr>` : ''}
            <tr class="ps-row-advance" style="background: #FDF2F8;">
                <td colspan="3" class="ps-k" style="${styleLabelCell} color: #DB2777; font-weight: 700;">TẠM ỨNG (2)</td>
                <td class="ps-v" style="${styleValueCell} color: #DB2777; font-weight: 700;">${details.advance > 0 ? fmt(details.advance) : '—'}</td>
            </tr>
            <tr class="ps-row-net" style="background: #ECFDF5; border-top: 2px solid #10B981;">
                <td colspan="3" class="ps-k" style="${styleHeaderCell} background: #ECFDF5; color: #065F46; font-size: 1.1rem;">THỰC LÃNH (1)-(2)${details.personalIncomeTaxDeduction ? '-(3)' : ''}</td>
                <td class="ps-v" style="${styleHeaderValCell} background: #ECFDF5; color: #065F46; font-size: 1.3rem; font-weight: 800;">${fmt(finalNet)}</td>
            </tr>
        `;
    }

    return `${PAYSLIP_CARD_CSS}
        <div class="detailed-salary-card" style="background: rgba(255, 255, 255, 0.8); backdrop-filter: blur(12px); border-radius: 16px; border: 1.5px solid #E5E7EB; overflow: hidden; box-shadow: 0 10px 15px -3px rgba(0, 0, 0, 0.05), 0 4px 6px -2px rgba(0, 0, 0, 0.02); transition: transform 0.2s;">
            <!-- Card Header -->
            <div class="psc-head" style="background: linear-gradient(135deg, #10B981 0%, #059669 100%); padding: 1.15rem 1.5rem; color: white; display: flex; justify-content: space-between; align-items: center;">
                <div style="min-width: 0;">
                    <h3 class="psc-title" style="margin: 0; font-size: 1.15rem; font-weight: 800; text-transform: uppercase; letter-spacing: 0.05em; display: flex; align-items: center; gap: 0.5rem;">
                        ${window.getIconHtml('file-text', {width: '20', height: '20'})}
                        Bảng Lương Chi Tiết
                    </h3>
                    <p class="psc-sub" style="margin: 0.35rem 0 0 0; font-size: 0.8rem; opacity: 0.9; font-weight: 500;">
                        Mã NV: <span style="font-weight:700;">${details.employeeId || '—'}</span> &nbsp;|&nbsp; Họ tên: <span style="font-weight:700;">${details.staffName?.toUpperCase() || '—'}</span>
                    </p>
                </div>
                <div class="psc-badges" style="display: flex; align-items: center; gap: 0.5rem; flex-shrink: 0;">
                    ${status === 'received'
                        ? `<span style="background:#D1FAE5;color:#065F46;border:1px solid #10B981;padding:4px 10px;border-radius:9999px;font-size:0.75rem;font-weight:700;display:inline-block;">Đã nhận lương</span>`
                        : `<span style="background:#DBEAFE;color:#1E40AF;border:1px solid #3B82F6;padding:4px 10px;border-radius:9999px;font-size:0.75rem;font-weight:700;display:inline-block;">Đã công bố</span>`
                    }
                    <span style="background: rgba(255, 255, 255, 0.25); padding: 4px 12px; border-radius: 9999px; font-size: 0.75rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em;">
                        ${details.role === 'tiep-tan' ? (details.operationalLabel || 'Tiếp Tân') : 'Giáo Viên'}
                    </span>
                </div>
            </div>

            <!-- Table Container -->
            <div class="ps-wrap" style="overflow-x: auto; padding: 0.75rem;">
                <table style="width: 100%; border-collapse: collapse; text-align: left; font-size: 0.9rem; border: 1px solid #E5E7EB; border-radius: 8px; overflow: hidden;">
                    <colgroup>
                        ${details.role === 'tiep-tan' ? `
                            <col style="width: 12%;">
                            <col style="width: 58%;">
                            <col style="width: 30%;">
                        ` : `
                            <col style="width: 10%;">
                            <col style="width: 25%;">
                            <col style="width: 50%;">
                            <col style="width: 15%;">
                        `}
                    </colgroup>
                    <tbody>
                        ${rowsHtml}
                    </tbody>
                </table>
            </div>
            
            <!-- Note Section inside Card -->
            <div class="ps-foot" style="padding: 1rem 1.5rem; background: #FAF9F6; border-top: 1.5px dashed #E5E7EB; font-size: 0.85rem; color: #4B5563; font-style: italic; line-height: 1.4;">
                <div><strong>Lưu ý:</strong> Nếu bảng lương có sai sót vui lòng liên hệ chị Thủy (bộ phận nhân sự) vào sáng giờ hành chính (7h-11h)</div>
                ${details.role === 'giao-vien' ? `<div style="color: #DC2626; font-weight: 600; margin-top: 4px;">*LƯU Ý: Lương chưa bao gồm phí soạn bài bên chị Tiên, phí soạn bài vui lòng liên hệ chị Tiên!</div>` : ''}
            </div>
        </div>
    `;
}

async function loadStaffPersonalSalary() {
    const staffId = localStorage.getItem('currentUserId');
    if (!staffId || typeof DBService === 'undefined') return;

    const statusContainer = document.getElementById('personal-salary-status-container');
    const contentContainer = document.getElementById('personal-salary-content');
    const monthTitle = document.getElementById('personal-salary-month-title');

    if (!statusContainer || !contentContainer || !monthTitle) return;

    const loadGeneration = ++personalSalaryLoadGeneration;
    const requestedDate = new Date(currentPersonalSalaryDate);
    // Format month title from an immutable request snapshot.
    const year = requestedDate.getFullYear();
    const month = requestedDate.getMonth();
    const monthStr = `${year}-${String(month + 1).padStart(2, '0')}`;
    renderedPersonalSalaryMonth = '';
    renderedPersonalSalaryReceiptToken = null;
    const requestedWatchScope = `${staffId}__${monthStr}`;
    if (personalSalaryWatchScope !== requestedWatchScope) {
        if (unsubscribePersonalSalary) unsubscribePersonalSalary();
        unsubscribePersonalSalary = null;
        personalSalaryWatchScope = requestedWatchScope;
    }
    monthTitle.innerText = `Tháng ${month + 1}, ${year}`;
    const previousConfirmButton = document.getElementById('btn-confirm-receipt');
    if (previousConfirmButton) {
        previousConfirmButton.disabled = true;
        previousConfirmButton.dataset.salaryMonth = '';
    }

    // Show loading
    statusContainer.style.display = 'block';
    statusContainer.innerHTML = `
        <i data-lucide="loader-2" class="animate-spin" style="width: 32px; height: 32px; color: var(--primary-color); margin: 0 auto 0.5rem; display: block;"></i>
        <p style="margin: 0; font-weight: 500;">Đang tải dữ liệu bảng lương...</p>
    `;
    if (window.lucide) window.lucide.createIcons();
    contentContainer.style.display = 'none';

    try {
        const monthlySettings = await DBService.getMonthlySalarySettings(staffId, monthStr, { strict: true });
        if (loadGeneration !== personalSalaryLoadGeneration) return;
        renderedPersonalSalaryMonth = monthStr;
        const published = monthlySettings?.published;
        renderedPersonalSalaryReceiptToken = DBService.getPayslipReceiptToken(published || {});
        personalSalaryWatchFingerprint = JSON.stringify(published || {});
        if (!unsubscribePersonalSalary && typeof DBService.watchPersonalPayslip === 'function') {
            unsubscribePersonalSalary = DBService.watchPersonalPayslip(staffId, monthStr, data => {
                if (personalSalaryWatchScope !== requestedWatchScope) return;
                const fingerprint = JSON.stringify(data.published || {});
                if (fingerprint !== personalSalaryWatchFingerprint) {
                    personalSalaryWatchFingerprint = fingerprint;
                    loadStaffPersonalSalary();
                }
            }, error => {
                console.warn('[PersonalSalary] Live update unavailable:', error.code);
            });
        }

        // The employee screen reads the same component lifecycle the admin
        // dashboard uses; the raw aggregate `status` cannot tell "both halves
        // received" from "one half received, the other still a draft".
        const payslipTimeline = published && typeof DBService.getPayslipStatusTimeline === 'function'
            ? DBService.getPayslipStatusTimeline(published)
            : null;
        const payslipStatus = payslipTimeline ? payslipTimeline.overallStatus : (published?.status || 'draft');
        const awaitingReceipt = payslipTimeline
            ? payslipTimeline.awaitingReceiptComponents.length > 0
            : payslipStatus === 'published';

        if (!published || payslipStatus === 'uncalculated' || payslipStatus === 'draft') {
            statusContainer.innerHTML = `
                <span style="display:flex; align-items:center; justify-content:center; color: var(--text-muted); font-size:1.5rem; margin-bottom:0.5rem;">
                    ${window.getIconHtml('help-circle', {width: '32', height: '32'})}
                </span>
                <p style="margin: 0; font-weight: 500;">Bảng lương đang được tổng hợp.</p>
            `;
            return;
        }

        // Show content container and hide loading status
        statusContainer.style.display = 'none';
        contentContainer.style.display = 'block';

        const basicView = document.getElementById('ps-basic-view');
        const detailedView = document.getElementById('ps-detailed-view');
        const breakdownContainer = document.getElementById('ps-breakdown-container');
        const confirmBtn = document.getElementById('btn-confirm-receipt');
        if (confirmBtn) {
            confirmBtn.dataset.salaryMonth = monthStr;
            confirmBtn.disabled = false;
        }

        const hasDetailed = !!(published.details_gv || published.details_tt || published.details);
        const componentStatusOf = (component) => {
            if (payslipTimeline) {
                const entry = payslipTimeline.components.find(item => item.key === component);
                if (entry) return entry.status;
            }
            return published[`status_${component}`] || published.status || 'draft';
        };
        let html = '';
        if (hasDetailed) {
            if (published.details_gv && componentStatusOf('gv') !== 'draft') {
                html += renderDetailedSalaryTable(published.details_gv, componentStatusOf('gv'));
            }
            if (published.details_tt && componentStatusOf('tt') !== 'draft') {
                if (html) html += '<div style="height: 20px;"></div>';
                html += renderDetailedSalaryTable(published.details_tt, componentStatusOf('tt'));
            }
            if (!published.details_gv && !published.details_tt && published.details) {
                html += renderDetailedSalaryTable(published.details, payslipStatus);
            }
        }

        if (hasDetailed) {
            if (html) {
                // Show detailed table view
                if (basicView) basicView.style.display = 'none';
                if (breakdownContainer) breakdownContainer.style.display = 'none';
                if (detailedView) {
                    detailedView.style.display = 'block';
                    detailedView.innerHTML = html;
                }

                if (confirmBtn) confirmBtn.style.display = awaitingReceipt ? 'inline-flex' : 'none';
            } else {
                // Fallback to uncalculated / draft view
                statusContainer.style.display = 'block';
                statusContainer.innerHTML = `
                    <span style="display:flex; align-items:center; justify-content:center; color: var(--text-muted); font-size:1.5rem; margin-bottom:0.5rem;">
                        ${window.getIconHtml('help-circle', {width: '32', height: '32'})}
                    </span>
                    <p style="margin: 0; font-weight: 500;">Bảng lương đang được tổng hợp.</p>
                `;
                if (detailedView) detailedView.style.display = 'none';
                if (basicView) basicView.style.display = 'none';
                if (breakdownContainer) breakdownContainer.style.display = 'none';
                if (confirmBtn) confirmBtn.style.display = 'none';
                return;
            }
        } else {
            // Fallback to basic summary view
            if (detailedView) detailedView.style.display = 'none';
            if (basicView) basicView.style.display = 'grid';
            
            document.getElementById('ps-base-salary').innerText = formatNumberWithCommas(published.baseSalary || 0) + 'đ';
            document.getElementById('ps-total-bonus').innerText = '+' + formatNumberWithCommas(published.totalBonus || 0) + 'đ';
            
            const penaltyVal = (published.penalties?.vdx || 0) + (published.penalties?.vkp || 0) + (published.penalties?.late || 0);
            document.getElementById('ps-total-penalties').innerText = '-' + formatNumberWithCommas(penaltyVal) + 'đ';
            document.getElementById('ps-advance').innerText = '-' + formatNumberWithCommas(published.advance || 0) + 'đ';
            document.getElementById('ps-net-pay').innerText = formatNumberWithCommas(published.netPay || 0) + 'đ';

            // Status badge in basic card
            const badgeContainer = document.getElementById('ps-status-badge-container');
            if (badgeContainer) {
                if (payslipStatus === 'received') {
                    badgeContainer.innerHTML = `<span style="background:#D1FAE5;color:#065F46;border:1px solid #10B981;padding:6px 12px;border-radius:9999px;font-size:0.8rem;font-weight:700;display:inline-block;">Đã nhận lương</span>`;
                } else if (!awaitingReceipt && payslipTimeline && payslipTimeline.receivedComponents.length > 0) {
                    badgeContainer.innerHTML = `<span style="background:#FEF3C7;color:#92400E;border:1px solid #F59E0B;padding:6px 12px;border-radius:9999px;font-size:0.8rem;font-weight:700;display:inline-block;">Đã nhận phần đã gửi</span>`;
                } else {
                    badgeContainer.innerHTML = `<span style="background:#DBEAFE;color:#1E40AF;border:1px solid #3B82F6;padding:6px 12px;border-radius:9999px;font-size:0.8rem;font-weight:700;display:inline-block;">Đã công bố</span>`;
                }
                if (confirmBtn) confirmBtn.style.display = awaitingReceipt ? 'inline-flex' : 'none';
            }

            // Subject Breakdown table (For teachers)
            if (breakdownContainer) {
                const breakdown = published.breakdown || [];
                const breakdownBody = document.getElementById('ps-breakdown-body');
                if (breakdown.length > 0 && breakdownBody) {
                    breakdownContainer.style.display = 'block';
                    breakdownBody.innerHTML = breakdown.map(item => {
                        return `
                            <tr style="border-bottom:1px solid var(--border-color);">
                                <td style="padding: 0.5rem; font-weight:600;">${item.name}</td>
                                <td style="padding: 0.5rem; text-align:center;">${item.hours}h</td>
                                <td style="padding: 0.5rem; text-align:right; color:var(--text-muted);">${formatNumberWithCommas(item.rate)}đ/h</td>
                                <td style="padding: 0.5rem; text-align:right; font-weight:700; color:var(--primary-color);">${formatNumberWithCommas(item.amount)}đ</td>
                            </tr>
                        `;
                    }).join('');
                } else {
                    breakdownContainer.style.display = 'none';
                }
            }
        }

        // Admin message
        const msgContainer = document.getElementById('ps-admin-message-container');
        const msgEl = document.getElementById('ps-admin-message');
        if (msgContainer && msgEl) {
            if (published.message) {
                msgContainer.style.display = 'block';
                msgEl.innerText = published.message;
            } else {
                msgContainer.style.display = 'none';
            }
        }

    } catch (e) {
        if (loadGeneration !== personalSalaryLoadGeneration) return;
        console.error("Error loading personal salary:", e);
        statusContainer.innerHTML = `
            <p id="personal-salary-load-error" style="margin:0 0 0.75rem;color:#B45309;font-weight:500;"></p>
            <button type="button" id="btn-retry-personal-salary" class="btn btn-sm btn-primary">Tải lại</button>
        `;
        const errorText = statusContainer.querySelector('#personal-salary-load-error');
        if (errorText) errorText.textContent = getStaffDataLoadErrorMessage(e, 'bảng lương');
        const retryButton = statusContainer.querySelector('#btn-retry-personal-salary');
        if (retryButton) retryButton.addEventListener('click', () => loadStaffPersonalSalary());
    }
}

function changePersonalSalaryMonth(dir) {
    currentPersonalSalaryDate.setMonth(currentPersonalSalaryDate.getMonth() + dir);
    loadStaffPersonalSalary();
}

async function confirmPersonalSalaryReceipt() {
    const staffId = localStorage.getItem('currentUserId');
    const btn = document.getElementById('btn-confirm-receipt');
    const monthStr = btn?.dataset.salaryMonth || renderedPersonalSalaryMonth;
    const receiptToken = renderedPersonalSalaryReceiptToken;
    if (!staffId || !/^\d{4}-\d{2}$/.test(monthStr)) {
        alert('Bảng lương đang tải hoặc đã đổi tháng. Vui lòng chờ dữ liệu hiển thị đầy đủ.');
        return;
    }
    if (!confirm(`Bạn có chắc chắn xác nhận đã nhận đủ số tiền mặt của tháng ${monthStr.slice(5)}/${monthStr.slice(0, 4)}?`)) return;

    try {
        if (btn) btn.disabled = true;
        
        const result = await DBService.confirmSalaryReceived(staffId, monthStr, 'employee', 'all', receiptToken);
        if (result?.changed === false) {
            alert("Bảng lương này đã được xác nhận trước đó.");
        } else if (result?.status === 'received') {
            alert("Xác nhận nhận lương thành công!");
        } else {
            alert("Đã xác nhận phần lương đã gửi. Phần còn lại sẽ báo khi được gửi.");
        }
        await loadStaffPersonalSalary();
    } catch (e) {
        console.error("Error confirming salary receipt:", e);
        if (e.code === 'payslip/view-changed') {
            UIService.toast(e.message, 'warning');
            await loadStaffPersonalSalary();
            return;
        }
        alert("Có lỗi xảy ra: " + e.message);
        const currentButton = document.getElementById('btn-confirm-receipt');
        if (currentButton?.dataset.salaryMonth === monthStr) currentButton.disabled = false;
    }
}

// Bind to window for global access
window.loadStaffPersonalSalary = loadStaffPersonalSalary;
window.changePersonalSalaryMonth = changePersonalSalaryMonth;
window.confirmPersonalSalaryReceipt = confirmPersonalSalaryReceipt;

// ================= BROADCAST ANNOUNCEMENTS (Thông Báo Nội Bộ — admin.html) =================
// Gửi = ghi 1 doc admin_notifications/người nhận (action:'announcement') → chuông sẵn có
// của nhân viên tự nhận. Không collection mới, không cần đổi Firestore rules.

const ANN_COLORS = [
    { key: 'blue', label: 'Xanh dương', hex: '#3B82F6' },
    { key: 'green', label: 'Lục', hex: '#10B981' },
    { key: 'amber', label: 'Vàng', hex: '#F59E0B' },
    { key: 'red', label: 'Đỏ', hex: '#EF4444' },
    { key: 'violet', label: 'Tím', hex: '#8B5CF6' }
];
const ANN_ICONS = ['bell', 'calendar', 'clipboard-list', 'shield', 'clock', 'message-circle'];
const ANN_GROUPS = {
    all: { label: 'Tất cả nhân sự', roles: null },
    gv: { label: 'Giáo viên & Trợ giảng', roles: ['giao-vien', 'teacher', 'teaching_assistant', 'assistant'] },
    tt: { label: 'Tiếp tân', roles: ['tiep-tan', 'receptionist', 'receptionist_assistant', 'receptionist_lead', 'receptionist_staff', 'senior_assistant'] },
    vp: { label: 'Nhân viên văn phòng', roles: ['office_staff', 'van-phong', 'van_phong'] }
};

function annEsc(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function annUserRoles(u) {
    return Array.isArray(u.roles) && u.roles.length > 0 ? u.roles : [u.role || ''];
}

// Trợ lý cấp cao vẫn nhận thông báo như Tiếp tân; chỉ loại tài khoản Admin thuần.
function annFilterRecipients(users, groupKey) {
    const g = ANN_GROUPS[groupKey] || ANN_GROUPS.all;
    return (users || []).filter(u => {
        if (!u.id) return false;
        const roles = annUserRoles(u);
        if (roles.includes('admin')) return false;
        if (!g.roles) return true;
        return roles.some(r => g.roles.includes(r));
    });
}

window.openAnnouncementComposer = async function () {
    const existing = document.getElementById('ann-composer-overlay');
    if (existing) existing.remove();

    if (!window._annUsers) {
        try { window._annUsers = await DBService.getUsers(); }
        catch (e) { alert('Không tải được danh sách nhân sự: ' + (e.message || e)); return; }
    }

    const colorChips = ANN_COLORS.map((c, i) => `
        <label style="display:inline-flex;align-items:center;gap:5px;padding:5px 12px;border:1.5px solid ${i === 0 ? c.hex : '#E5E7EB'};border-radius:99px;cursor:pointer;font-size:0.8rem;font-weight:600;" data-ann-color="${c.key}">
            <input type="radio" name="ann-color" value="${c.key}" ${i === 0 ? 'checked' : ''} style="display:none;">
            <span style="width:10px;height:10px;border-radius:50%;background:${c.hex};display:inline-block;"></span>${c.label}
        </label>`).join('');

    const iconBtns = ANN_ICONS.map((ic, i) => `
        <label style="display:inline-flex;align-items:center;justify-content:center;width:46px;height:40px;border:1.5px solid ${i === 0 ? '#6366F1' : '#E5E7EB'};border-radius:10px;cursor:pointer;" data-ann-icon="${ic}">
            <input type="radio" name="ann-icon" value="${ic}" ${i === 0 ? 'checked' : ''} style="display:none;">
            ${window.getIconHtml(ic, { width: '18', height: '18', stroke: '#4B5563' })}
        </label>`).join('');

    const overlay = document.createElement('div');
    overlay.id = 'ann-composer-overlay';
    overlay.style.cssText = 'position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.5);z-index:9999;display:flex;align-items:center;justify-content:center;padding:1rem;';
    overlay.onclick = e => { if (e.target === overlay) overlay.remove(); };
    overlay.innerHTML = `
<div style="background:white;border-radius:16px;max-width:560px;width:100%;box-shadow:0 20px 60px rgba(0,0,0,0.3);max-height:92vh;display:flex;flex-direction:column;overflow:hidden;">
  <div style="padding:1.1rem 1.4rem;border-bottom:1px solid #E5E7EB;display:flex;justify-content:space-between;align-items:center;">
    <h3 style="margin:0;font-size:1.05rem;font-weight:700;">Soạn thảo thông báo mới</h3>
    <button onclick="document.getElementById('ann-composer-overlay').remove()" style="background:#F3F4F6;border:none;width:28px;height:28px;border-radius:50%;cursor:pointer;font-size:1rem;">✕</button>
  </div>
  <div style="padding:1.25rem 1.4rem;overflow-y:auto;flex:1;display:flex;flex-direction:column;gap:1rem;">
    <div>
      <label style="font-size:0.85rem;font-weight:600;display:block;margin-bottom:5px;">Tiêu đề thông báo *</label>
      <input id="ann-title" type="text" maxlength="120" placeholder="VD: Cập nhật lịch trống tuần mới" style="width:100%;box-sizing:border-box;padding:0.65rem 0.85rem;border:1.5px solid #E5E7EB;border-radius:10px;font-size:0.9rem;outline:none;">
    </div>
    <div>
      <label style="font-size:0.78rem;font-weight:700;color:#6B7280;letter-spacing:0.03em;display:block;margin-bottom:5px;">NỘI DUNG THÔNG BÁO *</label>
      <textarea id="ann-message" rows="4" maxlength="1500" placeholder="Nhập nội dung nhắc nhở hoặc thông báo chi tiết..." style="width:100%;box-sizing:border-box;padding:0.65rem 0.85rem;border:1.5px solid #E5E7EB;border-radius:10px;font-size:0.9rem;outline:none;resize:vertical;font-family:inherit;"></textarea>
    </div>
    <div>
      <label style="font-size:0.78rem;font-weight:700;color:#6B7280;letter-spacing:0.03em;display:block;margin-bottom:6px;">MÀU SẮC CHỦ ĐỀ HIỂN THỊ</label>
      <div id="ann-color-row" style="display:flex;gap:6px;flex-wrap:wrap;">${colorChips}</div>
    </div>
    <div>
      <label style="font-size:0.78rem;font-weight:700;color:#6B7280;letter-spacing:0.03em;display:block;margin-bottom:6px;">BIỂU TƯỢNG THÔNG BÁO</label>
      <div id="ann-icon-row" style="display:flex;gap:6px;flex-wrap:wrap;">${iconBtns}</div>
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:0.75rem;">
      <div>
        <label style="font-size:0.78rem;font-weight:700;color:#6B7280;letter-spacing:0.03em;display:block;margin-bottom:5px;">NHÓM ĐỐI TƯỢNG NHẬN *</label>
        <select id="ann-group" onchange="annRefreshRecipientPicker()" style="width:100%;padding:0.6rem;border:1.5px solid #E5E7EB;border-radius:10px;font-size:0.88rem;">
          <option value="gv">Giáo viên & Trợ giảng</option>
          <option value="tt">Tiếp tân</option>
          <option value="vp">Nhân viên văn phòng</option>
          <option value="all">Tất cả nhân sự</option>
        </select>
      </div>
      <div>
        <label style="font-size:0.78rem;font-weight:700;color:#6B7280;letter-spacing:0.03em;display:block;margin-bottom:5px;">PHẠM VI GỬI *</label>
        <select id="ann-scope" onchange="annRefreshRecipientPicker()" style="width:100%;padding:0.6rem;border:1.5px solid #E5E7EB;border-radius:10px;font-size:0.88rem;">
          <option value="group">Gửi cho toàn bộ nhóm</option>
          <option value="custom">Chọn người cụ thể</option>
        </select>
      </div>
    </div>
    <div id="ann-recipient-box" style="display:none;">
      <label style="font-size:0.78rem;font-weight:700;color:#6B7280;letter-spacing:0.03em;display:block;margin-bottom:5px;">CHỌN NGƯỜI NHẬN</label>
      <div id="ann-recipient-list" style="max-height:170px;overflow-y:auto;border:1.5px solid #E5E7EB;border-radius:10px;padding:0.4rem 0.6rem;display:flex;flex-direction:column;gap:2px;"></div>
    </div>
    <div id="ann-recipient-count" style="font-size:0.8rem;color:#6B7280;"></div>
  </div>
  <div style="padding:0.9rem 1.4rem;border-top:1px solid #E5E7EB;display:flex;gap:0.6rem;justify-content:flex-end;">
    <button onclick="document.getElementById('ann-composer-overlay').remove()" style="padding:0.6rem 1.2rem;background:#F3F4F6;border:none;border-radius:10px;cursor:pointer;font-weight:600;">Hủy</button>
    <button id="ann-send-btn" onclick="sendAnnouncementNow()" style="padding:0.6rem 1.4rem;background:#6366F1;color:white;border:none;border-radius:10px;cursor:pointer;font-weight:700;display:inline-flex;align-items:center;gap:6px;"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg> Gửi thông báo</button>
  </div>
</div>`;
    document.body.appendChild(overlay);

    // Highlight lựa chọn màu/icon khi bấm
    overlay.querySelectorAll('[data-ann-color]').forEach(el => el.addEventListener('click', () => {
        overlay.querySelectorAll('[data-ann-color]').forEach(x => x.style.borderColor = '#E5E7EB');
        el.style.borderColor = (ANN_COLORS.find(c => c.key === el.dataset.annColor) || {}).hex || '#6366F1';
    }));
    overlay.querySelectorAll('[data-ann-icon]').forEach(el => el.addEventListener('click', () => {
        overlay.querySelectorAll('[data-ann-icon]').forEach(x => x.style.borderColor = '#E5E7EB');
        el.style.borderColor = '#6366F1';
    }));

    annRefreshRecipientPicker();
};

window.annRefreshRecipientPicker = function () {
    const groupKey = document.getElementById('ann-group') ? document.getElementById('ann-group').value : 'all';
    const scope = document.getElementById('ann-scope') ? document.getElementById('ann-scope').value : 'group';
    const box = document.getElementById('ann-recipient-box');
    const listEl = document.getElementById('ann-recipient-list');
    const countEl = document.getElementById('ann-recipient-count');
    const candidates = annFilterRecipients(window._annUsers, groupKey);

    if (scope === 'custom') {
        box.style.display = 'block';
        listEl.innerHTML = candidates.length === 0
            ? '<div style="color:#9CA3AF;padding:0.5rem;">Nhóm này chưa có nhân sự.</div>'
            : candidates.map(u => `
                <label style="display:flex;align-items:center;gap:8px;padding:0.3rem 0.2rem;cursor:pointer;font-size:0.85rem;">
                    <input type="checkbox" class="ann-recipient-cb" value="${u.id}" data-name="${annEsc(u.name || u.username || '')}" onchange="annUpdateCount()">
                    <span>${annEsc(u.name || u.username || u.id)}</span>
                </label>`).join('');
    } else {
        box.style.display = 'none';
    }
    countEl.dataset.groupTotal = candidates.length;
    annUpdateCount();
};

window.annUpdateCount = function () {
    const scope = document.getElementById('ann-scope') ? document.getElementById('ann-scope').value : 'group';
    const countEl = document.getElementById('ann-recipient-count');
    if (!countEl) return;
    if (scope === 'group') {
        countEl.innerText = 'Sẽ gửi đến ' + (countEl.dataset.groupTotal || 0) + ' người trong nhóm.';
    } else {
        const n = document.querySelectorAll('.ann-recipient-cb:checked').length;
        countEl.innerText = 'Đã chọn ' + n + ' người nhận.';
    }
};

window.sendAnnouncementNow = async function () {
    const title = (document.getElementById('ann-title') ? document.getElementById('ann-title').value : '').trim();
    const message = (document.getElementById('ann-message') ? document.getElementById('ann-message').value : '').trim();
    const colorInp = document.querySelector('input[name=ann-color]:checked');
    const iconInp = document.querySelector('input[name=ann-icon]:checked');
    const color = colorInp ? colorInp.value : 'blue';
    const icon = iconInp ? iconInp.value : 'bell';
    const groupKey = document.getElementById('ann-group') ? document.getElementById('ann-group').value : 'all';
    const scope = document.getElementById('ann-scope') ? document.getElementById('ann-scope').value : 'group';

    if (!title) { alert('Vui lòng nhập tiêu đề thông báo!'); return; }
    if (!message) { alert('Vui lòng nhập nội dung thông báo!'); return; }

    let recipients;
    if (scope === 'custom') {
        recipients = Array.from(document.querySelectorAll('.ann-recipient-cb:checked'))
            .map(cb => ({ id: cb.value, name: cb.dataset.name }));
    } else {
        recipients = annFilterRecipients(window._annUsers, groupKey).map(u => ({ id: u.id, name: u.name || u.username || '' }));
    }
    if (recipients.length === 0) { alert('Chưa có người nhận nào!'); return; }

    const groupLabel = scope === 'custom' ? (recipients.length + ' người đã chọn') : ((ANN_GROUPS[groupKey] || {}).label || '');
    if (!confirm('Gửi thông báo "' + title + '" đến ' + recipients.length + ' người (' + groupLabel + ')?')) return;

    const btn = document.getElementById('ann-send-btn');
    if (btn) { btn.disabled = true; btn.innerText = 'Đang gửi...'; }
    try {
        await DBService.sendAnnouncement(recipients, { title: title, message: message, color: color, icon: icon });
        const ov = document.getElementById('ann-composer-overlay');
        if (ov) ov.remove();
        if (typeof UIService !== 'undefined' && UIService.toast) UIService.toast('Đã gửi thông báo đến ' + recipients.length + ' người!', 'success');
        else alert('Đã gửi thông báo đến ' + recipients.length + ' người!');
        loadSentAnnouncements();
    } catch (e) {
        console.error('[Announcement] Send error:', e);
        alert('Lỗi gửi thông báo: ' + (e.message || e));
        if (btn) { btn.disabled = false; btn.innerText = 'Gửi thông báo'; }
    }
};

async function loadSentAnnouncements() {
    const listEl = document.getElementById('sent-announcements-list');
    if (!listEl) return;
    try {
        const groups = await DBService.getRecentAnnouncements(8);
        if (groups.length === 0) {
            listEl.innerHTML = '<p style="color:var(--text-muted);text-align:center;padding:1rem;">Chưa gửi thông báo nào.</p>';
            return;
        }
        listEl.innerHTML = groups.map(g => {
            const hex = (ANN_COLORS.find(c => c.key === g.color) || {}).hex || '#3B82F6';
            const timeStr = g.createdAt && g.createdAt.seconds ? new Date(g.createdAt.seconds * 1000).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }) : '';
            const allRead = g.readCount >= g.total;
            return `
            <div style="display:flex;align-items:center;gap:10px;padding:0.6rem 0.25rem;border-bottom:1px solid #F3F4F6;">
                <span style="display:inline-flex;flex-shrink:0;color:${hex};">${window.getIconHtml(g.icon || 'bell', { width: '17', height: '17', stroke: hex })}</span>
                <div style="flex:1;min-width:0;">
                    <div style="font-weight:600;font-size:0.88rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${annEsc(g.title)}</div>
                    <div style="font-size:0.75rem;color:#9CA3AF;">${timeStr} · ${annEsc(g.adminName)}</div>
                </div>
                <span style="flex-shrink:0;font-size:0.75rem;font-weight:700;padding:2px 8px;border-radius:99px;background:${allRead ? '#D1FAE5' : '#F3F4F6'};color:${allRead ? '#065F46' : '#6B7280'};">Đã đọc ${g.readCount}/${g.total}</span>
            </div>`;
        }).join('');
    } catch (e) {
        console.error('[Announcement] History error:', e);
        listEl.innerHTML = '<p style="color:#EF4444;text-align:center;padding:1rem;">Lỗi tải lịch sử thông báo.</p>';
    }
}

document.addEventListener('DOMContentLoaded', async () => {
    if (!document.getElementById('sent-announcements-list')) return;
    if (window.waitAuth) { try { await window.waitAuth(); } catch (e) { } }
    loadSentAnnouncements();
});
