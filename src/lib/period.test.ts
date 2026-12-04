import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { buildDataset, byCampaignDay, isEventScaleQuestion, parseDay } from './analyse';
import { buildDeck } from './pptx';
import { inferSchema, toTable } from './schema';
import { defaultSelection, questionKey } from './selection';
import {
  CAMPAIGN_START,
  canSplitByPeriod,
  periodCounts,
  periodMask,
  periodNote,
  updatedStamp,
} from './period';

const day = (y: number, m: number, d: number) => Date.UTC(y, m - 1, d);

describe('when a document was generated', () => {
  it('writes the date and the hour as the mission writes them', () => {
    // dd.mm.yyyy and a 24-hour clock, on the deck's cover and under the
    // Word report's title. Built digit by digit rather than left to the
    // locale: the tool is read on laptops set to several of them.
    expect(updatedStamp(new Date(2026, 11, 2, 9, 5))).toBe('02.12.2026 09:05');
    expect(updatedStamp(new Date(2026, 11, 2, 18, 40))).toBe('02.12.2026 18:40');
  });

  it('is the hour on the analyst’s own clock', () => {
    // A briefing updated twice in a morning is told apart by the clock,
    // so this is local time and not the UTC the period filter reads.
    const now = new Date(2026, 11, 2, 23, 30);
    expect(updatedStamp(now)).toContain(String(now.getHours()).padStart(2, '0'));
  });
});

describe('reading a date', () => {
  it('reads the ISO dates the mission\u2019s own exports write', () => {
    expect(parseDay('2026-11-16')).toBe(day(2026, 11, 16));
    expect(parseDay('2026-11-10 11:15:50')).toBe(day(2026, 11, 10));
  });

  it('drops the clock rather than converting it', () => {
    // Whether an event was on the 15th or the 16th must not depend on the
    // time zone of the laptop the file is opened on.
    expect(parseDay('2026-11-16 00:30:00')).toBe(day(2026, 11, 16));
    expect(parseDay('2026-11-15 23:45:00')).toBe(day(2026, 11, 15));
  });

  it('reads a date typed day first, as the forms are written', () => {
    expect(parseDay('16/11/2026')).toBe(day(2026, 11, 16));
    expect(parseDay('16.11.2026')).toBe(day(2026, 11, 16));
  });

  it('reads one typed month first, which it can only be', () => {
    expect(parseDay('11/16/2026')).toBe(day(2026, 11, 16));
  });

  it('reads an Excel date cell, which arrives as a serial number', () => {
    const serial = (day(2026, 11, 16) - Date.UTC(1899, 11, 30)) / 86_400_000;
    expect(parseDay(String(serial))).toBe(day(2026, 11, 16));
  });

  it('refuses anything that is not a date', () => {
    expect(parseDay('')).toBeNull();
    expect(parseDay('Kanifing')).toBeNull();
    expect(parseDay('2026-02-31')).toBeNull();
    expect(parseDay('2026-13-01')).toBeNull();
    // A count, not a date: a serial that small is 1900.
    expect(parseDay('12')).toBeNull();
  });
});

const HEADER = [
  'Date',
  'A.1 LTO team',
  'A.2 Local Government Area (LGA)',
  'B.1 Date of the Event',
  'B.3 Type of event',
];

const ROWS = [
  // Filed on the 17th, but the event was before the campaign began.
  ['2026-11-17 09:00:00', 'LTO01', 'Banjul', '2026-11-15', 'Public rally'],
  ['2026-11-12 18:00:00', 'LTO01', 'Banjul', '2026-11-12', 'Caravan/Convoy'],
  ['2026-11-18 10:00:00', 'LTO02', 'Kanifing', '2026-11-16', 'Public rally'],
  ['2026-11-20 10:00:00', 'LTO02', 'Kanifing', '2026-11-20', 'Public rally'],
  ['2026-11-21 10:00:00', 'LTO03', 'Basse', '2026-11-21', 'Caravan/Convoy'],
  ['2026-11-22 10:00:00', 'LTO03', 'Basse', '', 'Public rally'],
];

function form(rows = ROWS) {
  const table = toTable([HEADER, ...rows]);
  return buildDataset(table, inferSchema(table));
}

