import { describe, expect, it } from 'vitest';
import { analyse, blockPresence, buildDataset, countAverage, placeHead, sharesAcross, stationQuestion } from './analyse';
import { questionFigures } from './pptx';
import { inferSchema, toTable } from './schema';

/**
 * A polling-day form with the two things no chart on these pages says:
 * which stations had no party agent at all, and how many citizen
 * observers there were on average.
 */
const HEADER = [
  'A.2 Region',
  'B.3 Polling station name',
  'B.5 Polling station type',
  'E.2 Polling agents present (NPP)',
  'E.2 Polling agents present (UDP)',
  'E.2 Polling agents present (GDC)',
  'E.2.1 If Yes, which of them objected (NPP)',
  'E.2.1 If Yes, which of them objected (UDP)',
  'E.3 How many citizen observers are present',
  'B.8 Estimated % of female voters',
];

const ROWS = [
  ['Banjul', 'Albion School', 'Urban', 'NPP', 'UDP', '', 'NPP', '', '2', '48'],
  ['Banjul', 'Crab Island', 'Urban', 'NPP', '', '', '', '', '1', '51'],
  ['Kanifing', 'Bakau Lower', 'Urban', '', '', '', '', '', '0', '55'],
  ['Kanifing', 'Serrekunda West', 'Urban', '', '', '', '', '', '3', '44'],
  ['Brikama', 'Busumbala', 'Rural', 'NPP', 'UDP', 'GDC', '', 'UDP', '4', '47'],
  ['Brikama', 'Kansala', 'Rural', '', '', '', '', '', '2', '52'],
];

function form(): ReturnType<typeof buildDataset> {
  const table = toTable([HEADER, ...ROWS]);
  return buildDataset(table, inferSchema(table));
}

describe('a tick box per party', () => {
  it('says how many reports ticked none of them', () => {
    /*
     * A tick box per party says what share of stations each party's
     * agent was at and never says what share had one at all, which on
     * "polling agents present" is the finding: a station nobody was
     * watching is the thing a briefing is read for.
     */
    const ds = form();
    const p = blockPresence(ds, ds.questions.find((x) => x.code === 'E.2')!)!;
    expect([p.reports, p.any, p.none]).toEqual([6, 3, 3]);
  });

  it('writes both figures against the reports, not against the ticks', () => {
    const ds = form();
    const qq = ds.questions.find((x) => x.code === 'E.2')!;
    expect(questionFigures(ds, qq, analyse(ds, qq), undefined)).toEqual([
      ['At least one of these', '3 of 6 (50%)'],
      ['None of these', '3 of 6 (50%)'],
    ]);
  });

  it('leaves a follow-up block out of it', () => {
    /*
     * "E.2.1 If Yes, which of them objected" is asked only of the
     * reports that had an agent to object, so "none of these" on it
     * would be counted against a base the question never reached.
     */
    const ds = form();
    expect(blockPresence(ds, ds.questions.find((x) => x.code === 'E.2.1')!)).toBeNull();
  });
});

describe('a question that counts something', () => {
  it('states the mean and the total the composition cannot', () => {
    // 2, 1, 0, 3, 4 and 2 citizen observers: twelve across six reports.
    const ds = form();
    const qq = ds.questions.find((x) => x.code === 'E.3')!;
    const avg = countAverage(qq, analyse(ds, qq))!;
    expect([avg.total, avg.n]).toEqual([12, 6]);
    expect(avg.mean).toBeCloseTo(2);
    expect(questionFigures(ds, qq, analyse(ds, qq), undefined)).toEqual([
      ['Mean per report', '2.0'],
      ['Total counted', '12'],
    ]);
  });

  it('states the mean of a count the form asks as part of another count', () => {
    /*
     * "E.1.1 How many of the polling staff are female" is drawn as a
     * share of the staff observed - 11 of 25 - and the share is true of
     * the whole deployment and says nothing about one polling station.
     * How many women were standing in one is the mission's next
     * question, and the answers behind the share are headcounts. The
     * total is named for what it counts, because the page already
     * writes the whole over every column.
     */
    const ds = staffed();
    const qq = ds.questions.find((x) => x.code === 'E.1.1')!;
    const b = analyse(ds, qq);
    expect(b.percent?.counted).toEqual({ part: 11, whole: 25 });
    expect(countAverage(qq, b)!.mean).toBeCloseTo(11 / 5);
    expect(questionFigures(ds, qq, b, undefined)).toEqual([
      ['Mean per report', '2.2'],
      ['Total female', '11'],
    ]);
  });

  it('says nothing of the sort about a question asked as a percentage', () => {
    // A mean of the estimates is what that question already draws, and
    // summing them would total nothing that exists.
    const ds = form();
    const qq = ds.questions.find((x) => x.code === 'B.8')!;
    expect(countAverage(qq, analyse(ds, qq))).toBeNull();
    expect(questionFigures(ds, qq, analyse(ds, qq), undefined)).toEqual([]);
  });
});

/** A form that counts the staff, and the women among them. */
function staffed(): ReturnType<typeof buildDataset> {
  const table = toTable([
    ['A.2 Region', 'E.1 How many polling staff members are present', 'E.1.1 How many of the polling staff are female'],
    ['Banjul', '5', '2'],
    ['Banjul', '5', '3'],
    ['Kanifing', '4', '1'],
    ['Kanifing', '6', '4'],
    ['Brikama', '5', '1'],
  ]);
  return buildDataset(table, inferSchema(table));
}

