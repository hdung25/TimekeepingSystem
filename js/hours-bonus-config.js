// ================= IX. SỐ GIỜ LÀM — MỐC THƯỞNG CHỈNH TRONG APP (v298) =================
// Lưu ở settings/hours_bonus_policy: { versions: [{ from: 'YYYY-MM', old: [...], new: [...] }] }.
// Mỗi lần lưu là một "bản" áp dụng TỪ một tháng: tháng trước đó vẫn tính theo bản cũ, nên
// đổi mốc không làm sai bảng lương các tháng đã qua. Chưa có bản nào → mốc mặc định.
// Một mốc: { minHours, rate (đ/giờ), strictlyAbove (true = "trên", false = "từ") }.
(function (root) {
    'use strict';

    var DOC = 'hours_bonus_policy';
    var MODES = { new: 'Chế độ mới', old: 'Chế độ cũ' };

    function defaults(mode) {
        var api = root.TeacherAttendancePolicy;
        var list = api && api.defaultHoursBonusTiers ? api.defaultHoursBonusTiers(mode)
            : (mode === 'new'
                ? [{ minHours: 50, rate: 1000 }, { minHours: 65, rate: 2000 }, { minHours: 80, rate: 3000 }]
                : [{ minHours: 50, rate: 1000 }, { minHours: 65, rate: 2000 }, { minHours: 80, rate: 3000, strictlyAbove: true }]);
        return clean(list);
    }

    function clean(tiers) {
        return (Array.isArray(tiers) ? tiers : []).map(function (t) {
            return { minHours: Number(t && t.minHours), rate: Number(t && t.rate), strictlyAbove: !!(t && t.strictlyAbove) };
        }).filter(function (t) {
            return Number.isFinite(t.minHours) && t.minHours >= 0 && Number.isFinite(t.rate) && t.rate >= 0;
        }).sort(function (a, b) { return a.minHours - b.minHours; });
    }

    // Kiểm tra bảng mốc người dùng nhập. Trả về thông báo lỗi hoặc ''.
    function validate(tiers) {
        if (!Array.isArray(tiers) || !tiers.length) return 'Cần ít nhất một mốc giờ.';
        var seen = {};
        for (var i = 0; i < tiers.length; i++) {
            var t = tiers[i];
            if (!Number.isFinite(t.minHours) || t.minHours < 0 || t.minHours > 400) return 'Số giờ phải từ 0 đến 400.';
            if (!Number.isInteger(t.rate) || t.rate < 0 || t.rate > 100000) return 'Đơn giá phải là số nguyên từ 0 đến 100.000đ/giờ.';
            var key = t.minHours + (t.strictlyAbove ? '>' : '');
            if (seen[key]) return 'Có hai mốc trùng nhau (' + (t.strictlyAbove ? 'trên ' : 'từ ') + t.minHours + ' giờ).';
            seen[key] = true;
        }
        return '';
    }

    function versionsOf(data) {
        return (data && Array.isArray(data.versions) ? data.versions : [])
            .filter(function (v) { return v && /^\d{4}-\d{2}$/.test(String(v.from || '')); })
            .sort(function (a, b) { return String(a.from).localeCompare(String(b.from)); });
    }

    // Bản áp dụng cho tháng monthStr: bản có "from" lớn nhất mà <= monthStr.
    function versionFor(data, monthStr) {
        var list = versionsOf(data);
        var picked = null;
        list.forEach(function (v) { if (!monthStr || v.from <= monthStr) picked = v; });
        return picked;
    }

    function tiersFrom(data, mode, monthStr) {
        var v = versionFor(data, monthStr);
        var tiers = v && clean(v[mode]);
        return tiers && tiers.length ? tiers : defaults(mode);
    }

    function fmt(n) { return Number(n || 0).toLocaleString('vi-VN'); }
    function tierText(tiers) {
        return clean(tiers).map(function (t) {
            return (t.strictlyAbove ? 'trên ' : 'từ ') + fmt(t.minHours) + ' giờ ' + fmt(t.rate) + 'đ';
        }).join(' · ');
    }
    function amountFor(tiers, hours) {
        var picked = null;
        clean(tiers).forEach(function (t) {
            if (t.strictlyAbove ? hours > t.minHours : hours >= t.minHours) picked = t;
        });
        var rate = picked ? picked.rate : 0;
        return { rate: rate, amount: Math.round(hours * rate) || 0 };
    }
    function monthLabel(m) { var p = String(m || '').split('-'); return p.length === 2 ? Number(p[1]) + '/' + p[0] : m; }

    // ---- Trình duyệt: đọc / ghi ----
    var state = { data: null, loaded: false, error: null, promise: null };

    function load(force) {
        if (!force && state.loaded) return Promise.resolve(state.data);
        if (!force && state.promise) return state.promise;
        if (typeof db === 'undefined') return Promise.resolve(null);
        state.promise = db.collection('settings').doc(DOC).get()
            .then(function (snap) {
                state.data = snap.exists ? snap.data() : null;
                state.loaded = true;
                state.error = null;
                return state.data;
            })
            .catch(function (error) {
                // Không đọc được: tính theo mốc mặc định, nhưng để trống "loaded" để lần sau đọc lại.
                console.warn('[IX] Không đọc được mốc giờ:', error);
                state.error = error;
                return state.data;
            })
            .finally(function () { state.promise = null; });
        return state.promise;
    }

    function tiersFor(mode, monthStr) { return tiersFrom(state.data, mode, monthStr); }

    async function saveVersion(from, mode, tiers) {
        var err = validate(tiers);
        if (err) throw new Error(err);
        if (!/^\d{4}-\d{2}$/.test(from)) throw new Error('Chọn tháng bắt đầu áp dụng.');
        var ref = db.collection('settings').doc(DOC);
        var saved = null;
        await db.runTransaction(async function (tx) {
            var snap = await tx.get(ref);
            var data = snap.exists ? snap.data() : {};
            var list = versionsOf(data).map(function (v) { return Object.assign({}, v); });
            var entry = list.find(function (v) { return v.from === from; });
            if (!entry) {
                // Bản mới giữ nguyên mốc của chế độ còn lại như đang áp dụng ở tháng đó.
                entry = { from: from, old: tiersFrom(data, 'old', from), new: tiersFrom(data, 'new', from) };
                list.push(entry);
            }
            entry[mode] = clean(tiers);
            entry.savedAt = new Date().toISOString();
            entry.savedBy = localStorage.getItem('currentUserId') || '';
            entry.savedByName = localStorage.getItem('userFullName') || '';
            list.sort(function (a, b) { return String(a.from).localeCompare(String(b.from)); });
            tx.set(ref, {
                versions: list,
                updatedAt: firebase.firestore.FieldValue.serverTimestamp()
            });
            saved = { versions: list };
        });
        state.data = saved;
        state.loaded = true;
        return saved;
    }

    // ---- Hộp chỉnh mốc ----
    function esc(v) {
        return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }
    function injectStyle() {
        if (document.getElementById('hbc-style')) return;
        var css = '' +
            '.hbc-back{position:fixed;inset:0;z-index:3000;background:rgba(17,24,39,.55);display:flex;align-items:center;justify-content:center;padding:1rem}' +
            '.hbc-box{background:#fff;border-radius:16px;width:100%;max-width:560px;max-height:92vh;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 24px 48px rgba(0,0,0,.25);font-size:.9rem;color:#111827}' +
            '.hbc-head{padding:1rem 1.2rem;background:linear-gradient(135deg,#059669,#047857);color:#fff;display:flex;gap:1rem;align-items:flex-start;justify-content:space-between}' +
            '.hbc-head h3{margin:0;font-size:1.02rem;font-weight:700}.hbc-head p{margin:.2rem 0 0;font-size:.78rem;opacity:.9}' +
            '.hbc-x{border:none;background:rgba(255,255,255,.2);color:#fff;width:32px;height:32px;border-radius:50%;font-size:1.1rem;cursor:pointer;flex:0 0 auto}' +
            '.hbc-body{padding:1rem 1.2rem;overflow-y:auto}' +
            '.hbc-seg{display:grid;grid-template-columns:1fr 1fr;gap:4px;background:#F3F4F6;padding:4px;border-radius:10px;margin-bottom:.9rem}' +
            '.hbc-seg button{border:none;background:transparent;padding:.55rem;border-radius:8px;font-weight:700;color:#6B7280;cursor:pointer}' +
            '.hbc-seg button.on{background:#fff;color:#047857;box-shadow:0 1px 3px rgba(0,0,0,.12)}' +
            '.hbc-lbl{display:block;font-size:.7rem;font-weight:700;color:#6B7280;text-transform:uppercase;letter-spacing:.6px;margin:0 0 .35rem}' +
            '.hbc-month{display:flex;gap:.6rem;align-items:center;flex-wrap:wrap;margin-bottom:.9rem}' +
            '.hbc-month input{padding:.5rem .6rem;border:1.5px solid #D1D5DB;border-radius:8px;font-size:.9rem}' +
            '.hbc-hint{font-size:.76rem;color:#6B7280}' +
            '.hbc-row{display:grid;grid-template-columns:86px 1fr auto 1fr auto auto;gap:.45rem;align-items:center;margin-bottom:.45rem}' +
            '.hbc-row select,.hbc-row input{padding:.5rem .55rem;border:1.5px solid #D1D5DB;border-radius:8px;font-size:.9rem;min-width:0;width:100%;box-sizing:border-box}' +
            '.hbc-row input{text-align:right}.hbc-unit{color:#6B7280;font-size:.8rem;white-space:nowrap}' +
            '.hbc-del{border:none;background:#FEE2E2;color:#B91C1C;border-radius:8px;width:34px;height:34px;cursor:pointer;font-size:1rem}' +
            '.hbc-add{border:1.5px dashed #6EE7B7;background:#ECFDF5;color:#047857;border-radius:8px;padding:.5rem .8rem;font-weight:700;cursor:pointer;margin:.2rem 0 .9rem}' +
            '.hbc-try{background:#F9FAFB;border:1px solid #E5E7EB;border-radius:10px;padding:.65rem .8rem;margin-bottom:.8rem}' +
            '.hbc-try input{width:80px;padding:.35rem .5rem;border:1.5px solid #D1D5DB;border-radius:6px;text-align:right}' +
            '.hbc-err{color:#B91C1C;font-weight:600;margin:.2rem 0 .6rem;min-height:1em}' +
            '.hbc-hist{font-size:.78rem;color:#4B5563;border-top:1px dashed #E5E7EB;padding-top:.6rem}' +
            '.hbc-hist div{margin:.2rem 0}' +
            '.hbc-foot{display:flex;gap:.6rem;padding:.8rem 1.2rem;border-top:1px solid #E5E7EB;background:#FAFAFA}' +
            '.hbc-foot button{flex:1;padding:.7rem;border-radius:10px;border:none;font-weight:700;cursor:pointer}' +
            '.hbc-cancel{background:#E5E7EB;color:#374151}.hbc-save{background:#059669;color:#fff}.hbc-save:disabled{opacity:.6;cursor:wait}' +
            '@media (max-width:560px){.hbc-back{align-items:flex-end;padding:0}.hbc-box{border-radius:16px 16px 0 0;max-width:none}' +
            '.hbc-row{grid-template-columns:76px 1fr auto 1fr auto auto;gap:.3rem}.hbc-foot{padding-bottom:calc(.8rem + env(safe-area-inset-bottom))}}';
        var style = document.createElement('style');
        style.id = 'hbc-style';
        style.textContent = css;
        document.head.appendChild(style);
    }

    function openEditor(options) {
        options = options || {};
        injectStyle();
        var month = /^\d{4}-\d{2}$/.test(options.month || '') ? options.month : new Date().toISOString().slice(0, 7);
        var ui = {
            mode: options.mode === 'old' ? 'old' : 'new',
            from: month,
            rows: { new: tiersFor('new', month), old: tiersFor('old', month) },
            tryHours: 70
        };
        var back = document.createElement('div');
        back.className = 'hbc-back';
        back.innerHTML = '' +
            '<div class="hbc-box" role="dialog" aria-modal="true" aria-label="Mốc thưởng IX. Số giờ làm">' +
                '<div class="hbc-head"><div><h3>IX. Số giờ làm — mốc thưởng</h3>' +
                    '<p>Thưởng = tổng giờ dạy trong tháng × đơn giá của mốc cao nhất đạt được.</p></div>' +
                    '<button type="button" class="hbc-x" data-act="close" aria-label="Đóng">✕</button></div>' +
                '<div class="hbc-body">' +
                    '<div class="hbc-seg">' +
                        '<button type="button" data-mode="new">' + MODES.new + '</button>' +
                        '<button type="button" data-mode="old">' + MODES.old + '</button>' +
                    '</div>' +
                    '<label class="hbc-lbl" for="hbc-from">Áp dụng từ tháng</label>' +
                    '<div class="hbc-month"><input type="month" id="hbc-from" value="' + esc(month) + '">' +
                        '<span class="hbc-hint">Các tháng trước giữ mốc cũ. Bảng lương đã gửi không tự đổi; bảng nháp tính lại khi mở.</span></div>' +
                    '<label class="hbc-lbl">Các mốc</label>' +
                    '<div data-rows></div>' +
                    '<button type="button" class="hbc-add" data-act="add">+ Thêm mốc</button>' +
                    '<div class="hbc-try">Thử: <input type="number" min="0" step="0.5" data-try value="70"> giờ → <b data-try-out></b></div>' +
                    '<div class="hbc-err" data-err></div>' +
                    '<div class="hbc-hist" data-hist></div>' +
                '</div>' +
                '<div class="hbc-foot"><button type="button" class="hbc-cancel" data-act="close">Hủy</button>' +
                    '<button type="button" class="hbc-save" data-act="save">Lưu mốc</button></div>' +
            '</div>';
        document.body.appendChild(back);

        function readRows() {
            return Array.prototype.map.call(back.querySelectorAll('.hbc-row'), function (row) {
                return {
                    strictlyAbove: row.querySelector('select').value === 'above',
                    minHours: Number(String(row.querySelector('[data-h]').value).replace(',', '.')),
                    rate: Number(String(row.querySelector('[data-r]').value).replace(/[.\s]/g, '').replace(',', ''))
                };
            });
        }
        function renderRows() {
            var box = back.querySelector('[data-rows]');
            box.innerHTML = ui.rows[ui.mode].map(function (t, i) {
                return '<div class="hbc-row" data-i="' + i + '">' +
                    '<select aria-label="Điều kiện"><option value="from"' + (t.strictlyAbove ? '' : ' selected') + '>Từ</option>' +
                        '<option value="above"' + (t.strictlyAbove ? ' selected' : '') + '>Trên</option></select>' +
                    '<input type="number" inputmode="decimal" min="0" step="0.5" data-h value="' + esc(t.minHours) + '" aria-label="Số giờ">' +
                    '<span class="hbc-unit">giờ →</span>' +
                    '<input type="text" inputmode="numeric" data-r value="' + esc(fmt(t.rate)) + '" aria-label="Đơn giá">' +
                    '<span class="hbc-unit">đ/giờ</span>' +
                    '<button type="button" class="hbc-del" data-act="del" data-i="' + i + '" aria-label="Xóa mốc">✕</button>' +
                '</div>';
            }).join('');
            back.querySelectorAll('.hbc-seg button').forEach(function (b) { b.classList.toggle('on', b.dataset.mode === ui.mode); });
            refresh();
        }
        function refresh() {
            var tiers = readRows();
            var err = validate(tiers);
            back.querySelector('[data-err]').textContent = err;
            var h = Number(back.querySelector('[data-try]').value) || 0;
            var r = amountFor(tiers, h);
            back.querySelector('[data-try-out]').textContent = fmt(h) + ' giờ × ' + fmt(r.rate) + 'đ = ' + fmt(r.amount) + 'đ';
            var hist = versionsOf(state.data).slice().reverse().map(function (v) {
                return '<div><b>Từ ' + esc(monthLabel(v.from)) + '</b>: ' + esc(tierText(v[ui.mode]) || 'mặc định') +
                    (v.savedByName ? ' <span style="color:#9CA3AF">— ' + esc(v.savedByName) + (v.savedAt ? ', ' + esc(String(v.savedAt).slice(8, 10) + '/' + String(v.savedAt).slice(5, 7)) : '') + '</span>' : '') + '</div>';
            }).join('');
            back.querySelector('[data-hist]').innerHTML = '<div style="font-weight:700;color:#6B7280">Lịch sử ' + MODES[ui.mode].toLowerCase() + '</div>' +
                (hist || '<div>Chưa chỉnh lần nào — đang dùng mốc mặc định: ' + esc(tierText(defaults(ui.mode))) + '.</div>');
        }
        function close() { back.remove(); document.removeEventListener('keydown', onKey); }
        function onKey(e) { if (e.key === 'Escape') close(); }
        document.addEventListener('keydown', onKey);

        back.addEventListener('input', function (e) {
            if (e.target.id === 'hbc-from') {
                ui.from = e.target.value;
                ui.rows = { new: tiersFor('new', ui.from), old: tiersFor('old', ui.from) };
                renderRows();
                return;
            }
            ui.rows[ui.mode] = readRows();
            refresh();
        });
        back.addEventListener('change', function () { ui.rows[ui.mode] = readRows(); refresh(); });
        back.addEventListener('click', async function (e) {
            if (e.target === back) return close();
            var modeBtn = e.target.closest('[data-mode]');
            if (modeBtn) { ui.rows[ui.mode] = readRows(); ui.mode = modeBtn.dataset.mode; renderRows(); return; }
            var act = e.target.closest('[data-act]');
            if (!act) return;
            if (act.dataset.act === 'close') return close();
            if (act.dataset.act === 'add') {
                var rows = readRows();
                var last = rows[rows.length - 1];
                rows.push({ minHours: last ? last.minHours + 10 : 50, rate: last ? last.rate + 1000 : 1000, strictlyAbove: false });
                ui.rows[ui.mode] = rows; renderRows();
                var inputs = back.querySelectorAll('[data-h]'); if (inputs.length) inputs[inputs.length - 1].focus();
                return;
            }
            if (act.dataset.act === 'del') {
                var list = readRows(); list.splice(Number(act.dataset.i), 1);
                ui.rows[ui.mode] = list; renderRows(); return;
            }
            if (act.dataset.act === 'save') {
                var tiers = readRows();
                var err = validate(tiers);
                if (err) { back.querySelector('[data-err]').textContent = err; return; }
                ui.from = back.querySelector('#hbc-from').value;
                act.disabled = true; act.textContent = 'Đang lưu...';
                try {
                    await saveVersion(ui.from, ui.mode, tiers);
                    close();
                    if (typeof UIService !== 'undefined' && UIService.toast) {
                        UIService.toast('Đã lưu mốc IX ' + MODES[ui.mode].toLowerCase() + ' từ tháng ' + monthLabel(ui.from) + '.', 'success');
                    }
                    if (typeof options.onSaved === 'function') options.onSaved();
                } catch (error) {
                    act.disabled = false; act.textContent = 'Lưu mốc';
                    back.querySelector('[data-err]').textContent = 'Chưa lưu được: ' + (error && error.message || error);
                }
            }
        });
        renderRows();
        return back;
    }

    var api = {
        DOC: DOC, load: load, tiersFor: tiersFor, openEditor: openEditor, saveVersion: saveVersion,
        tiersFrom: tiersFrom, versionFor: versionFor, validate: validate, clean: clean,
        tierText: tierText, amountFor: amountFor, defaults: defaults, _state: state
    };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    root.HoursBonusConfig = api;
})(typeof window !== 'undefined' ? window : globalThis);
