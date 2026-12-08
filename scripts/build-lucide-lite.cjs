'use strict';
// Build js/lucide-lite.js: lucide v1.45.0 chỉ gồm các icon app thật sự dùng (+ dự phòng tải bản đầy đủ).
//
// Vì sao: 18 trang tải https://unpkg.com/lucide@1.45.0 (438 KB, 2.094 icon) — đa số chặn hiển thị,
// service worker không lưu được (khác origin), mạng chậm tới unpkg là trang trắng. App chỉ dùng vài
// chục icon. Bản lite cùng origin, có ?v=, được service worker lưu sẵn.
//
// Chạy lại mỗi khi thêm icon mới (test lucide-lite.test.js báo nếu thiếu):
//   curl -sL https://unpkg.com/lucide@1.45.0/dist/umd/lucide.min.js -o <tmp>/lucide.min.js
//   node scripts/build-lucide-lite.cjs <tmp>/lucide.min.js
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const VERSION = '1.45.0';
const root = path.resolve(__dirname, '..');
const OUT = path.join(root, 'js', 'lucide-lite.js');
const umdPath = process.argv[2];
if (!umdPath) throw new Error('Usage: node scripts/build-lucide-lite.cjs <lucide.min.js v' + VERSION + '>');
const umd = fs.readFileSync(umdPath, 'utf8');
if (!umd.includes('lucide v' + VERSION)) throw new Error('Expected lucide v' + VERSION);
const sandbox = { globalThis: {} };
sandbox.self = sandbox.globalThis;
vm.runInNewContext(umd, sandbox);
const lib = sandbox.globalThis.lucide;
if (!lib || !lib.icons) throw new Error('UMD did not expose lucide.icons');

// Đổi tên kiểu "trash-2" → "Trash2" đúng như lucide (AV/gV trong bản UMD).
function toPascal(name) {
    let out = '', upper = false;
    for (const ch of name) {
        if (ch === '-' || ch === '_' || ch <= ' ') { upper = out.length > 0; continue; }
        out += out.length === 0 ? ch.toLowerCase() : (upper ? ch.toUpperCase() : ch);
        upper = false;
    }
    return out.charAt(0).toUpperCase() + out.slice(1);
}

function sourceFiles() {
    const files = fs.readdirSync(root).filter(file => file.endsWith('.html')).map(file => path.join(root, file));
    const jsDir = path.join(root, 'js');
    fs.readdirSync(jsDir).filter(file => file.endsWith('.js') && file !== 'lucide-lite.js').forEach(file => files.push(path.join(jsDir, file)));
    return files;
}

