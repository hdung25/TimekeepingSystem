'use strict';
// v297: trang Môn học — nút Ngừng dạy / Dùng lại, bảng Thống kê lịch & công, và chặn xóa
// môn còn đang dùng. Dùng dữ liệu giả (không đụng Firebase thật).
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), http = require('node:http');
const puppeteer = require('puppeteer-core');
const root = path.resolve(__dirname, '..');

const fixture = `
window.waitAuth=async()=>{};
localStorage.setItem('currentUser','u');localStorage.setItem('currentRole','["admin"]');
(function(){
  var pad=function(n){return String(n).padStart(2,'0');};
  var key=function(offset){var d=new Date();d.setDate(d.getDate()+offset);return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());};
  var soon=key(2), past=key(-10), recent=key(-3);
  var F=window.fixture={writes:[],deletes:[],confirms:[],toasts:[],answer:true,failReads:false,reads:0,soon:soon};
  F.subjects=[
    {id:'g',name:'Năng khiếu',isGroup:true},
    {id:'ve',name:'Vẽ',parentId:'g',color:'#000'},
    {id:'nh',name:'Nhảy',parentId:'g'},
    {id:'old',name:'BTH'},
    {id:'rec',name:'Kèm 1:1 cấp 2'},
    {id:'mc',name:'MC',inactive:true,inactiveAt:'2026-12-01T03:00:00.000Z'}
  ];
  var schedules={};
  schedules['cs2__'+soon]={evening1:[{lop:'Vẽ',lopId:'ve',start:'18:00',end:'19:30',phong:'P03',gvList:[{name:'Cô A'}]},
                                     {lop:'Nhảy',lopId:'nh',start:'19:30',end:'20:30',phong:'P05',gvList:[{name:'Cô H'}]}]};
  schedules['cs1__'+past]={morning1:[{lop:'Kèm 1:1 cấp 2',lopId:'rec',start:'08:00',end:'09:30',gv:'Cô D'}]};
  var dow=new Date(soon.replace(/-/g,'/')).getDay(), pastDow=new Date(past.replace(/-/g,'/')).getDay();
  var manifests={schedule_manifest_cs2:{},schedule_manifest_cs1:{}};
  manifests.schedule_manifest_cs2[dow]=['cs2__'+soon];
  schedules['cs1__'+key(4)]={morning1:[{lop:'E2',lopId:'zz',start:'08:00',end:'09:30',gv:'Cô K'}]};
  manifests.schedule_manifest_cs1[pastDow]=['cs1__'+key(-59), 'cs1__'+past, 'cs1__'+key(4)];
  var attendance=[{id:recent+'_nv2',data:{date:recent,name:'Thầy B',sessions:[{role:'rec'}]}}];
  var snap=function(id,data){return {id:id,exists:!!data,data:function(){return JSON.parse(JSON.stringify(data||{}));}};};
  function query(col,filters){
    return {
      where:function(f,op,v){return query(col,filters.concat([[f,op,v]]));},
      get:async function(){
        if(F.failReads) throw new Error('offline');
        var rows=col==='schedules'?Object.keys(schedules).map(function(id){return {id:id,data:schedules[id]};})
                 :attendance.map(function(a){return {id:a.id,data:a.data};});
        rows=rows.filter(function(r){return filters.every(function(q){
          var val=q[0]==='__id__'?r.id:r.data[q[0]];
          return q[1]==='>='?val>=q[2]:q[1]==='<='?val<=q[2]:true;});});
        F.reads+=rows.length;
        return {docs:rows.map(function(r){return snap(r.id,r.data);})};
      },
      doc:function(id){return {get:async function(){
        if(F.failReads) throw new Error('offline');
        F.reads++;
        return snap(id,col==='settings'?manifests[id]:schedules[id]);}};}
    };
  }
  window.db={collection:function(name){return query(name,[]);}};
  window.firebase={firestore:{FieldPath:{documentId:function(){return '__id__';}}}};
  window.DBService={_invalidate:function(){},
    getSubjects:async function(){return JSON.parse(JSON.stringify(F.subjects));},
    saveSubject:async function(u){F.writes.push(u);},
    saveSubjectsBatch:async function(list){list.forEach(function(u){F.writes.push(u);
      var s=F.subjects.find(function(x){return x.id===u.id;}); Object.assign(s,u);});},
    deleteSubject:async function(id){F.deletes.push(id);F.subjects=F.subjects.filter(function(s){return s.id!==id;});},
    deleteSubjectsBatch:async function(ids){ids.forEach(function(id){F.deletes.push(id);});
      F.subjects=F.subjects.filter(function(s){return ids.indexOf(s.id)===-1;});}};
  window.UIService={toast:function(m){F.toasts.push(String(m));},showLoading:function(){},hideLoading:function(){},
    confirm:async function(m){F.confirms.push(String(m));return F.answer;}};
})();
`;

