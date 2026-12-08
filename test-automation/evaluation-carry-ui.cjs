'use strict';
// v291 owner 08/12: "↻ Các tháng sau" on a teacher evaluation row (VII. Chuyên môn
// 6.000đ/giờ, phí song ngữ) fills the next month; unticking stops it.
const assert = require('node:assert/strict');
module.exports = async function ({ env, admin, origin, record, shot, click, report }) {
  const staff = 'audit-teacher', sep = '2026-09', oct = '2026-10', nov = '2026-11';
  const read = async id => { let d; await env.withSecurityRulesDisabled(async c => { const s = await c.firestore().collection('salary_settings_monthly').doc(id).get(); d = s.exists ? s.data() : null; }); return d; };
  await env.withSecurityRulesDisabled(async c => {
    const db = c.firestore();
    await db.collection('salary_settings_monthly').doc(`${sep}_${staff}`).set({ giao_vien: { class_rates: { 'Toán 5': 200000, 'Ngữ Văn 7': 200000 }, advance: 0, evaluation: [] } });
    for (const m of [oct, nov]) await db.collection('salary_settings_monthly').doc(`${m}_${staff}`).delete();
  });
  const openModal = async () => { await click(admin, '#btn-class-rates-setup'); await admin.waitForSelector('#class-rate-modal', { visible: true }); await admin.waitForSelector('.modal-eval-rate[data-index="6"]'); };
  const goMonth = async m => {
    await admin.goto(`${origin}/bao-cao.html?staffId=${staff}&date=${m}-04`, { waitUntil: 'domcontentloaded' });
    await admin.waitForFunction(() => window.__TDT_REPORT_BOOTSTRAP_READY__ && !!window.payrollReadyScope && window.payrollReadyScope === window.currentReportScope, { timeout: 45000 });
  };

  // September: type 6.000đ/giờ in VII + note, tick "Các tháng sau", save.
  await report(admin, staff);
  await openModal();
  assert.equal(await admin.$eval('.modal-eval-carry[data-index="6"]', e => e.checked), false);
  assert.equal(await admin.$('.modal-eval-carry[data-index="0"]'), null, 'automatic rows have no carry tick');
  await admin.$eval('.modal-eval-rate[data-index="6"]', e => { e.value = '6000'; e.dispatchEvent(new Event('input', { bubbles: true })); });
  await admin.$eval('.modal-eval-note[data-index="6"]', e => { e.value = 'Phí song ngữ'; });
  await admin.$eval('.modal-eval-carry[data-index="6"]', e => e.click());
  await shot(admin, 'eval-carry-ticked');
  await click(admin, 'button[onclick="saveSalarySettingsFromModal()"]');
  await admin.waitForFunction(async (id) => (await db.collection('salary_settings_monthly').doc(id).get()).data()?.giao_vien?.evaluation?.some(e => Number(e.id) === 6 && e.carry === true), { timeout: 30000 }, `${sep}_${staff}`);
  const sepDoc = await read(`${sep}_${staff}`);
  const sepRow = sepDoc.giao_vien.evaluation.find(e => Number(e.id) === 6);
  assert.equal(sepRow.rate, 6000); assert.match(sepRow.note, /Phí song ngữ/);
  assert.equal(sepDoc.giao_vien.evaluation.filter(e => 'carry' in e).length, 1, 'only the ticked row stores carry');

  // October: opening fills it in (memory only, nothing written).
  await goMonth(oct);
  assert.equal(await read(`${oct}_${staff}`), null, 'opening October writes nothing');
  await openModal();
  assert.equal(await admin.$eval('.modal-eval-rate[data-index="6"]', e => e.value), '6,000');
  assert.equal(await admin.$eval('.modal-eval-carry[data-index="6"]', e => e.checked), true);
  assert.match(await admin.$eval('.modal-eval-note[data-index="6"]', e => e.value), /Phí song ngữ/);
  assert.match(await admin.$eval('.modal-eval-carry[data-index="6"]', e => e.parentElement.textContent), /theo tháng 9\/2026/);
  await admin.$eval('.modal-eval-carry[data-index="6"]', e => e.scrollIntoView({ block: 'center' }));
  await record('eval-carry-october', { screenshot: await shot(admin, 'eval-carry-october') });
  assert.equal(await read(`${oct}_${staff}`), null, 'still nothing written before Lưu');
  // Unticked in October (the bilingual class ended): October keeps its price, November gets nothing.
  await admin.$eval('.modal-eval-carry[data-index="6"]', e => e.click());
  await click(admin, 'button[onclick="saveSalarySettingsFromModal()"]');
  await admin.waitForFunction(async (id) => (await db.collection('salary_settings_monthly').doc(id).get()).data()?.giao_vien?.evaluation?.some(e => Number(e.id) === 6 && e.carry === false), { timeout: 30000 }, `${oct}_${staff}`);
  const octRow = (await read(`${oct}_${staff}`)).giao_vien.evaluation.find(e => Number(e.id) === 6);
  assert.equal(octRow.rate, 6000);
  assert.deepEqual(await read(`${sep}_${staff}`), sepDoc, 'September untouched');
  await goMonth(nov);
  await openModal();
  assert.equal(await admin.$eval('.modal-eval-rate[data-index="6"]', e => e.value), '');
  assert.equal(await admin.$eval('.modal-eval-carry[data-index="6"]', e => e.checked), false);
  await click(admin, 'button[onclick="closeClassRateModal()"]');
  assert.equal(await read(`${nov}_${staff}`), null);
  await record('eval-carry', 'September tick → October filled (no write until save) → untick October → November empty');
};
