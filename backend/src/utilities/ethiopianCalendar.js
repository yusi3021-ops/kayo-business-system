/**
 * Accurate Gregorian <-> Ethiopian Calendar conversion using Julian Day Number (JDN).
 * Ethiopian Epoch JDN = 1723856 (29 August 8 CE Julian).
 */

const ETH_EPOCH = 1723856;

const ETH_MONTHS_AM = [
  'መስከረም', 'ጥቅምት', 'ኅዳር', 'ታኅሣሥ', 'ጥር', 'የካቲት',
  'መጋቢት', 'ሚያዝያ', 'ግንቦት', 'ሰኔ', 'ሐምሌ', 'ነሐሴ', 'ጳጉሜ',
];

const ETH_MONTHS_EN = [
  'Meskerem', 'Tikimt', 'Hidar', 'Tahsas', 'Tir', 'Yekatit',
  'Megabit', 'Miazia', 'Ginbot', 'Sene', 'Hamle', 'Nehase', 'Pagume',
];

const ETH_MONTHS_AR = [
  'مسكرم', 'طقميت', 'هدار', 'تحساس', 'طير', 'يكاتيت',
  'مغابيت', 'ميازيا', 'غنبت', 'سني', 'حاملي', 'نهاسي', 'باغومي',
];

function gregorianToJDN(year, month, day) {
  const a = Math.floor((14 - month) / 12);
  const y = year + 4800 - a;
  const m = month + 12 * a - 3;
  return (
    day +
    Math.floor((153 * m + 2) / 5) +
    365 * y +
    Math.floor(y / 4) -
    Math.floor(y / 100) +
    Math.floor(y / 400) -
    32045
  );
}

function jdnToGregorian(jdn) {
  const a = jdn + 32044;
  const b = Math.floor((4 * a + 3) / 146097);
  const c = a - Math.floor((146097 * b) / 4);
  const d = Math.floor((4 * c + 3) / 1461);
  const e = c - Math.floor((1461 * d) / 4);
  const m = Math.floor((5 * e + 2) / 153);
  const day = e - Math.floor((153 * m + 2) / 5) + 1;
  const month = m + 3 - 12 * Math.floor(m / 10);
  const year = 100 * b + d - 4800 + Math.floor(m / 10);
  return { year, month, day };
}

function gregorianToEthiopian(year, month, day) {
  const jdn = gregorianToJDN(year, month, day);
  const r = (jdn - ETH_EPOCH) % 1461;
  const n = (r % 365) + 365 * Math.floor(r / 1460);
  const ethYear =
    4 * Math.floor((jdn - ETH_EPOCH) / 1461) +
    Math.floor(r / 365) -
    Math.floor(r / 1460);
  const ethMonth = Math.floor(n / 30) + 1;
  const ethDay = (n % 30) + 1;
  return { year: ethYear, month: ethMonth, day: ethDay };
}

function ethiopianToGregorian(year, month, day) {
  const jdn = ETH_EPOCH + 365 + 365 * (year - 1) + Math.floor(year / 4) + 30 * (month - 1) + (day - 1);
  return jdnToGregorian(jdn);
}

function isEthiopianLeapYear(year) {
  return (year + 1) % 4 === 0;
}

function formatEthiopianDate(ymd, lang = 'am') {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd || ''));
  if (!m) return String(ymd || '');
  const eth = gregorianToEthiopian(parseInt(m[1], 10), parseInt(m[2], 10), parseInt(m[3], 10));
  const months = lang === 'ar' ? ETH_MONTHS_AR : lang === 'en' ? ETH_MONTHS_EN : ETH_MONTHS_AM;
  return `${months[eth.month - 1]} ${eth.day}, ${eth.year}`;
}

module.exports = {
  gregorianToJDN,
  jdnToGregorian,
  gregorianToEthiopian,
  ethiopianToGregorian,
  isEthiopianLeapYear,
  formatEthiopianDate,
  ETH_MONTHS_AM,
  ETH_MONTHS_EN,
  ETH_MONTHS_AR,
};