describe('the date a report belongs to', () => {
  it('is the date of the event, not the date it was filed', () => {
    // The first report was filed on the 17th about an event on the 15th. It
    // belongs to the days before the campaign, where the event was.
    const ds = form();
    expect(ds.dateColumn).toBe(HEADER.indexOf('B.1 Date of the Event'));
    expect(ds.rowDay[0]).toBe(day(2026, 11, 15));
  });

  it('is nothing at all when the observer left the date blank', () => {
    expect(form().rowDay[5]).toBeNull();
  });

  it('falls back to the submission date on a form that asks for no other', () => {
    const header = HEADER.filter((h) => h !== 'B.1 Date of the Event');
    const rows = ROWS.map((r) => r.filter((_v, i) => i !== 3));
    const ds = buildDataset(
      toTable([header, ...rows]),
      inferSchema(toTable([header, ...rows])),
    );
    expect(ds.dateColumn).toBe(0);
    expect(ds.rowDay[0]).toBe(day(2026, 11, 17));
  });

  it('is not read from a column that merely says "date"', () => {
    const header = ['Date', 'A.2 Local Government Area (LGA)'];
    const rows = [
      ['no date given', 'Banjul'],
      ['see comments', 'Banjul'],
      ['unknown', 'Kanifing'],
    ];
    const ds = buildDataset(toTable([header, ...rows]), inferSchema(toTable([header, ...rows])));
    expect(ds.dateColumn).toBeNull();
    expect(ds.rowDay.every((d) => d === null)).toBe(true);
  });
});

describe('the campaign period filter', () => {
  it('starts on 16 November, which is in the period', () => {
    const ds = form();
    const mask = periodMask(ds, 'campaign')!;
    expect(ds.rowDay[2]).toBe(CAMPAIGN_START);
    expect(mask[2]).toBe(true);
    expect(mask[0]).toBe(false);
  });

  it('keeps the earlier events when asked for the days before', () => {
    const mask = periodMask(form(), 'before')!;
    expect(mask.slice(0, 2)).toEqual([true, true]);
    expect(mask.slice(2, 5)).toEqual([false, false, false]);
  });

  it('leaves an undated report out of both, rather than guessing', () => {
    expect(periodMask(form(), 'campaign')![5]).toBe(false);
    expect(periodMask(form(), 'before')![5]).toBe(false);
    expect(periodCounts(form())).toEqual({ campaign: 3, before: 2, undated: 1 });
  });

  it('shows the whole file when no period is chosen', () => {
    expect(periodMask(form(), 'all')).toBeUndefined();
  });

  it('is offered only when the file straddles the start of the campaign', () => {
    expect(canSplitByPeriod(form())).toBe(true);
    // A polling-day form, or a campaign file that begins after the 16th:
    // nothing to split, so no dropdown.
    expect(canSplitByPeriod(form(ROWS.slice(2)))).toBe(false);
    expect(canSplitByPeriod(form(ROWS.slice(0, 2)))).toBe(false);
  });
});

