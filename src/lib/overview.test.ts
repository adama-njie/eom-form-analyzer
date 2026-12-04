import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { buildDeck, labelBand } from './pptx';
import { defaultSelection, exportableQuestions, mapKindFor, questionKey } from './selection';
import {
  analyse,
  buildDataset,
  displayCounts,
  poorLabels,
  poorReports,
  rateByPlace,
  ratingByHour,
  sectionOverviews,
  sharesAcross,
  teamQuestion,
  teamReports,
  type SharePanel,
} from './analyse';
import { inferSchema, toTable } from './schema';

/**
 * A polling-day form with a section asked the same way throughout, which is
 * what most of the form is: ten questions answered Yes or No, five scored
 * against one legend, and the teams asked for once per team type.
 */
const HEADER = [
  'A.1 Team number - LTO',
  'A.1 Team number - STO',
  'B.1 Polling station administrative area',
  'B.5 Polling station type',
  'F.1 Is the PS layout adequate to conduct the poll?',
  'F.2 Does the PS layout ensure the secrecy of the vote?',
  'F.3 Is the PS overcrowded?',
  '4=Very good  3=Good  2=Bad  1=Very bad',
  'J.1 The overall conduct of the voting in this PS was',
  'J.2 General environment',
  'J.3 Polling staff overall performance',
];

const ROWS = [
  ['LTO 01', '', 'Banjul', 'Urban', 'Yes', 'Yes', 'No', '', '3', '3', '4'],
  ['', 'STO 02', 'Banjul', 'Urban', 'Yes', 'No', 'No', '', '4', '3', '3'],
  ['LTO 01', '', 'Kanifing', 'Rural', 'No', 'Yes', 'No', '', '2', '2', '3'],
  ['', 'STO 01', 'Kanifing', 'Urban', 'Yes', 'Yes', 'No', '', '3', '4', '4'],
  ['LTO 02', '', 'Basse', 'Rural', 'Yes', 'Yes', 'No', '', '4', '3', '3'],
  ['', 'STO 02', 'Basse', 'Rural', 'Yes', 'No', 'No', '', '3', '3', '2'],
];

function form() {
  const table = toTable([HEADER, ...ROWS]);
  return buildDataset(table, inferSchema(table));
}

const q = (code: string) => form().questions.find((x) => x.code === code)!;

/** The deck's slides, in order, as text. Maps need a browser; these do not. */
async function slides(coverage = false): Promise<string[]> {
  const ds = form();
  const deck = buildDeck(ds, undefined, {
    selection: {
      ...defaultSelection(ds, 'test'),
      coverage,
      ratings: false,
      questions: exportableQuestions(ds).map(questionKey),
    },
    includeMaps: false,
  });
  const buf = (await deck.write({ outputType: 'nodebuffer' })) as Buffer;
  const zip = await JSZip.loadAsync(buf);
  return Promise.all(
    Object.keys(zip.files)
      .filter((f) => /ppt\/slides\/slide\d+\.xml$/.test(f))
      .sort((a, b) => Number(/(\d+)/.exec(a)![1]) - Number(/(\d+)/.exec(b)![1]))
      .map((f) => zip.files[f]!.async('string')),
  );
}

/** The deck's charts, which are parts of their own, not slide text. */
async function charts(): Promise<string[]> {
  const ds = form();
  const deck = buildDeck(ds, undefined, {
    selection: {
      ...defaultSelection(ds, 'test'),
      coverage: false,
      ratings: false,
      questions: exportableQuestions(ds).map(questionKey),
    },
    includeMaps: false,
  });
  const buf = (await deck.write({ outputType: 'nodebuffer' })) as Buffer;
  const zip = await JSZip.loadAsync(buf);
  return Promise.all(
    Object.keys(zip.files)
      .filter((f) => /ppt\/charts\/chart\d+\.xml$/.test(f))
      .map((f) => zip.files[f]!.async('string')),
  );
}

