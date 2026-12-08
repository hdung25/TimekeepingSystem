'use strict';
// v298: mốc IX chỉnh trong app — theo tháng áp dụng, không làm đổi tháng trước.
const assert = require('node:assert/strict');
globalThis.TeacherAttendancePolicy = require('../js/teacher-attendance-policy.js');
const C = require('../js/hours-bonus-config.js');

const newDefault = C.defaults('new');
assert.deepEqual(newDefault.map(t => [t.minHours, t.rate, t.strictlyAbove]), [[50, 1000, false], [65, 2000, false], [80, 3000, false]]);
assert.equal(C.defaults('old')[2].strictlyAbove, true, 'chế độ cũ giữ "trên 80 giờ"');
assert.deepEqual(C.tiersFor('new', '2026-12'), newDefault, 'chưa chỉnh → mặc định');

const data = { versions: [
    { from: '2027-02', new: [{ minHours: 40, rate: 1500 }], old: C.defaults('old') },
    { from: '2027-01', new: [{ minHours: 50, rate: 1200 }, { minHours: 80, rate: 3500 }], old: [] }
] };
assert.deepEqual(C.tiersFrom(data, 'new', '2026-12'), newDefault, 'tháng trước bản đầu tiên vẫn mặc định');
assert.equal(C.tiersFrom(data, 'new', '2027-01')[1].rate, 3500);
assert.equal(C.tiersFrom(data, 'new', '2027-05')[0].minHours, 40, 'bản gần nhất trước tháng tính');
assert.deepEqual(C.tiersFrom(data, 'old', '2027-01'), C.defaults('old'), 'bản rỗng của chế độ kia → mặc định');
assert.equal(C.versionFor(data, '2027-01').from, '2027-01');

assert.equal(C.validate([]), 'Cần ít nhất một mốc giờ.');
assert.match(C.validate([{ minHours: 50, rate: 1.5 }]), /số nguyên/);
assert.match(C.validate([{ minHours: 500, rate: 1000 }]), /0 đến 400/);
assert.match(C.validate([{ minHours: 50, rate: 1000 }, { minHours: 50, rate: 2000 }]), /trùng/);
assert.equal(C.validate([{ minHours: 80, rate: 1000 }, { minHours: 80, rate: 2000, strictlyAbove: true }]), '');

assert.deepEqual(C.amountFor(newDefault, 80), { rate: 3000, amount: 240000 });
assert.deepEqual(C.amountFor(C.defaults('old'), 80), { rate: 2000, amount: 160000 });
assert.deepEqual(C.amountFor(newDefault, 49.5), { rate: 0, amount: 0 });
assert.equal(C.tierText(newDefault), 'từ 50 giờ 1.000đ · từ 65 giờ 2.000đ · từ 80 giờ 3.000đ');

// Kết quả cấu hình chảy đúng vào công thức chính sách.
const policy = globalThis.TeacherAttendancePolicy;
const r = policy.automaticHoursBonus('new', { minutes: 60 * 60 }, { hoursBonusPolicy: { tiers: C.tiersFrom(data, 'new', '2027-01') } });
assert.equal(r.amount, 72000);
// v300: mốc riêng từng GV thắng mốc chung; tiers null = dùng lại mốc chung.
const person = { versions: [ { from: '2027-01', tiers: [{ minHours: 30, rate: 2500 }] }, { from: '2027-03', tiers: null } ] };
assert.equal(C.personalFrom(person, '2026-12'), null, 'trước mốc riêng → chung');
assert.equal(C.personalFrom(person, '2027-02')[0].rate, 2500);
assert.equal(C.personalFrom(person, '2027-04'), null, 'đã bỏ mốc riêng');
assert.equal(C.tiersFrom(data, 'new', '2027-02', person)[0].minHours, 30, 'riêng thắng chung');
assert.equal(C.tiersFrom(data, 'new', '2027-04', person)[0].minHours, 40, 'bỏ riêng → về chung');
assert.equal(C.tiersFrom(data, 'old', '2027-02', person)[0].rate, 2500, 'mốc riêng dùng cho cả 2 chế độ');
C._people['gv-1'] = person;
assert.equal(C.tiersFor('new', '2027-02', 'gv-1')[0].rate, 2500);
assert.equal(C.personalTiers('gv-2', '2027-02'), null);
console.log('hours-bonus-config: versions by month, validation, defaults and amounts passed');
