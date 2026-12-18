import type { CardFields, Format } from './db';

export const sizes: Record<Format, [number, number]> = {
  wide: [1280,720], square: [1080,1080], portrait: [1080,1350], story: [1080,1920],
};
export const accents = [
  ['#F2A94A','Бурштин'], ['#8FD7FF','Блакитний'], ['#8EE3BD','М’ятний'], ['#FFD966','Жовтий'],
] as const;
export const scales = ['80','90','100','110'];
export const spacing = ['44','64','84'];

export function textFields(fields:CardFields) {
  const {accent,scale,spacing,...text} = fields;
  return text;
}

export function cardOptions(fields:CardFields) {
  return {
    accent: accents.find(([color])=>color===fields.accent)?.[0] ?? accents[0][0],
    scale: scales.includes(fields.scale ?? '') ? Number(fields.scale) : 100,
    spacing: spacing.includes(fields.spacing ?? '') ? Number(fields.spacing) : 64,
  };
}

export function exportFormat(requested:string|null, fallback:Format):Format {
  return requested && Object.hasOwn(sizes,requested) ? requested as Format : fallback;
}
