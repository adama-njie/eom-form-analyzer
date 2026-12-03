import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { buildDataset } from './analyse';
import { buildDeck } from './pptx';
import { inferSchema, toTable } from './schema';
import { defaultSelection, questionKey } from './selection';

/*
 * The 2026 campaign is contested by eight parties, and the mission observes
 * eight Local Government Areas. Both comparisons on a question's page are
 * therefore eight rows long, which is what broke the page: PowerPoint drops
 * every other category name when the chart is too short for them, silently,
 * so "by Party" named four of the eight and a reader had no way of telling
 * that apart from a form four of them never answered.
 */
const PARTIES = [
  'NPP - Barrow',
  'UDP - Darboe',
  'UNITE - Bensouda',
  'Independent - Gibba',
  'Independent - Touray',
  'Independent - Darbo',
  'Other',
  'PAP - Manneh',
];
const AREAS = [
  'Banjul',
  'Kanifing',
  'Brikama',
  'Kerewan',
  'Mansa Konko',
  'Kuntaur',
  'Janjanbureh',
  'Basse',
];

function campaign(parties: string[], areas: string[]) {
  const header = [
    'A.2 Local Government Area (LGA)',
    'B.4 Which candidate/party/coalition organised this event',
    'C.7 Any indication that people are pressured or incentivised to attend?',
  ];
  const rows: string[][] = [];
  areas.forEach((area, i) => {
    parties.forEach((party, j) => {
      rows.push([area, party, (i + j) % 3 === 0 ? 'Yes' : 'No']);
    });
  });
  const table = toTable([header, ...rows]);
  return buildDataset(table, inferSchema(table));
}

async function chartsFor(parties: string[], areas: string[]): Promise<string[]> {
  const ds = campaign(parties, areas);
  const q = ds.questions.find((x) => x.code === 'C.7')!;
  const deck = buildDeck(ds, undefined, {
    selection: {
      ...defaultSelection(ds, 'Campaign report'),
      maps: false,
      questions: [questionKey(q)],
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
 * The comparison chart whose categories are these names.
 *
 * Stacked counts, which is what a comparison is: the coverage slide counts
 * the reports from each area too, in a plain bar chart, and the shares page
 * stacks the same areas to 100%.
 */
function chartNaming(xmls: string[], names: string[]): string | undefined {
  return xmls.find(
    (x) =>
      x.includes('<c:grouping val="stacked"/>') &&
      names.every((n) => x.includes(`<c:v>${n}</c:v>`)),
  );
}

describe('a comparison names every party and every area', () => {
  it('puts all eight of each on the question page', async () => {
    const xmls = await chartsFor(PARTIES, AREAS);
    expect(chartNaming(xmls, PARTIES), 'every party is a category').toBeDefined();
    expect(chartNaming(xmls, AREAS), 'every area is a category').toBeDefined();
  });

  it('tells PowerPoint to print every one of them', async () => {
    const xmls = await chartsFor(PARTIES, AREAS);
    const party = chartNaming(xmls, PARTIES)!;
    // Left to itself PowerPoint prints as many as it thinks will fit.
    expect(party).toContain('<c:tickLblSkip val="1"/>');
  });

  it('gives each of them a column of its own, with its own key', async () => {
    const xmls = await chartsFor(PARTIES, AREAS);
    const party = chartNaming(xmls, PARTIES)!;
    const area = chartNaming(xmls, AREAS)!;
    // Side by side, a key over the left-hand chart says nothing about the
    // right-hand one, so both carry one.
    expect(party).toContain('<c:legend>');
    expect(area).toContain('<c:legend>');
  });

  it('leaves a shorter pair stacked under one key', async () => {
    const xmls = await chartsFor(PARTIES.slice(0, 3), AREAS.slice(0, 3));
    const party = chartNaming(xmls, PARTIES.slice(0, 3))!;
    const area = chartNaming(xmls, AREAS.slice(0, 3))!;
    expect(party).toContain('<c:legend>');
    expect(area).not.toContain('<c:legend>');
  });
});
