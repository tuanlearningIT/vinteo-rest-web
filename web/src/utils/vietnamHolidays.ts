import type { PexipMeetingEvent } from '@/types/pexipCalendar';

export const HOLIDAY_CALENDAR_ID = 'cal-vn-holidays';
export const HOLIDAY_CALENDAR_COLOR = '#16a34a';

const VN_TIMEZONE_OFFSET = 7; // UTC+7 (Giờ Việt Nam)
const VN_TIMEZONE_NAME = 'Asia/Ho_Chi_Minh';
const CAN = ['Canh', 'Tân', 'Nhâm', 'Quý', 'Giáp', 'Ất', 'Bính', 'Đinh', 'Mậu', 'Kỷ'] as const;
const CHI = ['Thân', 'Dậu', 'Tuất', 'Hợi', 'Tý', 'Sửu', 'Dần', 'Mão', 'Thìn', 'Tỵ', 'Ngọ', 'Mùi'] as const;

export interface SolarDate {
    year: number;
    month: number; // 1-12
    day: number;   // 1-31
}

interface FixedHolidayDef {
    month: number; // 1-12
    day: number;
    title: string;
    description: string;
    statutoryCompensatoryLabel?: string; // Điều 111-112 Bộ luật Lao động: nghỉ bù nếu trùng Thứ 7 / Chủ nhật
}

const FIXED_VN_HOLIDAYS: ReadonlyArray<FixedHolidayDef> = [
    {
        month: 1,
        day: 1,
        title: 'Tết Dương lịch',
        description: 'Nghỉ lễ Tết Dương lịch',
        statutoryCompensatoryLabel: 'Tết Dương lịch (1/1)',
    },
    { month: 2, day: 3, title: 'Ngày Thành lập Đảng', description: 'Kỷ niệm Ngày Thành lập Đảng Cộng sản Việt Nam' },
    { month: 3, day: 8, title: 'Quốc tế Phụ nữ', description: 'Ngày Quốc tế Phụ nữ 8/3' },
    {
        month: 4,
        day: 30,
        title: 'Ngày Giải phóng miền Nam',
        description: 'Ngày Giải phóng miền Nam, thống nhất đất nước',
        statutoryCompensatoryLabel: 'Ngày Giải phóng miền Nam (30/4)',
    },
    {
        month: 5,
        day: 1,
        title: 'Ngày Quốc tế Lao động',
        description: 'Ngày Quốc tế Lao động 1/5',
        statutoryCompensatoryLabel: 'Ngày Quốc tế Lao động (1/5)',
    },
    { month: 7, day: 27, title: 'Ngày Thương binh - Liệt sĩ', description: 'Kỷ niệm Ngày Thương binh - Liệt sĩ 27/7' },
    {
        month: 9,
        day: 2,
        title: 'Quốc khánh',
        description: 'Ngày Quốc khánh nước CHXHCN Việt Nam',
        statutoryCompensatoryLabel: 'Quốc khánh (2/9)',
    },
    { month: 10, day: 20, title: 'Ngày Phụ nữ Việt Nam', description: 'Kỷ niệm Ngày Phụ nữ Việt Nam 20/10' },
    { month: 11, day: 20, title: 'Ngày Nhà giáo Việt Nam', description: 'Ngày Nhà giáo Việt Nam 20/11' },
    { month: 11, day: 24, title: 'Ngày Văn hóa Việt Nam', description: 'Ngày Văn hóa Việt Nam 24/11' },
    { month: 12, day: 24, title: 'Đêm Giáng sinh', description: 'Lễ Giáng sinh (Noel)' },
    { month: 12, day: 25, title: 'Giáng sinh / Noel', description: 'Lễ Giáng sinh' },
    { month: 12, day: 31, title: 'Đêm giao thừa', description: 'Ngày cuối năm Dương lịch' },
];

// ============================================================================
// Thuật toán Âm lịch Việt Nam (UTC+7) theo Jean Meeus / Hồ Ngọc Đức
// Tính chính xác điểm Sóc (New Moon) & Trung khí (Sun Longitude) cho mọi năm
// ============================================================================

export function jdFromDate(dd: number, mm: number, yy: number): number {
    const a = Math.floor((14 - mm) / 12);
    const y = yy + 4800 - a;
    const m = mm + 12 * a - 3;
    let jd =
        dd +
        Math.floor((153 * m + 2) / 5) +
        365 * y +
        Math.floor(y / 4) -
        Math.floor(y / 100) +
        Math.floor(y / 400) -
        32045;
    if (jd < 2299161) {
        jd = dd + Math.floor((153 * m + 2) / 5) + 365 * y + Math.floor(y / 4) - 32083;
    }
    return jd;
}