// Mọi chuỗi trong nháy ('x', "x", `x`) và mọi data-lucide="x" — gồm cả tên icon chọn động
// ('<i data-lucide="' + d.ic + '">' với d.ic lấy từ mảng chữ).
const used = new Set();
for (const file of sourceFiles()) {
    const text = fs.readFileSync(file, 'utf8');
    for (const match of text.matchAll(/data-lucide=\\?["']([a-z0-9-]+)\\?["']/g)) used.add(match[1]);
    for (const match of text.matchAll(/['"`]([a-z][a-z0-9-]{0,40})['"`]/g)) used.add(match[1]);
}
const icons = {};
for (const name of [...used].sort()) {
    const key = toPascal(name);
    if (lib.icons[key]) icons[key] = lib.icons[key];
}

const body = `/**
 * lucide v${VERSION} (ISC license, https://lucide.dev) — bản rút gọn: ${Object.keys(icons).length} icon app dùng.
 * TỰ SINH bởi scripts/build-lucide-lite.cjs — đừng sửa tay. Icon chưa có trong đây: tự tải bản đầy đủ.
 */
(function (global) {
    'use strict';
    var ICONS = ${JSON.stringify(icons)};
    var DEFAULTS = { xmlns: 'http://www.w3.org/2000/svg', width: 24, height: 24, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
    var FULL_URL = 'https://unpkg.com/lucide@${VERSION}/dist/umd/lucide.min.js';
    var fullLoading = null;

    function build(node) {
        var el = document.createElementNS('http://www.w3.org/2000/svg', node[0]);
        Object.keys(node[1]).forEach(function (key) { el.setAttribute(key, String(node[1][key])); });
        (node[2] || []).forEach(function (child) { el.appendChild(build(child)); });
        return el;
    }
    function createElement(iconNode, attrs) { return build(['svg', Object.assign({}, DEFAULTS, attrs || {}), iconNode]); }
    function toPascal(name) {
        var out = '', upper = false;
        for (var i = 0; i < name.length; i += 1) {
            var ch = name[i];
            if (ch === '-' || ch === '_' || ch <= ' ') { upper = out.length > 0; continue; }
            out += out.length === 0 ? ch.toLowerCase() : (upper ? ch.toUpperCase() : ch);
            upper = false;
        }
        return out.charAt(0).toUpperCase() + out.slice(1);
    }
    function classList(value) {
        if (typeof value === 'string') return value.split(' ');
        if (value && typeof value.class === 'string') return value.class.split(' ');
        if (value && Array.isArray(value.class)) return value.class;
        return [];
    }
    function joinClasses(list) {
        return list.filter(function (item, index, all) { return !!item && item.trim() !== '' && all.indexOf(item) === index; }).join(' ').trim();
    }
    function hasA11y(attrs) {
        return Object.keys(attrs).some(function (key) { return key.indexOf('aria-') === 0 || key === 'role' || key === 'title'; });
    }
    // Giống replaceElement của lucide: giữ thuộc tính/ class của thẻ <i>, thêm aria-hidden.
    function replaceElement(element, nameAttr, icons, attrs) {
        var name = element.getAttribute(nameAttr);
        if (name == null) return true;
        var iconNode = icons[toPascal(name)];
        if (!iconNode) return false;
        var own = Array.prototype.reduce.call(element.attributes, function (acc, attr) { acc[attr.name] = attr.value; return acc; }, {});
        var merged = Object.assign({}, DEFAULTS, { 'data-lucide': name }, hasA11y(own) ? {} : { 'aria-hidden': 'true' }, attrs, own);
        var cls = joinClasses(['lucide', 'lucide-' + name].concat(classList(own.class || ''), classList(attrs)));
        if (cls) merged.class = cls;
        if (element.parentNode) element.parentNode.replaceChild(createElement(iconNode, merged), element);
        return true;
    }
    function loadFull() {
        if (fullLoading) return fullLoading;
        fullLoading = new Promise(function (resolve, reject) {
            var script = document.createElement('script');
            script.src = FULL_URL;
            script.async = true;
            script.onload = function () { resolve(global.lucide); };
            script.onerror = reject;
            (document.head || document.documentElement).appendChild(script);
        }).then(function (full) {
            // Bản đầy đủ ghi đè window.lucide; gắn lại API của bản lite để lần sau vẫn nhanh.
            if (full && full.icons) Object.keys(full.icons).forEach(function (key) { if (!ICONS[key]) ICONS[key] = full.icons[key]; });
            global.lucide = api;
            return full;
        });
        return fullLoading;
    }
    function createIcons(options) {
        options = options || {};
        var icons = options.icons || ICONS;
        var nameAttr = options.nameAttr || 'data-lucide';
        var attrs = options.attrs || {};
        var root = options.root || document;
        var missing = false;
        Array.prototype.forEach.call(root.querySelectorAll('[' + nameAttr + ']'), function (element) {
            if (!replaceElement(element, nameAttr, icons, attrs)) missing = true;
        });
        if (options.inTemplates) Array.prototype.forEach.call(root.querySelectorAll('template'), function (template) {
            createIcons(Object.assign({}, options, { root: template.content }));
        });
        if (missing && icons === ICONS) {
            loadFull().then(function () { createIcons(options); }).catch(function (error) { console.warn('[lucide-lite] Không tải được icon đầy đủ', error); });
        }
    }
    var api = { createIcons: createIcons, createElement: createElement, icons: ICONS, _loadFull: loadFull, _lite: true };
    global.lucide = api;
})(typeof window !== 'undefined' ? window : this);
`;
fs.writeFileSync(OUT, body.replace(/\n/g, '\r\n'));
console.log(`js/lucide-lite.js: ${Object.keys(icons).length} icons, ${(Buffer.byteLength(body) / 1024).toFixed(1)} KB`);
