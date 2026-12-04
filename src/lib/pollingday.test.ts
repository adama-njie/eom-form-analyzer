import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import {
  analyse,
  answersFor,
  buildDataset,
  centreOf,
  centresObserved,
  ratingOf,
  ratingQuestions,
  shareOfRegister,
  stationTypeQuestion,
  stationsObserved,
  turnoutByHour,
  turnoutReadings,
} from './analyse';
import { inferSchema, toTable } from './schema';
import { buildDeck } from './pptx';
import { readingBase } from './narrative';
import { defaultSelection } from './selection';

/**
 * A polling-day form, shaped as the mission's own is.
 *
 * The three things that distinguish it from the campaign form are all here:
 * the clock times arrive as Excel serial numbers, the constituency is asked
 * once per Local Government Area in a column each, and the overall
 * assessments are scored against a legend in a column of their own.
 */
const HEADER = [
  'A.0 Team type',
  'A.2 Time of arrival',
  'I.1 Time of departure',
  'B.1 Polling station administrative area',
  'B.2 Polling station constituency - Banjul',
  'B.2 Polling station constituency - Kanifing',
  'B.3 Polling station name',
  'B.4 Polling station number',
  'B.5 Polling station type',
  'D.1 Total number of voters on the voter list',
  'D.2 Total number of voters who had already voted at the time of your arrival',
  'D.3 Total number of people who voted with a duty certificate',
  'I.2 Total number of voters who had voted at the time of your departure',
  '4=Very good  3=Good  2=Bad  1=Very bad',
  'J.1 The overall conduct of the voting in this PS was',
];

/** Polling day, as a workbook writes it: one serial per clock time. */
const DAY = 46_361;
const at = (hours: number, minutes = 0) => String(DAY + (hours * 60 + minutes) / 1440);

const ROWS = [
  ['STO', at(7, 30), at(13), 'Banjul', 'Banjul South', '', 'Crab Island School', 'BA-001', 'Urban', '1000', '100', '2', '400', '', '3'],
  ['STO', at(9), at(16), 'Banjul', 'Banjul Central', '', 'Box Bar Hall', 'BA-002', 'Urban', '800', '160', '0', '480', '', '4'],
  ['LTO', at(7, 50), at(13, 20), 'Kanifing', '', 'Serekunda West', 'Latrikunda Centre', 'KA-003', 'Urban', '500', '50', '1', '200', '', '2'],
  ['LTO', at(9, 15), at(16, 40), 'Kanifing', '', 'Bakau', 'Bakau Lower Basic', 'KA-004', 'Rural', '400', '80', '0', '240', '', '3'],
  // The same number typed twice, which is two visits: whether the two
  // are one report is a question about the rest of their fields.
  ['STO', at(13, 5), at(16, 5), 'Kanifing', '', 'Bakau', 'Bakau Lower Basic', 'KA-004', 'Rural', '400', '200', '0', '260', '', '4'],
];

function form() {
  const table = toTable([HEADER, ...ROWS]);
  return buildDataset(table, inferSchema(table));
}

const q = (code: string) => form().questions.find((x) => x.code === code)!;

describe('a clock time', () => {
  it('is read as a time, not as the number a workbook stores it as', () => {
    // The deck printed the arrival time of a hundred observers as a total
    // of 46,361, because a date cell read without `cellDates` is a serial.
    expect(q('A.2').kind).toBe('time');
    expect(q('I.1').kind).toBe('time');
  });

  it('answers with the hour it belongs to', () => {
    const ds = form();
    expect(answersFor(q('A.2'), ds.table.rows[0]!)).toEqual(['07:00']);
    expect(answersFor(q('A.2'), ds.table.rows[1]!)).toEqual(['09:00']);
  });

  it('is charted by the hour, in order, with no total under it', () => {
    const b = analyse(form(), q('A.2'));
    expect(b.total.map((c) => c.label)).toEqual(['07:00', '09:00', '13:00']);
    expect(b.numeric).toBeUndefined();
  });
});

