// ================= TRANG MÔN HỌC =================
// Môn học được xếp theo nhóm như thư mục: nhóm cha (VD "Tiếng Anh") chứa các
// môn con (VD "Tiếng Anh giao tiếp", "Tiếng Anh trên trường").
// Mỗi môn có cờ allowEarly10 quyết định môn đó có được áp dụng thưởng sớm 10 phút.
//
// Dữ liệu cũ không có parentId/isGroup vẫn chạy bình thường: coi như môn lẻ,
// chưa xếp nhóm, không cho phép sớm 10p.
(function () {
    'use strict';

    var NO_GROUP = '__none__';
    // v297: môn "Ngừng dạy" (inactive: true) vẫn nằm trong danh mục để lịch, công, đơn giá
    // và phiếu lương cũ tra được tên/mã — chỉ ẩn khỏi cây môn và ô chọn khi xếp ca mới.
    var STOPPED = '__stopped__';

    // Only the primary admin edits subjects. Senior assistants and reception open
    // this page read-only to reach "Bảng công nhóm · Xuất Excel" (v261).
    var CAN_EDIT = (function () {
        var raw = localStorage.getItem('currentRole') || '';
        var roles;
        try { roles = JSON.parse(raw); } catch (e) { roles = raw; }
        return (Array.isArray(roles) ? roles : [roles]).indexOf('admin') !== -1;
    })();
    document.documentElement.classList.toggle('mh-readonly', !CAN_EDIT);

    var state = {
        subjects: [],
        search: '',
        filter: 'all',
        collapsed: { '__stopped__': true },
        sheetType: 'subject',
        early10: false,
        loaded: false,
        // id môn đang được tick. Chỉ môn (không phải nhóm) mới chọn được: mọi thao tác
        // hàng loạt (xếp nhóm, sớm 10p, xóa) đều là thao tác trên môn.
        selected: {},
        // true = đang mở ô "Chuyển nhóm" cho cả loạt môn đã chọn, không phải 1 môn
        moveIsBulk: false
    };

    // --- Tiện ích ---------------------------------------------------------

    function esc(value) {
        return String(value == null ? '' : value)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }

    function stripTones(value) {
        return String(value || '')
            .normalize('NFD')
            .replace(/[̀-ͯ]/g, '')
            .replace(/đ/g, 'd')
            .replace(/Đ/g, 'D');
    }

    function matchesSearch(subject) {
        if (!state.search) return true;
        var needle = stripTones(state.search).toLowerCase();
        var hay = stripTones((subject.name || '') + ' ' + (subject.note || '')).toLowerCase();
        return hay.indexOf(needle) !== -1;
    }

    function isGroup(subject) { return subject.isGroup === true; }
    function isStopped(subject) { return !!subject && !isGroup(subject) && subject.inactive === true; }
    function isRestrictedEarly10Subject(subject) {
        return !!(window.Early10 && Early10.isEarly10RestrictedSubject &&
            Early10.isEarly10RestrictedSubject(subject));
    }
    function allowsEarly10(subject) {
        return subject.allowEarly10 === true && !isRestrictedEarly10Subject(subject);
    }

    function getSubjectFamily(subject, seen) {
        if (!subject) return 'other';
        var visited = seen || {};
        var key = String(subject.id || subject.name || '');
        if (visited[key]) return 'other';
        visited[key] = true;

        var ownFamily = window.Early10 && Early10.classifySubjectFamily
            ? Early10.classifySubjectFamily(subject)
            : String(subject.subjectFamily || 'other');
        if (ownFamily !== 'other' || subject.subjectFamily === 'other') return ownFamily;
        var parent = state.subjects.find(function (candidate) {
            return String(candidate.id) === String(subject.parentId || '');
        });
        return parent ? getSubjectFamily(parent, visited) : 'other';
    }

    function requestedEarly10Value(subject, next) {
        return next === true && !isRestrictedEarly10Subject(subject);
    }

    function incompatiblePlacement(subject, group) {
        if (!subject || !group) return false;
        var subjectFamily = getSubjectFamily(subject);
        var groupFamily = getSubjectFamily(group);
        var subjectIsMath = subjectFamily === 'math_vietnamese' || subjectFamily === 'math_reasoning';
        var groupIsMath = groupFamily === 'math_vietnamese' || groupFamily === 'math_reasoning';
        return (subjectIsMath && groupFamily === 'english') ||
            (subjectFamily === 'english' && groupIsMath);
    }

    function byName(a, b) {
        return String(a.name || '').localeCompare(String(b.name || ''), 'vi');
    }

    function getGroups() { return state.subjects.filter(isGroup).sort(byName); }

    function getRootGroups() {
        var groups = getGroups();
        var ids = {};
        groups.forEach(function (group) { ids[String(group.id)] = true; });
        return groups.filter(function (group) {
            return !group.parentId || !ids[String(group.parentId)];
        });
    }

    function getChildNodes(groupId) {
        return state.subjects.filter(function (subject) {
            return String(subject.parentId || '') === String(groupId);
        }).sort(function (a, b) {
            if (isGroup(a) !== isGroup(b)) return isGroup(a) ? -1 : 1;
            return byName(a, b);
        });
    }

    function getChildGroups(groupId) {
        return getChildNodes(groupId).filter(isGroup);
    }

    function getChildren(groupId) {
        return getChildNodes(groupId).filter(function (subject) { return !isGroup(subject) && !isStopped(subject); });
    }

    function getDescendantLeaves(groupId, seen) {
        var visited = seen || {};
        var key = String(groupId);
        if (visited[key]) return [];
        visited[key] = true;
        var leaves = [];
        getChildNodes(groupId).forEach(function (child) {
            if (isGroup(child)) leaves = leaves.concat(getDescendantLeaves(child.id, visited));
            else if (!isStopped(child)) leaves.push(child);
        });
        return leaves.sort(byName);
    }

    function visibleDescendantLeaves(groupId) {
        return getDescendantLeaves(groupId).filter(function (subject) {
            return matchesSearch(subject) && passesFilter(subject);
        });
    }

    function getUngrouped() {
        var groupIds = {};
        getGroups().forEach(function (g) { groupIds[String(g.id)] = true; });
        return state.subjects.filter(function (s) {
            if (isGroup(s) || isStopped(s)) return false;
            var parent = String(s.parentId || '');
            // Nhóm cha đã bị xóa → trả môn về mục "chưa xếp nhóm" thay vì làm nó biến mất.
            return !parent || !groupIds[parent];
        }).sort(byName);
    }

    function passesFilter(subject) {
        if (state.filter === 'early10') return allowsEarly10(subject);
        if (state.filter === 'no-early10') return !allowsEarly10(subject);
        if (state.filter === 'ungrouped') {
            return getUngrouped().some(function (s) { return s.id === subject.id; });
        }
        return true;
    }

    function visibleChildren(groupId) {
        return getChildren(groupId).filter(function (s) {
            return matchesSearch(s) && passesFilter(s);
        });
    }

    // --- Render -----------------------------------------------------------

    function icon(name, size) {
        return '<i data-lucide="' + name + '" style="width:' + (size || 16) + 'px;height:' + (size || 16) + 'px;"></i>';
    }

    function early10Badge() {
        return '<span class="mh-badge mh-badge-10p">' + icon('star', 11) + ' Sớm 10p</span>';
    }

    function early10BlockedBadge() {
        return '<span class="mh-badge" title="Toán/Tiếng Việt không áp dụng sớm 10 phút">' +
            icon('shield-x', 11) + ' Không áp dụng 10p</span>';
    }

    // --- Chọn nhiều ---------------------------------------------------------

    function isSelected(id) { return state.selected[String(id)] === true; }

    function selectedIds() {
        // Lọc theo danh sách môn hiện có để id của môn vừa bị xóa không còn treo lại.
        return state.subjects
            .filter(function (s) { return !isGroup(s) && !isStopped(s) && isSelected(s.id); })
            .map(function (s) { return String(s.id); });
    }

    function selectedSubjects() {
        return state.subjects.filter(function (s) { return !isGroup(s) && !isStopped(s) && isSelected(s.id); });
    }

    function checkbox(id, checked, mixed) {
        return '<span class="mh-check' + (checked ? ' on' : '') + (mixed ? ' mixed' : '') + '"' +
            ' role="checkbox" aria-checked="' + (mixed ? 'mixed' : (checked ? 'true' : 'false')) + '"' +
            ' data-check-id="' + esc(id) + '">' +
            (mixed ? '<span class="mh-check-dash"></span>' : icon('check', 13)) +
            '</span>';
    }

    // v262: subjects inside a "LIÊN KẾT" folder are partner schools; link each to its own report.
    function linkedGroupOf(subject) {
        var seen = {}, cur = subject;
        while (cur && cur.parentId && !seen[cur.parentId]) {
            seen[cur.parentId] = true;
            var parent = state.subjects.filter(function (s) { return String(s.id) === String(cur.parentId); })[0];
            if (!parent) return null;
            if (isGroup(parent) && stripTones(parent.name || '').toLowerCase().replace(/\s+/g, ' ').trim().indexOf('lien ket') !== -1) return parent;
            cur = parent;
        }
        return null;
    }
    function reportLink(subject) {
        var group = linkedGroupOf(subject);
        if (!group) return '';
        return '<a class="mh-item-report" href="bang-cong-lien-ket.html?groupId=' + encodeURIComponent(group.id) +
            '&subjectId=' + encodeURIComponent(subject.id) + '" onclick="event.stopPropagation()">Bảng công</a>';
    }

    function renderItem(subject) {
        var color = subject.color || '#059669';
        var checked = isSelected(subject.id);
        return '' +
            '<div class="mh-item' + (checked ? ' selected' : '') + '"' +
                ' onclick="MonHoc.toggleSelect(\'' + esc(subject.id) + '\', event)">' +
                checkbox(subject.id, checked, false) +
                '<span class="mh-dot" style="background:' + esc(color) + ';"></span>' +
                '<div class="mh-item-main">' +
                    '<div class="mh-item-name">' +
                        '<span class="mh-item-label">' + esc(subject.name) + '</span>' + reportLink(subject) +
                        (allowsEarly10(subject) ? early10Badge() :
                            (isRestrictedEarly10Subject(subject) ? early10BlockedBadge() : '')) +
                    '</div>' +
                    (subject.note ? '<div class="mh-item-note">' + esc(subject.note) + '</div>' : '') +
                '</div>' +
                '<div class="mh-row-actions" onclick="event.stopPropagation()">' +
                    '<button class="mh-icon-btn ' + (allowsEarly10(subject) ? 'on' : '') + '" title="' +
                        (isRestrictedEarly10Subject(subject)
                            ? 'Toán/Tiếng Việt bị khóa chính sách sớm 10p'
                            : (allowsEarly10(subject) ? 'Đang cho phép sớm 10p — bấm để tắt' : 'Bấm để cho phép sớm 10p')) +
                        '" ' + (isRestrictedEarly10Subject(subject) ? 'disabled ' : '') +
                        'onclick="MonHoc.quickToggleEarly10(\'' + esc(subject.id) + '\')">' + icon('star') + '</button>' +
                    '<button class="mh-icon-btn" title="Chuyển nhóm" onclick="MonHoc.openMove(\'' + esc(subject.id) + '\')">' + icon('folder-input') + '</button>' +
                    '<button class="mh-icon-btn" title="Sửa" onclick="MonHoc.edit(\'' + esc(subject.id) + '\')">' + icon('pencil') + '</button>' +
                    '<button class="mh-icon-btn" title="Ngừng dạy (ẩn khỏi ô chọn khi xếp lịch, giữ nguyên lịch sử)" onclick="MonHoc.stop(\'' + esc(subject.id) + '\')">' + icon('eye-off') + '</button>' +
                    '<button class="mh-icon-btn danger" title="Xóa" onclick="MonHoc.remove(\'' + esc(subject.id) + '\')">' + icon('trash-2') + '</button>' +
                '</div>' +
            '</div>';
    }

    function renderStoppedItem(subject) {
        var color = subject.color || '#9CA3AF';
        var path = subject.parentId ? pathForGroup(subject.parentId) : '';
        return '' +
            '<div class="mh-item mh-item-stopped">' +
                '<span class="mh-dot" style="background:' + esc(color) + ';"></span>' +
                '<div class="mh-item-main">' +
                    '<div class="mh-item-name"><span class="mh-item-label">' + esc(subject.name) + '</span>' +
                        '<span class="mh-badge mh-badge-stopped">Đã ngừng</span></div>' +
                    '<div class="mh-item-note">' + esc(path ? 'Nhóm: ' + path : 'Chưa xếp nhóm') +
                        (subject.inactiveAt ? ' · ngừng từ ' + esc(formatDay(subject.inactiveAt)) : '') + '</div>' +
                '</div>' +
                '<div class="mh-row-actions" onclick="event.stopPropagation()">' +
                    '<button class="mh-btn mh-btn-ghost mh-btn-sm" onclick="MonHoc.restore(\'' + esc(subject.id) + '\')">' + icon('undo-2', 14) + ' Dùng lại</button>' +
                    '<button class="mh-icon-btn danger" title="Xóa" onclick="MonHoc.remove(\'' + esc(subject.id) + '\')">' + icon('trash-2') + '</button>' +
                '</div>' +
            '</div>';
    }

    function formatDay(value) {
        var d = new Date(value);
        if (isNaN(d.getTime())) return '';
        return ('0' + d.getDate()).slice(-2) + '/' + ('0' + (d.getMonth() + 1)).slice(-2) + '/' + d.getFullYear();
    }

    // Ô tick "chọn cả nhóm": tick khi mọi môn ĐANG HIỆN của nhóm đều được chọn,
    // gạch ngang khi mới chọn một phần. Chỉ tính môn đang hiện để lúc đang lọc/tìm
    // kiếm, bấm "chọn cả nhóm" không lỡ tay chọn cả những môn không nhìn thấy.
    function renderBulkHead(scopeId, items) {
        if (items.length === 0) return '';
        var picked = items.filter(function (s) { return isSelected(s.id); }).length;
        var all = picked === items.length;
        return '<span class="mh-check-wrap" onclick="event.stopPropagation();MonHoc.toggleScope(\'' + esc(scopeId) + '\')"' +
            ' title="' + (all ? 'Bỏ chọn' : 'Chọn') + ' ' + items.length + ' môn đang hiện">' +
            checkbox('scope-' + scopeId, picked > 0, picked > 0 && !all) +
            '</span>';
    }

    function renderItems(items) {
        return '<div class="mh-items">' + items.map(renderItem).join('') + '</div>';
    }

    function renderGroup(group) {
        var children = visibleChildren(group.id);
        var allChildren = getChildren(group.id);
        // Khi đang tìm kiếm/lọc, nhóm không có môn nào khớp và bản thân nhóm cũng
        // không khớp thì ẩn hẳn cho gọn. NGOẠI LỆ: lọc "Cho phép 10p" mà nhóm có bật 10p
        // thì vẫn hiện, để người dùng thấy lời giải thích "nhóm bật nhưng môn con chưa bật"
        // thay vì một trang trống không hiểu vì sao.
        var keepForEarly10 = state.filter === 'early10' && allowsEarly10(group) && matchesSearch(group);
        if (children.length === 0 && !keepForEarly10 &&
            !(matchesSearch(group) && state.filter === 'all')) return '';

        var color = group.color || '#3B82F6';
        var collapsed = state.collapsed[group.id] ? ' collapsed' : '';
        var policyChildren = allChildren.filter(function (child) { return !isRestrictedEarly10Subject(child); });
        var early10Count = policyChildren.filter(allowsEarly10).length;
        var sub = allChildren.length + ' môn' + (early10Count > 0 ? ' · ' + early10Count + ' môn có sớm 10p' : '');

        // CẢNH BÁO LỆCH CHÍNH SÁCH: cờ "sớm 10p" tính lương đọc ở TỪNG MÔN, nhóm cha chỉ
        // là chỗ bật cho nhanh. Bật ở nhóm rồi mới chuyển môn vào (hoặc bỏ qua câu hỏi áp
        // dụng) là nhóm ghi "có 10p" mà môn con thì không → giáo viên bấm sớm 10p bị từ
        // chối và không ai hiểu vì sao. Nói thẳng ra đây kèm nút áp dụng một lần.
        var mismatch = allowsEarly10(group) ? (policyChildren.length - early10Count) : 0;
        var warn = mismatch > 0
            ? '<div class="mh-group-warn">' + icon('alert-triangle', 14) +
              '<span>Nhóm đang bật <b>sớm 10p</b> nhưng <b>' + mismatch + ' môn</b> bên trong chưa được bật — ' +
              'ca dạy các môn đó sẽ KHÔNG được cộng 10p.</span>' +
              '<button class="mh-btn mh-btn-ghost" onclick="event.stopPropagation();MonHoc.applyGroupEarly10(\'' + esc(group.id) + '\')">' +
              'Áp dụng cho ' + mismatch + ' môn</button></div>'
            : '';

        var body = children.length > 0
            ? renderItems(children)
            : '<div style="padding:0.9rem 1rem;color:var(--text-muted);font-size:0.85rem;">Nhóm này chưa có môn nào.</div>';

        return '' +
            '<div class="mh-group' + collapsed + '" id="group-' + esc(group.id) + '">' +
                '<div class="mh-group-head" onclick="MonHoc.toggleGroup(\'' + esc(group.id) + '\')">' +
                    renderBulkHead(group.id, children) +
                    '<span class="mh-caret">' + icon('chevron-down', 18) + '</span>' +
                    '<span class="mh-folder" style="background:' + esc(color) + '18;color:' + esc(color) + ';">' + icon('folder', 18) + '</span>' +
                    '<span class="mh-group-title">' +
                        '<span class="mh-group-name">' + esc(group.name) + '</span>' +
                        '<span class="mh-group-sub">' + esc(sub) + '</span>' +
                    '</span>' +
                    '<span class="mh-row-actions" onclick="event.stopPropagation()">' +
                        '<button class="mh-icon-btn" title="Bật/tắt sớm 10p cho cả nhóm" onclick="MonHoc.toggleGroupEarly10(\'' + esc(group.id) + '\')">' + icon('star') + '</button>' +
                        '<button class="mh-icon-btn" title="Sửa nhóm" onclick="MonHoc.edit(\'' + esc(group.id) + '\')">' + icon('pencil') + '</button>' +
                        '<button class="mh-icon-btn danger" title="Xóa nhóm" onclick="MonHoc.remove(\'' + esc(group.id) + '\')">' + icon('trash-2') + '</button>' +
                    '</span>' +
                '</div>' +
                warn +
                '<div class="mh-partner-link"><a href="bang-cong-lien-ket.html?groupId=' + encodeURIComponent(group.id) + '">Bảng công nhóm · Xuất Excel</a></div>' +
                '<div class="mh-group-body">' + body + '</div>' +
            '</div>';
    }

    function groupHasVisibleDescendants(group) {
        if (matchesSearch(group) && state.filter === 'all') return true;
        if (visibleDescendantLeaves(group.id).length > 0) return true;
        return getChildGroups(group.id).some(groupHasVisibleDescendants);
    }

    // Nested group renderer. Existing one-level groups continue to render the
    // same way; a branch can now contain another group before its leaf subjects.
    function renderNestedGroup(group) {
        var directLeaves = visibleChildren(group.id);
        var allLeaves = getDescendantLeaves(group.id);
        var childGroups = getChildGroups(group.id).filter(groupHasVisibleDescendants);
        var keepForEarly10 = state.filter === 'early10' && allowsEarly10(group) && matchesSearch(group);
        if (directLeaves.length === 0 && childGroups.length === 0 && !keepForEarly10 &&
            !(matchesSearch(group) && state.filter === 'all')) return '';

        var color = group.color || '#3B82F6';
        var collapsed = state.collapsed[group.id] ? ' collapsed' : '';
        var policyLeaves = allLeaves.filter(function (leaf) { return !isRestrictedEarly10Subject(leaf); });
        var early10Count = policyLeaves.filter(allowsEarly10).length;
        var sub = allLeaves.length + ' môn' + (early10Count > 0 ? ' · ' + early10Count + ' môn có sớm 10p' : '');
        var mismatch = allowsEarly10(group) ? (policyLeaves.length - early10Count) : 0;
        var warn = mismatch > 0
            ? '<div class="mh-group-warn">' + icon('alert-triangle', 14) +
              '<span>Nhóm đang bật <b>sớm 10p</b> nhưng <b>' + mismatch + ' môn</b> bên trong chưa được bật.</span>' +
              '<button class="mh-btn mh-btn-ghost" onclick="event.stopPropagation();MonHoc.applyGroupEarly10(\'' + esc(group.id) + '\')">' +
              'Áp dụng cho ' + mismatch + ' môn</button></div>'
            : '';
        var visibleLeaves = visibleDescendantLeaves(group.id);
        var body = childGroups.map(renderNestedGroup).join('') +
            (directLeaves.length > 0 ? renderItems(directLeaves) : '') +
            (childGroups.length === 0 && allLeaves.length === 0
                ? '<div style="padding:0.9rem 1rem;color:var(--text-muted);font-size:0.85rem;">Nhóm này chưa có môn nào.</div>'
                : '');

        return '' +
            '<div class="mh-group' + collapsed + '" id="group-' + esc(group.id) + '">' +
                '<div class="mh-group-head" onclick="MonHoc.toggleGroup(\'' + esc(group.id) + '\')">' +
                    renderBulkHead(group.id, visibleLeaves) +
                    '<span class="mh-caret">' + icon('chevron-down', 18) + '</span>' +
                    '<span class="mh-folder" style="background:' + esc(color) + '18;color:' + esc(color) + ';">' + icon('folder', 18) + '</span>' +
                    '<span class="mh-group-title">' +
                        '<span class="mh-group-name">' + esc(group.name) + '</span>' +
                        '<span class="mh-group-sub">' + esc(sub) + '</span>' +
                    '</span>' +
                    '<span class="mh-row-actions" onclick="event.stopPropagation()">' +
                       '<button class="mh-icon-btn" title="Thêm nhóm con" onclick="MonHoc.openChildGroup(\'' + esc(group.id) + '\')">' + icon('folder-plus') + '</button>' +
                        '<button class="mh-icon-btn" title="Bật/tắt sớm 10p cho cả nhóm" onclick="MonHoc.toggleGroupEarly10(\'' + esc(group.id) + '\')">' + icon('star') + '</button>' +
                        '<button class="mh-icon-btn" title="Sửa nhóm" onclick="MonHoc.edit(\'' + esc(group.id) + '\')">' + icon('pencil') + '</button>' +
                        '<button class="mh-icon-btn danger" title="Xóa nhóm" onclick="MonHoc.remove(\'' + esc(group.id) + '\')">' + icon('trash-2') + '</button>' +
                    '</span>' +
                '</div>' + warn +
                '<div class="mh-partner-link"><a href="bang-cong-lien-ket.html?groupId=' + encodeURIComponent(group.id) + '">Bảng công nhóm · Xuất Excel</a></div>' +
                '<div class="mh-group-body">' + body + '</div>' +
            '</div>';
    }

    function renderTree() {
        var tree = document.getElementById('mh-tree');
        var loading = document.getElementById('mh-loading');
        if (loading) loading.style.display = 'none';
        if (!tree) return;

        var groups = getRootGroups();
        var ungrouped = getUngrouped().filter(function (s) {
            return matchesSearch(s) && passesFilter(s);
        });

        var html = groups.map(renderNestedGroup).join('');

        if (ungrouped.length > 0) {
            html += '' +
                '<div class="mh-group" id="group-none">' +
                    '<div class="mh-group-head" onclick="MonHoc.toggleGroup(\'' + NO_GROUP + '\')">' +
                        renderBulkHead(NO_GROUP, ungrouped) +
                        '<span class="mh-caret">' + icon('chevron-down', 18) + '</span>' +
                        '<span class="mh-folder" style="background:#F3F4F6;color:#6B7280;">' + icon('inbox', 18) + '</span>' +
                        '<span class="mh-group-title">' +
                            '<span class="mh-group-name">Chưa xếp nhóm</span>' +
                            '<span class="mh-group-sub">' + ungrouped.length + ' môn — tick chọn nhiều môn rồi xếp một lượt vào nhóm</span>' +
                        '</span>' +
                    '</div>' +
                    '<div class="mh-group-body">' + renderItems(ungrouped) + '</div>' +
                '</div>';
            if (state.collapsed[NO_GROUP]) {
                html = html.replace('<div class="mh-group" id="group-none">', '<div class="mh-group collapsed" id="group-none">');
            }
        }

        var stopped = state.filter === 'all'
            ? state.subjects.filter(function (s) { return isStopped(s) && matchesSearch(s); }).sort(byName)
            : [];
        if (stopped.length > 0) {
            html += '' +
                '<div class="mh-group' + (state.collapsed[STOPPED] ? ' collapsed' : '') + '" id="group-stopped">' +
                    '<div class="mh-group-head" onclick="MonHoc.toggleGroup(\'' + STOPPED + '\')">' +
                        '<span class="mh-caret">' + icon('chevron-down', 18) + '</span>' +
                        '<span class="mh-folder" style="background:#F3F4F6;color:#6B7280;">' + icon('eye-off', 18) + '</span>' +
                        '<span class="mh-group-title">' +
                            '<span class="mh-group-name">Đã ngừng dạy</span>' +
                            '<span class="mh-group-sub">' + stopped.length + ' môn — không hiện khi xếp lịch mới; lịch, công, lương cũ giữ nguyên</span>' +
                        '</span>' +
                    '</div>' +
                    '<div class="mh-group-body"><div class="mh-items">' + stopped.map(renderStoppedItem).join('') + '</div></div>' +
                '</div>';
        }

        if (!html) {
            html = '' +
                '<div class="mh-empty">' +
                    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">' +
                        '<path d="M12 6.25v13m0-13C10.83 5.48 9.25 5 7.5 5S4.17 5.48 3 6.25v13C4.17 18.48 5.75 18 7.5 18s3.33.48 4.5 1.25m0-13C13.17 5.48 14.75 5 16.5 5S19.83 5.48 21 6.25v13C19.83 18.48 18.25 18 16.5 18s-3.33.48-4.5 1.25"></path>' +
                    '</svg>' +
                    '<h3>' + (state.search || state.filter !== 'all' ? 'Không tìm thấy môn nào' : 'Chưa có môn học nào') + '</h3>' +
                    '<p>' + (state.search || state.filter !== 'all'
                        ? 'Thử đổi từ khóa hoặc bỏ bộ lọc.'
                        : 'Bấm "Thêm nhóm" để tạo thư mục, rồi "Thêm môn" để xếp môn vào.') + '</p>' +
                '</div>';
        }

        tree.innerHTML = html;
        if (window.lucide) window.lucide.createIcons({ root: tree });
        renderStats();
        renderSelectionBar();
    }

    // Thanh thao tác hàng loạt: chỉ hiện khi đã tick ít nhất 1 môn, nổi ở đáy màn
    // hình để không phải cuộn lên đầu trang mới bấm được.
    function renderSelectionBar() {
        var bar = document.getElementById('mh-selbar');
        if (!bar) return;
        var page = document.querySelector('.mh-page');
        var picked = selectedSubjects();
        if (page) page.classList.toggle('has-selection', picked.length > 0);
        if (picked.length === 0) {
            bar.classList.remove('open');
            bar.innerHTML = '';
            return;
        }
        var allOn = picked.every(allowsEarly10);
        bar.innerHTML = '' +
            '<div class="mh-selbar-box">' +
                '<div class="mh-selbar-count">' +
                    '<strong>' + picked.length + '</strong> môn đã chọn' +
                '</div>' +
                '<div class="mh-selbar-actions">' +
                    '<button class="mh-btn mh-btn-primary" onclick="MonHoc.openBulkMove()">' +
                        icon('folder-input', 16) + ' Xếp vào nhóm</button>' +
                    '<button class="mh-btn mh-btn-ghost" onclick="MonHoc.bulkEarly10(' + (allOn ? 'false' : 'true') + ')">' +
                        icon('star', 16) + ' ' + (allOn ? 'Tắt sớm 10p' : 'Bật sớm 10p') + '</button>' +
                    '<button class="mh-btn mh-btn-ghost" onclick="MonHoc.bulkStop()">' +
                        icon('eye-off', 16) + ' Ngừng dạy</button>' +
                    '<button class="mh-btn mh-btn-danger" onclick="MonHoc.bulkRemove()">' +
                        icon('trash-2', 16) + ' Xóa</button>' +
                    '<button class="mh-btn mh-btn-cancel" onclick="MonHoc.clearSelection()">Bỏ chọn</button>' +
                '</div>' +
            '</div>';
        bar.classList.add('open');
        if (window.lucide) window.lucide.createIcons({ root: bar });
    }

    function renderStats() {
        var groups = getGroups().length;
        var subjects = state.subjects.filter(function (s) { return !isGroup(s) && !isStopped(s); }).length;
        var early10 = state.subjects.filter(function (s) { return !isGroup(s) && !isStopped(s) && allowsEarly10(s); }).length;
        var set = function (id, value) {
            var el = document.getElementById(id);
            if (el) el.textContent = value;
        };
        set('stat-groups', groups);
        set('stat-subjects', subjects);
        set('stat-early10', early10);
    }

    // --- Tải dữ liệu ------------------------------------------------------

    async function load() {
        try {
            state.subjects = await DBService.getSubjects();
            state.loaded = true;
            renderTree();
        } catch (e) {
            var loading = document.getElementById('mh-loading');
            if (loading) loading.textContent = 'Lỗi tải dữ liệu: ' + e.message;
        }
    }

    async function reload() {
        DBService._invalidate('subjects_all');
        window._subjectList = null;
        state.subjects = await DBService.getSubjects();
        renderTree();
    }

    // --- Form -------------------------------------------------------------

    function isDescendantGroup(candidateId, ancestorId) {
        var byId = {};
        getGroups().forEach(function (group) { byId[String(group.id)] = group; });
        var current = byId[String(candidateId)];
        var seen = {};
        while (current && current.parentId != null && !seen[String(current.id)]) {
            if (String(current.parentId) === String(ancestorId)) return true;
            seen[String(current.id)] = true;
            current = byId[String(current.parentId)];
        }
        return false;
    }

    function fillParentOptions(selectId, selectedId, excludeId) {
        var select = document.getElementById(selectId);
        if (!select) return;
        var options = ['<option value="' + NO_GROUP + '">— Không thuộc nhóm nào —</option>'];
        getGroups().forEach(function (group) {
            if (excludeId && (String(group.id) === String(excludeId) || isDescendantGroup(group.id, excludeId))) return;
            options.push('<option value="' + esc(group.id) + '">' + esc(pathForGroup(group.id)) + '</option>');
        });
        select.innerHTML = options.join('');
        select.value = selectedId || NO_GROUP;
        if (!select.value) select.value = NO_GROUP;
    }

    function pathForGroup(groupId) {
        var byId = {};
        getGroups().forEach(function (group) { byId[String(group.id)] = group; });
        var current = byId[String(groupId)];
        var parts = [];
        var seen = {};
        while (current && !seen[String(current.id)]) {
            seen[String(current.id)] = true;
            parts.unshift(current.name || '');
            current = current.parentId == null ? null : byId[String(current.parentId)];
        }
        return parts.filter(Boolean).join(' › ');
    }

    function setType(type) {
        state.sheetType = type;
        document.querySelectorAll('#mh-type-seg button').forEach(function (btn) {
            btn.classList.toggle('active', btn.dataset.type === type);
        });
        var parentField = document.getElementById('mh-parent-field');
        if (parentField) parentField.style.display = '';
        var hint = document.getElementById('mh-early10-hint');
        if (hint) {
            hint.textContent = type === 'group'
                ? 'Nhóm có thể nằm trong nhóm cha; chính sách sớm 10p vẫn áp dụng cho các môn con'
                : 'Chỉ môn được bật mới cho giáo viên nhận thưởng vào sớm';
        }
    }

    function setEarly10(value) {
        state.early10 = !!value;
        var toggle = document.getElementById('mh-early10-toggle');
        if (toggle) toggle.classList.toggle('on', state.early10);
    }

    function previewColor() {
        var colorInput = document.getElementById('mh-color');
        if (!colorInput) return;
        var color = colorInput.value;
        var name = (document.getElementById('mh-name').value || '').trim();
        var r = parseInt(color.substr(1, 2), 16);
        var g = parseInt(color.substr(3, 2), 16);
        var b = parseInt(color.substr(5, 2), 16);
        var dark = (r * 0.299 + g * 0.587 + b * 0.114) < 150;
        var pill = document.getElementById('mh-color-pill');
        var swatch = document.getElementById('mh-swatch');
        if (pill) {
            pill.style.background = dark ? color : color + '22';
            pill.style.color = dark ? '#fff' : color;
            pill.textContent = name || 'Xem trước';
        }
        if (swatch) swatch.style.background = color;
    }

    function openSheet(type, subject, preferredParentId) {
        var editing = !!subject;
        document.getElementById('mh-edit-id').value = editing ? subject.id : '';
        document.getElementById('mh-name').value = editing ? (subject.name || '') : '';
        document.getElementById('mh-note').value = editing ? (subject.note || '') : '';
        document.getElementById('mh-color').value = (editing && subject.color)
            ? subject.color
            : (type === 'group' ? '#3B82F6' : '#059669');

        setType(type);
        setEarly10(editing ? allowsEarly10(subject) : false);
        fillParentOptions(
            'mh-parent',
            editing ? (subject.parentId || NO_GROUP) : (preferredParentId || NO_GROUP),
            editing ? subject.id : null
        );

        if (!editing && preferredParentId) {
            var preferredParent = state.subjects.find(function (s) {
                return String(s.id) === String(preferredParentId) && isGroup(s);
            });
            if (preferredParent) setEarly10(allowsEarly10(preferredParent));
        }

        // Môn MỚI kế thừa cờ 10p của nhóm cha khi admin chọn nhóm — tạo môn con
        // trong nhóm Tiếng Anh là tự có 10p, khỏi phải nhớ bật tay.
        var parentSelect = document.getElementById('mh-parent');
        if (parentSelect) {
            parentSelect.onchange = function () {
                if (editing) return;
                var group = state.subjects.find(function (s) { return s.id === parentSelect.value; });
                if (group) setEarly10(allowsEarly10(group));
            };
        }

        var typeField = document.getElementById('mh-type-field');
        if (typeField) typeField.style.display = editing ? 'none' : '';

        document.getElementById('mh-sheet-title').textContent = editing
            ? (type === 'group' ? 'Sửa nhóm môn' : 'Sửa môn học')
            : (type === 'group' ? 'Thêm nhóm môn' : 'Thêm môn học');
        document.getElementById('mh-sheet-sub').textContent = editing
            ? 'Thay đổi sẽ áp dụng ngay sau khi lưu'
            : (type === 'group' ? 'Nhóm là thư mục để gom các môn cùng loại' : 'Điền thông tin rồi bấm Lưu');

        previewColor();
        document.getElementById('mh-sheet').classList.add('open');
        setTimeout(function () {
            var nameInput = document.getElementById('mh-name');
            if (nameInput && window.innerWidth > 768) nameInput.focus();
        }, 80);
    }

    function closeSheet() {
        document.getElementById('mh-sheet').classList.remove('open');
    }

    async function save() {
        var name = (document.getElementById('mh-name').value || '').trim();
        if (!name) {
            UIService.toast('Vui lòng nhập tên!', 'error');
            return;
        }

        var editId = document.getElementById('mh-edit-id').value;
        var existing = editId ? state.subjects.find(function (s) { return s.id === editId; }) : null;
        var type = existing ? (isGroup(existing) ? 'group' : 'subject') : state.sheetType;

        var parentValue = document.getElementById('mh-parent').value;
        var parentId = parentValue === NO_GROUP ? null : parentValue;
        var parentGroup = state.subjects.find(function (subject) {
            return isGroup(subject) && String(subject.id) === String(parentId || '');
        });
        var draftSubject = {
            id: editId || '',
            name: name,
            parentId: parentId,
            subjectFamily: existing ? existing.subjectFamily : ''
        };
        if (incompatiblePlacement(draftSubject, parentGroup)) {
            UIService.toast('Không thể xếp môn Toán/Tiếng Việt vào nhóm Tiếng Anh (hoặc ngược lại).', 'error');
            return;
        }
        var inferredFamily = getSubjectFamily(draftSubject);
        if (inferredFamily === 'other' && parentGroup) inferredFamily = getSubjectFamily(parentGroup);
        var payload = {
            name: name,
            color: document.getElementById('mh-color').value,
            note: (document.getElementById('mh-note').value || '').trim(),
            isGroup: type === 'group',
            parentId: parentId,
            subjectFamily: inferredFamily,
            allowEarly10: requestedEarly10Value(draftSubject, state.early10)
        };
        if (editId) payload.id = editId;

        try {
            UIService.showLoading('Đang lưu...');
            await DBService.saveSubject(payload);

            // Bật 10p ở nhóm → hỏi có áp cho toàn bộ môn con không.
            if (type === 'group' && editId) {
                var children = getDescendantLeaves(editId);
                var mismatched = children.filter(function (c) {
                    return !isRestrictedEarly10Subject(c) && allowsEarly10(c) !== state.early10;
                });
                if (mismatched.length > 0) {
                    UIService.hideLoading();
                    var apply = await UIService.confirm(
                        (state.early10 ? 'Bật' : 'Tắt') + ' sớm 10p cho cả ' + mismatched.length +
                        ' môn trong nhóm "' + name + '"?'
                    );
                    if (apply) {
                        UIService.showLoading('Đang áp dụng...');
                        await DBService.saveSubjectsBatch(mismatched.map(function (c) {
                            return { id: c.id, allowEarly10: requestedEarly10Value(c, state.early10) };
                        }));
                    }
                }
            }

            UIService.hideLoading();
            UIService.toast(editId ? 'Đã cập nhật!' : 'Đã thêm mới!', 'success');
            closeSheet();
            await reload();
        } catch (e) {
            UIService.hideLoading();
            UIService.toast('Lỗi: ' + e.message, 'error');
        }
    }

    function openChildGroup(parentId) {
        var parent = state.subjects.find(function (s) {
            return String(s.id) === String(parentId) && isGroup(s);
        });
        if (!parent) return;
        openSheet('group', null, parent.id);
    }

    function edit(id) {
        var subject = state.subjects.find(function (s) { return s.id === id; });
        if (!subject) return;
        openSheet(isGroup(subject) ? 'group' : 'subject', subject);
    }

    async function remove(id) {
        var subject = state.subjects.find(function (s) { return s.id === id; });
        if (!subject) return;

        if (isGroup(subject)) {
            var children = getChildNodes(id);
            var message = children.length > 0
                ? 'Xóa nhóm "' + subject.name + '"?\n\n' + children.length +
                  ' mục bên trong sẽ KHÔNG bị xóa, chỉ chuyển lên nhóm cha hoặc về mục "Chưa xếp nhóm".'
                : 'Xóa nhóm "' + subject.name + '"?';
            if (!await UIService.confirm(message)) return;
            try {
                UIService.showLoading('Đang xóa...');
                if (children.length > 0) {
                        await DBService.saveSubjectsBatch(children.map(function (c) {
                        return { id: c.id, parentId: subject.parentId || null };
                    }));
                }
                await DBService.deleteSubject(id);
                UIService.hideLoading();
                UIService.toast('Đã xóa nhóm.', 'success');
                await reload();
            } catch (e) {
                UIService.hideLoading();
                UIService.toast('Lỗi: ' + e.message, 'error');
            }
            return;
        }

        var check = await checkDeletable([subject]);
        if (!check) return;
        if (check.busy.length) { await offerStopInstead(check.busy, check.usage, [subject]); return; }
        if (!await UIService.confirm('Xóa môn "<b>' + esc(subject.name) + '</b>"? Hành động này không thể hoàn tác.' +
            deleteNote())) return;
        try {
            UIService.showLoading('Đang xóa...');
            await DBService.deleteSubject(id);
            UIService.hideLoading();
            UIService.toast('Đã xóa môn học.', 'success');
            await afterSubjectWrite();
        } catch (e) {
            UIService.hideLoading();
            UIService.toast('Lỗi: ' + e.message, 'error');
        }
    }

    // --- Ngừng dạy / Dùng lại / kiểm tra trước khi xóa (v297) -----------
    // Ngừng dạy = inactive: true. Môn vẫn trong danh mục nên mọi lịch, công, đơn giá, phiếu
    // lương cũ và các ca đã xếp vẫn tra được tên/mã như trước; chỉ ẩn khỏi ô chọn khi xếp
    // lịch mới và khỏi cây môn (xuống mục "Đã ngừng dạy"). Xóa hẳn chỉ cho môn không còn dùng.

    function findSubject(id) {
        return state.subjects.find(function (s) { return String(s.id) === String(id); });
    }

    function usageSubjects() { return state.subjects.filter(function (s) { return !isGroup(s); }); }

    async function loadUsage(force) {
        if (typeof SubjectUsage === 'undefined') throw new Error('Chưa tải được công cụ thống kê. Hãy tải lại trang.');
        return SubjectUsage.load({ subjects: usageSubjects(), force: !!force });
    }

    function usageLines(list, usage) {
        return list.map(function (s) {
            var u = usage && usage.bySubject[s.id];
            var parts = u ? SubjectUsage.describe(u) : [];
            return '• <b>' + esc(s.name) + '</b>' + (parts.length ? ': ' + esc(parts.join('; ')) : '');
        }).join('<br>');
    }

    function deleteNote() {
        return '<br><br>Đã kiểm tra: môn không còn lịch sắp tới / 5 tuần qua và không có công từ đầu tháng trước. ' +
            'Công và lương cũ hơn vẫn giữ nguyên, nhưng sau khi xóa sẽ không sửa được công các ngày cũ của môn này. ' +
            'Nếu chỉ muốn ẩn đi, hãy dùng <b>Ngừng dạy</b>.';
    }

    // Đọc mới lịch + công. Lỗi mạng → không xóa (thà chặn còn hơn xóa nhầm môn đang dùng).
    async function checkDeletable(list) {
        var usage;
        try {
            UIService.showLoading('Đang kiểm tra lịch và công...');
            usage = await loadUsage(true);
        } catch (e) {
            UIService.hideLoading();
            UIService.toast('Chưa kiểm tra được lịch/công nên chưa xóa. Thử lại khi mạng ổn định. (' + esc(e.message) + ')', 'error');
            return null;
        }
        UIService.hideLoading();
        renderUsage();
        var busy = list.filter(function (s) {
            var u = usage.bySubject[s.id];
            return !u || !u.canDelete;
        });
        return { usage: usage, busy: busy };
    }

    async function offerStopInstead(busy, usage, picked) {
        var active = busy.filter(function (s) { return !isStopped(s); });
        var message = '<b>Chưa xóa được</b> vì ' + (busy.length > 1 ? busy.length + ' môn' : 'môn này') + ' vẫn đang dùng:<br>' +
            usageLines(busy, usage) +
            '<br><br>Xóa sẽ làm các ca này không ghi / sửa công được và bảng công hiện "Role?".';
        if (picked.length > busy.length) {
            message += '<br>Các môn còn lại trong lựa chọn chưa bị xóa.';
        }
        if (!active.length) {
            message += '<br><br>Các môn này đã ở trạng thái Ngừng dạy. Hãy đổi môn trong Lịch dạy trước nếu lớp đã chuyển.';
            await UIService.confirm(message);
            return;
        }
        message += '<br><br>Bấm <b>Đồng ý</b> để <b>Ngừng dạy</b> ' + (active.length > 1 ? active.length + ' môn này' : 'môn này') +
            ' thay vì xóa — lịch, công và lương cũ giữ nguyên.';
        if (!await UIService.confirm(message)) return;
        await writeStopped(active, true);
    }

    async function writeStopped(list, stopped) {
        try {
            UIService.showLoading(stopped ? 'Đang ngừng dạy...' : 'Đang mở lại...');
            var at = new Date().toISOString();
            await DBService.saveSubjectsBatch(list.map(function (s) {
                return stopped ? { id: s.id, inactive: true, inactiveAt: at } : { id: s.id, inactive: false, inactiveAt: null };
            }));
            list.forEach(function (s) { delete state.selected[String(s.id)]; });
            UIService.hideLoading();
            UIService.toast(stopped
                ? 'Đã ngừng dạy ' + (list.length > 1 ? list.length + ' môn' : '"' + esc(list[0].name) + '"') + '. Lịch sử giữ nguyên.'
                : 'Đã dùng lại "' + esc(list[0].name) + '".', 'success');
            await afterSubjectWrite();
        } catch (e) {
            UIService.hideLoading();
            UIService.toast('Lỗi: ' + esc(e.message), 'error');
        }
    }

    async function stopMany(list) {
        list = list.filter(function (s) { return s && !isGroup(s) && !isStopped(s); });
        if (!list.length) return;
        var usage = null;
        try {
            UIService.showLoading('Đang kiểm tra lịch và công...');
            usage = await loadUsage(false);
        } catch (e) {
            usage = null;
        }
        UIService.hideLoading();
        var busy = usage ? list.filter(function (s) {
            var u = usage.bySubject[s.id];
            return u && u.status === 'scheduled';
        }) : [];
        var names = list.slice(0, 8).map(function (s) { return '<b>' + esc(s.name) + '</b>'; }).join(', ') +
            (list.length > 8 ? '… (+' + (list.length - 8) + ' môn nữa)' : '');
        var message = 'Ngừng dạy ' + (list.length > 1 ? list.length + ' môn: ' : 'môn ') + names + '?' +
            '<br><br>Môn sẽ ẩn khỏi ô chọn khi xếp lịch mới và chuyển xuống mục "Đã ngừng dạy". ' +
            'Lịch đã xếp, công, đơn giá và phiếu lương cũ giữ nguyên. Có thể bấm "Dùng lại" bất cứ lúc nào.';
        if (busy.length) {
            message += '<br><br><b style="color:#B45309">Lưu ý — vẫn còn lịch:</b><br>' + usageLines(busy, usage) +
                '<br>Các ca này vẫn chấm công bình thường. Nếu lớp đã chuyển sang môn khác, nên đổi môn trong Lịch dạy ' +
                '(xem nút "Thống kê lịch") để các tuần sau không tự chép môn cũ.';
        } else if (!usage) {
            message += '<br><br>(Chưa kiểm tra được lịch do mạng yếu — có thể mở "Thống kê lịch" để xem trước.)';
        }
        if (!await UIService.confirm(message)) return;
        await writeStopped(list, true);
    }

    function stop(id) { return stopMany([findSubject(id)]); }
    function bulkStop() { return stopMany(selectedSubjects()); }
    function restore(id) {
        var subject = findSubject(id);
        if (!subject || !isStopped(subject)) return;
        return writeStopped([subject], false);
    }

    async function afterSubjectWrite() {
        state.usage.refreshedForMissing = false;
        await reload();
        renderUsage();
    }

    // --- Bảng "Thống kê lịch & công theo môn" ----------------------------

    var USAGE_FILTERS = [
        { key: 'scheduled', label: 'Còn lịch' },
        { key: 'recent', label: 'Mới dùng gần đây' },
        { key: 'idle', label: 'Không dùng' },
        { key: 'stopped', label: 'Đã ngừng' },
        { key: 'all', label: 'Tất cả' }
    ];
    var USAGE_STATUS = {
        scheduled: { label: 'Còn lịch', cls: 'busy' },
        recent: { label: 'Mới dùng', cls: 'recent' },
        idle: { label: 'Không dùng', cls: 'idle' }
    };
    state.usage = { open: false, data: null, loading: false, error: '', filter: 'all', search: '', expanded: {} };

    async function openUsage(force) {
        var sheet = document.getElementById('mh-usage-sheet');
        if (!sheet) return;
        sheet.classList.add('open');
        state.usage.open = true;
        state.usage.loading = true;
        state.usage.error = '';
        renderUsage();
        try {
            state.usage.data = await loadUsage(force === true);
        } catch (e) {
            state.usage.error = e.message || String(e);
        }
        state.usage.loading = false;
        renderUsage();
    }

    function closeUsage() {
        var sheet = document.getElementById('mh-usage-sheet');
        if (sheet) sheet.classList.remove('open');
        state.usage.open = false;
    }

    function setUsageFilter(key) { state.usage.filter = key; renderUsage(); }
    function setUsageSearch(value) { state.usage.search = String(value || '').trim(); renderUsage(); }
    function toggleUsageRow(id) {
        state.usage.expanded[id] = !state.usage.expanded[id];
        renderUsage();
    }

    function usageRowsData() {
        var data = state.usage.data;
        if (!data) return [];
        // Bảng luôn tính lại theo danh sách môn hiện tại (môn vừa ngừng/dùng lại đổi ngay).
        if (typeof SubjectUsage !== 'undefined' && state.subjects.length) {
            var missing = usageSubjects().some(function (s) { return !data.bySubject[s.id]; });
            if (missing) return null;
        }
        return usageSubjects().map(function (s) {
            return { subject: s, usage: data.bySubject[s.id] };
        }).filter(function (r) { return r.usage; });
    }

    function usagePasses(row) {
        var f = state.usage.filter;
        if (f === 'stopped' && !isStopped(row.subject)) return false;
        if (f !== 'all' && f !== 'stopped' && (row.usage.status !== f || isStopped(row.subject))) return false;
        if (state.usage.search) {
            var needle = stripTones(state.usage.search).toLowerCase();
            var path = row.subject.parentId ? pathForGroup(row.subject.parentId) : '';
            var hay = stripTones((row.subject.name || '') + ' ' + path + ' ' + row.usage.teachers.join(' ')).toLowerCase();
            if (hay.indexOf(needle) === -1) return false;
        }
        return true;
    }

    function slotLabel(e) {
        return e.weekday + ' ' + e.branch.toUpperCase();
    }

    function teacherText(names, max) {
        if (!names.length) return '<span class="mh-use-muted">—</span>';
        var shown = names.slice(0, max).map(esc).join(', ');
        return shown + (names.length > max ? ' <span class="mh-use-muted">+' + (names.length - max) + '</span>' : '');
    }

    function usageAdvice(row) {
        var u = row.usage;
        if (isStopped(row.subject)) {
            return u.status === 'scheduled'
                ? 'Môn đã ngừng nhưng vẫn còn lịch — các ca này vẫn chấm công bình thường. Nếu lớp đã chuyển môn, hãy đổi môn trong Lịch dạy.'
                : 'Môn đã ngừng dạy, không còn hiện khi xếp lịch mới.' + (u.canDelete ? ' Có thể xóa hẳn nếu chắc chắn không cần.' : '');
        }
        if (u.status === 'scheduled') {
            return 'Còn lịch. Nếu lớp đã chuyển sang môn khác: mở từng ngày bên dưới trong Lịch dạy để đổi môn, rồi mới Ngừng dạy. ' +
                'Ngừng ngay bây giờ thì các ca này vẫn chấm công bình thường, chỉ ẩn môn khỏi ô chọn.';
        }
        if (u.status === 'recent') {
            return 'Không còn lịch sắp tới nhưng mới dùng gần đây (lương có thể chưa chốt). Có thể Ngừng dạy, chưa nên xóa.';
        }
        return 'Không có lịch 5 tuần qua / sắp tới và không có công từ đầu tháng trước. Có thể Ngừng dạy hoặc Xóa.';
    }

    function renderUsageDetail(row) {
        var u = row.usage, s = row.subject;
        var html = '<div class="mh-use-detail">';
        html += '<div class="mh-use-advice">' + esc(usageAdvice(row)) + '</div>';
        if (u.upcoming.length) {
            html += '<div class="mh-use-sec">Lịch sắp tới · ' + u.upcoming.length + ' ca</div><div class="mh-use-table">';
            u.upcoming.slice(0, 40).forEach(function (e) {
                html += '<div class="mh-use-tr">' +
                    '<span><b>' + esc(SubjectUsage.niceDate(e.date)) + '</b></span>' +
                    '<span>' + esc(e.branch.toUpperCase()) + ' · ' + esc(e.sectionLabel) + '</span>' +
                    '<span>' + esc(e.start + (e.end ? '–' + e.end : '')) + (e.room ? ' · ' + esc(e.room) : '') + '</span>' +
                    '<span>' + teacherText(e.teachers, 3) + '</span>' +
                    '<a href="lich-lam.html?date=' + encodeURIComponent(e.date) + '&branch=' + encodeURIComponent(e.branch) +
                        '" target="_blank" rel="noopener">Mở lịch</a>' +
                '</div>';
            });
            if (u.upcoming.length > 40) html += '<div class="mh-use-muted">… và ' + (u.upcoming.length - 40) + ' ca nữa</div>';
            html += '</div>';
        }
        if (u.repeating.length) {
            html += '<div class="mh-use-sec">Lặp hằng tuần · các tuần chưa xếp lịch sẽ tự chép ca này</div><div class="mh-use-table">';
            u.repeating.forEach(function (e) {
                html += '<div class="mh-use-tr">' +
                    '<span><b>' + esc(slotLabel(e)) + '</b></span>' +
                    '<span>' + esc(e.sectionLabel) + ' · ' + esc(e.start + (e.end ? '–' + e.end : '')) + '</span>' +
                    '<span>' + teacherText(e.teachers, 3) + '</span>' +
                    '<span class="mh-use-muted">theo lịch ' + esc(SubjectUsage.niceDate(e.date)) + '</span>' +
                    '<a href="lich-lam.html?date=' + encodeURIComponent(e.date) + '&branch=' + encodeURIComponent(e.branch) +
                        '" target="_blank" rel="noopener">Mở lịch</a>' +
                '</div>';
            });
            html += '</div>';
        }
        if (u.recentDays) {
            html += '<div class="mh-use-line">Lịch 5 tuần qua: <b>' + u.recentDays + ' ngày</b>, gần nhất ' +
                esc(SubjectUsage.niceDate(u.lastPastDate)) + '</div>';
        }
        var a = u.attendance;
        if (a.thisMonth + a.prevMonth > 0) {
            html += '<div class="mh-use-line">Chấm công từ đầu tháng trước: <b>' + (a.thisMonth + a.prevMonth) + ' phiên</b> (' +
                a.thisMonth + ' tháng này, ' + a.prevMonth + ' tháng trước), gần nhất ' + esc(SubjectUsage.niceDate(a.lastDate)) +
                ' — ' + teacherText(a.staff, 6) + '</div>';
        }
        html += '<div class="mh-use-actions">' +
            (isStopped(s)
                ? '<button class="mh-btn mh-btn-ghost mh-btn-sm" onclick="MonHoc.restore(\'' + esc(s.id) + '\')">' + icon('undo-2', 14) + ' Dùng lại</button>'
                : '<button class="mh-btn mh-btn-ghost mh-btn-sm" onclick="MonHoc.stop(\'' + esc(s.id) + '\')">' + icon('eye-off', 14) + ' Ngừng dạy</button>') +
            '<button class="mh-btn mh-btn-danger mh-btn-sm"' + (u.canDelete ? '' : ' disabled title="Môn còn đang dùng — chỉ Ngừng dạy được"') +
                ' onclick="MonHoc.remove(\'' + esc(s.id) + '\')">' + icon('trash-2', 14) + ' Xóa</button>' +
            '</div>';
        return html + '</div>';
    }

    function renderUsageRow(row) {
        var u = row.usage, s = row.subject;
        var status = USAGE_STATUS[u.status] || USAGE_STATUS.idle;
        var open = !!state.usage.expanded[s.id];
        var path = s.parentId ? pathForGroup(s.parentId) : '';
        var slots = {};
        u.repeating.forEach(function (e) { slots[slotLabel(e)] = true; });
        var slotList = Object.keys(slots);
        var lich = u.upcoming.length
            ? '<b>' + u.upcoming.length + ' ca</b> · ' + u.upcomingDays + ' ngày<br><span class="mh-use-muted">gần nhất ' + esc(SubjectUsage.niceDate(u.nextDate)) + '</span>'
            : (u.recentDays ? '<span class="mh-use-muted">Hết lịch · gần nhất ' + esc(SubjectUsage.niceDate(u.lastPastDate)) + '</span>' : '<span class="mh-use-muted">—</span>');
        if (slotList.length) {
            lich += '<br><span class="mh-use-repeat">↻ Lặp: ' + esc(slotList.slice(0, 4).join(', ')) + (slotList.length > 4 ? ' +' + (slotList.length - 4) : '') + '</span>';
        }
        var a = u.attendance;
        var cong = a.thisMonth + a.prevMonth > 0
            ? '<b>' + a.thisMonth + '</b> tháng này · <b>' + a.prevMonth + '</b> tháng trước<br><span class="mh-use-muted">gần nhất ' + esc(SubjectUsage.niceDate(a.lastDate)) + '</span>'
            : '<span class="mh-use-muted">—</span>';
        var teachers = u.teachers.length ? u.teachers : a.staff;
        return '' +
            '<div class="mh-use-row ' + status.cls + (open ? ' open' : '') + (isStopped(s) ? ' stopped' : '') + '">' +
                '<div class="mh-use-main" onclick="MonHoc.toggleUsageRow(\'' + esc(s.id) + '\')">' +
                    '<div class="mh-use-name">' +
                        '<span class="mh-dot" style="background:' + esc(s.color || '#059669') + ';"></span>' +
                        '<span><b>' + esc(s.name) + '</b>' + (isStopped(s) ? ' <span class="mh-badge mh-badge-stopped">Đã ngừng</span>' : '') +
                        '<br><span class="mh-use-muted">' + esc(path || 'Chưa xếp nhóm') + '</span></span>' +
                    '</div>' +
                    '<div class="mh-use-cell"><span class="mh-use-lbl">Lịch</span>' + lich + '</div>' +
                    '<div class="mh-use-cell"><span class="mh-use-lbl">Công (phiên)</span>' + cong + '</div>' +
                    '<div class="mh-use-cell"><span class="mh-use-lbl">Giáo viên</span>' + teacherText(teachers, 3) + '</div>' +
                    '<div class="mh-use-state"><span class="mh-use-pill ' + status.cls + '">' + status.label + '</span>' +
                        '<span class="mh-caret">' + icon('chevron-down', 16) + '</span></div>' +
                '</div>' +
                (open ? renderUsageDetail(row) : '') +
            '</div>';
    }

    function renderUsage() {
        if (!state.usage.open) return;
        var body = document.getElementById('mh-usage-body');
        var chips = document.getElementById('mh-usage-chips');
        var sub = document.getElementById('mh-usage-sub');
        if (!body) return;
        if (state.usage.loading && !state.usage.data) {
            body.innerHTML = '<div class="mh-use-empty">Đang đọc lịch và chấm công…</div>';
            if (chips) chips.innerHTML = '';
            return;
        }
        if (state.usage.error && !state.usage.data) {
            body.innerHTML = '<div class="mh-use-empty">Chưa tải được: ' + esc(state.usage.error) +
                '<br><button class="mh-btn mh-btn-ghost mh-btn-sm" onclick="MonHoc.openUsage(true)">Thử lại</button></div>';
            return;
        }
        var rows = usageRowsData();
        if (rows === null) {
            // Có môn mới thêm sau lần đọc: phân tích lại đúng một lần (dữ liệu nhớ 3 phút).
            if (!state.usage.loading && !state.usage.refreshedForMissing) {
                state.usage.refreshedForMissing = true;
                openUsage(false);
                return;
            }
            rows = usageSubjects().map(function (s) {
                return { subject: s, usage: state.usage.data.bySubject[s.id] };
            }).filter(function (r) { return r.usage; });
        }
        var data = state.usage.data;
        if (sub) {
            sub.textContent = 'Lịch từ ' + SubjectUsage.shortDate(data.recentFrom) + ' đến hết lịch đã xếp · công từ ' +
                SubjectUsage.shortDate(data.attendanceFrom) + ' · cập nhật ' +
                ('0' + data.loadedAt.getHours()).slice(-2) + ':' + ('0' + data.loadedAt.getMinutes()).slice(-2) +
                (state.usage.loading ? ' · đang tải lại…' : '');
        }
        var counts = { all: rows.length, stopped: 0, scheduled: 0, recent: 0, idle: 0 };
        rows.forEach(function (r) {
            if (isStopped(r.subject)) counts.stopped++;
            else counts[r.usage.status]++;
        });
        if (chips) {
            chips.innerHTML = USAGE_FILTERS.map(function (f) {
                return '<button class="mh-chip mh-use-chip-' + f.key + (state.usage.filter === f.key ? ' active' : '') + '"' +
                    ' onclick="MonHoc.setUsageFilter(\'' + f.key + '\')">' + f.label + ' <b>' + counts[f.key] + '</b></button>';
            }).join('');
        }
        var rank = { scheduled: 0, recent: 1, idle: 2 };
        var shown = rows.filter(usagePasses).sort(function (a, b) {
            var sa = isStopped(a.subject) ? 3 : rank[a.usage.status];
            var sb = isStopped(b.subject) ? 3 : rank[b.usage.status];
            return sa - sb || byName(a.subject, b.subject);
        });
        body.innerHTML = shown.length
            ? '<div class="mh-use-head"><span>Môn</span><span>Lịch</span><span>Công (phiên)</span><span>Giáo viên</span><span>Trạng thái</span></div>' +
              shown.map(renderUsageRow).join('')
            : '<div class="mh-use-empty">Không có môn nào trong mục này.</div>';
        if (window.lucide) window.lucide.createIcons({ root: body });
    }


    async function quickToggleEarly10(id) {
        var subject = state.subjects.find(function (s) { return s.id === id; });
        if (!subject) return;
        if (isRestrictedEarly10Subject(subject)) {
            UIService.toast('Toán/Tiếng Việt không áp dụng chính sách sớm 10 phút.', 'warning');
            return;
        }
        var next = !allowsEarly10(subject);
        try {
            await DBService.saveSubject({ id: id, allowEarly10: next });
            UIService.toast(next
                ? '"' + subject.name + '" đã được cho phép sớm 10p.'
                : '"' + subject.name + '" đã tắt sớm 10p.', 'success');
            await reload();
        } catch (e) {
            UIService.toast('Lỗi: ' + e.message, 'error');
        }
    }

    // Ghi cờ 10p của nhóm xuống các môn con còn lệch (nút trên dải cảnh báo).
    async function applyGroupEarly10(groupId) {
        var group = state.subjects.find(function (s) { return s.id === groupId; });
        if (!group) return;
        if (isRestrictedEarly10Subject(group)) {
            UIService.toast('Nhóm Toán/Tiếng Việt không áp dụng chính sách sớm 10 phút.', 'warning');
            return;
        }
        var next = allowsEarly10(group);
        var mismatched = getDescendantLeaves(groupId).filter(function (c) {
            return !isRestrictedEarly10Subject(c) && allowsEarly10(c) !== next;
        });
        if (mismatched.length === 0) {
            UIService.toast('Các môn trong nhóm đã đồng bộ rồi.', 'info');
            return;
        }
        if (!await UIService.confirm(
            (next ? 'Bật' : 'Tắt') + ' sớm 10p cho ' + mismatched.length + ' môn trong nhóm "' + group.name + '"?'
        )) return;
        try {
            UIService.showLoading('Đang áp dụng...');
            await DBService.saveSubjectsBatch(mismatched.map(function (c) {
                return { id: c.id, allowEarly10: requestedEarly10Value(c, next) };
            }));
            UIService.hideLoading();
            UIService.toast('Đã ' + (next ? 'bật' : 'tắt') + ' sớm 10p cho ' + mismatched.length + ' môn.', 'success');
            await reload();
        } catch (e) {
            UIService.hideLoading();
            UIService.toast('Lỗi: ' + e.message, 'error');
        }
    }

    async function toggleGroupEarly10(groupId) {
        var group = state.subjects.find(function (s) { return s.id === groupId; });
        if (!group) return;
        if (isRestrictedEarly10Subject(group)) {
            UIService.toast('Nhóm Toán/Tiếng Việt bị khóa sớm 10 phút để tránh tính sai lương.', 'warning');
            return;
        }
        var children = getDescendantLeaves(groupId);
        var eligibleChildren = children.filter(function (child) { return !isRestrictedEarly10Subject(child); });
        if (eligibleChildren.length === 0) {
            UIService.toast('Nhóm này chưa có môn nào.', 'info');
            return;
        }
        var next = !eligibleChildren.every(allowsEarly10);
        if (!await UIService.confirm(
            (next ? 'Bật' : 'Tắt') + ' sớm 10p cho tất cả ' + eligibleChildren.length + ' môn trong "' + group.name + '"?'
        )) return;

        try {
            UIService.showLoading('Đang áp dụng...');
            var updates = eligibleChildren.map(function (c) {
                return { id: c.id, allowEarly10: requestedEarly10Value(c, next) };
            });
            updates.push({ id: groupId, allowEarly10: next });
            await DBService.saveSubjectsBatch(updates);
            UIService.hideLoading();
            UIService.toast('Đã ' + (next ? 'bật' : 'tắt') + ' sớm 10p cho ' + eligibleChildren.length + ' môn.', 'success');
            await reload();
        } catch (e) {
            UIService.hideLoading();
            UIService.toast('Lỗi: ' + e.message, 'error');
        }
    }

    // --- Thao tác hàng loạt -----------------------------------------------

    function toggleSelect(id, event) {
        if (event) event.stopPropagation();
        var key = String(id);
        if (state.selected[key]) delete state.selected[key];
        else state.selected[key] = true;
        renderTree();
    }

    // Tick ô đầu nhóm: còn môn chưa chọn thì chọn hết, đã chọn hết thì bỏ hết.
    function toggleScope(scopeId) {
        var items = scopeId === NO_GROUP
            ? getUngrouped().filter(function (s) { return matchesSearch(s) && passesFilter(s); })
            : visibleDescendantLeaves(scopeId);
        if (items.length === 0) return;
        var allOn = items.every(function (s) { return isSelected(s.id); });
        items.forEach(function (s) {
            if (allOn) delete state.selected[String(s.id)];
            else state.selected[String(s.id)] = true;
        });
        renderTree();
    }

    function clearSelection() {
        state.selected = {};
        renderTree();
    }

    async function bulkEarly10(next) {
        var picked = selectedSubjects();
        if (picked.length === 0) return;
        if (next) {
            var blocked = picked.filter(isRestrictedEarly10Subject);
            if (blocked.length > 0) {
                UIService.toast('Không thể bật sớm 10p cho: ' + blocked.map(function (s) { return s.name; }).join(', '), 'error');
                return;
            }
        }
        if (!await UIService.confirm(
            (next ? 'Bật' : 'Tắt') + ' sớm 10p cho ' + picked.length + ' môn đã chọn?'
        )) return;
        try {
            UIService.showLoading('Đang áp dụng...');
            await DBService.saveSubjectsBatch(picked.map(function (s) {
                return { id: s.id, allowEarly10: requestedEarly10Value(s, !!next) };
            }));
            UIService.hideLoading();
            UIService.toast('Đã ' + (next ? 'bật' : 'tắt') + ' sớm 10p cho ' + picked.length + ' môn.', 'success');
            state.selected = {};
            await reload();
        } catch (e) {
            UIService.hideLoading();
            UIService.toast('Lỗi: ' + e.message, 'error');
        }
    }

    async function bulkRemove() {
        var picked = selectedSubjects();
        if (picked.length === 0) return;
        var names = picked.slice(0, 8).map(function (s) { return s.name; }).join(', ');
        if (picked.length > 8) names += '… (+' + (picked.length - 8) + ' môn nữa)';
        var check = await checkDeletable(picked);
        if (!check) return;
        if (check.busy.length) { await offerStopInstead(check.busy, check.usage, picked); return; }
        if (!await UIService.confirm(
            'Xóa ' + picked.length + ' môn?<br><br>' + esc(names) + '<br><br>Hành động này không thể hoàn tác.' + deleteNote()
        )) return;
        try {
            UIService.showLoading('Đang xóa...');
            await DBService.deleteSubjectsBatch(picked.map(function (s) { return s.id; }));
            UIService.hideLoading();
            UIService.toast('Đã xóa ' + picked.length + ' môn.', 'success');
            state.selected = {};
            await afterSubjectWrite();
        } catch (e) {
            UIService.hideLoading();
            UIService.toast('Lỗi: ' + e.message, 'error');
        }
    }

    // --- Chuyển nhóm ------------------------------------------------------

    function openMove(id) {
        var subject = state.subjects.find(function (s) { return s.id === id; });
        if (!subject) return;
        state.moveIsBulk = false;
        document.getElementById('mh-move-id').value = id;
        document.getElementById('mh-move-sub').textContent = 'Chuyển "' + subject.name + '" sang nhóm khác';
        fillParentOptions('mh-move-parent', subject.parentId || NO_GROUP, id);
        document.getElementById('mh-move-sheet').classList.add('open');
    }

    function openBulkMove() {
        var picked = selectedSubjects();
        if (picked.length === 0) return;
        state.moveIsBulk = true;
        document.getElementById('mh-move-id').value = '';
        document.getElementById('mh-move-sub').textContent =
            'Xếp ' + picked.length + ' môn đã chọn vào một nhóm';
        // Các môn đang cùng một nhóm thì chọn sẵn nhóm đó, khác nhau thì để trống.
        var parents = picked.map(function (s) { return String(s.parentId || NO_GROUP); });
        var same = parents.every(function (p) { return p === parents[0]; });
        fillParentOptions('mh-move-parent', same ? parents[0] : NO_GROUP, null);
        document.getElementById('mh-move-sheet').classList.add('open');
    }

    function closeMove() {
        document.getElementById('mh-move-sheet').classList.remove('open');
    }

    // Chuyển môn vào một nhóm ĐANG BẬT (hoặc đang tắt) sớm 10p thì hỏi luôn có áp dụng
    // chính sách của nhóm cho các môn vừa chuyển không. Trước đây chuyển xong cờ 10p của
    // môn giữ nguyên, nên nhóm "Tiếng anh" bật 10p mà 33 môn bên trong vẫn không được cộng.
    async function applyGroupPolicyToMoved(group, moved) {
        if (!group || moved.length === 0) return;
        var next = allowsEarly10(group) && !isRestrictedEarly10Subject(group);
        var mismatched = moved.filter(function (s) {
            return (s.allowEarly10 === true) !== requestedEarly10Value(s, next);
        });
        if (mismatched.length === 0) return;
        if (!await UIService.confirm(
            'Nhóm "' + group.name + '" đang ' + (next ? 'BẬT' : 'TẮT') + ' chính sách sớm 10 phút.\n\n' +
            (next ? 'Bật' : 'Tắt') + ' sớm 10p cho ' + mismatched.length + ' môn vừa chuyển vào?\n' +
            'Lương chỉ đọc cờ ở TỪNG MÔN, nên không áp dụng thì các môn này vẫn không được cộng 10p.'
        )) return;
        await DBService.saveSubjectsBatch(mismatched.map(function (s) {
            return { id: s.id, allowEarly10: requestedEarly10Value(s, next) };
        }));
    }

    function buildMoveUpdate(subject, parentId, group) {
        var draft = { ...subject, parentId: parentId };
        var family = getSubjectFamily(draft);
        if (family === 'other' && group) family = getSubjectFamily(group);
        var update = { id: subject.id, parentId: parentId, subjectFamily: family };
        if (isRestrictedEarly10Subject(draft) ||
            family === 'math_vietnamese' || family === 'math_reasoning') {
            update.allowEarly10 = false;
        }
        return update;
    }

    async function confirmMove() {
        var value = document.getElementById('mh-move-parent').value;
        var parentId = value === NO_GROUP ? null : value;
        var group = state.subjects.find(function (s) { return String(s.id) === String(parentId); });
        var groupName = group ? group.name : 'Chưa xếp nhóm';

        if (state.moveIsBulk) {
            var picked = selectedSubjects();
            if (picked.length === 0) { closeMove(); return; }
            var incompatible = picked.filter(function (subject) {
                return incompatiblePlacement(subject, group);
            });
            if (incompatible.length > 0) {
                UIService.toast('Không thể xếp sai nhóm: ' + incompatible.map(function (s) { return s.name; }).join(', '), 'error');
                return;
            }
            try {
                UIService.showLoading('Đang chuyển...');
                await DBService.saveSubjectsBatch(picked.map(function (s) {
                    return buildMoveUpdate(s, parentId, group);
                }));
                UIService.hideLoading();
                UIService.toast('Đã xếp ' + picked.length + ' môn vào "' + groupName + '".', 'success');
                closeMove();
                await applyGroupPolicyToMoved(group, picked);
                state.selected = {};
                await reload();
            } catch (e) {
                UIService.hideLoading();
                UIService.toast('Lỗi: ' + e.message, 'error');
            }
            return;
        }

        var id = document.getElementById('mh-move-id').value;
        var movedOne = state.subjects.find(function (s) { return String(s.id) === String(id); });
        if (incompatiblePlacement(movedOne, group)) {
            UIService.toast('Không thể xếp môn Toán/Tiếng Việt vào nhóm Tiếng Anh hoặc ngược lại.', 'error');
            return;
        }
        try {
            UIService.showLoading('Đang chuyển...');
            await DBService.saveSubject(buildMoveUpdate(movedOne, parentId, group));
            UIService.hideLoading();
            UIService.toast('Đã chuyển nhóm.', 'success');
            closeMove();
            await applyGroupPolicyToMoved(group, movedOne ? [movedOne] : []);
            await reload();
        } catch (e) {
            UIService.hideLoading();
            UIService.toast('Lỗi: ' + e.message, 'error');
        }
    }

    // --- Bộ lọc -----------------------------------------------------------

    function setSearch(value) {
        state.search = String(value || '').trim();
        renderTree();
    }

    function setFilter(value) {
        state.filter = value;
        document.querySelectorAll('#mh-filters .mh-chip').forEach(function (chip) {
            chip.classList.toggle('active', chip.dataset.filter === value);
        });
        renderTree();
    }

    function toggleGroup(groupId) {
        state.collapsed[groupId] = !state.collapsed[groupId];
        renderTree();
    }

    window.MonHoc = {
        openSheet: function (type) { openSheet(type, null); },
        closeSheet: closeSheet,
        setType: setType,
        toggleEarly10: function () { setEarly10(!state.early10); },
        previewColor: previewColor,
        save: save,
        edit: edit,
        openChildGroup: openChildGroup,
        remove: remove,
        quickToggleEarly10: quickToggleEarly10,
        toggleGroupEarly10: toggleGroupEarly10,
        applyGroupEarly10: applyGroupEarly10,
        openMove: openMove,
        openBulkMove: openBulkMove,
        closeMove: closeMove,
        confirmMove: confirmMove,
        toggleSelect: toggleSelect,
        toggleScope: toggleScope,
        clearSelection: clearSelection,
        bulkEarly10: bulkEarly10,
        bulkRemove: bulkRemove,
        stop: stop,
        bulkStop: bulkStop,
        restore: restore,
        openUsage: openUsage,
        closeUsage: closeUsage,
        setUsageFilter: setUsageFilter,
        setUsageSearch: setUsageSearch,
        toggleUsageRow: toggleUsageRow,
        setSearch: setSearch,
        setFilter: setFilter,
        toggleGroup: toggleGroup,
        reload: reload,
        canEdit: CAN_EDIT,
        _state: state
    };
    if (!CAN_EDIT) {
        ['openSheet', 'save', 'edit', 'openChildGroup', 'remove', 'quickToggleEarly10', 'toggleGroupEarly10',
            'applyGroupEarly10', 'openMove', 'openBulkMove', 'confirmMove', 'toggleSelect', 'toggleScope',
            'bulkEarly10', 'bulkRemove', 'toggleEarly10', 'stop', 'bulkStop', 'restore', 'openUsage'].forEach(function (name) {
            window.MonHoc[name] = function () { return false; };
        });
    }

    // Compatibility bridge for the former inline subject page.  All writes
    // still go through the new grouped/early-10 logic above.
    window.previewColorPill = function () { return window.MonHoc.previewColor(); };
    window.loadSubjects = function () { return window.MonHoc.reload(); };
    window.renderSubjectsTable = function () { return window.MonHoc.reload(); };
    window.saveSubjectForm = function () { return window.MonHoc.save(); };
    window.editSubject = function (id) { return window.MonHoc.edit(id); };
    window.deleteSubject = function (id) { return window.MonHoc.remove(id); };
    window.resetSubjectForm = function () { return window.MonHoc.closeSheet(); };

    document.addEventListener('DOMContentLoaded', async function () {
        if (window.waitAuth) await window.waitAuth();
        load();
        previewColor();

        // Bấm ra ngoài để đóng
        ['mh-sheet', 'mh-move-sheet', 'mh-usage-sheet'].forEach(function (id) {
            var sheet = document.getElementById(id);
            if (sheet) {
                sheet.addEventListener('click', function (e) {
                    if (e.target === sheet) sheet.classList.remove('open');
                });
            }
        });
        document.addEventListener('keydown', function (e) {
            if (e.key !== 'Escape') return;
            var sheetOpen = ['mh-sheet', 'mh-move-sheet', 'mh-usage-sheet'].some(function (id) {
                var el = document.getElementById(id);
                return el && el.classList.contains('open');
            });
            if (sheetOpen) { closeSheet(); closeMove(); closeUsage(); return; }
            // Không có ô nào đang mở → Esc là "bỏ tick hết", khỏi phải bấm từng môn.
            if (selectedIds().length > 0) clearSelection();
        });
    });
})();
