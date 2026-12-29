/**
 * Addis Ababa Flexible Business-Day Utility
 * Ethiopia (Africa/Addis_Ababa) is permanently UTC+3 (no DST).
 *
 * Supports ANY configured startTime (HH:mm) including:
 *   - "18:00" (default 6:00 PM -> 6:00 PM next day)
 *   - "00:00" (standard midnight -> midnight)
 *   - "08:00" (8:00 AM -> 8:00 AM next day)
 *
 * All timestamps stored in MongoDB are ISO 8601 UTC.
 * A business date string "YYYY-MM-DD" identifies the day in Addis Ababa local time
 * on which that business day BEGINS (or for "00:00", the calendar day itself).
 */

const ADDIS_OFFSET_MS = 3 * 60 * 60 * 1000; // UTC+3 fixed offset

function parseTimeHHMM(timeStr = '18:00') {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(timeStr).trim());
  if (!match) return { hours: 18, minutes: 0, formatted: '18:00' };
  const hours = parseInt(match[1], 10);
  const minutes = parseInt(match[2], 10);
  return {
    hours,
    minutes,
    formatted: `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`,
  };
}

function isValidTimeHHMM(timeStr) {
  return /^([01]\d|2[0-3]):([0-5]\d)$/.test(String(timeStr || '').trim());
}

/**
 * Convert a UTC Date to its Addis Ababa wall-clock parts.
 */
function toAddisParts(dateInput = new Date()) {
  const d = new Date(dateInput);
  const addis = new Date(d.getTime() + ADDIS_OFFSET_MS);
  return {
    year: addis.getUTCFullYear(),
    month: addis.getUTCMonth() + 1, // 1..12
    day: addis.getUTCDate(),       // 1..31
    hours: addis.getUTCHours(),
    minutes: addis.getUTCMinutes(),
    seconds: addis.getUTCSeconds(),
    ms: addis.getUTCMilliseconds(),
  };
}

/**
 * Convert Addis Ababa wall-clock date/time to a UTC Date.
 */
function addisToUtcDate(year, month, day, hours = 0, minutes = 0, seconds = 0, ms = 0) {
  return new Date(Date.UTC(year, month - 1, day, hours, minutes, seconds, ms) - ADDIS_OFFSET_MS);
}

function formatDateYMD(year, month, day) {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function parseYMD(ymd) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd || '').trim());
  if (!m) return null;
  return { year: parseInt(m[1], 10), month: parseInt(m[2], 10), day: parseInt(m[3], 10) };
}