/**
 * Each slide with the text of the charts it draws.
 *
 * The section's own page carries no heading - the question codes on it
 * say which section it is - so there is nothing on the slide itself to
 * find it by. Its questions are on it as a chart's categories, which
 * are a part of their own, and the question's own page has the same
 * words as slide text.
 */
async function pages(): Promise<string[]> {
  const ds = form();
  const deck = buildDeck(ds, undefined, {
    selection: {
      ...defaultSelection(ds, 'test'),
      coverage: false,
      ratings: false,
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
    names.map(async (f) => {
      const n = /slide(\d+)\.xml/.exec(f)![1]!;
      const rels = await zip.files[`ppt/slides/_rels/slide${n}.xml.rels`]!.async('string');
      const charts = [...rels.matchAll(/charts\/(chart\d+\.xml)/g)].map((m) => m[1]!);
      const parts = await Promise.all(
        charts.map((c) => zip.files[`ppt/charts/${c}`]!.async('string')),
      );
      return parts.join('');
    }),
  );
}

describe('the deck a section makes', () => {
  it('opens a section with the page that holds all of it', async () => {
    const texts = await slides();
    const drawn = await pages();
    // The section's page has the question as a chart category; the
    // question's own page has it as the slide's own title.
    const page = drawn.findIndex((x) => x.includes('F.1 Is the PS layout'));
    expect(page).toBeGreaterThan(0);
    expect(texts.findIndex((x) => x.includes('F.1 Is the PS layout'))).toBeGreaterThan(page);
  });

  it('opens on the rating of the day rather than the count of teams', async () => {
    // The size of the deployment is the mission's own figure, and the
    // chart lower down the slide - which is a chart part rather than text
    // on the slide - names every team that filed.
    const texts = await slides(true);
    const page = texts.find((x) => x.includes('Reports'))!;
    expect(page).toContain('J.1 good or very good');
    expect(page).not.toContain('>Teams<');
  });

  it('draws the teams as a chart per team type', async () => {
    const texts = await slides();
    const page = texts.find((x) => x.includes('A.1 Team number'))!;
    expect(page).toContain('>LTO<');
    expect(page).toContain('>STO<');
  });
});

describe('the teams that filed the reports', () => {
  it('is one chart per team type, not sixty bars on one axis', () => {
    const ds = form();
    expect(teamQuestion(ds)?.code).toBe('A.1');
    const panels = teamReports(ds);
    expect(panels.map((p) => p.label)).toEqual(['LTO', 'STO']);
  });

  it('shows every team the mission deployed, with the reports each filed', () => {
    const panels = teamReports(form());
    expect(panels[0]!.counts.map((c) => [c.label, c.n])).toEqual([
      ['LTO 01', 2],
      ['LTO 02', 1],
      ['LTO 03', 0],
      ['LTO 04', 0],
      ['LTO 05', 0],
      ['LTO 06', 0],
      ['LTO 07', 0],
      ['LTO 08', 0],
    ]);
  });

  it('keeps a team that filed and is not on the roster', () => {
    // "STO 01" is not how this mission numbers its short-term teams,
    // and a report from it is still a report: a roster that swallowed
    // one would be worse than a roster that is out of date.
    const sto = teamReports(form())[1]!;
    expect(sto.counts[0]!.label).toBe('STO 0101');
    expect(sto.counts.slice(-2).map((c) => [c.label, c.n])).toEqual([
      ['STO 01', 1],
      ['STO 02', 2],
    ]);
  });
});

describe('a section on one page', () => {
  it('puts every question asked the same way on one chart', () => {
    const ds = form();
    const f = sectionOverviews(ds, ds.questions).find((o) => o.section === 'F')!;
    expect(f.rows.map((r) => r.question.code)).toEqual(['F.1', 'F.2', 'F.3']);
    expect(f.answers).toEqual(['Yes', 'No']);
  });

  it('keeps a question nobody answered Yes to, which is the one worth seeing', () => {
    /*
     * Keyed on the answers that were actually given, F.3 - answered No on
     * every report - has a set of one and would be split onto a chart of
     * its own. The scale is what makes two questions comparable.
     */
    const ds = form();
    const f = sectionOverviews(ds, ds.questions).find((o) => o.section === 'F')!;
    const overcrowded = f.rows.find((r) => r.question.code === 'F.3')!;
    expect(overcrowded.counts.map((c) => [c.label, c.n])).toEqual([
      ['Yes', 0],
      ['No', 6],
    ]);
    expect(overcrowded.n).toBe(6);
  });

  it('reads a scored section in the words of its own legend, best first', () => {
    // The scale is held worst first, because that is the order it
    // scores in; a chart of it reads the other way round, as the
    // mission's own reference deck draws every one of them.
    const ds = form();
    const j = sectionOverviews(ds, ds.questions).find((o) => o.section === 'J')!;
    expect(j.rows.map((r) => r.question.code)).toEqual(['J.1', 'J.2', 'J.3']);
    expect(j.answers).toEqual(['Very good', 'Good', 'Bad', 'Very bad']);
    expect(ds.questions.find((q) => q.code === 'J.1')?.scale).toEqual([
      'Very bad', 'Bad', 'Good', 'Very good',
    ]);
  });

  it('leaves a section of one or two questions to its own pages', () => {
    // Two rows is a pair of charts that each had room to say more.
    const ds = form();
    expect(sectionOverviews(ds, ds.questions).map((o) => o.section)).toEqual(['F', 'J']);
  });

  it('draws every 100% stacked chart against the whole of its axis', async () => {
    /*
     * PowerPoint scales a value axis to the data unless it is told not
     * to, and it does that on a percent-stacked chart too: a row
     * answered Yes on 95% of reports and No on 5% was drawn as half a
     * bar each, and the National panel of a shares page - one column,
     * so two values - drew 85% as two fifths of the column. The figure
     * written on the segment was right throughout, which is what made
     * it unreadable rather than merely wrong. LibreOffice always drew
     * nought to one, so no render of these pages showed it.
     */
    const xml = await charts();
    const stacked = xml.filter((x) => x.includes('percentStacked'));
    expect(stacked.length).toBeGreaterThan(0);
    for (const chart of stacked) {
      expect(chart).toContain('<c:max val="1"/>');
      expect(chart).toContain('<c:min val="0"/>');
    }
  });
});

describe('a question across the country', () => {
  it('is the whole of what the deck draws for the question', async () => {
    /*
     * The ring that counted the answers, with the same answers stacked
     * across the areas beside it, said what this page says in the one
     * form that cannot be compared between an area of two reports and an
     * area of eighty. Both pages, one after the other, was the briefing
     * reading itself twice.
     */
    const texts = await slides();
    expect(texts.filter((x) => x.includes('F.1 Is the PS layout'))).toHaveLength(1);
  });

  it('gives each panel the room its own names need, so the columns match', () => {
    /*
     * A chart gives its category names the bottom of its own box, so the
     * panel of area names - turned on their side, because they do not fit
     * side by side - drew columns shorter than the one headed National
     * beside it, and the two were read against different scales.
     */
    const panel = (labels: string[]): SharePanel => ({
      title: 'x',
      groups: labels.map((label) => ({ label, n: 1, counts: [] })),
    });
    const level = labelBand(panel(['Rural (5)', 'Urban (4)']), 4);
    expect(level.rotate).toBe(0);
    const turned = labelBand(
      panel(['Banjul (1)', 'Kanifing (1)', 'Mansa Konko (1)', 'Janjanbureh (2)']),
      3,
    );
    expect(turned.rotate).toBe(-45);
    expect(turned.height).toBeGreaterThan(level.height);
  });

  it('carries a legend of its own, so the three panels are one height', async () => {
    // A chart's own legend takes the bottom of its plot area, and the
    // panel that had it drew its columns shorter than the two beside it.
    const texts = await slides();
    const page = texts.find((x) => x.includes('F.1 Is the PS layout'))!;
    expect(page).toContain('<a:t>Yes</a:t>');
    expect(page).toContain('<a:t>No</a:t>');
  });


  it('is the nation, the kind of station, and then each area', () => {
    const shares = sharesAcross(form(), q('F.1'))!;
    // A polling-day form, which reports against the seven regions.
    expect(shares.panels.map((p) => p.title)).toEqual([
      'National',
      'By station type',
      'By region',
    ]);
    expect(shares.answers).toEqual(['Yes', 'No']);
  });

  it('carries the reports each column rests on', () => {
    // A share of one report and a share of eighty are the same height and
    // not the same evidence.
    const shares = sharesAcross(form(), q('F.1'))!;
    const areas = shares.panels[2]!;
    expect(areas.groups.map((g) => [g.label, g.n])).toEqual([
      ['Banjul', 2],
      ['Kanifing', 2],
      ['Basse', 2],
    ]);
    expect(shares.panels[0]!.groups[0]!.n).toBe(6);
  });

  it('gives an area that never said No a No of nought', () => {
    // A stacked column drawn from the answers an area gave puts the wrong
    // colour in the wrong place when an area skipped one of them.
    const shares = sharesAcross(form(), q('F.1'))!;
    const banjul = shares.panels[2]!.groups.find((g) => g.label === 'Banjul')!;
    expect(banjul.counts.map((c) => [c.label, c.n, c.pct])).toEqual([
      ['Yes', 2, 100],
      ['No', 0, 0],
    ]);
  });

  it('writes the base above the column rather than into its name', () => {
    /*
     * "Mansa Konko (1)" is half again as long as "Mansa Konko", and the
     * names are what decides how much of the slide is left for the
     * columns. The figure is still on the page, over the column it
     * belongs to.
     */
    const shares = sharesAcross(form(), q('F.1'))!;
    expect(shares.panels[2]!.groups.map((g) => g.label)).toEqual([
      'Banjul',
      'Kanifing',
      'Basse',
    ]);
    const wide = labelBand(shares.panels[2]!, 9);
    expect(wide.rotate).toBe(0);
  });

  it('is on the page as its own figure over each column', async () => {
    const texts = await slides();
    const page = texts.find((x) => x.includes('F.1 Is the PS layout'))!;
    // Six reports nationally, two in each of the three areas.
    expect(page).toContain('<a:t>6</a:t>');
    expect(page).toContain('<a:t>2</a:t>');
    expect(page).not.toContain('National (6)');
  });

  it('sets the plot area by hand, so no panel loses height to its names', async () => {
    /*
     * Left to fit itself, a chart takes the room its category names need
     * out of its own plot area, and the panel of turned area names drew
     * columns shorter than the one headed National beside it. The plot
     * area is therefore stated: the same rectangle in every panel,
     * whatever the names below it do.
     */
    const manual = (await charts()).filter((x) => x.includes('<c:manualLayout>'));
    expect(manual.length).toBeGreaterThanOrEqual(3);
    const heights = new Set(manual.map((x) => /<c:h val="([\d.]+)"/.exec(x)![1]));
    expect(heights.size).toBe(1);
    expect(manual[0]).toContain('<c:layoutTarget val="inner" />');
  });

  it('is not drawn for the question that names the area itself', () => {
    expect(sharesAcross(form(), q('B.1'))).toBeNull();
  });
});

/**
 * A section asked on one scale, where one question reached the bottom of
 * it and the others did not, and a Yes/No question the form also offers
 * N/A on.
 */
const G_HEADER = [
  'B.1 Polling station administrative area',
  'G.1 Did the polling staff check the voter cards?',
  'G.2 Was the voter list marked next to the name?',
  'G.3 Was the name called out?',
  'G.8 Were the bells audible?',
  'G.11 Are duty certificate voters added to the voter list?',
];

const G_ROWS = [
  ['Banjul', 'Always', 'Always', 'Mostly', 'Mostly', 'Yes'],
  ['Banjul', 'Mostly', 'Mostly', 'Always', 'Never', 'N/A'],
  ['Kanifing', 'Always', 'Sometimes', 'Mostly', 'Always', 'N/A'],
  ['Basse', 'Mostly', 'Always', 'Always', 'Mostly', 'No'],
];

function gForm() {
  const table = toTable([G_HEADER, ...G_ROWS]);
  return buildDataset(table, inferSchema(table));
}

describe('a follow-up and the question it follows', () => {
  /** This export writes the F.7.1 block after F.8, as the file has it. */
  const form = () => {
    const table = toTable([
      [
        'B.1 Polling station administrative area',
        'F.7 Is any of the essential material missing?',
        'F.8 Is the voter list missing any pages?',
        'F.7.1 If Yes, please specify:',
        'F.7.1 If Yes, please specify: (Ballot tokens)',
      ],
      ['Banjul', 'Yes', 'No', 'Indelible ink', ''],
      ['Kanifing', 'No', 'No', '', 'Ballot tokens'],
      ['Basse', 'Yes', 'Yes', '', ''],
    ]);
    return buildDataset(table, inferSchema(table));
  };

  it('reads in the order the form numbers them, not the order of the columns', () => {
    // F.7, F.8, then back to F.7.1 met the answers without the question.
    expect(form().questions.map((q) => q.code)).toEqual(['B.1', 'F.7', 'F.7.1', 'F.8']);
  });
});

describe('a scale and the answers nobody gave', () => {
  it('keeps the whole scale, so one odd answer does not split a section', () => {
    /*
     * G.8 is the only question anyone answered Never. Keyed on the
     * points that were used, it was a scale of four beside seven scales
     * of three, so it was dropped from the section's own page - and
     * "Mostly" was a different colour on it, because a point's colour
     * is its position along its own scale.
     */
    const ds = gForm();
    const scales = new Set(
      ds.questions.filter((x) => x.kind === 'ordinal').map((x) => x.scale!.join('|')),
    );
    expect([...scales]).toEqual(['Never|Sometimes|Mostly|Always']);
    const g = sectionOverviews(ds, ds.questions).find((o) => o.section === 'G')!;
    expect(g.rows.map((r) => r.question.code)).toEqual(['G.1', 'G.2', 'G.3', 'G.8']);
  });

  it('keeps a section page to the section’s own questions', () => {
    /*
     * A page headed "Section E" that opens on E.1.2 and jumps to E.4 is
     * three of the section's nine questions, and a reader looking for
     * E.1 on it does not find it. A follow-up keeps its own page.
     */
    const table = toTable([
      ['B.1 Polling station administrative area', 'E.1.2 Were any staff replaced?',
       'E.4 Any unauthorised persons present?', 'E.5 Anyone interfering?'],
      ['Banjul', 'Yes', 'No', 'No'],
      ['Kanifing', 'No', 'Yes', 'No'],
      ['Basse', 'No', 'No', 'Yes'],
    ]);
    const ds = buildDataset(table, inferSchema(table));
    expect(sectionOverviews(ds, ds.questions)).toEqual([]);
  });

  it('counts an answer of N/A, which is not the same as no answer', () => {
    /*
     * The form offers N/A on G.11, and "n/a" used to be read as a blank:
     * two observers who answered it were indistinguishable from two who
     * never reached the question, and the deck printed the question
     * against a base of two out of four.
     */
    const ds = gForm();
    const b = analyse(ds, ds.questions.find((x) => x.code === 'G.11')!);
    expect(b.total.map((c) => [c.label, c.n])).toEqual([
      ['Yes', 1],
      ['No', 1],
      ['N/A', 2],
    ]);
    // The rate is still of the reports that could answer it.
    expect(b.answered).toBe(2);
  });
});

/** A polling-day form that scores the day and records when the observer left. */
function ratedForm() {
  const table = toTable([
    [
      'B.1 Polling station administrative area',
      'B.2 Polling station constituency',
      'B.3 Polling station name',
      'I.1 Time of departure',
      '4=Very good 3=Good 2=Bad 1=Very bad',
      'J.1 The overall conduct of the voting in this PS was',
    ],
    ['Banjul', 'Banjul North', 'Crab Island', '08:10', '', '4'],
    ['Banjul', 'Banjul South', 'Half Die', '08:40', '', '3'],
    ['Kanifing', 'Serrekunda', 'Latrikunda Lower Basic', '11:05', '', '2'],
    ['Kanifing', 'Bakau', 'Bakau Newtown', '11:50', '', '3'],
    ['Basse', 'Basse', 'Manneh Kunda', '16:20', '', '1'],
    ['Basse', 'Basse', 'Basse Upper Basic', '16:30', '', '4'],
  ]);
  return buildDataset(table, inferSchema(table));
}

describe('a rating, read the way a briefing reads it', () => {
  it('charts the scale best first, while scoring it worst first', () => {
    const ds = ratedForm();
    const q = ds.questions.find((x) => x.code === 'J.1')!;
    const b = analyse(ds, q);
    expect(q.scale).toEqual(['Very bad', 'Bad', 'Good', 'Very good']);
    expect(displayCounts(q, b).map((c) => c.label)).toEqual([
      'Very good',
      'Good',
      'Bad',
      'Very bad',
    ]);
    // The mean is read off the scale, which has not moved: 4+3+2+3+1+4.
    expect(b.meanScore).toBeCloseTo(17 / 6, 5);
  });

  it('maps the worse end of the scale, not a pie of all four answers', () => {
    /*
     * Four answers pied across the areas, one or two reports in each,
     * is a page of coloured dots. What a mission wants off a map of a
     * rating is where the day was rated badly.
     */
    const ds = ratedForm();
    const q = ds.questions.find((x) => x.code === 'J.1')!;
    expect(poorLabels(q)).toEqual(['Very bad', 'Bad']);
    expect(mapKindFor(ds, q, analyse(ds, q))).toBe('poor');
    const rates = rateByPlace(ds, q, poorLabels(q));
    expect(rates.find((r) => r.place === 'Kanifing')?.pct).toBe(50);
    expect(rates.find((r) => r.place === 'Banjul')?.pct).toBe(0);
  });

  it('names the stations behind the map, worst first', () => {
    /*
     * A map shades an area and says how much of it was rated badly;
     * the next thing a mission asks is which stations those were.
     */
    const ds = ratedForm();
    const rows = poorReports(ds, ds.questions.find((x) => x.code === 'J.1')!);
    expect(rows.map((r) => [r.rating, r.area, r.station])).toEqual([
      ['Very bad', 'Basse', 'Manneh Kunda'],
      ['Bad', 'Kanifing', 'Latrikunda Lower Basic'],
    ]);
    // The constituency is read from the question, which a polling-day
    // form asks in a column per area.
    expect(rows[0]!.constituency).toBe('Basse');
  });

  it('reads the rating against the hour the observer left', () => {
    const read = ratingByHour(ratedForm(), ratedForm().questions.find((x) => x.code === 'J.1')!)!;
    expect(read.hours.map((h) => [h.label, h.n])).toEqual([
      ['08:00', 2],
      ['11:00', 2],
      ['16:00', 2],
    ]);
    expect(read.answers).toEqual(['Very good', 'Good', 'Bad', 'Very bad']);
    const eleven = read.hours.find((h) => h.label === '11:00')!;
    expect(eleven.counts.map((c) => [c.label, c.n])).toEqual([
      ['Very good', 0],
      ['Good', 1],
      ['Bad', 1],
      ['Very bad', 0],
    ]);
  });
});
