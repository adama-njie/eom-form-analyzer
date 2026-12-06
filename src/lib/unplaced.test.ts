import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import {
  AREA_NOT_IDENTIFIED,
  AREA_NOT_STATED,
  analyse,
  areaGroups,
  buildDataset,
  sharesAcross,
} from './analyse';
import { allTables } from './export';
import { inferSchema, toTable } from './schema';
import { buildDeck } from './pptx';
import { areaBreakdown, defaultSelection, exportableQuestions, questionKey } from './selection';

/**
 * A collation form as the observers filled it in.
 *
 * The area question asks for the region and offers seven, and five of
 * these reports answer it with something else: a town, a village, a
 * building, a college, and one that was left empty. The report that
 * answered Yes to D.4 is among them, which is what made this visible -
 * the shares page said somebody had interfered nationally and nowhere in
 * the country.
 */
const HEADER = [
  'B.1 Collation centre region',
  'D.4 Did any of the people present unduly interfere?',
];

const ROWS = [
  ['Banjul', 'No'],
  ['Kanifing', 'No'],
  ['Brikama', 'No'],
  ['Brikama', 'No'],
  ['Basse', 'No'],
  ['Basse', 'No'],
  ['Kerewan', 'No'],
  ['WASSU', 'Yes'],
  ['Gambia college', 'No'],
  ['Sibanor', 'No'],
  ['', 'No'],
];

function form() {
  const table = toTable([HEADER, ...ROWS]);
  return buildDataset(table, inferSchema(table));
}

const d4 = () => {
  const ds = form();
  const q = ds.questions.find((x) => x.code === 'D.4')!;
  return { ds, q, b: analyse(ds, q) };
};

describe('a report the area question could not place', () => {
  it('is still counted somewhere on a comparison by area', () => {
    const { b } = d4();
    const rows = areaGroups(b);
    const counted = rows.reduce(
      (t, g) => t + g.counts.reduce((a, c) => a + c.n, 0),
      0,
    );
    expect(counted).toBe(ROWS.length);
  });

  it('makes the shares page add to the national column beside it', () => {
    const { ds, q, b } = d4();
    const shares = sharesAcross(ds, q, undefined, b)!;
    const national = shares.panels[0]!.groups[0]!.n;
    const areas = shares.panels[shares.panels.length - 1]!;
    expect(areas.groups.reduce((t, g) => t + g.n, 0)).toBe(national);
  });

  it('carries the answer that no region accounted for', () => {
    const { b } = d4();
    // Yes was answered once, by a report filed from "WASSU".
    expect(b.total.find((c) => c.label === 'Yes')!.n).toBe(1);
    const places = Object.entries(b.byArea);
    expect(places.every(([, counts]) => !counts.some((c) => c.label === 'Yes'))).toBe(true);
    const gap = b.unplaced.find((g) => g.label === AREA_NOT_IDENTIFIED)!;
    expect(gap.counts.find((c) => c.label === 'Yes')!.n).toBe(1);
  });

  it('is told apart from a report that named no area at all', () => {
    const { b } = d4();
    expect(b.unplaced.map((g) => g.label)).toEqual([
      AREA_NOT_IDENTIFIED,
      AREA_NOT_STATED,
    ]);
    const counted = (label: string) =>
      b.unplaced.find((g) => g.label === label)!.counts.reduce((t, c) => t + c.n, 0);
    // WASSU, Gambia college and Sibanor; then the one left empty.
    expect(counted(AREA_NOT_IDENTIFIED)).toBe(3);
    expect(counted(AREA_NOT_STATED)).toBe(1);
  });

  it('reads after the places, not among them', () => {
    const { b } = d4();
    expect(areaGroups(b).map((g) => g.label)).toEqual([
      'Banjul',
      'Kanifing',
      'Brikama',
      'Kerewan',
      'Basse',
      AREA_NOT_IDENTIFIED,
      AREA_NOT_STATED,
    ]);
  });

  it('is a column of the question-page comparison too', () => {
    const { q, b } = d4();
    expect(areaBreakdown(q, b)).toContain(AREA_NOT_IDENTIFIED);
  });

  it('is not invented for the area question itself', () => {
    const ds = form();
    const area = ds.questions.find((x) => x.code === 'B.1')!;
    // Never broken down by itself, so there is no gap to report either.
    expect(analyse(ds, area).unplaced).toEqual([]);
  });
});

describe('the exported table of every question', () => {
  it('holds the per-area rows it is opened for', () => {
    const ds = form();
    const rows = allTables(ds);
    const scopes = new Set(rows.slice(5).map((r) => String(r[3])));
    expect(scopes).toContain('Banjul');
    expect(scopes).toContain('Basse');
    expect(scopes).toContain(AREA_NOT_IDENTIFIED);
  });
});

/**
 * A form from two regions, where the shares page is not drawn - three
 * places is what it takes - so the question keeps its counting page, and
 * that page compares the answers across the areas as counts. Those rows
 * have to account for every report too.
 */
const TWO = [
  ['B.1 Collation centre region', 'D.4 Did anyone interfere?'],
  ['Banjul', 'No'],
  ['Banjul', 'No'],
  ['Kanifing', 'No'],
  ['Kanifing', 'Yes'],
  ['Sibanor', 'Yes'],
  ['', 'No'],
];

describe('the counts of a question compared across the areas', () => {
  it('ends on the reports that resolved to no area', async () => {
    const table = toTable(TWO);
    const ds = buildDataset(table, inferSchema(table));
    const deck = buildDeck(ds, undefined, {
      selection: {
        ...defaultSelection(ds, 'test'),
        questions: exportableQuestions(ds).map(questionKey),
      },
      includeMaps: false,
    });
    const buf = (await deck.write({ outputType: 'nodebuffer' })) as Buffer;
    const zip = await JSZip.loadAsync(buf);
    const charts = Object.keys(zip.files).filter((n) => /ppt[/]charts[/]chart\d+[.]xml$/.test(n));
    const found: string[][] = [];
    for (const name of charts) {
      const xml = await zip.file(name)!.async('string');
      if (!xml.includes(AREA_NOT_IDENTIFIED)) continue;
      const cats = /<c:cat>[\s\S]*?<[/]c:cat>/.exec(xml)?.[0] ?? '';
      found.push([...cats.matchAll(/<c:v>([^<]*)<[/]c:v>/g)].map((m) => m[1]!));
    }
    expect(found.length).toBeGreaterThan(0);
    for (const cats of found) {
      // A horizontal bar chart is written bottom up, so the gaps are
      // first in the file and last on the page. See `topDown`.
      expect(cats.slice(0, 2)).toEqual([AREA_NOT_STATED, AREA_NOT_IDENTIFIED]);
    }
  });
});
