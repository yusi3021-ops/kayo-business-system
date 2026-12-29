const ETH_EPOCH = 1723856;
const ADDIS_OFFSET_MS = 3 * 60 * 60 * 1000;

export const ETH_MONTHS = {
  am: ['መስከረም', 'ጥቅምት', 'ኅዳር', 'ታኅሣሥ', 'ጥር', 'የካቲት', 'መጋቢት', 'ሚያዝያ', 'ግንቦት', 'ሰኔ', 'ሐምሌ', 'ነሐሴ', 'ጳጉሜ'],
  en: ['Meskerem', 'Tikimt', 'Hidar', 'Tahsas', 'Tir', 'Yekatit', 'Megabit', 'Miazia', 'Ginbot', 'Sene', 'Hamle', 'Nehase', 'Pagume'],
  ar: ['مسكرم', 'طقميت', 'هدار', 'تحساس', 'طير', 'يكاتيت', 'مغابيت', 'ميازيا', 'غنبت', 'سني', 'حاملي', 'نهاسي', 'باغومي'],
};

function gregorianToJDN(year, month, day) {
  const a = Math.floor((14 - month) / 12);
  const y = year + 4800 - a;
  const m = month + 12 * a - 3;
  return day + Math.floor((153 * m + 2) / 5) + 365 * y + Math.floor(y / 4) - Math.floor(y / 100) + Math.floor(y / 400) - 32045;
}

export function gregorianToEthiopian(year, month, day) {
  const jdn = gregorianToJDN(year, month, day);
  const r = (jdn - ETH_EPOCH) % 1461;
  const n = (r % 365) + 365 * Math.floor(r / 1460);
  const ethYear = 4 * Math.floor((jdn - ETH_EPOCH) / 1461) + Math.floor(r / 365) - Math.floor(r / 1460);
  const ethMonth = Math.floor(n / 30) + 1;
  const ethDay = (n % 30) + 1;
  return { year: ethYear, month: ethMonth, day: ethDay };
}

export function getEffectiveCalendar(lang, preferredCalendar = 'auto') {
  if (preferredCalendar === 'ethiopian') return 'ethiopian';
  if (preferredCalendar === 'gregorian') return 'gregorian';
  return lang === 'am' ? 'ethiopian' : 'gregorian';
}

export function formatBusinessDate(ymd, lang = 'am', preferredCalendar = 'auto') {
  if (!ymd) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(ymd));
  if (!m) return String(ymd);
  const y = parseInt(m[1], 10);
  const mo = parseInt(m[2], 10);
  const d = parseInt(m[3], 10);

  const cal = getEffectiveCalendar(lang, preferredCalendar);
  if (cal === 'ethiopian') {
    const eth = gregorianToEthiopian(y, mo, d);
    const months = ETH_MONTHS[lang] || ETH_MONTHS.am;
    return `${months[eth.month - 1]} ${eth.day}, ${eth.year}`;
  }
  const locale = lang === 'ar' ? 'ar-EG' : lang === 'am' ? 'am-ET' : 'en-US';
  return new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' }).format(
    new Date(Date.UTC(y, mo - 1, d))
  );
}

export function formatDateTimeAddis(isoString, lang = 'am', preferredCalendar = 'auto') {
  if (!isoString) return '';
  const dt = new Date(isoString);
  const addis = new Date(dt.getTime() + ADDIS_OFFSET_MS);
  const ymd = `${addis.getUTCFullYear()}-${String(addis.getUTCMonth() + 1).padStart(2, '0')}-${String(addis.getUTCDate()).padStart(2, '0')}`;
  const hh = addis.getUTCHours();
  const mm = String(addis.getUTCMinutes()).padStart(2, '0');
  const ampm = hh >= 12 ? 'PM' : 'AM';
  const h12 = hh % 12 === 0 ? 12 : hh % 12;
  return `${formatBusinessDate(ymd, lang, preferredCalendar)} ${h12}:${mm} ${ampm}`;
}

export function getTodayYMDAddis() {
  const addis = new Date(Date.now() + ADDIS_OFFSET_MS);
  return `${addis.getUTCFullYear()}-${String(addis.getUTCMonth() + 1).padStart(2, '0')}-${String(addis.getUTCDate()).padStart(2, '0')}`;
}