export function jdToDate(jd: number): SolarDate {
    let a: number;
    let b: number;
    let c: number;
    if (jd > 2299160) {
        a = jd + 32044;
        b = Math.floor((4 * a + 3) / 146097);
        c = a - Math.floor((b * 146097) / 4);
    } else {
        b = 0;
        c = jd + 32082;
    }
    const d = Math.floor((4 * c + 3) / 1461);
    const e = c - Math.floor((1461 * d) / 4);
    const m = Math.floor((5 * e + 2) / 153);
    const day = e - Math.floor((153 * m + 2) / 5) + 1;
    const month = m + 3 - 12 * Math.floor(m / 10);
    const year = b * 100 + d - 4800 + Math.floor(m / 10);
    return { year, month, day };
}

function getNewMoonDay(k: number, timeZone: number): number {
    const T = k / 1236.85;
    const T2 = T * T;
    const T3 = T2 * T;
    const dr = Math.PI / 180;
    let jd1 = 2415020.75933 + 29.53058868 * k + 0.0001178 * T2 - 0.000000155 * T3;
    jd1 += 0.00033 * Math.sin((166.56 + 132.87 * T - 0.009173 * T2) * dr);
    const M = 359.2242 + 29.10535608 * k - 0.0000333 * T2 - 0.00000347 * T3;
    const Mpr = 306.0253 + 385.81691806 * k + 0.0107306 * T2 + 0.00001236 * T3;
    const F = 21.2964 + 390.67050646 * k - 0.0016528 * T2 - 0.00000239 * T3;
    let C1 = (0.1734 - 0.000393 * T) * Math.sin(M * dr) + 0.0021 * Math.sin(2 * dr * M);
    C1 = C1 - 0.4068 * Math.sin(Mpr * dr) + 0.0161 * Math.sin(dr * 2 * Mpr);
    C1 -= 0.0004 * Math.sin(dr * 3 * Mpr);
    C1 = C1 + 0.0104 * Math.sin(dr * 2 * F) - 0.0051 * Math.sin(dr * (M + Mpr));
    C1 = C1 - 0.0074 * Math.sin(dr * (M - Mpr)) + 0.0004 * Math.sin(dr * (2 * F + M));
    C1 = C1 - 0.0004 * Math.sin(dr * (2 * F - M)) - 0.0006 * Math.sin(dr * (2 * F + Mpr));
    C1 = C1 + 0.0010 * Math.sin(dr * (2 * F - Mpr)) + 0.0005 * Math.sin(dr * (2 * Mpr + M));
    const deltaT =
        T < -11
            ? 0.001 + 0.000839 * T + 0.0002261 * T2 - 0.00000845 * T3 - 0.000000081 * T * T3
            : -0.000278 + 0.000265 * T + 0.000262 * T2;
    const jdNew = jd1 + C1 - deltaT;
    return Math.floor(jdNew + 0.5 + timeZone / 24);
}

function getSunLongitude(jdn: number, timeZone: number): number {
    const T = (jdn - 2451545.5 - timeZone / 24) / 36525;
    const T2 = T * T;
    const dr = Math.PI / 180;
    const M = 357.52910 + 35999.05030 * T - 0.0001559 * T2 - 0.00000048 * T * T2;
    const L0 = 280.46645 + 36000.76983 * T + 0.0003032 * T2;
    let DL = (1.914600 - 0.004817 * T - 0.000014 * T2) * Math.sin(dr * M);
    DL += (0.019993 - 0.000101 * T) * Math.sin(dr * 2 * M) + 0.000290 * Math.sin(dr * 3 * M);
    let L = (L0 + DL) * dr;
    L -= Math.PI * 2 * Math.floor(L / (Math.PI * 2));
    return Math.floor((L / Math.PI) * 6);
}

function getLunarMonth11(yy: number, timeZone: number): number {
    const off = jdFromDate(31, 12, yy) - 2415021;
    const k = Math.floor(off / 29.530588853);
    let nm = getNewMoonDay(k, timeZone);
    const sunLong = getSunLongitude(nm, timeZone);
    if (sunLong >= 9) {
        nm = getNewMoonDay(k - 1, timeZone);
    }
    return nm;
}