function addDaysToYMD(ymd, deltaDays) {
  const p = parseYMD(ymd);
  if (!p) return ymd;
  const d = new Date(Date.UTC(p.year, p.month - 1, p.day + deltaDays));
  return formatDateYMD(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

/**
 * Given a UTC timestamp and the business's configured startTime (e.g. "18:00" or "00:00"),
 * returns the businessDate string "YYYY-MM-DD".
 *
 * Example with startTime = "18:00":
 *   2026-12-29 17:59 Addis -> belongs to business day "2026-12-28"
 *   2026-12-29 18:00 Addis -> belongs to business day "2026-12-29"
 *
 * Example with startTime = "00:00":
 *   2026-12-29 00:00 Addis -> belongs to business day "2026-12-29"
 *   2026-12-29 23:59 Addis -> belongs to business day "2026-12-29"
 */
function getBusinessDateForTimestamp(dateInput = new Date(), startTime = '18:00') {
  const { hours: startH, minutes: startM } = parseTimeHHMM(startTime);
  const parts = toAddisParts(dateInput);
  const currentTotalMin = parts.hours * 60 + parts.minutes;
  const startTotalMin = startH * 60 + startM;

  const baseYMD = formatDateYMD(parts.year, parts.month, parts.day);
  if (currentTotalMin < startTotalMin) {
    return addDaysToYMD(baseYMD, -1);
  }
  return baseYMD;
}

/**
 * Given a businessDate ("YYYY-MM-DD") and configured startTime / endTime,
 * returns exact UTC { start: Date, end: Date, businessDate, label }.
 *
 * If startTime === endTime (e.g., 18:00 -> 18:00 or 00:00 -> 00:00), the business day
 * spans a full 24 hours: [date@startTime, nextDate@endTime).
 * If endTime > startTime (e.g., 08:00 -> 20:00), it spans the same calendar day [date@startTime, date@endTime).
 * If endTime < startTime (e.g., 18:00 -> 10:00), it wraps to the next calendar day [date@startTime, nextDate@endTime).
 */
function getBusinessDayBounds(businessDate, startTime = '18:00', endTime = startTime) {
  const parsedDate = parseYMD(businessDate);
  if (!parsedDate) {
    throw new Error(`Invalid businessDate format: ${businessDate}. Expected YYYY-MM-DD.`);
  }
  const s = parseTimeHHMM(startTime);
  const e = parseTimeHHMM(endTime || startTime);

  const start = addisToUtcDate(parsedDate.year, parsedDate.month, parsedDate.day, s.hours, s.minutes, 0, 0);

  const startMin = s.hours * 60 + s.minutes;
  const endMin = e.hours * 60 + e.minutes;

  let end;
  if (endMin > startMin) {
    // Same day (e.g. 08:00 - 20:00)
    end = addisToUtcDate(parsedDate.year, parsedDate.month, parsedDate.day, e.hours, e.minutes, 0, 0);
  } else {
    // Next day (24-hour cycle like 18:00 - 18:00, 00:00 - 00:00, or overnight 18:00 - 06:00)
    const nextYMD = parseYMD(addDaysToYMD(businessDate, 1));
    end = addisToUtcDate(nextYMD.year, nextYMD.month, nextYMD.day, e.hours, e.minutes, 0, 0);
  }

  return {
    businessDate,
    start,
    end,
    startISO: start.toISOString(),
    endISO: end.toISOString(),
    startTime: s.formatted,
    endTime: e.formatted,
  };
}

/**
 * Returns UTC date bounds { start, end, startBusinessDate, endBusinessDate } for period switchers:
 * daily | weekly | monthly | yearly | custom
 */
function getPeriodBounds({ period = 'daily', date, startDate, endDate, startTime = '18:00', endTime = startTime }) {
  const anchorBDate = date && parseYMD(date) ? date : getBusinessDateForTimestamp(new Date(), startTime);

  if (period === 'daily') {
    const b = getBusinessDayBounds(anchorBDate, startTime, endTime);
    return {
      period: 'daily',
      start: b.start,
      end: b.end,
      startBusinessDate: anchorBDate,
      endBusinessDate: anchorBDate,
    };
  }

  if (period === 'weekly') {
    const startBDate = addDaysToYMD(anchorBDate, -6);
    const startB = getBusinessDayBounds(startBDate, startTime, endTime);
    const endB = getBusinessDayBounds(anchorBDate, startTime, endTime);
    return {
      period: 'weekly',
      start: startB.start,
      end: endB.end,
      startBusinessDate: startBDate,
      endBusinessDate: anchorBDate,
    };
  }

  if (period === 'monthly') {
    const p = parseYMD(anchorBDate);
    const startBDate = formatDateYMD(p.year, p.month, 1);
    const lastDay = new Date(Date.UTC(p.year, p.month, 0)).getUTCDate();
    const endBDate = formatDateYMD(p.year, p.month, lastDay);
    return {
      period: 'monthly',
      start: getBusinessDayBounds(startBDate, startTime, endTime).start,
      end: getBusinessDayBounds(endBDate, startTime, endTime).end,
      startBusinessDate: startBDate,
      endBusinessDate: endBDate,
    };
  }

  if (period === 'yearly') {
    const p = parseYMD(anchorBDate);
    const startBDate = formatDateYMD(p.year, 1, 1);
    const endBDate = formatDateYMD(p.year, 12, 31);
    return {
      period: 'yearly',
      start: getBusinessDayBounds(startBDate, startTime, endTime).start,
      end: getBusinessDayBounds(endBDate, startTime, endTime).end,
      startBusinessDate: startBDate,
      endBusinessDate: endBDate,
    };
  }

  // custom
  const sBDate = startDate && parseYMD(startDate) ? startDate : anchorBDate;
  const eBDate = endDate && parseYMD(endDate) ? endDate : sBDate;
  const orderedStart = sBDate <= eBDate ? sBDate : eBDate;
  const orderedEnd = sBDate <= eBDate ? eBDate : sBDate;
  return {
    period: 'custom',
    start: getBusinessDayBounds(orderedStart, startTime, endTime).start,
    end: getBusinessDayBounds(orderedEnd, startTime, endTime).end,
    startBusinessDate: orderedStart,
    endBusinessDate: orderedEnd,
  };
}

/**
 * Returns "YYYY-MM" string for commission monthly-only payout rules.
 */
function getMonthKey(dateOrYMD, startTime = '18:00') {
  if (typeof dateOrYMD === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateOrYMD)) {
    return dateOrYMD.slice(0, 7);
  }
  const bDate = getBusinessDateForTimestamp(dateOrYMD || new Date(), startTime);
  return bDate.slice(0, 7);
}

/**
 * Lists all business dates between startYMD and endYMD inclusive.
 */
function listBusinessDates(startYMD, endYMD, maxDays = 400) {
  const result = [];
  let current = startYMD;
  let guard = 0;
  while (current <= endYMD && guard < maxDays) {
    result.push(current);
    current = addDaysToYMD(current, 1);
    guard += 1;
  }
  return result;
}

module.exports = {
  ADDIS_OFFSET_MS,
  parseTimeHHMM,
  isValidTimeHHMM,
  toAddisParts,
  addisToUtcDate,
  formatDateYMD,
  parseYMD,
  addDaysToYMD,
  getBusinessDateForTimestamp,
  getBusinessDayBounds,
  getPeriodBounds,
  getMonthKey,
  listBusinessDates,
};