describe('a question the form splits by area', () => {
  it('is one question, over every column it was printed in', () => {
    const ds = form();
    const constituency = ds.questions.find((x) => x.code === 'B.2')!;
    expect(constituency.columns).toHaveLength(2);
    expect(ds.constituencyColumns).toEqual(constituency.columns);
  });

  it('resolves whichever column the report filled', () => {
    // Read column by column, the best of them held two reports of five and
    // the tool reported a fifth of the constituencies reached.
    const ds = form();
    expect(ds.rowConstituency).toEqual([
      'Banjul South',
      'Banjul Central',
      'Serekunda West',
      'Bakau',
      'Bakau',
    ]);
    expect(ds.constituencies).toHaveLength(4);
  });
});

describe('a scored question', () => {
  it('is charted in the words its own legend gives it', () => {
    const b = analyse(form(), q('J.1'));
    expect(b.total.map((c) => c.label).sort()).toEqual(['Bad', 'Good', 'Very good']);
  });

  it('keeps every point the form offers, answered or not', () => {
    expect(q('J.1').scale).toEqual(['Very bad', 'Bad', 'Good', 'Very good']);
  });

  it('scores the words in the legend order, so the mean is the right way up', () => {
    const b = analyse(form(), q('J.1'));
    // 3, 4, 2, 3, 4.
    expect(b.meanScore).toBeCloseTo(3.2, 5);
  });

  it('is found by its scale rather than by its section letter', () => {
    const ds = form();
    expect(ratingQuestions(ds).map((x) => x.code)).toEqual(['J.1']);
    const r = ratingOf(ds, q('J.1'))!;
    expect(r.points).toBe(4);
    // Good or Very good on three of five reports.
    expect(r.goodLabels).toEqual(['Good', 'Very good']);
    expect(r.good).toBe(4);
    expect(r.goodPct).toBeCloseTo(80, 5);
  });
});

describe('turnout', () => {
  it('pairs each count of votes cast with the time it was read', () => {
    const readings = turnoutReadings(form());
    expect(readings.map((r) => r.moment)).toEqual(['arrival', 'departure']);
    // A total for the day with no time beside it is not a reading.
    expect(readings.some((r) => r.count.code === 'D.3')).toBe(false);
  });

  it('is the mean share of each station list, by the hour the observer left', () => {
    /*
     * The departure reading only, one point per station. The arrival
     * figure is what the staff said had happened before the mission was
     * there, and counting both would put every station on the curve
     * twice - once on the way in and once on the way out.
     */
    const t = turnoutByHour(form())!;
    expect(t.readings).toBe(5);
    expect(t.points.map((p) => p.label)).toEqual(['13:00', '16:00']);
    // 400 of 1,000 and 200 of 500: one station one vote, as everywhere else.
    expect(t.points[0]!.mean).toBeCloseTo(40, 5);
    expect(t.points[0]!.n).toBe(2);
    // 480 of 800, 240 of 400 and 260 of 400.
    expect(t.points[1]!.mean).toBeCloseTo((60 + 60 + 65) / 3, 5);
    expect(t.points[1]!.n).toBe(3);
    expect(t.points[0]!.mean).toBeLessThan(t.points[1]!.mean);
  });

  it('turns a count of votes cast into the share of the list that it is', () => {
    // Counted in bands, "160 voters had voted" puts a station of 2,000
    // beside a station of 300 and says nothing about either.
    const ds = form();
    const p = shareOfRegister(ds, q('D.2'))!;
    expect(p.n).toBe(5);
    expect(p.mean).toBeCloseTo((10 + 20 + 10 + 20 + 50) / 5, 5);
    expect(p.basis).toBe('As a share of voters on the voter list');
    expect(analyse(ds, q('D.2')).percent?.mean).toBeCloseTo(p.mean, 5);
  });

  it('says how many of the reports the curve rests on', () => {
    /*
     * A reading needs a departure count, the hour it was taken and the
     * station's own list total, so the curve is drawn from fewer
     * reports than the export holds - and "from 5 readings" under a
     * front page saying 6 stations visited is a gap the reader is left
     * to guess at.
     */
    const t = turnoutByHour(form())!;
    expect(t.reports).toBe(5);
    expect(readingBase(t)).toBe('from 5 readings');
    // A sixth report that never gave the departure count. A blank is
    // not a nought: counted as one it would draw a station where
    // nobody had voted at three in the afternoon.
    const short = [
      ...ROWS,
      ['STO', at(8), at(15), 'Banjul', 'Banjul South', '', 'Half Die', 'BA-009', 'Urban', '600', '60', '0', '', '', '3'],
    ];
    const table = toTable([HEADER, ...short]);
    const t2 = turnoutByHour(buildDataset(table, inferSchema(table)))!;
    expect(t2.readings).toBe(5);
    expect(t2.reports).toBe(6);
    expect(readingBase(t2)).toBe('from 5 of 6 reports');
  });

  it('leaves the list itself as a count, which is what it is', () => {
    const b = analyse(form(), q('D.1'));
    expect(b.percent).toBeUndefined();
    expect(b.numeric?.sum).toBe(3100);
  });
});

