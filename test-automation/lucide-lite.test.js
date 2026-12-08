'use strict';
// v296: icon tự lưu (js/lucide-lite.js) thay cho unpkg lucide 438 KB.
// - Mọi tên icon viết thẳng trong HTML/JS phải có trong bản lite (thêm icon mới → chạy lại
//   scripts/build-lucide-lite.cjs). Thiếu thì app vẫn tự tải bản đầy đủ, nhưng chậm hơn.
// - Không trang nào còn tải lucide từ unpkg; trang có icon thì phải nạp bản lite.
// - Hành vi: thay <i data-lucide> bằng <svg class="lucide lucide-x ..."> giữ thuộc tính,
//   createIcons({ root }) chỉ đụng vùng đó, icon lạ thì gọi tải bản đầy đủ đúng 1 lần.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const liteSource = fs.readFileSync(path.join(root, 'js/lucide-lite.js'), 'utf8');
assert.match(liteSource, /lucide v1\.45\.0/);
const ICONS = JSON.parse(liteSource.match(/var ICONS = (\{.*?\});\r?\n/)[1]);
const toPascal = name => {
    let out = '', upper = false;
    for (const ch of name) {
        if (ch === '-' || ch === '_' || ch <= ' ') { upper = out.length > 0; continue; }
        out += out.length === 0 ? ch.toLowerCase() : (upper ? ch.toUpperCase() : ch);
        upper = false;
    }
    return out.charAt(0).toUpperCase() + out.slice(1);
};

const pages = fs.readdirSync(root).filter(file => file.endsWith('.html'));
const jsFiles = fs.readdirSync(path.join(root, 'js')).filter(file => file.endsWith('.js') && file !== 'lucide-lite.js').map(file => 'js/' + file);
const literal = new Set();
for (const file of [...pages, ...jsFiles]) {
    const text = fs.readFileSync(path.join(root, file), 'utf8');
    for (const match of text.matchAll(/data-lucide=\\?["']([a-z0-9-]+)\\?["']/g)) literal.add(match[1]);
    for (const match of text.matchAll(/setAttribute\(\s*'data-lucide'\s*,\s*'([a-z0-9-]+)'/g)) literal.add(match[1]);
}
assert.ok(literal.size > 40, 'scan found the app icons');
const missing = [...literal].filter(name => !ICONS[toPascal(name)]);
assert.deepEqual(missing, [], 'icon chưa có trong js/lucide-lite.js — chạy lại scripts/build-lucide-lite.cjs');

const worker = fs.readFileSync(path.join(root, 'service-worker.js'), 'utf8');
const liteTag = /js\/lucide-lite\.js\?v=([0-9a-z-]+)/;
const workerKey = (worker.match(liteTag) || [])[1];
assert.ok(workerKey, 'service worker pre-caches lucide-lite');
for (const page of pages) {
    const html = fs.readFileSync(path.join(root, page), 'utf8');
    assert.doesNotMatch(html, /unpkg\.com\/lucide/, `${page} không tải lucide từ unpkg nữa`);
    if (/data-lucide|lucide\.createIcons/.test(html)) {
        const key = (html.match(liteTag) || [])[1];
        assert.equal(key, workerKey, `${page} nạp js/lucide-lite.js cùng khoá ?v= với service worker`);
    }
}

// Hành vi với DOM tối giản.
class Element {
    constructor(tag, attrs = {}) { this.tagName = tag; this.attrs = { ...attrs }; this.children = []; this.parentNode = null; }
    get attributes() { return Object.entries(this.attrs).map(([name, value]) => ({ name, value })); }
    getAttribute(name) { return Object.prototype.hasOwnProperty.call(this.attrs, name) ? this.attrs[name] : null; }
    setAttribute(name, value) { this.attrs[name] = String(value); }
    appendChild(child) { child.parentNode = this; this.children.push(child); return child; }
    replaceChild(next, old) { const index = this.children.indexOf(old); next.parentNode = this; this.children[index] = next; old.parentNode = null; }
    querySelectorAll(selector) {
        const attr = selector.slice(1, -1);
        const out = [];
        const walk = node => node.children.forEach(child => { if (selector === 'template' ? child.tagName === 'template' : child.getAttribute(attr) != null) out.push(child); walk(child); });
        walk(this);
        return out;
    }
}
const body = new Element('body');
const head = new Element('head');
const area = body.appendChild(new Element('div'));
const outside = body.appendChild(new Element('i', { 'data-lucide': 'calendar' }));
area.appendChild(new Element('i', { 'data-lucide': 'trash-2', class: 'w-4 icon', style: 'width:16px' }));
area.appendChild(new Element('i', { 'data-lucide': 'eye', 'aria-label': 'Xem' }));
const scripts = [];
const document = {
    head, documentElement: body,
    createElementNS: (ns, tag) => new Element(tag),
    createElement: tag => { const el = new Element(tag); if (tag === 'script') scripts.push(el); return el; },
    querySelectorAll: selector => body.querySelectorAll(selector)
};
head.appendChild = child => { child.parentNode = head; return child; };
const window = { document };
vm.runInNewContext(liteSource, { window, document, console });
const lucide = window.lucide;
assert.equal(typeof lucide.createIcons, 'function');
lucide.createIcons({ root: area });
const [trash, eye] = area.children;
assert.equal(trash.tagName, 'svg');
assert.equal(trash.attrs.class, 'lucide lucide-trash-2 w-4 icon');
assert.equal(trash.attrs.style, 'width:16px');
assert.equal(trash.attrs['aria-hidden'], 'true');
assert.equal(trash.attrs.stroke, 'currentColor');
assert.equal(trash.attrs.viewBox, '0 0 24 24');
assert.ok(trash.children.length >= 3 && trash.children.every(child => child.tagName === 'path' || child.tagName === 'line' || child.tagName === 'rect'));
assert.equal(eye.attrs['aria-hidden'], undefined, 'own aria-* keeps the icon visible to screen readers');
assert.equal(eye.attrs['aria-label'], 'Xem');
assert.equal(outside.tagName, 'i', 'createIcons({ root }) only touches that area');
lucide.createIcons();
assert.equal(body.children[1].tagName, 'svg');
assert.equal(scripts.length, 0, 'known icons never load the full library');

// Icon lạ → tải bản đầy đủ đúng một lần (cả khi gọi nhiều lần).
body.appendChild(new Element('i', { 'data-lucide': 'zodiac-leo' }));
lucide.createIcons();
lucide.createIcons();
assert.equal(scripts.length, 1);
assert.match(scripts[0].src, /^https:\/\/unpkg\.com\/lucide@1\.45\.0\/dist\/umd\/lucide\.min\.js$/);
console.log(`lucide-lite.test.js: ${literal.size} icon names covered, ${Object.keys(ICONS).length} in lite; all assertions passed`);