function getLeapMonthOffset(a11: number, timeZone: number): number {
    const k = Math.floor((a11 - 2415021.076998695) / 29.530588853 + 0.5);
    let last: number;
    let i = 1;
    let arc = getSunLongitude(getNewMoonDay(k + i, timeZone), timeZone);
    do {
        last = arc;
        i += 1;
        arc = getSunLongitude(getNewMoonDay(k + i, timeZone), timeZone);
    } while (arc !== last && i < 14);
    return i - 1;
}

export function convertLunarToSolarJdn(
    lunarDay: number,
    lunarMonth: number,
    lunarYear: number,
    lunarLeap = 0,
    timeZone = VN_TIMEZONE_OFFSET
): number {
    let a11: number;
    let b11: number;
    if (lunarMonth < 11) {
        a11 = getLunarMonth11(lunarYear - 1, timeZone);
        b11 = getLunarMonth11(lunarYear, timeZone);
    } else {
        a11 = getLunarMonth11(lunarYear, timeZone);
        b11 = getLunarMonth11(lunarYear + 1, timeZone);
    }
    let off = lunarMonth - 11;
    if (off < 0) off += 12;
    if (b11 - a11 > 365) {
        const leapOff = getLeapMonthOffset(a11, timeZone);
        let leapMonth = leapOff - 2;
        if (leapMonth < 0) leapMonth += 12;
        if (lunarLeap !== 0 && lunarMonth !== leapMonth) {
            return 0;
        }
        if (lunarLeap !== 0 || off >= leapOff) {
            off += 1;
        }
    }
    const k = Math.floor(0.5 + (a11 - 2415021.076998695) / 29.530588853);
    const monthStart = getNewMoonDay(k + off, timeZone);
    return monthStart + lunarDay - 1;
}

export function convertLunarToSolar(
    lunarDay: number,
    lunarMonth: number,
    lunarYear: number,
    lunarLeap = 0,
    timeZone = VN_TIMEZONE_OFFSET
): SolarDate {
    const jdn = convertLunarToSolarJdn(lunarDay, lunarMonth, lunarYear, lunarLeap, timeZone);
    return jdToDate(jdn);
}

export function getCanChiYear(year: number): string {
    const can = CAN[((year % 10) + 10) % 10];
    const chi = CHI[((year % 12) + 12) % 12];
    return `${can} ${chi}`;
}

export interface ComputedYearHoliday {
    year: number;
    month: number;
    day: number;
    title: string;
    description: string;
    suffix?: string;
}

function dateKey(d: SolarDate): string {
    return `${d.year}-${String(d.month).padStart(2, '0')}-${String(d.day).padStart(2, '0')}`;
}

function isWeekend(d: SolarDate): boolean {
    const dow = new Date(d.year, d.month - 1, d.day).getDay();
    return dow === 0 || dow === 6;
}

/**
 * Tính danh sách ngày lễ Việt Nam cho bất kỳ năm dương lịch nào (không hardcode theo năm):
 * - Ngày lễ cố định dương lịch (1/1, 30/4, 1/5, 2/9, ...)
 * - Tết Nguyên Đán (Đêm giao thừa 29/30 Tết + Mùng 1–5 Tết) tính theo Âm lịch Việt Nam (UTC+7)
 * - Giỗ Tổ Hùng Vương (Mùng 10 tháng 3 Âm lịch) tính theo Âm lịch Việt Nam (UTC+7)
 * - Ngày nghỉ bù theo Điều 111 Bộ luật Lao động khi ngày lễ luật định rơi vào Thứ 7 / Chủ nhật
 */