describe('an export of one period', () => {
  async function cover(period: 'all' | 'campaign' | 'before'): Promise<string> {
    const ds = form();
    const deck = buildDeck(ds, periodMask(ds, period), {
      selection: {
        ...defaultSelection(ds, 'Campaign report'),
        period: periodNote(ds, period),
        maps: false,
        questions: [],
      },
      includeMaps: false,
    });
    const buf = (await deck.write({ outputType: 'nodebuffer' })) as Buffer;
    const zip = await JSZip.loadAsync(buf);
    return zip.files['ppt/slides/slide1.xml']!.async('string');
  }

  it('says on its cover which period it covers', async () => {
    // A deck built from 26 of 36 reports is unanswerable six months later
    // unless it says so itself.
    expect(await cover('campaign')).toContain(
      'Campaign period only: events from 16 November 2026',
    );
  });

  it('stamps the cover with the date and the hour', async () => {
    // "Updated 02.12.2026 14:05". A deck is rebuilt through a long day
    // and the hour is how a reader tells two copies of it apart.
    expect(await cover('all')).toMatch(/<a:t>\d\d\.\d\d\.\d{4} \d\d:\d\d<\/a:t>/);
  });

  it('says how many reports it had to leave out', async () => {
    expect(periodNote(form(), 'campaign')).toContain(
      'One report whose date could not be read is not included',
    );
  });

  it('counts only that period', async () => {
    // Three of the six reports are in the campaign period, and the tile on
    // the coverage slide has to say three.
    const ds = form();
    const sel = {
      ...defaultSelection(ds, 'Campaign report'),
      period: periodNote(ds, 'campaign'),
      maps: false,
      questions: [],
    };
    const deck = buildDeck(ds, periodMask(ds, 'campaign'), {
      selection: sel,
      includeMaps: false,
    });
    const buf = (await deck.write({ outputType: 'nodebuffer' })) as Buffer;
    const zip = await JSZip.loadAsync(buf);
    const coverage = await zip.files['ppt/slides/slide2.xml']!.async('string');
    expect(coverage).toContain('Reports');
    expect(coverage).toContain('<a:t>3</a:t>');
    expect(coverage).not.toContain('<a:t>6</a:t>');
  });

  it('leaves the cover alone when the whole file is in', async () => {
    expect(periodNote(form(), 'all')).toBe('');
    expect(await cover('all')).not.toContain('Campaign period only');
  });
});

/** The coverage page of a deck built from these rows and this filter. */
async function coveragePage(rows = ROWS, filter?: boolean[]): Promise<string> {
  const ds = form(rows);
  const deck = buildDeck(ds, filter, {
    selection: { ...defaultSelection(ds, 'Campaign report'), maps: false, questions: [] },
    includeMaps: false,
  });
  const buf = (await deck.write({ outputType: 'nodebuffer' })) as Buffer;
  const zip = await JSZip.loadAsync(buf);
  return zip.files['ppt/slides/slide2.xml']!.async('string');
}

describe('the reports in the campaign period', () => {
  it('counts the ones dated on or after its first day', () => {
    // Six reports: the 16th, the 20th and the 21st are in the period,
    // the 12th and the 15th are before it, and one has no date at all.
    expect(periodCounts(form())).toEqual({ campaign: 3, before: 2, undated: 1 });
  });

  it('counts what is being exported and not what is in the file', () => {
    // Everything but Kanifing, which is where two of the three campaign
    // reports came from.
    const ds = form();
    const away = ds.table.rows.map((r) => r[2] !== 'Kanifing');
    expect(periodCounts(ds, away).campaign).toBe(1);
  });

  it('stands beside the total on the coverage page', async () => {
    // Two words, because the caption takes the lines it needs and the
    // tile grows to hold them at the charts' expense.
    const page = await coveragePage();
    expect(page).toContain('<a:t>Total reports</a:t>');
    expect(page).toContain('<a:t>Campaign period</a:t>');
    expect(page).toContain('<a:t>6</a:t>');
    expect(page).toContain('<a:t>3</a:t>');
  });

  it('is left off a deck that holds one period and nothing else', async () => {
    // Filtered to the campaign, the two figures are the same number, and
    // a front page that prints it twice teaches a reader nothing twice.
    const page = await coveragePage(ROWS, periodMask(form(), 'campaign'));
    expect(page).not.toContain('<a:t>Campaign period</a:t>');
    expect(page).toContain('<a:t>Reports</a:t>');
  });

  it('is left off a form filed after the campaign began', async () => {
    // Polling day is inside the period and is one day's work: every
    // report is in it, and the undated report of the fixture is not a
    // reason to print a pair.
    const rows = ROWS.filter((r) => r[3] === '' || r[3] >= '2026-11-16');
    const page = await coveragePage(rows);
    expect(page).not.toContain('<a:t>Campaign period</a:t>');
  });
});

const DAY_HEADER = [
  'A.1 LTO team',
  'A.2 Local Government Area (LGA)',
  'B.1 Date of the Event',
  'B.6 Relative cost of the event',
  'B.7 Estimated number of participants',
];