async function openPage(browser, port, viewport, errors) {
    // Mỗi trang một ngữ cảnh riêng: service worker thật của lần mở trước không chen vào.
    const context = await browser.createBrowserContext();
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    await page.setRequestInterception(true);
    page.on('request', req => {
        const url = req.url();
        if (url.includes('/js/firebase-config.js')) return req.respond({contentType: 'text/javascript', body: fixture});
        if (/\/js\/(db-service|main|ui-service|auth-guard)\.js/.test(url) || url.endsWith('/service-worker.js')) return req.respond({contentType: 'text/javascript', body: ''});
        if (url.startsWith('http://127.0.0.1:')) return req.continue();
        return req.abort();
    });
    await page.setViewport(viewport);
    await page.goto('http://127.0.0.1:' + port + '/mon-hoc.html', {waitUntil: 'domcontentloaded'});
    await page.waitForFunction(() => document.querySelectorAll('.mh-item').length > 0);
    return page;
}

(async () => {
    const server = http.createServer((req, res) => {
        const file = path.join(root, new URL(req.url, 'http://local').pathname);
        if (!file.startsWith(root) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); return res.end(); }
        res.writeHead(200, {'Content-Type': file.endsWith('.html') ? 'text/html; charset=utf-8' : file.endsWith('.css') ? 'text/css' : 'text/javascript'});
        fs.createReadStream(file).pipe(res);
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const browser = await puppeteer.launch({executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--no-sandbox']});
    try {
        const port = server.address().port;
        const errors = [];
        const page = await openPage(browser, port, {width: 1280, height: 900}, errors);
        const F = () => page.evaluate(() => JSON.parse(JSON.stringify(window.fixture)));
        const reset = () => page.evaluate(() => { fixture.confirms = []; fixture.toasts = []; fixture.writes = []; fixture.deletes = []; fixture.answer = true; fixture.failReads = false; });

        // 1) Cây môn: MC đã ngừng nằm riêng ở cuối, không đếm vào số môn.
        const tree = await page.evaluate(() => ({
            normal: [...document.querySelectorAll('.mh-item:not(.mh-item-stopped) .mh-item-label')].map(n => n.textContent),
            stopped: [...document.querySelectorAll('#group-stopped .mh-item-label')].map(n => n.textContent),
            stoppedCollapsed: document.getElementById('group-stopped').classList.contains('collapsed'),
            stat: document.getElementById('stat-subjects').textContent
        }));
        assert.deepEqual(tree.normal.sort(), ['BTH', 'Kèm 1:1 cấp 2', 'Nhảy', 'Vẽ']);
        assert.deepEqual(tree.stopped, ['MC']);
        assert.equal(tree.stoppedCollapsed, true, 'mục Đã ngừng dạy gập sẵn');
        assert.equal(tree.stat, '4');

        // 2) Bảng thống kê.
        await page.evaluate(() => MonHoc.openUsage());
        await page.waitForFunction(() => document.querySelectorAll('.mh-use-row').length === 5);
        const chips = await page.$$eval('#mh-usage-chips .mh-chip', n => n.map(x => x.textContent.trim()));
        assert.deepEqual(chips, ['Còn lịch 2', 'Mới dùng gần đây 1', 'Không dùng 1', 'Đã ngừng 1', 'Tất cả 5']);
        const order = await page.$$eval('.mh-use-row .mh-use-name b', n => n.map(x => x.textContent));
        assert.deepEqual(order, ['Nhảy', 'Vẽ', 'Kèm 1:1 cấp 2', 'BTH', 'MC'], 'còn lịch trước, đã ngừng cuối');
        const veIndex = order.indexOf('Vẽ');
        await page.evaluate(i => document.querySelectorAll('.mh-use-row .mh-use-main')[i].click(), veIndex);
        const detail = await page.$eval('.mh-use-row.open', n => ({
            text: n.textContent, links: [...n.querySelectorAll('a')].map(a => a.getAttribute('href'))
        }));
        const soon = (await F()).soon;
        assert.match(detail.text, /Lịch sắp tới · 1 ca/);
        assert.match(detail.text, /Cô A/);
        assert.match(detail.text, /Lặp hằng tuần/);
        assert.match(detail.text, /↻ Lặp: T\d CS2|↻ Lặp: CN CS2/);
        assert.ok(detail.links.includes('lich-lam.html?date=' + soon + '&branch=cs2'), 'mở đúng ngày/cơ sở trong Lịch dạy');
        assert.equal(await page.$eval('.mh-use-row.open .mh-btn-danger', b => b.disabled), true, 'môn còn lịch: nút Xóa khóa');
        await page.screenshot({path: path.join(__dirname, 'artifacts/subject-usage-desktop.png')});
        await page.evaluate(() => MonHoc.setUsageFilter('scheduled'));
        assert.equal(await page.$$eval('.mh-use-row', n => n.length), 2);
        await page.evaluate(() => { MonHoc.setUsageFilter('all'); MonHoc.setUsageSearch('cô h'); });
        assert.deepEqual(await page.$$eval('.mh-use-row .mh-use-name b', n => n.map(x => x.textContent)), ['Nhảy'], 'tìm theo tên giáo viên');
        await page.evaluate(() => { MonHoc.setUsageSearch(''); document.getElementById('mh-usage-search').value = ''; MonHoc.closeUsage(); });

        // 3) Xóa môn còn lịch → không xóa, đề nghị Ngừng dạy; đồng ý thì chỉ ngừng.
        await reset();
        await page.evaluate(() => MonHoc.remove('ve'));
        let f = await F();
        assert.equal(f.deletes.length, 0, 'không xóa môn còn lịch');
        assert.match(f.confirms[0], /Chưa xóa được/);
        assert.match(f.confirms[0], /còn 1 ca lịch sắp tới/);
        assert.match(f.confirms[0], /Ngừng dạy/);
        assert.equal(f.writes.length, 1);
        assert.equal(f.writes[0].id, 've');
        assert.equal(f.writes[0].inactive, true);
        assert.ok(!isNaN(Date.parse(f.writes[0].inactiveAt)));
        assert.ok(await page.$$eval('#group-stopped .mh-item-label', n => n.map(x => x.textContent).includes('Vẽ')));

        // 4) Xóa môn có công gần đây, bấm Hủy → không ghi gì.
        await reset();
        await page.evaluate(() => { fixture.answer = false; return MonHoc.remove('rec'); });
        f = await F();
        assert.equal(f.deletes.length + f.writes.length, 0);
        assert.match(f.confirms[0], /1 phiên chấm công/);

        // 5) Môn không dùng → xóa được (sau khi xác nhận).
        await reset();
        await page.evaluate(() => MonHoc.remove('old'));
        f = await F();
        assert.deepEqual(f.deletes, ['old']);
        assert.match(f.confirms[0], /Đã kiểm tra/);

        // 6) Mất mạng khi kiểm tra → không xóa.
        await reset();
        await page.evaluate(() => { fixture.failReads = true; return MonHoc.remove('mc'); });
        f = await F();
        assert.equal(f.deletes.length, 0, 'không kiểm tra được thì không xóa');
        assert.equal(f.confirms.length, 0);
        assert.match(f.toasts[0], /Chưa kiểm tra được lịch\/công nên chưa xóa/);

        // 7) Ngừng dạy môn còn lịch: cảnh báo kèm chi tiết, dùng lại được.
        await reset();
        await page.evaluate(() => MonHoc.stop('nh'));
        f = await F();
        assert.match(f.confirms[0], /Lưu ý — vẫn còn lịch/);
        assert.match(f.confirms[0], /Lịch đã xếp, công, đơn giá và phiếu lương cũ giữ nguyên/);
        assert.equal(f.writes[0].inactive, true);
        await reset();
        await page.evaluate(() => MonHoc.restore('nh'));
        f = await F();
        assert.deepEqual(f.writes, [{id: 'nh', inactive: false, inactiveAt: null}]);
        assert.ok(await page.$$eval('.mh-item:not(.mh-item-stopped) .mh-item-label', n => n.map(x => x.textContent).includes('Nhảy')));

        // 8) Chọn nhiều: xóa loạt có môn còn lịch → không xóa môn nào; Ngừng loạt.
        await reset();
        await page.evaluate(() => { MonHoc.toggleSelect('nh'); MonHoc.toggleSelect('rec'); });
        assert.ok(await page.$eval('#mh-selbar', n => n.innerText.includes('Ngừng dạy')));
        await page.evaluate(() => { fixture.answer = false; return MonHoc.bulkRemove(); });
        f = await F();
        assert.equal(f.deletes.length, 0);
        assert.match(f.confirms[0], /2 môn/);
        await reset();
        await page.evaluate(() => MonHoc.bulkStop());
        f = await F();
        assert.deepEqual(f.writes.map(w => w.id).sort(), ['nh', 'rec']);
        assert.ok(f.writes.every(w => w.inactive === true));

        // 9) Điện thoại: bảng xếp thành thẻ, không tràn ngang.
        const mobile = await openPage(browser, port, {width: 390, height: 844, isMobile: true}, errors);
        await mobile.evaluate(() => MonHoc.openUsage(true));
        await mobile.waitForFunction(() => document.querySelectorAll('.mh-use-row').length > 0);
        await mobile.evaluate(() => document.querySelector('.mh-use-row .mh-use-main').click());
        const overflow = await mobile.evaluate(() => {
            const box = document.querySelector('#mh-usage-body');
            return box.scrollWidth - box.clientWidth;
        });
        assert.ok(overflow <= 2, 'bảng thống kê không tràn ngang trên điện thoại (' + overflow + ')');
        await mobile.screenshot({path: path.join(__dirname, 'artifacts/subject-usage-mobile.png')});
        assert.deepEqual(errors, []);
        console.log('subject-stop-ui: stop/restore, usage table, delete guard (busy, recent, idle, offline, bulk), mobile passed');
    } finally { await browser.close(); server.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
