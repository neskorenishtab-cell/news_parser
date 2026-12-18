// Fixed-date holidays and memorial days. Month-day keys (MM-DD).
export const BUILTIN_DATES: { md: string; name: string }[] = [
  { md: '01-01', name: 'Новий рік' },
  { md: '01-22', name: 'День Соборності України' },
  { md: '01-29', name: "День пам'яті Героїв Крут" },
  { md: '02-20', name: 'День Героїв Небесної Сотні' },
  { md: '03-09', name: 'День народження Тараса Шевченка' },
  { md: '03-14', name: 'День українського добровольця' },
  { md: '03-26', name: 'День Національної гвардії України' },
  { md: '05-08', name: "День пам'яті та перемоги над нацизмом" },
  { md: '06-28', name: 'День Конституції України' },
  { md: '07-15', name: 'День Української Державності' },
  { md: '08-23', name: 'День Державного Прапора України' },
  { md: '08-24', name: 'День Незалежності України' },
  { md: '08-29', name: "День пам'яті захисників України" },
  { md: '10-01', name: 'День захисників і захисниць України' },
  { md: '11-09', name: 'День української писемності та мови' },
  { md: '11-21', name: 'День Гідності та Свободи' },
  { md: '12-06', name: 'День Збройних Сил України' },
  { md: '12-15', name: 'День працівників суду' },
  { md: '12-22', name: 'День енергетика' },
  { md: '12-25', name: 'Різдво Христове' },
];

export const MONTHS_GEN = ['січня', 'лютого', 'березня', 'квітня', 'травня', 'червня', 'липня', 'серпня', 'вересня', 'жовтня', 'листопада', 'грудня'];
export const MONTHS_SHORT = ['СІЧ', 'ЛЮТ', 'БЕР', 'КВІТ', 'ТРАВ', 'ЧЕРВ', 'ЛИП', 'СЕРП', 'ВЕР', 'ЖОВТ', 'ЛИСТ', 'ГРУД'];
export const WEEKDAYS = ['неділя', 'понеділок', 'вівторок', 'середа', 'четвер', "п'ятниця", 'субота'];
export const WEEKDAYS_SHORT = ['Нд', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];

export const TZ = 'Europe/Kyiv';

// Calendar parts of a moment in Kyiv time.
export function kyivParts(d: Date) {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', weekday: 'short' });
  const p = Object.fromEntries(f.formatToParts(d).map((x) => [x.type, x.value]));
  const wd = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday);
  return { y: +p.year, m: +p.month, d: +p.day, hh: +p.hour, mm: +p.minute, wd };
}

export function kyivDateLabel(d: Date) {
  const p = kyivParts(d);
  return `${p.d} ${MONTHS_GEN[p.m - 1]}`;
}

export function kyivDateTimeLabel(iso: string) {
  const d = new Date(iso);
  const p = kyivParts(d);
  return `${p.d} ${MONTHS_GEN[p.m - 1]}, ${String(p.hh).padStart(2, '0')}:${String(p.mm).padStart(2, '0')}`;
}

// Converts a "YYYY-MM-DDTHH:mm" typed in Kyiv time into an ISO instant.
export function kyivLocalToIso(local: string) {
  const [date, time = '00:00'] = local.split('T');
  const [y, m, d] = date.split('-').map(Number);
  const [hh, mm] = time.split(':').map(Number);
  let guess = Date.UTC(y, m - 1, d, hh, mm);
  for (let i = 0; i < 2; i++) {
    const p = kyivParts(new Date(guess));
    const shown = Date.UTC(p.y, p.m - 1, p.d, p.hh, p.mm);
    guess += Date.UTC(y, m - 1, d, hh, mm) - shown;
  }
  return new Date(guess).toISOString();
}

export function isoToKyivLocal(iso: string) {
  const p = kyivParts(new Date(iso));
  const z = (n: number) => String(n).padStart(2, '0');
  return `${p.y}-${z(p.m)}-${z(p.d)}T${z(p.hh)}:${z(p.mm)}`;
}

export type UpcomingDate = { md: string; name: string; date: Date; daysLeft: number; custom?: boolean };

export function upcomingDates(custom: { md: string; name: string }[], from = new Date(), days = 45): UpcomingDate[] {
  const today = kyivParts(from);
  const base = Date.UTC(today.y, today.m - 1, today.d);
  const all = [...BUILTIN_DATES, ...custom.map((c) => ({ ...c, custom: true }))];
  const out: UpcomingDate[] = [];
  for (const item of all) {
    const [mm, dd] = item.md.split('-').map(Number);
    for (const y of [today.y, today.y + 1]) {
      const t = Date.UTC(y, mm - 1, dd);
      const left = Math.round((t - base) / 86400000);
      if (left >= 0 && left <= days) {
        out.push({ ...item, date: new Date(t), daysLeft: left });
        break;
      }
    }
  }
  return out.sort((a, b) => a.daysLeft - b.daysLeft);
}

export function daysLeftLabel(n: number) {
  if (n === 0) return 'сьогодні';
  if (n === 1) return 'завтра';
  const m10 = n % 10, m100 = n % 100;
  const w = m10 === 1 && m100 !== 11 ? 'день' : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? 'дні' : 'днів';
  return `через ${n} ${w}`;
}
