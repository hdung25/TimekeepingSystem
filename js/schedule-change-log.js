// Nhật ký sửa lịch (v294) — màn xem cho chủ (Admin chính) trên trang Lịch Làm.
// Dữ liệu do hàm máy chủ auditScheduleChanges ghi vào schedule_change_log với danh tính người
// ghi do Firebase xác thực; người xếp lịch không xem/sửa/xoá được (firestore.rules).
(function (global) {
    'use strict';

    const WEEKDAY = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
    const ROLE_LABELS = { admin: 'Admin', senior_assistant: 'Trợ lý cấp cao', assistant: 'Trợ lý', receptionist_assistant: 'Tiếp tân' };
    const KIND_LABELS = { create: 'Tạo lịch riêng', update: 'Sửa', delete: 'Xoá lịch riêng' };
    const ROSTER_DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
    // Phạm vi xem: lịch dạy (theo ngày), lịch tiếp tân / văn phòng (theo tuần), ngày nghỉ & cài đặt.
    const SCOPES = {
        teaching: { label: 'Lịch dạy (tuần đang xem)' },
        reception: { label: 'Lịch tiếp tân (tuần đang xem)', title: 'Lịch tiếp tân' },
        office: { label: 'Lịch văn phòng (tuần đang xem)', title: 'Lịch văn phòng' },
        settings: { label: 'Ngày nghỉ lễ & cài đặt (13 tháng)', title: 'Ngày nghỉ / cài đặt' }
    };
    const pad = value => String(value).padStart(2, '0');
    const dateKeyOf = date => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
    const parseKey = key => { const [y, m, d] = String(key || '').split('-').map(Number); return new Date(y, m - 1, d); };
    const dayLabel = key => { const date = parseKey(key); return `${WEEKDAY[date.getDay()]} ${pad(date.getDate())}/${pad(date.getMonth() + 1)}`; };
    const escapeHtml = value => String(value == null ? '' : value)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    const toDate = value => (value && typeof value.toDate === 'function' ? value.toDate() : (value ? new Date(value) : null));
    const timeText = date => (date && !Number.isNaN(date.getTime())
        ? `${pad(date.getDate())}/${pad(date.getMonth() + 1)} ${pad(date.getHours())}:${pad(date.getMinutes())}` : '?');
    const uiService = () => (typeof UIService !== 'undefined' ? UIService : global.UIService) || null;

    function roles() {
        try {
            const raw = localStorage.getItem('currentRole');
            const parsed = typeof global.parseRoles === 'function' ? global.parseRoles(raw) : JSON.parse(raw || '[]');
            return Array.isArray(parsed) ? parsed : [parsed];
        } catch (_) { return [localStorage.getItem('currentRole')]; }
    }
    const isOwner = () => roles().includes('admin');

    // Thuần (có test): người làm, dòng mô tả, cờ cảnh báo của một dòng nhật ký.
    function describeEntry(entry) {
        const actorRoles = (entry.actorRoles || []).map(role => ROLE_LABELS[role]).filter(Boolean);
        let actor;
        if (entry.authType === 'app_user') actor = entry.actorName || entry.actorUserId || `tài khoản ${entry.authUid || '?'}`;
        else if (entry.authType === 'service_account') actor = 'Script quản trị / hệ thống';
        else actor = entry.claimedBy ? `Không xác định (máy khai: ${entry.claimedBy})` : 'Không xác định';
        const flags = [];
        if (entry.claimMismatch) flags.push(`Máy khai người sửa là "${entry.claimedBy}" nhưng tài khoản thật là ${actor}`);
        if (entry.kind === 'delete' && (entry.scope || 'teaching') === 'teaching') flags.push('Xoá cả ngày — dữ liệu cũ vẫn lưu trong nhật ký');
        const scope = entry.scope || 'teaching';
        const editedOn = entry.at ? dateKeyOf(entry.at) : '';
        let kind;
        if (scope === 'teaching') {
            if (entry.dateKey && editedOn && editedOn > entry.dateKey) flags.push('Sửa lịch của ngày ĐÃ QUA (ảnh hưởng chấm công/lương)');
            kind = `${KIND_LABELS[entry.kind] || entry.kind} lịch ${dayLabel(entry.dateKey)}`;
        } else if (scope === 'settings') {
            const pastDays = (entry.changes || []).map(change => change && change.date).filter(date => date && editedOn && date < editedOn);
            if (pastDays.length) flags.push(`Đổi ngày nghỉ của ngày ĐÃ QUA (${pastDays.map(dayLabel).join(', ')}) — ảnh hưởng công/lương`);
            if ((entry.changes || []).some(change => change && change.type === 'setting')) flags.push('Đổi cài đặt hệ thống (GPS / IP / ca…)');
            kind = SCOPES.settings.title;
        } else {
            const affected = (entry.changes || []).map(change => {
                const index = ROSTER_DAYS.indexOf(change && change.day);
                if (index < 0 || !entry.dateKey) return '';
                const date = parseKey(entry.dateKey); date.setDate(date.getDate() + index);
                return dateKeyOf(date);
            }).filter(date => date && editedOn && date < editedOn);
            if (affected.length) flags.push(`Sửa lịch của ngày ĐÃ QUA (${[...new Set(affected)].map(dayLabel).join(', ')}) — ảnh hưởng chấm công/lương`);
            if (entry.kind === 'delete') flags.push('Xoá cả lịch tuần — bản cũ vẫn lưu trong nhật ký');
            kind = `${entry.kind === 'delete' ? 'Xoá' : 'Sửa'} ${(SCOPES[scope] || {}).title || scope} tuần ${dayLabel(entry.dateKey).slice(3)}`;
        }
        return { actor, actorRoles: actorRoles.join(', '), flags, kind };
    }

    function weekIds(branch, monday) {
        return Array.from({ length: 7 }, (_, index) => {
            const date = parseKey(monday); date.setDate(date.getDate() + index);
            return `${branch}__${dateKeyOf(date)}`;
        });
    }

    // Mỗi phạm vi đúng MỘT truy vấn bằng (không cần chỉ mục ghép, đọc đúng số dòng cần xem).
    async function loadEntries(scope, branch, monday) {
        const collection = global.db.collection('schedule_change_log');
        const query = scope === 'teaching' ? collection.where('dateId', 'in', weekIds(branch, monday))
            : (scope === 'settings' ? collection.where('dateId', '==', 'settings:system')
                : collection.where('dateId', '==', `${scope}:${branch}__${monday}`));
        const snapshot = await query.get({ source: 'server' });
        return snapshot.docs.map(doc => {
            const data = doc.data() || {};
            return { id: doc.id, ...data, at: toDate(data.at) || toDate(data.loggedAt) };
        }).sort((a, b) => (b.at ? b.at.getTime() : 0) - (a.at ? a.at.getTime() : 0));
    }

    function rowsDetail(entry) {
        if ((entry.scope || 'teaching') !== 'teaching') return entry.rowsJson ? '<p class="cl-saved">Đã lưu bản trước khi sửa (khôi phục được nếu cần).</p>' : '';
        let parsed = null;
        try { parsed = JSON.parse(entry.rowsJson || ''); } catch (_) { parsed = null; }
        if (!parsed) return '';
        const brief = row => row ? `${row.lop || '?'} ${row.start || ''}–${row.end || ''} ${row.phong || ''} · GV ${(row.gvList || []).map(item => item.name).join(', ') || row.gv || 'trống'}${row.isClosed ? ' · TẮT' : ''}` : '';
        const keys = [...new Set([...Object.keys(parsed.before || {}), ...Object.keys(parsed.after || {})])];
        if (!keys.length) return '';
        return `<details class="cl-rows"><summary>Dữ liệu trước / sau (${keys.length} lớp)</summary><ul>${keys.slice(0, 60).map(key => `
            <li><span>Trước: ${escapeHtml(brief(parsed.before && parsed.before[key]) || '—')}</span><span>Sau: ${escapeHtml(brief(parsed.after && parsed.after[key]) || '—')}</span></li>`).join('')}</ul></details>`;
    }

    function entryHtml(entry) {
        const info = describeEntry(entry);
        return `<article class="cl-entry${info.flags.length ? ' has-flag' : ''}" data-actor="${escapeHtml(info.actor)}" data-date="${escapeHtml(entry.dateKey || '')}">
            <header><b>${escapeHtml(timeText(entry.at))}</b> · <span class="cl-actor">${escapeHtml(info.actor)}</span>${info.actorRoles ? ` <small>(${escapeHtml(info.actorRoles)})</small>` : ''}
                <span class="cl-day">${escapeHtml(info.kind)}</span></header>
            ${info.flags.map(flag => `<p class="cl-flag">⚠ ${escapeHtml(flag)}</p>`).join('')}
            <ul>${(entry.lines || []).map(line => `<li>${escapeHtml(line)}</li>`).join('')}${entry.truncated ? '<li>…</li>' : ''}</ul>
            ${rowsDetail(entry)}
        </article>`;
    }

    function injectStyles() {
        if (document.getElementById('cl-styles')) return;
        const style = document.createElement('style');
        style.id = 'cl-styles';
        style.textContent = `
            .cl-filters { display: flex; gap: 8px; flex-wrap: wrap; margin: 0 0 12px; }
            .cl-filters select { min-height: 40px; border-radius: 10px; border: 1px solid #CBD5E1; padding: 0 10px; font: inherit; font-size: 0.86rem; }
            .cl-list { display: grid; gap: 10px; }
            .cl-entry { border: 1px solid #E2E8F0; border-radius: 12px; padding: 10px 12px; background: #fff; font-size: 0.85rem; line-height: 1.45; color: #334155; }
            .cl-entry.has-flag { border-color: #FCA5A5; }
            .cl-entry header { display: flex; flex-wrap: wrap; gap: 4px 6px; align-items: baseline; color: #0F172A; }
            .cl-actor { font-weight: 800; }
            .cl-day { margin-left: auto; font-size: 0.78rem; font-weight: 700; color: #4338CA; background: #EEF2FF; border-radius: 999px; padding: 2px 8px; }
            .cl-entry ul { margin: 6px 0 0; padding-left: 1.1rem; }
            .cl-flag { margin: 6px 0 0; padding: 6px 8px; border-radius: 8px; background: #FEF2F2; color: #991B1B; font-weight: 700; font-size: 0.8rem; }
            .cl-rows { margin-top: 6px; font-size: 0.8rem; }
            .cl-rows summary { cursor: pointer; color: #475569; font-weight: 700; }
            .cl-rows li { display: grid; gap: 2px; margin: 4px 0; }
            .cl-saved { margin: 6px 0 0; font-size: 0.78rem; color: #64748B; }
            .cl-empty { padding: 14px; border-radius: 12px; background: #F8FAFC; color: #64748B; text-align: center; font-size: 0.86rem; }
        `;
        document.head.appendChild(style);
    }

    let openState = null;
    function close() {
        if (!openState) return;
        document.removeEventListener('keydown', openState.keyHandler);
        openState.root.remove();
        document.documentElement.classList.remove('ch-open');
        openState = null;
    }

    async function open() {
        if (openState || !global.db) return;
        if (!isOwner()) { uiService()?.toast?.('Chỉ Admin xem được nhật ký sửa lịch.', 'error'); return; }
        injectStyles();
        const branch = typeof currentBranch !== 'undefined' ? currentBranch : global.currentBranch;
        const weekStart = typeof currentWeekStart !== 'undefined' ? currentWeekStart : global.currentWeekStart;
        if (!branch || !(weekStart instanceof Date)) return;
        const monday = dateKeyOf(weekStart);
        const sunday = (() => { const d = parseKey(monday); d.setDate(d.getDate() + 6); return dateKeyOf(d); })();
        const root = document.createElement('div');
        root.className = 'ch-backdrop';
        root.innerHTML = `
            <section class="ch-sheet" role="dialog" aria-modal="true" aria-labelledby="cl-title">
                <header class="ch-head">
                    <div class="ch-head-text">
                        <h2 id="cl-title">Nhật ký sửa lịch</h2>
                        <p>Tuần ${escapeHtml(dayLabel(monday).slice(3))} – ${escapeHtml(dayLabel(sunday).slice(3))} · ${escapeHtml(String(branch).toUpperCase())} · ai sửa, lúc nào, sửa gì</p>
                    </div>
                    <button type="button" class="ch-close" data-cl-close aria-label="Đóng">✕</button>
                </header>
                <div class="ch-body">
                    <div class="cl-filters">
                        <select data-cl-scope aria-label="Loại lịch">${Object.entries(SCOPES).map(([key, item]) => `<option value="${key}">${escapeHtml(item.label)}</option>`).join('')}</select>
                        <select data-cl-day aria-label="Lọc theo ngày"><option value="">Cả tuần</option>${weekIds(branch, monday).map(id => id.split('__')[1]).map(key => `<option value="${key}">${escapeHtml(dayLabel(key))}</option>`).join('')}</select>
                        <select data-cl-actor aria-label="Lọc theo người sửa"><option value="">Mọi người</option></select>
                    </div>
                    <div class="cl-list" data-cl-list><p class="cl-empty">Đang tải…</p></div>
                </div>
            </section>`;
        const state = { root, entries: [], loadToken: 0 };
        state.keyHandler = event => { if (event.key === 'Escape') close(); };
        openState = state;
        document.body.appendChild(root);
        document.documentElement.classList.add('ch-open');
        document.addEventListener('keydown', state.keyHandler);
        const list = root.querySelector('[data-cl-list]');
        const daySelect = root.querySelector('[data-cl-day]');
        const actorSelect = root.querySelector('[data-cl-actor]');
        const scopeSelect = root.querySelector('[data-cl-scope]');
        const render = () => {
            const day = daySelect.value;
            const actor = actorSelect.value;
            const shown = state.entries.filter(entry => (!day || entry.dateKey === day) && (!actor || describeEntry(entry).actor === actor));
            list.innerHTML = shown.length ? shown.map(entryHtml).join('')
                : `<p class="cl-empty">Chưa có thay đổi nào được ghi cho lựa chọn này. (Nhật ký lịch dạy có từ 08/12/2026${scopeSelect.value === 'teaching' ? '' : ', loại này từ bản v295'}.)</p>`;
        };
        root.addEventListener('click', event => { if (event.target === root || event.target.closest('[data-cl-close]')) close(); });
        daySelect.addEventListener('change', render);
        actorSelect.addEventListener('change', render);
        const load = async () => {
            const token = ++state.loadToken;
            const scope = scopeSelect.value;
            daySelect.value = '';
            daySelect.hidden = scope !== 'teaching';
            actorSelect.value = '';
            actorSelect.querySelectorAll('option:not([value=""])').forEach(option => option.remove());
            list.innerHTML = '<p class="cl-empty">Đang tải…</p>';
            try {
                const entries = await loadEntries(scope, branch, monday);
                if (openState !== state || token !== state.loadToken) return;
                state.entries = entries;
                const actors = [...new Set(entries.map(entry => describeEntry(entry).actor))].sort();
                actorSelect.insertAdjacentHTML('beforeend', actors.map(name => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`).join(''));
                render();
            } catch (error) {
                if (token !== state.loadToken) return;
                console.warn('[ScheduleChangeLog]', error);
                list.innerHTML = `<p class="cl-empty">Chưa tải được nhật ký: ${escapeHtml(error && error.message || error)}</p>`;
            }
        };
        scopeSelect.addEventListener('change', load);
        await load();
        root.querySelector('[data-cl-close]').focus();
    }

    // Nút chỉ hiện cho Admin chính (rules cũng chặn đọc với vai trò khác).
    function syncButton() {
        const button = document.getElementById('btn-schedule-change-log');
        if (button) button.style.display = isOwner() ? 'flex' : 'none';
    }
    if (typeof document !== 'undefined') {
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', syncButton);
        else syncButton();
    }

    global.ScheduleChangeLog = { open, close, _test: { describeEntry, weekIds, loadEntries } };
    global.openScheduleChangeLog = open;
})(typeof window !== 'undefined' ? window : globalThis);
