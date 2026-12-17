import test from 'node:test';
import assert from 'node:assert/strict';
import {
    computeVietnamHolidaysForYear,
    convertLunarToSolar,
    getCanChiYear,
} from './vietnamHolidays';

test('getCanChiYear produces accurate sexagenary year names', () => {
    assert.equal(getCanChiYear(2024), 'Giáp Thìn');
    assert.equal(getCanChiYear(2025), 'Ất Tỵ');
    assert.equal(getCanChiYear(2026), 'Bính Ngọ');
    assert.equal(getCanChiYear(2027), 'Đinh Mùi');
    assert.equal(getCanChiYear(2028), 'Mậu Thân');
    assert.equal(getCanChiYear(2029), 'Kỷ Dậu');
    assert.equal(getCanChiYear(2030), 'Canh Tuất');
});

test('convertLunarToSolar matches official Vietnam (UTC+7) Tết and Hùng Kings dates across 2024-2035', () => {
    const expectedTet: Array<[number, number, number]> = [
        [2024, 2, 10],
        [2025, 1, 29],
        [2026, 2, 17],
        [2027, 2, 6],
        [2028, 1, 26],
        [2029, 2, 13],
        [2030, 2, 2],  // Vietnam UTC+7 is Feb 2 (differs from China UTC+8 Feb 3)
        [2031, 1, 23],
        [2032, 2, 11],
        [2033, 1, 31],
        [2034, 2, 19],
        [2035, 2, 8],
    ];

    for (const [year, month, day] of expectedTet) {
        assert.deepEqual(
            convertLunarToSolar(1, 1, year),
            { year, month, day },
            `Mùng 1 Tết ${year} should be ${year}-${month}-${day}`
        );
    }

    const expectedHungKings: Array<[number, number, number]> = [
        [2024, 4, 18],
        [2025, 4, 7],
        [2026, 4, 26],
        [2027, 4, 16],
        [2028, 4, 4],
        [2029, 4, 23],
        [2030, 4, 12],
    ];

    for (const [year, month, day] of expectedHungKings) {
        assert.deepEqual(
            convertLunarToSolar(10, 3, year),
            { year, month, day },
            `Giỗ Tổ Hùng Vương ${year} should be ${year}-${month}-${day}`
        );
    }
});

test('computeVietnamHolidaysForYear computes 29 vs 30 Tết Eve and dynamic compensatory holidays for future years', () => {
    const y2026 = computeVietnamHolidaysForYear(2026);
    const eve2026 = y2026.find((h) => h.title === 'Tết Đêm giao thừa');
    assert.ok(eve2026);
    assert.equal(eve2026.month, 2);
    assert.equal(eve2026.day, 16);
    assert.equal(eve2026.description, '29 Tết Bính Ngọ');

    // 2026 Giỗ Tổ Hùng Vương (26/4/2026) is Sunday -> compensatory Monday 27/4/2026
    const compHung2026 = y2026.find((h) => h.suffix === '-comp' && h.month === 4 && h.day === 27);
    assert.ok(compHung2026, 'Should include compensatory holiday on Mon 27/4/2026 for Sunday Giỗ Tổ');

    // 2028: 30/4/2028 is Sunday, 1/5/2028 is Monday -> compensatory day must advance to Tuesday 2/5/2028 (not collide with 1/5)
    const y2028 = computeVietnamHolidaysForYear(2028);
    const compApr30_2028 = y2028.find((h) => h.suffix === '-comp' && h.title.includes('Giải phóng'));
    assert.ok(compApr30_2028);
    assert.equal(compApr30_2028.month, 5);
    assert.equal(compApr30_2028.day, 2);

    // 2030 (far outside old 2025-2028 hardcode): still has Tết & Giỗ Tổ accurately
    const y2030 = computeVietnamHolidaysForYear(2030);
    const mung1_2030 = y2030.find((h) => h.description === 'Mùng 1 Tết Canh Tuất');
    const hung_2030 = y2030.find((h) => h.title === 'Giỗ Tổ Hùng Vương');
    assert.ok(mung1_2030);
    assert.equal(mung1_2030.month, 2);
    assert.equal(mung1_2030.day, 2);
    assert.ok(hung_2030);
    assert.equal(hung_2030.month, 4);
    assert.equal(hung_2030.day, 12);
});
