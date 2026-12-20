const FIXED_AR_HOLIDAYS_MMDD = new Set([
  '01-01', // Año Nuevo
  '03-24', // Día Nacional de la Memoria por la Verdad y la Justicia
  '04-02', // Día del Veterano y de los Caídos en la Guerra de Malvinas
  '05-01', // Día del Trabajador
  '05-25', // Día de la Revolución de Mayo
  '06-20', // Paso a la Inmortalidad del Gral. Manuel Belgrano
  '07-09', // Día de la Independencia
  '12-08', // Inmaculada Concepción de María
  '12-25'  // Navidad
]);

const holidayCacheByYear = new Map();

/**
 * Fetches Argentina public holidays for a given year (cached in memory).
 * Falls back gracefully if the external API is unavailable.
 * @param {string} year
 * @returns {Promise<Set<string>>}
 */
async function getArgentinaPublicHolidays(year) {
  if (holidayCacheByYear.has(year)) {
    return holidayCacheByYear.get(year);
  }

  try {
    const res = await fetch(`https://date.nager.at/api/v3/PublicHolidays/${year}/AR`, {
      signal: AbortSignal.timeout(4000)
    });
    if (res.ok) {
      const list = await res.json();
      const dates = new Set((Array.isArray(list) ? list : []).map((h) => h.date));
      holidayCacheByYear.set(year, dates);
      return dates;
    }
  } catch (_) {
    // Fallback to fixed + custom holidays when offline
  }

  return new Set();
}

/**
 * Determines whether a date in America/Argentina/Buenos_Aires is a weekend or holiday.
 * @param {string} datePart - YYYY-MM-DD
 * @param {string[]} customHolidays - Array of YYYY-MM-DD strings (e.g. provincial holidays)
 * @param {Date} dateObj
 * @returns {Promise<{ skip: boolean, reason: string | null }>}
 */
async function isNonWorkingDayArgentina(datePart, customHolidays = [], dateObj = new Date()) {
  const weekday = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Argentina/Buenos_Aires',
    weekday: 'short'
  }).format(dateObj);

  if (weekday === 'Sat' || weekday === 'Sun') {
    return { skip: true, reason: `Fin de semana (${weekday})` };
  }

  if (Array.isArray(customHolidays) && customHolidays.includes(datePart)) {
    return { skip: true, reason: 'Feriado personalizado / provincial' };
  }

  const [year, month, day] = datePart.split('-');
  if (FIXED_AR_HOLIDAYS_MMDD.has(`${month}-${day}`)) {
    return { skip: true, reason: 'Feriado nacional fijo' };
  }

  const apiHolidays = await getArgentinaPublicHolidays(year);
  if (apiHolidays.has(datePart)) {
    return { skip: true, reason: 'Feriado nacional (calendario oficial AR)' };
  }

  return { skip: false, reason: null };
}

module.exports = {
  isNonWorkingDayArgentina
};
