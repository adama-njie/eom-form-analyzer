import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { buildDataset } from './analyse';
import { CONTENT } from './layout';
import { buildDeck, legendRows } from './pptx';
import { inferSchema, toTable } from './schema';
import { defaultSelection, exportableQuestions, questionKey } from './selection';

/*
 * An answer long enough that no band on the slide will hold it. The
 * campaign form's own questions run to a hundred characters, and a
 * column answered in sentences puts one of them in a key.
 */
const SENTENCE =
  'The event was moved to another location at short notice and the ' +
  'organisers told the observer it would resume in the morning';

describe('a key entry too wide for its band', () => {
  it('is shortened rather than drawn off the slide', () => {
    const rows = legendRows([SENTENCE], CONTENT.w);
    expect(rows.length, 'it is still one entry on one row').toBe(1);
    const shown = rows[0]![0]!;
    expect(shown.endsWith('…'), 'the ellipsis says the answer is longer').toBe(true);
    expect(shown.length).toBeLessThan(SENTENCE.length);
  });

  it('leaves an answer that fits exactly as it was written', () => {
    expect(legendRows(['Yes', 'No', 'NA'], CONTENT.w)).toEqual([['Yes', 'No', 'NA']]);
  });

  it('does not stop the deck being built', async () => {
    const header = [
      'A.2 Local Government Area (LGA)',
      'B.4 Which candidate/party/coalition organised this event',
      'C.9 What happened',
    ];
    const areas = ['Banjul', 'Kanifing', 'Brikama'];
    const parties = ['NPP - Barrow', 'UDP - Darboe', 'UNITE - Bensouda'];
    const rows = areas.flatMap((area, i) =>
      parties.map((party, j) => [
        area,
        party,
        (i + j) % 2 === 0 ? SENTENCE : 'Nothing out of the ordinary',
      ]),
    );
    const table = toTable([header, ...rows]);
    const ds = buildDataset(table, inferSchema(table));
    const deck = buildDeck(ds, undefined, {
      selection: {
        ...defaultSelection(ds, 'Campaign report'),
        maps: false,
        questions: exportableQuestions(ds).map(questionKey),
      },
      includeMaps: false,
    });
    // It used to throw out of `place`, and the analyst was left with the
    // dialogue and no file at all.
    const buf = (await deck.write({ outputType: 'nodebuffer' })) as Buffer;
    const zip = await JSZip.loadAsync(buf);
    expect(Object.keys(zip.files).some((f) => /slide1\.xml$/.test(f))).toBe(true);
  });
});