/**
 * The same form, numbered as the IEC numbers a polling station.
 *
 * Five digits of centre and one or two of stream: 02001 is a school and
 * 020011, 020012 and 020013 are the three streams inside it. The name
 * is typed, and is spelled two ways here for the one centre, which is
 * why the centre is read off the number instead.
 */
const NUMBERED = [
  ['STO', '', '', 'Banjul', 'Banjul South', '', 'Crab Island School', '020011', 'Urban', '', '', '', '', '', '3'],
  ['STO', '', '', 'Banjul', 'Banjul South', '', 'Crab Island School', '020012', 'Urban', '', '', '', '', '', '3'],
  ['STO', '', '', 'Banjul', 'Banjul South', '', 'Crab island school', '020013', 'Urban', '', '', '', '', '', '4'],
  ['LTO', '', '', 'Kanifing', '', 'Bakau', 'Bakau Lower Basic', '031021', 'Rural', '', '', '', '', '', '3'],
  // The same number typed twice, which is two visits: whether the two
  // are one report is a question about the rest of their fields.
  ['LTO', '', '', 'Kanifing', '', 'Bakau', 'Bakau Lower Basic', '031021', 'Rural', '', '', '', '', '', '4'],
  // A centre of ten streams or more, so the stream is two digits.
  ['LTO', '', '', 'Kanifing', '', 'Bakau', 'Bakau Lower Basic', '0310210', 'Rural', '', '', '', '', '', '3'],
];

const numbered = () => {
  const table = toTable([HEADER, ...NUMBERED]);
  return buildDataset(table, inferSchema(table));
};

