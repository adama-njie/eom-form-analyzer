import { afterEach, describe, expect, it, vi } from 'vitest';
import JSZip from 'jszip';
import { buildDataset } from './analyse';
import { buildDeck } from './pptx';
import { inferSchema, toTable } from './schema';
import { defaultSelection, exportableQuestions, questionKey } from './selection';

/**
 * A canvas that draws nothing, so a Node run can still check that the slide
 * was built and carries a picture. How the map looks is checked in a
 * browser; what cannot be checked there is that it keeps being built.
 */
function stubCanvas() {
  const ctx = new Proxy(
    {
      measureText: () => ({ width: 40 }),
      // The shaded map's key is a gradient; a real canvas always returns one.
      createLinearGradient: () => ({ addColorStop: () => undefined }),
      createPattern: () => null,
      canvas: null,
    },
    { get: (t, k) => (k in t ? (t as never)[k] : () => undefined) },
  );
  vi.stubGlobal('document', {
    createElement: () => ({
      width: 0,
      height: 0,
      getContext: () => ctx,
      toDataURL: () =>
        'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    }),
  });
  vi.stubGlobal('btoa', (s: string) => Buffer.from(s, 'binary').toString('base64'));
  vi.stubGlobal('atob', (s: string) => Buffer.from(s, 'base64').toString('binary'));
}

afterEach(() => vi.unstubAllGlobals());

const HEADER = [
  'A.2 Local Government Area (LGA)',
  'B.3 Type of event',
  'B.5 Was a candidate present',
];

const ROWS = [
  ['Banjul', 'Public rally', 'Yes'],
  ['Kanifing', 'Public rally', 'Yes'],
  ['Kanifing', 'Caravan/Convoy', 'No'],
  ['Kanifing', 'Meeting with voters', 'Yes'],
  ['Brikama', 'Caravan/Convoy', 'Yes'],
  ['Brikama', 'Public rally', 'No'],
  ['Basse', 'Meeting with voters', 'Yes'],
  ['Basse', 'Caravan/Convoy', 'Yes'],
  ['Kerewan', 'Public rally', 'No'],
];

function form() {
  const table = toTable([HEADER, ...ROWS]);
  return buildDataset(table, inferSchema(table));
}

/**
 * A polling-day form that names its constituencies, asked on the scale
 * section G is asked on.
 */
function scaled() {
  const table = toTable([
    [
      'B.1 Polling station administrative area',
      'B.2 Polling station constituency',
      'G.3 Was the voter’s name called out?',
    ],
    ['Banjul', 'Banjul North', 'Always'],
    ['Banjul', 'Banjul South', 'Mostly'],
    ['Kanifing', 'Bakau', 'Always'],
    ['Kanifing', 'Serekunda West', 'Always'],
    ['Brikama', 'Brikama North', 'Sometimes'],
    ['Brikama', 'Busumbala', 'Always'],
    ['Basse', 'Kantora', 'Always'],
    ['Basse', 'Jimara', 'Mostly'],
    ['Kerewan', 'Jokadou', 'Always'],
  ]);
  return buildDataset(table, inferSchema(table));
}

async function slideTexts(
  includeMaps: boolean,
  dataset?: ReturnType<typeof buildDataset>,
): Promise<string[]> {
  const ds = dataset ?? form();
  const deck = buildDeck(ds, undefined, {
    selection: {
      ...defaultSelection(ds, 'test'),
      coverage: false,
      maps: includeMaps,
      findingsTable: false,
      ratings: false,
      questions: exportableQuestions(ds).map(questionKey),
    },
    includeMaps,
  });
  const buf = (await deck.write({ outputType: 'nodebuffer' })) as Buffer;
  const zip = await JSZip.loadAsync(buf);
  const names = Object.keys(zip.files)
    .filter((f) => /ppt\/slides\/slide\d+\.xml$/.test(f))
    .sort();
  return Promise.all(names.map((f) => zip.files[f]!.async('string')));
}

describe('a question on the map', () => {
  it('follows the question with a map of the same answers', async () => {
    stubCanvas();
    const texts = await slideTexts(true);
    const typePages = texts.filter((x) => x.includes('Type of event'));
    // The shares, which are the question's own page where it has one, and
    // then the country. The ring and the stack of area bars the deck used
    // to draw first said the same thing in a form that cannot be compared
    // between an area of one report and an area of three.
    expect(typePages).toHaveLength(2);
    expect(typePages[0]).not.toContain('<p:pic>');
    expect(typePages[1]).toContain('<p:pic>');
  });

  it('shades a yes/no question rather than slicing it', async () => {
    // A pie of two slices says less than a shaded rate, and it used to be
    // drawn only for the three questions the findings ranked highest, so
    // "Is there a long queue outside?" - which no keyword matches - was
    // the one question of its kind the deck never put on the map.
    stubCanvas();
    const texts = await slideTexts(true);
    const pages = texts.filter((x) => x.includes('Was a candidate present'));
    expect(pages).toHaveLength(2);
    expect(pages[1]).toContain('Reports answering Yes');
    expect(pages[1]).toContain('<p:pic>');
  });

  it('follows the pies with the same pies by constituency', async () => {
    /*
     * Section G asks how the procedure went on a four-point scale and
     * the areas are seven: Brikama is twelve constituencies and one
     * pie, so the area map says where the voter's name was not called
     * out only to the nearest region. A rating question has had this
     * page after its shaded map all along, for the same reason.
     */
    stubCanvas();
    const texts = await slideTexts(true, scaled());
    const pages = texts.filter((x) => x.includes('name called out'));
    // The shares, the areas pied, and the constituencies pied.
    expect(pages).toHaveLength(3);
    expect(pages.filter((x) => x.includes('<p:pic>'))).toHaveLength(2);
    const byConstituency = pages.filter((x) =>
      x.includes('Reports by constituency, by answer'));
    expect(byConstituency).toHaveLength(1);
    expect(byConstituency[0]).toContain('<p:pic>');
  });

  it('is left out when maps are turned off', async () => {
    stubCanvas();
    const texts = await slideTexts(false);
    // The shares, and nothing with a picture on it.
    expect(texts.filter((x) => x.includes('Type of event'))).toHaveLength(1);
    expect(texts.some((x) => x.includes('<p:pic>'))).toBe(false);
  });
});
