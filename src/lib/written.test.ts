import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { buildDataset, writtenAnswers } from './analyse';
import { buildDeck } from './pptx';
import { inferSchema, toTable } from './schema';
import {
  answerPages,
  countQuestionPages,
  defaultSelection,
  exportableQuestions,
  listsAnswers,
  questionKey,
} from './selection';

/**
 * A form with a question the tool cannot chart.
 *
 * "A.4 Village / Community" is answered with a place name, and almost
 * every report names a different one - which is free text by every test
 * this tool has, and until now was dropped from the export list
 * altogether. Fourteen reports and thirteen villages, because a column
 * of twelve or fewer distinct answers with a repeat among them is a
 * category and gets the ordinary chart.
 *
 * "Bakau" and "bakau" are both here on purpose: nothing is merged by
 * similarity, exactly as a word cloud keeps two spellings apart.
 */
const VILLAGES = [
  'Fajara',
  'Fajara',
  'Bakau',
  'bakau',
  'Kololi',
  'Sukuta',
  'Brufut',
  'Tanji',
  'Gunjur',
  'Kartong',
  'Lamin',
  'Yundum',
  'Farato',
  'Busumbala',
];

function form(villages: string[] = VILLAGES) {
  const header = ['A.4 Village / Community', 'C.1 Did the event take place'];
  const rows = villages.map((v, i) => [v, i % 2 === 0 ? 'Yes' : 'No']);
  const table = toTable([header, ...rows]);
  return buildDataset(table, inferSchema(table));
}

const village = (ds: ReturnType<typeof form>) =>
  exportableQuestions(ds).find((q) => q.code === 'A.4')!;

async function deck(ds: ReturnType<typeof form>, codes: string[]): Promise<JSZip> {
  const built = buildDeck(ds, undefined, {
    selection: {
      ...defaultSelection(ds, 'Villages'),
      coverage: false,
      maps: false,
      findingsTable: false,
      ratings: false,
      questions: exportableQuestions(ds)
        .filter((q) => codes.includes(q.code))
        .map(questionKey),
    },
    includeMaps: false,
  });
  const buf = (await built.write({ outputType: 'nodebuffer' })) as Buffer;
  return JSZip.loadAsync(buf);
}

describe('a question the deck cannot chart', () => {
  it('is in the export list, so the analyst decides rather than the tool', () => {
    const ds = form();
    expect(exportableQuestions(ds).map((q) => q.code)).toContain('A.4');
    expect(listsAnswers(ds, village(ds))).toBe(true);
  });

  it('lists the answers as written, commonest first', () => {
    const written = writtenAnswers(form(), village(form()));
    expect(written[0]).toEqual({ answer: 'Fajara', n: 2 });
    // Thirteen villages from fourteen reports.
    expect(written).toHaveLength(13);
    expect(written.reduce((t, w) => t + w.n, 0)).toBe(14);
  });

  it('keeps two spellings of a place apart', () => {
    // Collapsing them would be the tool deciding which one the observer
    // meant. The word clouds have never merged by similarity either.
    const answers = writtenAnswers(form(), village(form())).map((w) => w.answer);
    expect(answers).toContain('Bakau');
    expect(answers).toContain('bakau');
  });

  it('becomes a table, and says what the answers are a share of', async () => {
    const zip = await deck(form(), ['A.4']);
    const xml = await zip.files['ppt/slides/slide2.xml']!.async('string');
    expect(xml).toContain('A.4');
    // A table, not a chart of thirteen bars of one.
    expect(xml).toContain('<a:tbl>');
    expect(xml).toContain('Answers as written, from 14 of 14 reports.');
    expect(xml).toContain('Fajara');
  });

  it('counts the reports behind a repeated answer, and nothing where none repeats', async () => {
    const repeated = await (await deck(form(), ['A.4'])).files[
      'ppt/slides/slide2.xml'
    ]!.async('string');
    expect(repeated).toContain('Reports');

    // Thirteen villages, thirteen reports, no answer given twice: a
    // column of ones is a column of nothing.
    const once = await (
      await deck(form(VILLAGES.slice(1)), ['A.4'])
    ).files['ppt/slides/slide2.xml']!.async('string');
    expect(once).not.toContain('Reports');
  });

  it('breaks a page before a row would fall off the foot of the slide', () => {
    // "The speeches were held in Mandinka and Wolof..." is three lines of
    // a 20pt table on its own, and ten such rows is half a slide again.
    const long = Array.from(
      { length: 14 },
      (_, i) =>
        `${i} The event was held at the village meeting ground beside the ` +
        'health centre, and the candidate arrived about an hour after the ' +
        'time the organisers had announced to the community.',
    );
    // Ten rows of one line to a page, as the station tables hold.
    const short = answerPages(writtenAnswers(form(), village(form())));
    expect(short.map((p) => p.length)).toEqual([10, 3]);

    const written = writtenAnswers(form(long), village(form(long)));
    expect(written).toHaveLength(14);
    expect(answerPages(written).length).toBeGreaterThan(short.length);
    expect(Math.max(...answerPages(written).map((p) => p.length))).toBeLessThan(10);
  });

  it('is counted before the analyst presses the button', async () => {
    const ds = form();
    const pages = countQuestionPages(ds, [village(ds)]);
    const zip = await deck(ds, ['A.4']);
    const slides = Object.keys(zip.files).filter((f) =>
      /ppt\/slides\/slide\d+\.xml$/.test(f),
    );
    // The cover and the pages the dialogue promised.
    expect(slides).toHaveLength(1 + pages);
  });
});