export function computeVietnamHolidaysForYear(year: number): ComputedYearHoliday[] {
    const out: ComputedYearHoliday[] = [];
    const statutoryDates: Array<{ date: SolarDate; label: string }> = [];
    const occupiedStatutory = new Set<string>();

    // 1. Ngày lễ cố định Dương lịch
    for (const h of FIXED_VN_HOLIDAYS) {
        const d: SolarDate = { year, month: h.month, day: h.day };
        out.push({
            year,
            month: h.month,
            day: h.day,
            title: h.title,
            description: h.description,
        });
        if (h.statutoryCompensatoryLabel) {
            statutoryDates.push({ date: d, label: h.statutoryCompensatoryLabel });
            occupiedStatutory.add(dateKey(d));
        }
    }

    // 2. Tết Nguyên Đán (tính chính xác theo thiên văn Âm lịch Việt Nam UTC+7)
    const canChi = getCanChiYear(year);
    const tetMung1Jdn = convertLunarToSolarJdn(1, 1, year, 0, VN_TIMEZONE_OFFSET);
    const prevChapStartJdn = convertLunarToSolarJdn(1, 12, year - 1, 0, VN_TIMEZONE_OFFSET);
    const chapLength = tetMung1Jdn - prevChapStartJdn === 29 ? 29 : 30;

    // Đêm giao thừa (29 hoặc 30 tháng Chạp)
    const eve = jdToDate(tetMung1Jdn - 1);
    out.push({
        year: eve.year,
        month: eve.month,
        day: eve.day,
        title: 'Tết Đêm giao thừa',
        description: `${chapLength} Tết ${canChi}`,
        suffix: '-lunar-eve',
    });
    occupiedStatutory.add(dateKey(eve));

    // Mùng 1 đến Mùng 5 Tết Nguyên Đán
    for (let offset = 0; offset < 5; offset += 1) {
        const d = jdToDate(tetMung1Jdn + offset);
        out.push({
            year: d.year,
            month: d.month,
            day: d.day,
            title: 'Tết Nguyên Đán',
            description: `Mùng ${offset + 1} Tết ${canChi}`,
            suffix: `-lunar-tet-${offset + 1}`,
        });
        occupiedStatutory.add(dateKey(d));
    }

    // 3. Giỗ Tổ Hùng Vương (Mùng 10 tháng 3 Âm lịch)
    const hungKingsJdn = convertLunarToSolarJdn(10, 3, year, 0, VN_TIMEZONE_OFFSET);
    const hungKings = jdToDate(hungKingsJdn);
    out.push({
        year: hungKings.year,
        month: hungKings.month,
        day: hungKings.day,
        title: 'Giỗ Tổ Hùng Vương',
        description: 'Mùng 10 tháng 3 Âm lịch',
        suffix: '-lunar-hung',
    });
    statutoryDates.push({ date: hungKings, label: 'Giỗ Tổ Hùng Vương (10/3 Âm lịch)' });
    occupiedStatutory.add(dateKey(hungKings));

    // 4. Nghỉ bù theo Điều 111 Bộ luật Lao động (nếu lễ luật định rơi vào Thứ 7 / Chủ nhật)
    for (const item of statutoryDates) {
        if (!isWeekend(item.date)) continue;
        let compJdn = jdFromDate(item.date.day, item.date.month, item.date.year) + 1;
        let compDate = jdToDate(compJdn);
        while (isWeekend(compDate) || occupiedStatutory.has(dateKey(compDate))) {
            compJdn += 1;
            compDate = jdToDate(compJdn);
        }
        occupiedStatutory.add(dateKey(compDate));
        out.push({
            year: compDate.year,
            month: compDate.month,
            day: compDate.day,
            title: `Nghỉ bù ${item.label.split(' (')[0]}`,
            description: `Nghỉ bù theo Luật Lao động do ${item.label} rơi vào cuối tuần`,
            suffix: '-comp',
        });
    }

    return out;
}

export function isHolidayEvent(ev: Pick<PexipMeetingEvent, 'id' | 'vmrId'>): boolean {
    return ev.vmrId === HOLIDAY_CALENDAR_ID || ev.id.startsWith('holiday-');
}

const EN_HOLIDAY_MAP: Record<string, { title: string; description: string }> = {
    'Tết Dương lịch': { title: "New Year's Day", description: "New Year's Day public holiday" },
    'Ngày Thành lập Đảng': { title: 'Communist Party Foundation Day', description: 'Anniversary of the Founding of the Communist Party of Vietnam' },
    'Quốc tế Phụ nữ': { title: "International Women's Day", description: "International Women's Day (Mar 8)" },
    'Ngày Giải phóng miền Nam': { title: 'Reunification Day', description: 'Southern Liberation & National Reunification Day (Apr 30)' },
    'Ngày Quốc tế Lao động': { title: "International Workers' Day", description: "International Workers' Day (May 1)" },
    'Ngày Thương binh - Liệt sĩ': { title: "Martyrs' & Wounded Soldiers' Day", description: "Vietnam Martyrs' & Wounded Soldiers' Day (Jul 27)" },
    'Quốc khánh': { title: 'National Day', description: 'Socialist Republic of Vietnam National Day (Sep 2)' },
    'Ngày Phụ nữ Việt Nam': { title: "Vietnamese Women's Day", description: "Vietnamese Women's Day (Oct 20)" },
    'Ngày Nhà giáo Việt Nam': { title: "Vietnamese Teachers' Day", description: "Vietnamese Teachers' Day (Nov 20)" },
    'Ngày Văn hóa Việt Nam': { title: 'Vietnam Cultural Heritage Day', description: 'Vietnam Cultural Heritage Day (Nov 24)' },
    'Đêm Giáng sinh': { title: 'Christmas Eve', description: 'Christmas Eve' },
    'Giáng sinh / Noel': { title: 'Christmas Day', description: 'Christmas Day' },
    'Đêm giao thừa': { title: "New Year's Eve", description: "Solar New Year's Eve" },
    'Tết Đêm giao thừa': { title: 'Lunar New Year Eve', description: 'Lunar New Year Eve' },
    'Tết Nguyên Đán': { title: 'Lunar New Year (Tết)', description: 'Vietnamese Lunar New Year holiday' },
    'Giỗ Tổ Hùng Vương': { title: "Hung Kings' Commemoration Day", description: '10th day of the 3rd Lunar Month' },
};

