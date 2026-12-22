import type { Question } from './types';
import { OPTION_COUNT } from './config';

type Random = () => number;

const int = (random: Random, min: number, max: number): number =>
  min + Math.floor(random() * (max - min + 1));

const shuffle = <T>(random: Random, items: T[]): T[] => {
  for (let i = items.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
};

type Sum = { text: string; answer: number };
type Maker = (random: Random) => Sum;

const add = (min: number, max: number): Maker => (r) => {
  const a = int(r, min, max);
  const b = int(r, min, max);
  return { text: `${a} + ${b}`, answer: a + b };
};

const sub = (min: number, max: number): Maker => (r) => {
  const b = int(r, min, max);
  const a = b + int(r, min, max);
  return { text: `${a} − ${b}`, answer: a - b };
};

const mul = (aMin: number, aMax: number, bMin: number, bMax: number): Maker => (r) => {
  const a = int(r, aMin, aMax);
  const b = int(r, bMin, bMax);
  return { text: `${a} × ${b}`, answer: a * b };
};

/** Dibuat dari hasil kali, jadi pembagiannya selalu bulat. */
const div = (dMin: number, dMax: number, qMin: number, qMax: number): Maker => (r) => {
  const d = int(r, dMin, dMax);
  const q = int(r, qMin, qMax);
  return { text: `${d * q} ÷ ${d}`, answer: q };
};

const mulThen = (sign: 1 | -1): Maker => (r) => {
  const a = int(r, 4, 12);
  const b = int(r, 4, 9);
  const c = int(r, 6, 15);
  return { text: `${a} × ${b} ${sign > 0 ? '+' : '−'} ${c}`, answer: a * b + sign * c };
};

const divThen: Maker = (r) => {
  const d = int(r, 4, 12);
  const q = int(r, 6, 18);
  const c = int(r, 7, 29);
  return { text: `${d * q} ÷ ${d} + ${c}`, answer: q + c };
};

/** Makin tinggi tingkatnya makin sulit, tetapi tetap bisa dihitung di kepala. */
const LEVELS: ReadonlyArray<readonly Maker[]> = [
  [add(3, 15), sub(3, 15)],
  [add(12, 45), sub(11, 40), mul(3, 9, 2, 5)],
  [mul(4, 12, 3, 9), div(3, 9, 4, 12), add(27, 89), sub(24, 78)],
  [mul(12, 19, 3, 8), div(4, 12, 9, 19), add(125, 480), sub(118, 390)],
  [mulThen(1), mulThen(-1), divThen, mul(13, 25, 6, 12)],
];

export const levelFor = (round: number): number =>
  round <= 2 ? 0 : round <= 4 ? 1 : round <= 7 ? 2 : round <= 10 ? 3 : 4;

/** 4 pengecoh yang selisihnya mepet (termasuk jebakan ±10 untuk angka besar). */
const distractors = (answer: number, random: Random): number[] => {
  const near = shuffle(random, [-3, -2, -1, 1, 2, 3, 4, -4])
    .map((offset) => answer + offset)
    .filter((value) => value >= 0);
  const picked = near.slice(0, OPTION_COUNT - 1);
  if (answer >= 30) picked[0] = answer + (random() < 0.5 ? 10 : -10);
  return picked;
};

/** `used` menyimpan soal yang sudah muncul agar tidak berulang dalam satu pertandingan. */
export const makeQuestion = (
  round: number,
  used: Set<string>,
  random: Random = Math.random,
): Question => {
  const makers = LEVELS[levelFor(round)];
  let sum = makers[int(random, 0, makers.length - 1)](random);
  for (let tries = 0; used.has(sum.text) && tries < 40; tries += 1) {
    sum = makers[int(random, 0, makers.length - 1)](random);
  }
  used.add(sum.text);
  const options = shuffle(random, [sum.answer, ...distractors(sum.answer, random)]);
  return { ...sum, options, correct: options.indexOf(sum.answer) };
};

