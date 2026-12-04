import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { buildDataset } from './analyse';
import { buildDeck } from './pptx';
import { inferSchema, toTable } from './schema';
import { defaultSelection, questionKey } from './selection';
import { CONTENT } from './layout';
import { COLUMN_MIN, LABEL_MIN, TYPE } from './theme';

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

function campaign(
  parties: string[],
  areas: string[],
  answer: (i: number, j: number) => string = (i, j) => ((i + j) % 3 === 0 ? 'Yes' : 'No'),
) {
  const header = [
    'A.2 Local Government Area (LGA)',
    'B.4 Which candidate/party/coalition organised this event',
    'C.7 Any indication that people are pressured or incentivised to attend?',
  ];
  const rows: string[][] = [];
  areas.forEach((area, i) => {
    parties.forEach((party, j) => {
      rows.push([area, party, answer(i, j)]);
    });
  });
  const table = toTable([header, ...rows]);
  return buildDataset(table, inferSchema(table));
}

async function partsFor(
  parties: string[],
  areas: string[],
  answer?: (i: number, j: number) => string,
): Promise<{ charts: string[]; slides: string[] }> {
  const ds = campaign(parties, areas, answer);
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
  const read = (re: RegExp) =>
    Promise.all(
      Object.keys(zip.files)
        .filter((f) => re.test(f))
        .map((f) => zip.files[f]!.async('string')),
    );
  return {
    charts: await read(/ppt\/charts\/chart\d+\.xml$/),
    slides: await read(/ppt\/slides\/slide\d+\.xml$/),
  };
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

/** Every placed frame on a slide, in inches. */
function frames(xml: string): { x: number; y: number; w: number; h: number }[] {
  const out: { x: number; y: number; w: number; h: number }[] = [];
  const re = /<p:graphicFrame>[\s\S]*?<a:off x="(-?\d+)" y="(-?\d+)"\/><a:ext cx="(\d+)" cy="(\d+)"/g;
  let m = re.exec(xml);
  while (m) {
    const [x, y, w, h] = m.slice(1, 5).map((v) => Number(v) / 914400);
    out.push({ x: x!, y: y!, w: w!, h: h! });
    m = re.exec(xml);
  }
  return out;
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

  it('gives each of them the chart height its name needs', async () => {
    const { slides } = await partsFor(PARTIES, AREAS);
    const page = slides.find((x) => x.includes('<a:t>by Party</a:t>'))!;
    expect(page, 'the question page is in the deck').toBeDefined();
    // The two comparisons are the frames in the right-hand column.
    const pair = frames(page).filter((f) => f.x > CONTENT.w / 2);
    expect(pair.length, 'the pair is stacked in one column').toBe(2);
    for (const f of pair) {
      expect(f.h / 8, `${f.h.toFixed(2)}in holds eight names`).toBeGreaterThanOrEqual(
        (TYPE.category * 1.6) / 72,
      );
    }
  });

  it('keeps one key for the pair, off the charts', async () => {
    const { charts, slides } = await partsFor(PARTIES, AREAS);
    const party = chartNaming(charts, PARTIES)!;
    const area = chartNaming(charts, AREAS)!;
    // A key over the top chart would cost the bars the height the names
    // need, and the two charts share their colours, so it is drawn once as
    // the slide's own, on the first heading's line.
    expect(party).not.toContain('<c:legend>');
    expect(area).not.toContain('<c:legend>');
    const page = slides.find((x) => x.includes('<a:t>by Party</a:t>'))!;
    for (const answer of ['Yes', 'No']) {
      expect(page, `the key names ${answer}`).toContain(`<a:t>${answer}</a:t>`);
    }
  });

  it("leaves a shorter pair under the chart's own key", async () => {
    const xmls = await chartsFor(PARTIES.slice(0, 3), AREAS.slice(0, 3));
    const party = chartNaming(xmls, PARTIES.slice(0, 3))!;
    const area = chartNaming(xmls, AREAS.slice(0, 3))!;
    // Three rows apiece leave room for it, and PowerPoint's own legend
    // follows the chart if the briefing team edits it.
    expect(party).toContain('<c:legend>');
    expect(area).not.toContain('<c:legend>');
  });
});