describe('a count one report wrote most of', () => {
  it('prints the answer that set the mean beside it', () => {
    /*
     * The closing form's E.3 was answered 0, 1, 2, 3, 4 and 678: a mean
     * of 86.9 citizen observers per polling station, which is a figure
     * a mission would repeat in public and which no station in the file
     * saw. The mean is what was asked for, so it stands and the answer
     * behind it is printed next to it.
     */
    const header = ['A.2 Region', 'E.3 How many citizen observers are present'];
    const values = ['0', '1', '2', '3', '4', '678'];
    const table = toTable([
      header,
      ...values.map((v, i) => [['Banjul', 'Basse', 'Brikama'][i % 3]!, v]),
    ]);
    const ds = buildDataset(table, inferSchema(table));
    const qq = ds.questions.find((x) => x.code === 'E.3')!;
    const b = analyse(ds, qq);
    expect(countAverage(qq, b)!.outlier).toBe(true);
    expect(questionFigures(ds, qq, b, undefined)).toEqual([
      ['Mean per report', '114.7'],
      ['Highest answer', '678'],
      ['Total counted', '688'],
    ]);
  });

  it('says nothing of the sort where the answers are of a size', () => {
    const header = ['A.2 Region', 'E.3 How many citizen observers are present'];
    const table = toTable([
      header,
      ...['2', '3', '4', '2', '3', '4'].map((v, i) => [
        ['Banjul', 'Basse', 'Brikama'][i % 3]!,
        v,
      ]),
    ]);
    const ds = buildDataset(table, inferSchema(table));
    const qq = ds.questions.find((x) => x.code === 'E.3')!;
    expect(countAverage(qq, analyse(ds, qq))!.outlier).toBe(false);
  });
});

describe('a count split by the kind of station', () => {
  it('counts an answer in the band the rest of the page draws', () => {
    /*
     * Tallied as it was written, "678" is not one of the labels the
     * page draws and fell out of the column altogether: the station
     * type panel said no station had four or more citizen observers
     * while the national column beside it said three did.
     */
    const header = [
      'A.2 Region',
      'B.5 Polling station type',
      'E.3 How many citizen observers are present',
    ];
    const rows = [
      ['Banjul', 'Urban', '0'],
      ['Basse', 'Urban', '1'],
      ['Brikama', 'Rural', '2'],
      ['Banjul', 'Rural', '3'],
      ['Basse', 'Rural', '5'],
      ['Brikama', 'Rural', '678'],
    ];
    const table = toTable([header, ...rows]);
    const ds = buildDataset(table, inferSchema(table));
    const qq = ds.questions.find((x) => x.code === 'E.3')!;
    const panel = sharesAcross(ds, qq)!.panels.find((p) => p.title === 'By station type')!;
    const rural = panel.groups.find((g) => g.label === 'Rural')!;
    expect(rural.counts.find((c) => c.label === '5 or more')!.n).toBe(2);
    expect(rural.n).toBe(4);
  });
});

describe('a count answered across a wide spread', () => {
  it('gathers the tail where the tail is one, and keeps the shares page', () => {
    /*
     * The opening form's E.3 was answered 0, 1, 2, 3, 4, 5, 6, 9 and
     * 20 - nine answers, every one of them a handful of people
     * standing in a polling station. Capped at eight distinct answers
     * the tail was refused and the question was drawn as "0 to 4", "5
     * to 9", "20 to 24", which is the one shape these bands are not
     * for, and it lost the shares page altogether.
     */
    const header = ['A.2 Region', 'E.3 How many citizen observers are present'];
    const values = ['0', '1', '2', '3', '4', '5', '6', '9', '20', '1', '2', '0'];
    const table = toTable([
      header,
      ...values.map((v, i) => [['Banjul', 'Basse', 'Brikama'][i % 3]!, v]),
    ]);
    const ds = buildDataset(table, inferSchema(table));
    const qq = ds.questions.find((x) => x.code === 'E.3')!;
    expect(analyse(ds, qq).total.map((c) => c.label)).toEqual([
      '0',
      '1',
      '2',
      '3',
      '4 or more',
    ]);
    expect(sharesAcross(ds, qq)).not.toBeNull();
  });
});

describe('the place a report was filed from', () => {
  it("reads the collation form's location, and heads the column with it", () => {
    /*
     * "B.2 Collation centre location" is the only thing that form says
     * about where a report came from, so without it the table under
     * section G named the area and nothing else - two rows reading
     * "Banjul" and "Janjanbureh", which is a list of regions rather
     * than of the centres the mission went to.
     */
    const header = [
      'B.1 Collation centre area',
      'B.2 Collation centre location',
      'G.1 How would you rate the collation process?',
    ];
    const table = toTable([
      header,
      ['Banjul', 'Banjul City Council', 'Very bad'],
      ['Basse', 'Basse Area Council', 'Good'],
    ]);
    const ds = buildDataset(table, inferSchema(table));
    const place = stationQuestion(ds)!;
    expect(place.code).toBe('B.2');
    expect(placeHead(place)).toBe('Collation centre');
  });

  it('heads it "Place" where the question will not shorten to a heading', () => {
    expect(placeHead(null)).toBe('Place');
  });
});