const DAY_ROWS = [
  ['LTO01', 'Banjul', '2026-11-14', 'Low', '< 500'],
  ['LTO01', 'Banjul', '2026-11-14', 'Average', '500 - 1000'],
  // Nothing at all on the 15th: the day before the campaign period began.
  ['LTO02', 'Kanifing', '2026-11-16', 'High', '1000 - 5.000'],
  ['LTO02', 'Kanifing', '2026-11-17', 'Low', '< 500'],
  ['LTO03', 'Basse', '', 'Low', '< 500'],
];

const dayForm = (rows = DAY_ROWS) => {
  const table = toTable([DAY_HEADER, ...rows]);
  return buildDataset(table, inferSchema(table));
};

describe('the campaign day by day', () => {
  it('draws a column for every day between the first and the last', () => {
    /*
     * The axis is a calendar, so the 15th - a day on which nothing was
     * observed - is a column of no height rather than a day missing
     * from the axis. The gap is the finding.
     */
    const ds = dayForm();
    const q = ds.questions.find((x) => x.code === 'B.7')!;
    const read = byCampaignDay(ds, q)!;
    expect(read.days.map((d) => `${d.label} ${d.n}`)).toEqual([
      '14 Nov 2',
      '15 Nov 0',
      '16 Nov 1',
      '17 Nov 1',
    ]);
  });

  it('counts the days before the campaign period, so the line has somewhere to go', () => {
    const ds = dayForm();
    const q = ds.questions.find((x) => x.code === 'B.6')!;
    const read = byCampaignDay(ds, q)!;
    // Two days before the 16th, which is where the rule is drawn.
    expect(read.before).toBe(2);
    expect(read.days.map((d) => d.official)).toEqual([false, false, true, true]);
    // The event whose date the observer left blank is left out, and said so.
    expect(read.undated).toBe(1);
  });

  it('counts the events of a day rather than sharing them out', () => {
    // A day often holds one event, and "100% high cost" off a single
    // rally is the figure this tool exists not to print.
    const ds = dayForm();
    const q = ds.questions.find((x) => x.code === 'B.6')!;
    const read = byCampaignDay(ds, q)!;
    const first = read.days[0]!;
    expect(first.counts.map((c) => `${c.label} ${c.n}`).sort()).toEqual([
      'Average 1',
      'High 0',
      'Low 1',
    ]);
  });

  it('draws the day-by-day page for the size and the cost of an event and nothing else', () => {
    const ds = dayForm();
    const names = ds.questions.filter(isEventScaleQuestion).map((q) => q.code);
    expect(names).toEqual(['B.6', 'B.7']);
    const lga = ds.questions.find((x) => x.code === 'A.2')!;
    expect(byCampaignDay(ds, lga)).toBeNull();
  });

  it('puts the day-by-day page in the deck, with the line explained on it', async () => {
    /*
     * A rule drawn across a chart that nothing explains is a mark a
     * reader has to guess at, so the line under the heading says what
     * it is. The page is drawn at all only because this file straddles
     * the start of the campaign.
     */
    const ds = dayForm();
    const q = ds.questions.find((x) => x.code === 'B.7')!;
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
    const pages = await Promise.all(
      Object.keys(zip.files)
        .filter((n) => /ppt\/slides\/slide\d+\.xml$/.test(n))
        .map((n) => zip.files[n]!.async('string')),
    );
    const day = pages.find((x) => x.includes('Events by day'));
    expect(day).toBeDefined();
    expect(day).toContain('the start of the official campaign period, 16 Nov');
    // The line itself, drawn faintly between the 15th and the 16th.
    expect(day).toContain('<a:prstDash val="dash"/>');
    // And the calendar, with the day nobody observed still on the axis.
    const charts = await Promise.all(
      Object.keys(zip.files)
        .filter((n) => /ppt\/charts\/chart\d+\.xml$/.test(n))
        .map((n) => zip.files[n]!.async('string')),
    );
    expect(charts.some((x) => x.includes('<c:v>15 Nov</c:v>'))).toBe(true);
  });

  it('draws nothing where the file is one day of work', () => {
    const one = DAY_ROWS.slice(0, 2);
    const ds = dayForm(one);
    const q = ds.questions.find((x) => x.code === 'B.7')!;
    expect(byCampaignDay(ds, q)).toBeNull();
  });
});