describe('the share on a 100% stacked column', () => {
  it('is written by the tool and not by PowerPoint', async () => {
    const { charts, slides } = await partsFor(PARTIES, AREAS, () => 'No');
    // The whole page is one answer, so every column is "100%" - the
    // figure PowerPoint wrapped onto three lines inside a column an
    // inch wide, having given the label a text box a third of that.
    const page = slides.find((x) => x.includes('<a:t>By party</a:t>'));
    expect(page, 'the shares page is in the deck').toBeDefined();
    expect(page).toContain('<a:t>100%</a:t>');

    const stacked = charts.filter((x) => x.includes('<c:grouping val="percentStacked"/>'));
    expect(stacked.length, 'the shares page draws stacked columns').toBeGreaterThan(0);
    for (const x of stacked) {
      expect(x, 'the chart writes no value of its own').toContain('<c:showVal val="0"/>');
    }
  });

  /** The size of each "100%" on the page, in the order it is drawn. */
  const figureSizes = (page: string) =>
    page
      .split('<a:r>')
      .filter((run) => run.includes('<a:t>100%</a:t>'))
      .map((run) => Number(/sz="(\d+)"/.exec(run)?.[1] ?? 0));

  it('is one size in a panel, and sized to the columns of that panel', async () => {
    // Parties of a dozen characters apiece: the names are turned, and
    // what they leave the eight columns is narrower than the national
    // column beside them.
    const parties = PARTIES.map((p) => `${p.slice(0, 10)} ${p.length}`);
    const { slides } = await partsFor(parties, AREAS, () => 'No');
    const page = slides.find((x) => x.includes('<a:t>By party</a:t>'))!;
    // The panels are drawn in order - the nation, the eight parties,
    // the eight areas - so the sizes come off the page in that order.
    const sizes = figureSizes(page);
    expect(sizes.length, 'the figures are on the page').toBeGreaterThan(0);
    // Sized to its own segment, the national column came out at 20pt
    // beside a panel of eight at 15; sized to its own text, "100%" came
    // out smaller than the "19%" beneath it. A panel writes one size.
    const runs = sizes.filter((pt, i) => pt !== sizes[i - 1]);
    expect(runs.length, 'a panel writes one size').toBeLessThanOrEqual(3);
    expect(runs[0], 'the nation has room for a data label').toBe(LABEL_MIN * 100);
    expect(runs[1], 'eight parties leave a column that has not').toBeLessThan(LABEL_MIN * 100);
    for (const pt of sizes) expect(pt).toBeGreaterThanOrEqual(COLUMN_MIN * 100);
  });

  it('is left off a panel whose columns are narrower than the floor', async () => {
    // "Independent - Touray" turned through 45 degrees hangs a long way
    // left of its own column, and the chart is given that room so that
    // the renderer does not take it from the columns itself. What is
    // left is too narrow for a figure anyone could read.
    const { slides } = await partsFor(PARTIES, AREAS, () => 'No');
    const page = slides.find((x) => x.includes('<a:t>By party</a:t>'))!;
    expect(figureSizes(page).length, 'the nation and the areas, not the parties').toBe(
      1 + AREAS.length,
    );
  });

  it('is on every segment the column has room for', async () => {
    const { slides } = await partsFor(PARTIES, AREAS, (i, j) => ((i + j) % 2 === 0 ? 'Yes' : 'No'));
    const page = slides.find((x) => x.includes('<a:t>By party</a:t>'))!;
    // Half and half, in every panel: the national column, eight
    // parties and eight areas, each carrying both figures.
    const fifties = page.match(/<a:t>50%<\/a:t>/g) ?? [];
    expect(fifties.length).toBe((1 + PARTIES.length + AREAS.length) * 2);
  });
});