function localizeHolidayForEn(title: string, description: string): { title: string; description: string } {
    if (title.startsWith('Nghỉ bù ')) {
        const base = title.replace(/^Nghỉ bù\s+/, '');
        const mappedBase = EN_HOLIDAY_MAP[base]?.title ?? base;
        return {
            title: `Compensatory Day Off (${mappedBase})`,
            description: `Compensatory holiday under Vietnam Labor Code for ${mappedBase} falling on a weekend`,
        };
    }
    const direct = EN_HOLIDAY_MAP[title];
    if (title === 'Tết Nguyên Đán') {
        const mMatch = description.match(/Mùng (\d+)/);
        const dayOrd = mMatch ? `Day ${mMatch[1]} of Lunar New Year` : direct.description;
        return { title: direct.title, description: dayOrd };
    }
    if (direct) return direct;
    return { title, description };
}

export function buildVietnamHolidaysInRange(
    rangeStartMs: number,
    rangeEndMs: number,
    locale: 'vi' | 'en' = 'vi'
): PexipMeetingEvent[] {
    const startYear = new Date(rangeStartMs).getFullYear();
    const endYear = new Date(rangeEndMs).getFullYear();
    const results: PexipMeetingEvent[] = [];
    const seenIds = new Set<string>();

    const pushHoliday = (year: number, month: number, day: number, rawTitle: string, rawDescription: string, suffix = '') => {
        const start = new Date(year, month - 1, day, 0, 0, 0, 0).getTime();
        const end = new Date(year, month - 1, day, 23, 59, 59, 999).getTime();
        if (end < rangeStartMs || start > rangeEndMs) return;

        const id = `holiday-${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}${suffix}`;
        if (seenIds.has(id)) return;
        seenIds.add(id);

        const localized =
            locale === 'en'
                ? localizeHolidayForEn(rawTitle, rawDescription)
                : { title: rawTitle, description: rawDescription };

        results.push({
            id,
            title: localized.title,
            description: localized.description,
            startAt: start,
            endAt: end,
            allDay: true,
            timezone: VN_TIMEZONE_NAME,
            vmrMode: 'static',
            vmrId: HOLIDAY_CALENDAR_ID,
            vmrAlias: 'holiday',
            vmrName: locale === 'en' ? 'Vietnam Public Holidays' : 'Ngày lễ tại Việt Nam',
            endpointIds: [],
            host: locale === 'en' ? 'National Calendar' : 'Lịch Quốc gia',
            participants: [],
            color: HOLIDAY_CALENDAR_COLOR,
            status: 'scheduled',
            liveParticipantCount: 0,
            lifecycle: {
                autoOpenBeforeMinutes: 0,
                autoCloseAfterMinutes: 0,
                keepOpenWhileActive: false,
                lobbyEnabled: false,
            },
            vmrConfig: {
                hostPin: '',
                guestPin: '',
                defaultLayout: '1:7',
                systemLocation: 'HA_NOI',
                maxBandwidthKbps: 2048,
                autoDialoutTargets: [],
            },
            recurrence: { frequency: 'none', interval: 1 },
        });
    };

    // Quét thêm ±1 năm ở biên để không bỏ sót Đêm giao thừa rơi vào cuối tháng 12 hoặc nghỉ bù sang đầu tháng 1 năm sau
    for (let y = startYear - 1; y <= endYear + 1; y += 1) {
        for (const h of computeVietnamHolidaysForYear(y)) {
            pushHoliday(h.year, h.month, h.day, h.title, h.description, h.suffix || '');
        }
    }

    return results;
}