describe('polling centres, and the stations inside them', () => {
  it('reads the first five digits of the station number as its centre', () => {
    expect(centreOf('020011')).toBe('02001');
    // Ten streams or more, so the stream is two digits and the centre
    // is still the first five.
    expect(centreOf('0310210')).toBe('03102');
  });

  it('counts the centres a team walked and the stations it observed', () => {
    // Two centres - one school and one - and six visits between them,
    // two of them to a stream that was filed on twice. The number says
    // which building a report came from; whether two reports are one
    // report is not a question a station number can answer.
    expect(centresObserved(numbered())).toBe(2);
    expect(stationsObserved(numbered())).toBe(6);
  });

  it('counts the centre off the number and never off the typed name', () => {
    // "Crab Island School" and "Crab island school" are one centre by
    // number and two by typing, and a centre count drawn from typing is
    // a count of spellings.
    expect(centresObserved(numbered())).toBe(2);
  });

  it('says nothing where the number holds no stream to read', () => {
    // This form numbers its stations "BA-001": there is no centre
    // inside that, and a figure read off it would be the station count
    // under another name.
    expect(centresObserved(form())).toBeNull();
  });

  it('prints both figures even where they are equal', () => {
    /*
     * Every station in a building of its own is a finding about the
     * deployment - a different day's work from thirteen streams in
     * five schools - and the pair is the only way the page says so.
     * This is where the tile parts company with the reports tile,
     * which is equal to the stations by the way the form is filled.
     */
    const apart = NUMBERED.map((r, i) => {
      const row = [...r];
      row[7] = `20${i + 10}11`;
      return row;
    });
    const table = toTable([HEADER, ...apart]);
    const ds = buildDataset(table, inferSchema(table));
    expect(centresObserved(ds)).toBe(6);
    expect(stationsObserved(ds)).toBe(6);
  });

  it('puts both figures on the coverage page, and only where they differ', async () => {
    const page = async (ds: ReturnType<typeof form>): Promise<string> => {
      const deck = buildDeck(ds, undefined, {
        selection: { ...defaultSelection(ds, 'Polling day'), maps: false, questions: [] },
        includeMaps: false,
      });
      const buf = (await deck.write({ outputType: 'nodebuffer' })) as Buffer;
      const zip = await JSZip.loadAsync(buf);
      return zip.files['ppt/slides/slide2.xml']!.async('string');
    };
    const both = await page(numbered());
    expect(both).toContain('Polling centres visited');
    expect(both).toContain('Polling stations visited');
    expect(await page(form())).not.toContain('Polling centres visited');
  });
});

describe('the figures a coverage page carries', () => {
  it('counts a station for every report that names one', () => {
    expect(stationsObserved(form())).toBe(5);
  });

  it('finds what kind of place was observed', () => {
    expect(stationTypeQuestion(form())?.code).toBe('B.5');
  });

  /*
   * And the tiles carrying them are the height of their own text.
   *
   * They were a flat 1.25in, or 1.05 where they wrapped to a second
   * row, with a 42pt figure inside: seven tiles on the opening form
   * came to 2.84in of the 6.7in the page has and left the three charts
   * below them 3.56in. The front page is read for the figures and for
   * the charts both.
   */
  it('sizes a tile to the caption and the figure in it, and no more', async () => {
    const page = await coverageSlide();
    const boxes = [...page.matchAll(/<a:off x="(\d+)" y="(\d+)"\/><a:ext cx="(\d+)" cy="(\d+)"\/>/g)]
      .map((m) => ({ y: Number(m[2]) / EMU, h: Number(m[4]) / EMU }))
      // The group's own empty frame comes first in every slide.
      .filter((b) => b.h > 0);
    // The tile, then the caption and the figure drawn on it.
    const [tile, caption, figure] = boxes;
    expect(caption!.y - tile!.y).toBeCloseTo(0.08, 2);
    expect(figure!.y).toBeCloseTo(caption!.y + caption!.h, 2);
    expect(tile!.y + tile!.h - (figure!.y + figure!.h)).toBeCloseTo(0.06, 2);
  });

  it('gives the charts below the tiles more of the page than the tiles take', async () => {
    const page = await coverageSlide();
    const frame = /<p:graphicFrame>[\s\S]*?<a:off x="\d+" y="(\d+)"\/><a:ext cx="\d+" cy="(\d+)"\/>/.exec(
      page,
    )!;
    expect(Number(frame[2]) / EMU).toBeGreaterThan(Number(frame[1]) / EMU);
  });
});

const EMU = 914400;

/** The deck's front page, which is slide 2: the cover comes first. */
async function coverageSlide(): Promise<string> {
  const ds = form();
  const deck = buildDeck(ds, undefined, {
    selection: { ...defaultSelection(ds, 'Opening'), maps: false, questions: [] },
    includeMaps: false,
  });
  const buf = (await deck.write({ outputType: 'nodebuffer' })) as Buffer;
  const zip = await JSZip.loadAsync(buf);
  return zip.files['ppt/slides/slide2.xml']!.async('string');
}
