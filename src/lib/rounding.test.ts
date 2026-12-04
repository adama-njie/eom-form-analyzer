import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { buildDeck } from './pptx';
import { defaultSelection, exportableQuestions, questionKey } from './selection';
import { buildDataset, wholePercents } from './analyse';
import { inferSchema, toTable } from './schema';

/**
 * A form of eight reports, which is the smallest file that shows the
 * defect this guards: seven answers of eight is 87.5% and one is 12.5%,
 * and rounded one at a time those read 88% and 13%.
 */
const HEADER = [
  'B.1 Polling station administrative area',
  'D.11 Were all drums placed inside the voting compartment?',
  'C.4 Who caused the problem?',
];

const ROWS = [
  ['Banjul', 'Yes', 'Police'],
  ['Banjul', 'Yes', 'Police'],
  ['Banjul', 'Yes', 'Police'],
  ['Kanifing', 'Yes', 'Party agents'],
  ['Kanifing', 'Yes', 'Polling staff'],
  ['Kanifing', 'Yes', 'Citizen observers'],
  ['Basse', 'Yes', 'Press'],
  ['Basse', 'No', 'Voters'],
];

function form() {
  const table = toTable([HEADER, ...ROWS]);
  return buildDataset(table, inferSchema(table));
}

/** The deck's slides, as text, in order. */
async function slides(): Promise<string[]> {
  const ds = form();
  const deck = buildDeck(ds, undefined, {
    selection: {
      ...defaultSelection(ds, 'test'),
      coverage: false,
      questions: exportableQuestions(ds).map(questionKey),
    },
    includeMaps: false,
  });
  const buf = (await deck.write({ outputType: 'nodebuffer' })) as Buffer;
  const zip = await JSZip.loadAsync(buf);
  const names = Object.keys(zip.files)
    .filter((f) => /ppt\/slides\/slide\d+\.xml$/.test(f))
    .sort((a, b) => Number(/(\d+)/.exec(a)![1]) - Number(/(\d+)/.exec(b)![1]));
  return Promise.all(
    names.map(async (n) => {
      const xml = await zip.files[n]!.async('string');
      return (xml.match(/<a:t>[^<]*<\/a:t>/g) ?? []).map((t) => t.slice(5, -6)).join(' | ');
    }),
  );
}

describe('a composition is rounded as one whole', () => {
  it('rounds a pair of halves to a hundred between them', () => {
    expect(wholePercents([87.5, 12.5])).toEqual([88, 12]);
    expect(wholePercents([77.5, 22.5])).toEqual([78, 22]);
  });

  it('gives the spare point to the largest remainder', () => {
    expect(wholePercents([100 / 3, 100 / 3, 100 / 3])).toEqual([34, 33, 33]);
    expect(wholePercents([60.1, 29.2, 10.7])).toEqual([60, 29, 11]);
  });

  it('leaves an answer nobody gave at nought', () => {
    expect(wholePercents([0, 50.5, 49.5])).toEqual([0, 51, 49]);
    expect(wholePercents([0, 0])).toEqual([0, 0]);
  });

  it('adds the national column of a shares page to a hundred', async () => {
    const page = (await slides()).find((s) => /D\.11 /.test(s) && /National/.test(s));
    expect(page).toBeDefined();
    const national = /National \| (\d+)% \| (\d+)%/.exec(page!);
    expect(national).not.toBeNull();
    expect(Number(national![1]) + Number(national![2])).toBe(100);
    expect(national!.slice(1, 3)).toEqual(['88', '12']);
  });
});

describe('a bar chart of answers', () => {
  it('writes the count and the share it is of the reports that answered', async () => {
    const page = (await slides()).find((s) => /C\.4 Who caused/.test(s));
    expect(page).toBeDefined();
    expect(page).toContain('3 (38%)');
    expect(page).toContain('1 (13%)');
  });

  it('writes the same share against two answers of the same count', async () => {
    const page = (await slides()).find((s) => /C\.4 Who caused/.test(s))!;
    // Five answers of one report each. Rounded as one whole, three of
    // them would read 13% and two 12%, which reads as an error.
    expect([...page.matchAll(/1 \((\d+)%\)/g)].map((m) => m[1])).toEqual([
      '13', '13', '13', '13', '13',
    ]);
  });
});
