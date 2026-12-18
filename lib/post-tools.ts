export const postFormats = [
  ['Коротка новина','Напиши коротку новину на 40–70 слів. Почни з головного факту.'],
  ['Розгорнута новина','Додай контекст і наслідки лише з наданих фактів. До 180 слів.'],
  ['Практична інструкція','Подай як покрокову інструкцію. Збережи умови, строки та контакти.'],
  ['Анонс','Побудуй анонс з відомих дати, місця, часу та умов участі.'],
  ['Пояснення','Простими словами поясни, що сталося, кого це стосується і що змінюється.'],
  ['Заклик до дії','Заверши однією конкретною дією, що випливає з матеріалу.'],
] as const;

export function parseHeadlines(input:unknown):string[] {
  if (!Array.isArray(input)) throw new Error('Немає варіантів заголовка');
  const list = new Map<string,string>();
  for (const value of input) {
    if (typeof value !== 'string') continue;
    const title = value.replace(/\s+/g,' ').trim();
    if (title && title.length<=90) list.set(title.toLowerCase(),title);
  }
  if (list.size!==5) throw new Error('Модель не повернула п’ять різних заголовків. Змініть текст або повторіть запит.');
  return [...list.values()];
}
