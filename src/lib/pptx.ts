import PptxGenJS from 'pptxgenjs';
import {
  analyse,
  answeredReports,
  areaGroups,
  basisLine,
  chartScale,
  coverage,
  displayCounts,
  poorLabels,
  poorReports,
  type PoorReport,
  ratingByHour,
  isInverted,
  isRatingQuestion,
  meanLabel,
  rateByPlace,
  ratingOf,
  ratingQuestions,
  reportsByPlace,
  scoreLabel,
  sectionOverviews,
  sharesAcross,
  answerPoints,
  byCampaignDay,
  constituencyPoints,
  isTeamQuestion,
  namesStations,
  namesStationsOnly,
  stationTypeQuestion,
  centresObserved,
  stationsObserved,
  teamQuestion,
  teamReports,
  blockPresence,
  countAverage,
  wholePercents,
  partLabel,
  countLabel,
  placeHead,
  stationQuestion,
  textValues,
  writtenAnswers,
  type WrittenAnswer,
  turnoutByHour,
  type Count,
  type Dataset,
  type GroupMean,
  type Percentage,
  type Rating,
  type SectionOverview,
  type SharePanel,
  type Shares,
  type TeamPanel,
} from './analyse';
import { CAMPAIGN_START_LABEL, periodCounts, updatedStamp } from './period';
import { wordCloudPng } from './chartImage';
import { wordFrequencies, type WordCount } from './text';
import {
  CONTENT,
  PAD,
  SLIDE,
  columns,
  fitText,
  lineCount,
  fitsAt,
  linesNeeded,
  place,
  wrapText,
} from './layout';
import {
  ACCENT,
  ACCENT_DEEP,
  COLUMN_MIN,
  FLAG,
  RULE,
  BARE,
  FULL_SCALE,
  CAT,
  answerFills,
  fixedColour,
  rampColour,
  FONT,
  HEADER_BLUE,
  INK,
  MIN,
  MUTED,
  ON_FILL,
  PANEL,
  TYPE,
} from './theme';
import { drawFlag, euFlag, gambiaFlag } from './flags';
import { AREA_WORDS, type Division } from './gambia';
import { bubbleMapPng, mapPng, pieMapPng } from './mapImage';
import {
  isAreaQuestion,
  isConstituencyQuestion,
  mapKindFor,
  answerPages,
  listsAnswers,
  needsCountsPage,
  POOR_ROWS,
  needsOwnSlide,
  selectedQuestions,
  slideBreakdown,
  exportFileName,
  type ExportSelection,
} from './selection';
import { NON_ANSWERS, splitBase, type Question } from './schema';
import { readingBase } from './narrative';

/**
 * Export the analysis as a PowerPoint deck.
 *
 * Charts are native PowerPoint charts, not pictures, so the briefing team can
 * restyle them, fix a label or drop a series without coming back for a
 * re-export.
 *
 * All geometry goes through `place`, which refuses a box that does not fit
 * the slide. See layout.ts for the bug that made that necessary.
 */

/**
 * The colour of one answer.
 *
 * Yes is dark blue, No is light blue and NA is orange, on every chart, in
 * every question, everywhere in the deck. They used to depend on whether
 * the question was one where Yes is the bad answer, so "Was security
 * provided for the candidate?" drew Yes in orange while "Were media
 * present?" drew it in light blue, and a reader moving between two slides
 * had to go back to the legend to be sure which was which. Which answer is
 * the worrying one is the findings table's job; the palette's job is to be
 * predictable.
 */
/**
 * Ask PowerPoint for an English number format, so a decimal is a full stop.
 *
 * A chart's data labels are written by PowerPoint as the file is opened,
 * using the regional settings of the machine it is opened on, so a mean of
 * 3.31 is drawn as "3,31" on a German-configured laptop. The locale prefix
 * pins the format to English; where a reader's copy ignores it, the
 * separator is a Windows setting rather than anything in this file.
 */
const DECIMAL = '[$-409]';

/** Answers whose colour is fixed, whatever the chart or the question. */
function hasOwnColour(label: string): boolean {
  return fixedColour(label) !== null;
}

export function colourFor(label: string, index: number, scale?: string[]): string {
  const fixed = fixedColour(label);
  if (fixed) return fixed;
  // A count takes the count ramp and a judgement the rating scale, and
  // both are placed by `rampColour`, which the dashboard asks too.
  if (scale) {
    const ramp = rampColour(label, scale);
    if (ramp) return ramp;
  }
  return CAT[index % CAT.length]!;
}

/**
 * The fills for one chart's marks.
 *
 * A bar chart of plain counts gets one colour, not eight. Giving each bar its
 * own hue makes colour look like it means something when it only repeats the
 * label already printed beside the bar, and the reference report colours its
 * own count charts in a single blue for exactly that reason. Colour is spent
 * only where it carries something: a rating scale, an answer that flags a
 * problem, or the slices of a ring, which cannot be told apart otherwise.
 */
export function fillsFor(
  counts: { label: string }[],
  opts: { judged: boolean; scale?: string[]; perMark: boolean },
): string[] {
  if (opts.judged || opts.scale || opts.perMark) {
    // Through `answerFills`, which steps the categorical palette past
    // the colours Yes, No and NA have already taken on this chart.
    return answerFills(counts.map((c) => c.label), opts.scale);
  }
  // One colour down a plain count chart - unless an answer has a colour of
  // its own, which Yes, No and NA always do.
  if (counts.some((c) => hasOwnColour(c.label))) {
    return counts.map((c, i) => (hasOwnColour(c.label) ? colourFor(c.label, i) : ACCENT_DEEP));
  }

  return [ACCENT_DEEP];
}

export const JUDGED =
  /(problem|unauthorised|interfer|overcrowd|unrest|tension|campaign|missing|turned away|without|influence|marble|proxy|compelled|complaint|able to observe|accessible|adequate|protect|plain view|secrecy|confidence|transparen|conduct|performance|understanding|empty and sealed|bell)/i;

export interface PptxOptions {
  /** What the user chose in the export dialogue. */
  selection: ExportSelection;
  /**
   * Maps are rasterised on a canvas, so they need a browser. Defaults to
   * on; the Node tests turn them off rather than stubbing a canvas.
   */
  includeMaps?: boolean;
}

export async function exportPptx(
  dataset: Dataset,
  filter: boolean[] | undefined,
  options: PptxOptions,
): Promise<void> {
  const pptx = buildDeck(dataset, filter, options);
  await pptx.writeFile({ fileName: exportFileName(options.selection, 'pptx') });
}

/** Build the deck without writing it, so it can be inspected in tests. */
export function buildDeck(
  dataset: Dataset,
  filter: boolean[] | undefined,
  options: PptxOptions,
): PptxGenJS {
  const pptx = new PptxGenJS();
  // 13.33 x 7.5in. Explicitly not LAYOUT_16x9, which pptxgenjs defines as
  // 10 x 5.63in, roughly half the area a 16:9 deck normally has.
  pptx.defineLayout({ name: 'EOM', width: SLIDE.w, height: SLIDE.h });
  pptx.layout = 'EOM';
  const sel = options.selection;
  pptx.author = 'Observer Form Analyser';
  pptx.title = sel.title;

  /*
   * A plain white page, and nothing else.
   *
   * There was a running header carrying the deck's title and the line
   * "Observer reports, not official results", and a slide number. The
   * reference deck has none of the three: every page is the question and its
   * charts. Repeating the title forty times tells a reader nothing they did
   * not know on page one, and the disclaimer now sits on the cover and on the
   * closing page, where it is read once rather than skipped forty times.
   */
  pptx.defineSlideMaster({
    title: 'BASE',
    background: { color: 'FFFFFF' },
    objects: [],
  });

  const cov = coverage(dataset, filter);

  const canDrawMaps =
    sel.maps && (options.includeMaps ?? true) && dataset.geo && typeof document !== 'undefined';

  /*
   * The deck reads in the order the form is laid out.
   *
   * An overview first - what was observed, how the day went, where the
   * reports came from - and then section A, section B and so on to the
   * end, with each question's map directly after the question it maps.
   * The ranked findings used to come before any of it, so a reader met
   * C.7 and F.6 on page four and section A on page eight; the ranking is
   * on screen and in the Word report, which are read rather than
   * presented. The overall assessments are section J, so they now sit
   * where section J sits, at the end.
   */
  const questions = selectedQuestions(dataset, sel);
  // The map of where the reports came from belongs with the question that
  // asks where they came from, so it moves next to it when that question
  // is in the deck and stays in the overview when it is not.
  const areaAsked = questions.some((q) => isAreaQuestion(dataset, q));

  /*
   * The turnout curve reads with the day, not before it.
   *
   * It is drawn from the reading each observer took as they left, so it
   * is an answer to section I rather than to the overview; the mission
   * reads it after the conditions at the station - section C - which is
   * where it now sits. A deck with no section C in it has nowhere to put
   * it but the front, where it was.
   */
  const turnoutPage =
    sel.coverage && turnoutByHour(dataset, filter) !== null
      ? () => addTurnoutSlide(pptx, dataset, filter)
      : undefined;
  const afterSection = questions.some((q) => q.section === TURNOUT_AFTER)
    ? turnoutPage
    : undefined;

  addTitleSlide(pptx, sel);
  if (sel.coverage) addCoverageSlide(pptx, dataset, cov, filter);
  if (turnoutPage && !afterSection) turnoutPage();
  if (canDrawMaps && !areaAsked) {
    addMapSlide(pptx, dataset, filter);
    addConstituencyMapSlide(pptx, dataset, filter);
  }

  addQuestionSlides(pptx, dataset, questions, filter, canDrawMaps, afterSection);

  if (sel.ratings) addRatingsSlide(pptx, dataset, filter);

  return pptx;
}

/* ------------------------------------------------------------------ */

function addTitleSlide(pptx: PptxGenJS, sel: ExportSelection): void {
  const s = pptx.addSlide();
  s.background = { color: 'FFFFFF' };

  // Mission header: national flag left, EU flag right, the mission's name
  // between them over a rule, as the reference cover sets it.
  const flagW = 1.45;
  const flagY = 0.38;
  drawFlag(pptx, s, gambiaFlag(PAD.x + 1.0, flagY, flagW));
  drawFlag(pptx, s, euFlag(SLIDE.w - PAD.x - 1.0 - flagW, flagY, flagW));

  const headX = PAD.x + 1.0 + flagW + 0.45;
  const headW = SLIDE.w - headX * 2;

  // Two lines of room. At 18pt the mission's full name does not fit the gap
  // between the flags on one, and it is not allowed to be set smaller.
  s.addText('EUROPEAN UNION ELECTION OBSERVATION MISSION', {
    ...place({ x: headX, y: 0.22, w: headW, h: 0.62 }, 'mission name'),
    fontSize: TYPE.coverMission, bold: true, color: HEADER_BLUE,
    fontFace: FONT, align: 'center', valign: 'middle',
  });
  s.addShape(pptx.ShapeType.rect, {
    ...place({ x: headX, y: 0.86, w: headW, h: 0.012 }, 'header rule'),
    fill: { color: HEADER_BLUE },
  });
  s.addText(sel.election, {
    ...place({ x: headX, y: 0.92, w: headW, h: 0.36 }, 'election'),
    fontSize: TYPE.coverElection, color: HEADER_BLUE,
    fontFace: FONT, align: 'center', valign: 'middle',
  });
  if (sel.electionDate) {
    s.addText(sel.electionDate, {
      ...place({ x: headX, y: 1.34, w: headW, h: 0.34 }, 'election date'),
      fontSize: TYPE.coverDate, color: HEADER_BLUE,
      fontFace: FONT, align: 'center', valign: 'middle',
    });
  }

  s.addText(sel.title, {
    ...place({ x: 0.9, y: 2.95, w: SLIDE.w - 1.8, h: 0.9 }, 'title'),
    fontSize: TYPE.coverTitle, bold: true, color: INK,
    fontFace: FONT, align: 'center', valign: 'middle',
  });
  if (sel.preparedBy) {
    s.addText(`Prepared by ${sel.preparedBy}`, {
      ...place({ x: 0.9, y: 4.0, w: SLIDE.w - 1.8, h: 0.5 }, 'prepared by'),
      fontSize: TYPE.coverSubtitle, color: INK,
      fontFace: FONT, align: 'center', valign: 'middle',
    });
  }

  /*
   * Which stretch of the calendar this deck covers.
   *
   * The dashboard can be narrowed to the campaign period, and the deck
   * follows it. A deck that quietly covered two weeks of a three-week file
   * would be unanswerable six months later, so when the period is anything
   * other than the whole file the cover says so, in full.
   */
  if (sel.period) {
    s.addText(sel.period, {
      ...place({ x: 0.9, y: 4.6, w: SLIDE.w - 1.8, h: 0.6 }, 'period'),
      fontSize: TYPE.coverSubtitle, color: INK,
      fontFace: FONT, align: 'center', valign: 'middle',
    });
  }

  s.addText('Updated', {
    ...place({ x: 0.9, y: SLIDE.h - 1.25, w: SLIDE.w - 1.8, h: 0.35 }, 'updated label'),
    fontSize: TYPE.coverStamp, color: INK,
    fontFace: FONT, align: 'center', valign: 'middle',
  });
  s.addText(updatedStamp(), {
    ...place({ x: 0.9, y: SLIDE.h - 0.9, w: SLIDE.w - 1.8, h: 0.35 }, 'updated date'),
    fontSize: TYPE.coverStamp, color: INK,
    fontFace: FONT, align: 'center', valign: 'middle',
  });
}

function heading(slide: PptxGenJS.Slide, text: string, sub?: string): number {
  // Two lines, because a heading that is a whole question will not fit on
  // one at 26pt, and it is not allowed to shrink below the 24pt that every
  // title on every slide keeps to.
  const fitted = fitText(text, CONTENT.w, 2, TYPE.heading, TYPE.chartTitle);
  const h = linesNeeded(fitted.text, CONTENT.w, fitted.fontSize) > 1 ? 0.92 : 0.55;
  slide.addText(fitted.text, {
    ...place({ x: PAD.x, y: 0.42, w: CONTENT.w, h }, 'heading'),
    fontSize: fitted.fontSize, color: INK, fontFace: FONT, valign: 'top',
  });
  if (!sub) return 0.42 + h + 0.14;
  slide.addText(sub, {
    ...place({ x: PAD.x, y: 0.42 + h, w: CONTENT.w, h: 0.36 }, 'subheading'),
    fontSize: TYPE.sub, color: MUTED, fontFace: FONT, valign: 'middle',
  });
  return 0.42 + h + 0.46;
}

function addCoverageSlide(
  pptx: PptxGenJS,
  dataset: Dataset,
  cov: ReturnType<typeof coverage>,
  filter: boolean[] | undefined,
): void {
  const s = pptx.addSlide({ masterName: 'BASE' });
  /*
   * No heading. The page is tiles reading "Reports", "Constituencies",
   * "Teams" and charts headed by what they count, and a word saying
   * "Coverage" over them names what the reader can already see while
   * taking three quarters of an inch off the figures.
   */
  const top = PAD.top;

  /*
   * The figures a briefing opens with, as the reference's own front page
   * carries them: how much was observed, how much of the country that is,
   * and how the day was rated.
   *
   * The share of the register in observed areas used to be among them. With
   * reports from all eight LGAs that reads 100%, which says only what the
   * figure beside it already said; how much of the country was actually
   * reached is the constituency count.
   */
  const stations = stationsObserved(dataset, filter);
  const headline = ratingQuestions(dataset)
    .map((q) => ratingOf(dataset, q, filter))
    .find((r): r is Rating => r !== null);

  /*
   * Reports, or the stations they came from.
   *
   * On a form filled in once per polling station the count of reports is
   * the count of stations visited, and that is the figure a briefing
   * opens on, so the tile says which it is. Where two observers filed
   * from one station the two differ and both are shown: the reports are
   * the evidence, the stations are the coverage.
   */
  const oneEach = stations !== null && stations === cov.reports;
  /*
   * And how many of them are from the campaign period.
   *
   * A campaign file holds the events parties held before the official
   * period as well as the ones inside it - observers reported on both -
   * so "how much have we seen" and "how much have we seen of the
   * campaign" are two figures, and the front page of a briefing during
   * a campaign is read for both.
   *
   * Only where the reports being exported straddle the first day of
   * the period, which is the test the period filter itself is offered
   * on. A polling-day form is one day's work inside the period and a
   * deck already filtered to the campaign period is the whole of it,
   * so either would print the same number twice; a file wholly before
   * the period would print a nought. The count is of what is in front
   * of the reader rather than of the file, so the pair can be read
   * against each other.
   */
  const span = periodCounts(dataset, filter);
  const dated = span.campaign > 0 && span.before > 0;
  const tiles: [string, string][] = [
    [dated ? 'Total reports' : oneEach ? 'Polling stations visited' : 'Reports',
      String(cov.reports)],
  ];
  /*
   * "Campaign period", not "Reports in the campaign period".
   *
   * The caption takes the lines it needs and the tile grows to hold
   * them, so a caption of four words is half an inch off the charts
   * below it. Two words name the figure beside "Total reports" and
   * leave the tile the height the rest of the row has.
   */
  if (dated) tiles.push(['Campaign period', String(span.campaign)]);
  /*
   * Polling stations, where that is a different figure from reports.
   *
   * On a form filled in once per station the two are the same number,
   * and two tiles saying 100 teach a reader nothing twice. Where a
   * station was visited by two observers they differ, and then both are
   * worth the room.
   */
  if (stations !== null && !oneEach) {
    tiles.push(['Polling stations visited', String(stations)]);
  }
  /*
   * And the centres those stations stand in.
   *
   * The first five digits of the station number are the centre and the
   * last one or two are the stream inside it, so a team that walked one
   * school and filed from its three streams visited one place and
   * observed three stations. Both figures come before the country,
   * because they are one thing a reader compares and reading them off
   * either side of the areas tile is reading them twice.
   */
  const centres = centresObserved(dataset, filter);
  if (centres !== null) tiles.push(['Polling centres visited', String(centres)]);
  tiles.push([
    dataset.geo ? AREA_WORDS[dataset.division].tile : 'Districts',
    `${cov.groupsCovered} / ${cov.groupsTotal}`,
  ]);
  if (cov.constituenciesTotal > 0) {
    tiles.push(['Constituencies', `${cov.constituenciesCovered} / ${cov.constituenciesTotal}`]);
  }
  if (headline) {
    // The question's own words for the good end of its scale, so the figure
    // is not left to mean whatever a reader takes "positive" to mean.
    tiles.push([
      `${headline.question.code} ${headline.goodLabels.join(' or ').toLowerCase()}`,
      `${Math.round(headline.goodPct)}%`,
    ]);
    /*
     * And the mean of the same question, out of its own scale.
     *
     * The share in the better half says how many reports were content;
     * the mean says how content, and a day rated Good on every report
     * and a day rated Very good on every report are both 100% in the
     * tile beside this one. Two decimals, because the difference
     * between 3.44 and 3.4 is the difference the figure is there for.
     */
    tiles.push([
      `${headline.question.code} mean score`,
      `${scoreLabel(headline.mean)} / ${headline.points}`,
    ]);
  } else {
    /*
     * How many teams filed, where the day has no rating.
     *
     * The headline rating is what a briefing opens on, and the count of
     * teams is not: the deployment's size is the mission's own figure,
     * known before a report was filed, and the chart lower down this slide
     * already names every team that filed. Where the form scores nothing
     * there is no rating to put here and the count keeps the row full.
     */
    tiles.push(['Teams', String(cov.byTeam.length)]);
  }

  /*
   * Four to a row, and a second row after that.
   *
   * Six tiles across one row leaves 1.4in of text in each, and "Polling
   * stations" set at the 18pt floor does not fit it: the first build of
   * this slide printed "Constitue..." and "Polling st..." and left the
   * reader to guess. Nothing on a slide is allowed to be cut, so the row
   * wraps instead.
   *
   * The exception is the campaign page's five, which are kept on one
   * row: the first two are a pair - the reports, and the ones inside
   * the campaign period - and a pair split over two rows is a pair a
   * reader has to find. Five tiles hold their captions and their
   * figures, which is checked in a render; six do not.
   */
  const perRow =
    tiles.length <= 4 ? tiles.length : dated && tiles.length === 5 ? 5 : Math.ceil(tiles.length / 2);
  const tileRows = Math.ceil(tiles.length / perRow);
  const tileCols = columns(perRow);
  /*
   * The caption takes the lines it needs, and the figure sits under them.
   *
   * "Polling stations visited" does not fit one line of a tile a
   * quarter of the slide wide, and the caption box was a flat 0.3in
   * with the figure starting at 0.4: the second line was drawn through
   * the top of the number, so the tile read "Polling stations" and a 5
   * with "visited" struck through it. The tile grows instead, as the
   * legend band does for a legend that needs two rows.
   */
  /*
   * The tile's own side padding, taken off twice for the text.
   *
   * It was 0.22 each side, which across a row of five left 1.81in for
   * the caption: "Constituencies" is 1.82in of Arial at this size, and
   * LibreOffice broke it as "Constituenci" over "es". A word a tile
   * cannot hold is worse than a tile with less air in it.
   */
  const tilePad = 0.18;
  const captionW = (tileCols[0]?.w ?? CONTENT.w) - tilePad * 2;
  const captionLines = Math.max(
    ...tiles.map(([label]) => lineCount(label, captionW, TYPE.figureLabel)),
  );
  /*
   * And the tile is the height of what it holds, no more: a tenth of an
   * inch of air, the caption's lines, the figure's own line, and a
   * little under a tenth below it.
   *
   * It was a flat 1.25in - 1.05 where the tiles wrapped to two rows -
   * plus whatever a second caption line added, with a 42pt figure
   * inside it. Form A carries seven tiles, so two rows came to 2.84in
   * and left the three charts below them 3.56in of the 6.7in the page
   * has. The figures are what a front page is read for and the charts
   * are the rest of it.
   */
  const captionH = 0.3 * captionLines;
  const figureH = Math.ceil((TYPE.tileFigure * 1.08) / 72 * 100) / 100;
  const tileH = 0.08 + captionH + figureH + 0.06;
  /*
   * One size for every figure on the row, and that is the size the
   * longest of them fits at.
   *
   * "26 / 53" is seven characters and the widest figure this page
   * writes; across a row of five it wrapped after the slash and the
   * second half was drawn below the tile. A figure wrapped is two
   * figures to a reader. Sized one by one the row would write 68 at
   * 42pt beside 26 / 53 at 36, which says the first is the larger
   * number, so the row takes the smaller size throughout.
   */
  const figurePt = Math.min(
    ...tiles.map(([, value]) => fitText(value, captionW, 1, TYPE.tileFigure, MIN).fontSize),
  );
  tiles.forEach(([label, value], i) => {
    const col = tileCols[i % perRow]!;
    const y = top + Math.floor(i / perRow) * (tileH + 0.14);
    s.addShape(pptx.ShapeType.rect, {
      ...place({ x: col.x, y, w: col.w, h: tileH }, `tile ${i}`),
      fill: { color: PANEL }, line: { color: PANEL },
    });
    // Caption above the figure, as the reference's own KPI cards set them.
    s.addText(label, {
      x: col.x + tilePad, y: y + 0.08, w: captionW, h: captionH,
      fontSize: TYPE.figureLabel, color: MUTED, fontFace: FONT,
      // The tile's own padding is the margin; a text box keeps a tenth
      // of an inch of its own at each side unless it is told not to,
      // and that tenth is what broke "Constituencies" in two.
      margin: 0,
    });
    s.addText(value, {
      x: col.x + tilePad, y: y + 0.08 + captionH, w: captionW, h: figureH,
      fontSize: figurePt, color: INK, fontFace: FONT, margin: 0,
    });
  });

  const chartTop = top + tileRows * tileH + (tileRows - 1) * 0.14 + PAD.gap;
  const chartH = PAD.bottom - chartTop;

  // Most-observed at the top, as the reference orders its own.
  const areaRows = topDown(
    cov.byGroup.filter((g) => g.reports > 0).sort((a, b) => b.reports - a.reports),
  );
  const teamRows = topDown([...cov.byTeam].sort((a, b) => b.reports - a.reports));

  /*
   * What kind of place was observed, where the form asks.
   *
   * The reference's front page carries the same split - rural against
   * urban, permanent against temporary - because a deployment that saw only
   * one kind of station is a different deployment from one that saw both,
   * and nothing else on this slide would say so.
   */
  const typeQ = stationTypeQuestion(dataset);
  const typeRows = typeQ
    ? topDown(
        analyse(dataset, typeQ, filter).total.filter((c) => !NON_ANSWERS.has(c.label)),
      )
    : [];

  const charts: {
    title: string;
    labels: string[];
    values: number[];
    /** One colour for a bar chart, one per slice for a ring. */
    colours: string[];
    ring?: boolean;
  }[] = [];
  if (areaRows.length > 0) {
    charts.push({
      title: dataset.geo
        ? `Reports by ${AREA_WORDS[dataset.division].one}`
        : 'Reports by district',
      labels: areaRows.map((g) => g.label),
      values: areaRows.map((g) => g.reports),
      colours: [ACCENT_DEEP],
    });
  }
  if (teamRows.length > 0) {
    charts.push({
      title: 'Reports by team',
      labels: teamRows.map((t) => t.team),
      values: teamRows.map((t) => t.reports),
      colours: [ACCENT],
    });
  }
  if (typeRows.length > 1 && typeQ) {
    /*
     * A ring, not bars. Two or three kinds of station are a split of one
     * whole rather than three quantities to compare, and the reference's
     * own front page draws its station type the same way. Both figures
     * are on it: the count answers how many were seen, the share answers
     * what kind of deployment it was.
     */
    charts.push({
      title: `${typeQ.code} ${typeQ.label}`.trim(),
      labels: typeRows.map((c) => c.label),
      values: typeRows.map((c) => c.n),
      colours: typeRows.map((c, i) => colourFor(c.label, i)),
      ring: true,
    });
  }
  if (charts.length === 0) return;

  const cols = columns(charts.length);
  charts.forEach((c, i) => {
    const col = cols[i]!;
    const box = place(
      { x: col.x, y: chartTop, w: col.w, h: chartH },
      `coverage chart ${i}`,
    );
    if (c.ring) {
      s.addChart(
        pptx.ChartType.doughnut,
        [{ name: 'Reports', labels: c.labels, values: c.values }],
        {
          ...box,
          ...BARE,
          chartColors: c.colours,
          holeSize: 55,
          showValue: true,
          showPercent: true,
          dataLabelColor: ON_FILL,
          dataLabelFontSize: TYPE.dataLabel,
          showLegend: true,
          legendPos: 'b',
          legendFontSize: TYPE.legend,
          showTitle: true,
          titleFontSize: TYPE.chartTitleSmall,
          title: fitText(c.title, col.w, 2, TYPE.chartTitleSmall, TYPE.chartTitleSmall).text,
        },
      );
      return;
    }
    s.addChart(
      pptx.ChartType.bar,
      [{ name: 'Reports', labels: c.labels, values: c.values }],
      {
        ...box,
        ...BARE,
        barDir: 'bar', chartColors: c.colours,
        showValue: true, dataLabelPosition: 'outEnd',
        dataLabelColor: MUTED, dataLabelFontSize: TYPE.dataLabel,
        catAxisLabelFontSize: TYPE.category,
        showLegend: false, showTitle: true, titleFontSize: TYPE.chartTitleSmall,
        // Two lines, because PowerPoint wraps a chart title itself and
        // cutting it at one line printed "Reports by Local Government...".
        title: fitText(c.title, col.w, 2, TYPE.chartTitleSmall, TYPE.chartTitleSmall).text,
      },
    );
  });
}

/**
 * How far voting had got, through the day.
 *
 * The one page a polling-day deck can carry about the day as a whole, and
 * the reference's own section D. Every report takes two readings of how many
 * voters had voted - on arrival and on departure - against that station's
 * own list, so the reports together draw the curve.
 *
 * A line, not bars: the thing being read off it is the slope, and hours with
 * no reading must leave a gap rather than a bar of zero.
 */
function addTurnoutSlide(
  pptx: PptxGenJS,
  dataset: Dataset,
  filter: boolean[] | undefined,
): void {
  const t = turnoutByHour(dataset, filter);
  if (!t || t.points.length < 2) return;

  const s = pptx.addSlide({ masterName: 'BASE' });
  // The slide carries the curve and the base it rests on, and not the
  // arithmetic: how the mean is worked out is in the README and in
  // CLAUDE.md, where it can be read rather than presented.
  const top = heading(
    s,
    'Turnout through the day',
    `Mean share of each station's list that had voted, ${readingBase(t)}.`,
  );

  s.addChart(
    pptx.ChartType.line,
    [{
      name: 'Turnout',
      labels: t.points.map((p) => p.label),
      values: t.points.map((p) => Math.round(p.mean)),
    }],
    {
      ...place({ x: PAD.x, y: top, w: CONTENT.w, h: PAD.bottom - top }, 'turnout chart'),
      ...BARE,
      chartColors: [ACCENT],
      lineSize: 4,
      lineDataSymbolSize: 9,
      showValue: true,
      dataLabelPosition: 't',
      // Whole percentages. A tenth of a point says nothing here, and a
      // decimal on a chart label is printed with whatever decimal
      // separator the reader's Windows is set to.
      dataLabelFormatCode: '0"%"',
      dataLabelColor: MUTED,
      dataLabelFontSize: TYPE.dataLabel,
      catAxisLabelFontSize: TYPE.category,
      // From zero, not from the lowest reading: a curve left to scale
      // itself would show a morning rush that never happened.
      valAxisMinVal: 0,
      showLegend: false,
    },
  );
}

/**
 * Where the reports came from.
 *
 * The Gambia is roughly five times wider than it is tall, so each map gets
 * a slide of its own at full width rather than being squeezed into a
 * column.
 */
function addMapSlide(
  pptx: PptxGenJS,
  dataset: Dataset,
  filter: boolean[] | undefined,
): void {
  /*
   * Title only. A map of eight shaded areas, each with its name and its
   * number written on it, does not need a line of explanation above it and
   * another below; the one thing those lines carried that the picture did
   * not - that hatching means no reports - is now a key on the map itself.
   *
   * The constituency map that follows this one is a second page, not a
   * second half of this one: the two divisions are read for different
   * things, and a reader looking for where the mission worked looks at
   * the areas first.
   */
  const s = pptx.addSlide({ masterName: 'BASE' });
  const top = heading(s, `Reports by ${AREA_WORDS[dataset.division].one}`);
  const img = mapPng(
    reportsByPlace(dataset, filter),
    '',
    ACCENT_DEEP,
    1400,
    dataset.division,
  );
  const w = CONTENT.w;
  const h = (w / img.width) * img.height;
  s.addImage({
    data: `data:image/png;base64,${toBase64(img.data)}`,
    ...place({ x: PAD.x, y: top, w, h }, 'area map'),
  });
}


/**
 * Where the reports came from, one division down.
 *
 * A circle on each constituency heard from, sized by its reports, over
 * the areas; Greater Banjul again in an inset, because at national
 * scale its constituencies are a few pixels across and that is where
 * the mission does most of its observing. No names on it: fifty-three
 * will not fit a country thirty miles across, and the choropleth this
 * replaced put them in a band underneath on leader lines that crossed
 * the whole map. Which constituency is which is the list on the
 * dashboard and the exported table.
 *
 * Coverage, and only coverage. A rate at this level often rests on one
 * report, and a constituency shaded "100%" off a single observer is
 * the thing this tool exists not to print; where the day was rated
 * badly is still mapped on the areas.
 */
function addConstituencyMapSlide(
  pptx: PptxGenJS,
  dataset: Dataset,
  filter: boolean[] | undefined,
): void {
  const points = constituencyPoints(dataset, filter);
  if (!dataset.geo || points.length === 0) return;
  const s = pptx.addSlide({ masterName: 'BASE' });
  const top = heading(s, 'Reports by constituency');
  const w = CONTENT.w;
  const img = bubbleMapPng(points, 1400, ACCENT_DEEP, dataset.division, (PAD.bottom - top) / w);
  const h = (w / img.width) * img.height;
  s.addImage({
    data: `data:image/png;base64,${toBase64(img.data)}`,
    ...place({ x: PAD.x, y: top, w, h }, 'constituency map'),
  });
}

/**
 * A round number at or above the largest value, for an axis the tool
 * places its own labels against.
 *
 * PowerPoint picks the top of an axis itself, and a label written by
 * hand has to know where the mark ends, so the top is stated. Round,
 * because a reader reads the axis too, and never below a tenth of the
 * scale, so a chart of small shares is still a chart.
 */
export function axisTop(max: number, cap = Infinity): number {
  const step = max <= 10 ? 2 : max <= 50 ? 10 : 20;
  return Math.min(cap, Math.max(step, Math.ceil(max / step) * step));
}

/**
 * The colour a shaded map is drawn in.
 *
 * One colour per kind of map, not per question: blue for a rate, the
 * deck's orange for the worse end of a rating scale, which is the only
 * map that is always of the answers nobody wants to see.
 */
export function mapShade(rated: boolean): string {
  return rated ? FLAG : ACCENT_DEEP;
}

/**
 * The question one division down, as a pie on each constituency.
 *
 * The area map shades where an answer was common; this says which
 * constituencies those reports came from and how each of them
 * answered, which is the thing the area map cannot show - Brikama is
 * twelve constituencies under one rate.
 *
 * Every answer, as a wedge, and not only the answer the map above
 * shades: four reports from a constituency, three of them Yes, is a
 * circle three quarters in the Yes colour, and that is a composition
 * a reader can trust in a way a rate off four reports is not. The
 * size carries the count and the figure inside states it, so a
 * constituency holding one report cannot read as loudly as one
 * holding twelve - which is what "100%" on a shaded shape did.
 *
 * The colours are `answerFills`, so Yes is the deep blue here exactly
 * as on every chart in the deck, and the slide names them: a
 * one-colour circle needs no key, because a circle with 2 in it is
 * two reports, but a wedge of a colour nobody has named says nothing
 * at all.
 */
function addAnswerConstituencyMapSlide(
  pptx: PptxGenJS,
  dataset: Dataset,
  q: Question,
  counts: Count[],
  filter: boolean[] | undefined,
): void {
  if (!dataset.geo) return;
  const answers = counts.map((c) => c.label);
  const points = answerPoints(dataset, q, answers, filter);
  if (points.length === 0) return;
  const colours = answerFills(answers, q.scale);
  const s = pptx.addSlide({ masterName: 'BASE' });
  // The one line a map is allowed, and it states the unit: without it
  // a circle of 2 could be two reports or two of anything.
  const top = heading(s, `${q.code} ${q.label}`.trim(), 'Reports by constituency, by answer.');
  const w = CONTENT.w;
  const legendH = LEGEND_ROW * legendRows(answers, w).length;
  const img = bubbleMapPng(
    points,
    1400,
    ACCENT_DEEP,
    dataset.division,
    (PAD.bottom - top - legendH) / w,
    colours,
  );
  const h = (w / img.width) * img.height;
  s.addImage({
    data: `data:image/png;base64,${toBase64(img.data)}`,
    ...place({ x: PAD.x, y: top, w, h }, 'answer constituency map'),
  });
  addLegendRow(pptx, s, answers, colours, { x: PAD.x, y: top + h, w, h: legendH });
}

/**
 * A yes/no question, shaded across the country.
 *
 * Every binary question gets one, not only the ranked findings: a rate per
 * area is what a two-answer question has to say about the country, and
 * pies of two slices are the one thing a pie map cannot draw. Which answer
 * is shaded is the polarity `isInverted` knows - No on "Is the station
 * accessible?", Yes on "Was there unrest?" - and a question with no known
 * polarity is shaded on Yes in the ordinary blue rather than in the colour
 * the deck uses for a problem.
 */
function addRateMapSlide(
  pptx: PptxGenJS,
  dataset: Dataset,
  filter: boolean[] | undefined,
  planned: Planned,
  answers?: string[],
): void {
  const { q, b } = planned;
  if (!dataset.geo) return;
  if (Object.keys(b.byArea).length < 3) return;
  // A yes/no question is shaded on the answer that matters; a rating
  // question on the whole of the worse end of its scale.
  const shaded = answers ?? [isInverted(q.label) ? 'No' : 'Yes'];
  const label = shaded.join(' or ');
  const rated = answers !== undefined;
  if (!shaded.some((a) => (b.total.find((c) => c.label === a)?.n ?? 0) > 0)) return;

  const s = pptx.addSlide({ masterName: 'BASE' });
  // The question is the title. It used to be the subtitle under "C.7 by
  // LGA", and then the sentence underneath the map opened by stating it a
  // second time, so the slide asked the same question twice and spent two
  // lines doing it.
  const top = heading(
    s,
    `${q.code} ${q.label}`.trim(),
    `Reports answering ${label}, as a share of those that answered.`,
  );
  /*
   * The deck's blue for a yes/no question, its orange for a rating.
   *
   * A flagged question used to be shaded in orange, so two maps of the
   * same shape - one of a question with a problem keyword in it, one
   * without - were different colours for a reason no reader could see.
   * A map of the worse end of a scale is not that case: it is the only
   * map a rating gets, it is always of the bad answers, and the rule is
   * on the page in the line under the title. Deep where the share is
   * high, as every map here is.
   */
  const img = mapPng(
    rateByPlace(dataset, q, shaded, filter),
    '%',
    mapShade(rated),
    1400,
    dataset.division,
  );
  const w = CONTENT.w;
  const h = (w / img.width) * img.height;
  if (top + h > PAD.bottom) return;
  s.addImage({
    data: `data:image/png;base64,${toBase64(img.data)}`,
    ...place({ x: PAD.x, y: top, w, h }, 'rate map'),
  });
}

/** Canvas bytes to base64, for pptxgenjs image data URIs. */
function toBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function addRatingsSlide(
  pptx: PptxGenJS,
  dataset: Dataset,
  filter: boolean[] | undefined,
): void {
  // Every question the form scores, found by its scale rather than by its
  // section letter. See `ratingQuestions`.
  const scored = ratingQuestions(dataset)
    .map((q) => ({ q, b: analyse(dataset, q, filter) }))
    .filter((r) => r.b.meanScore !== undefined);
  if (scored.length === 0) return;

  // The axis runs to the top of the longest scale, so a four-point scale is
  // not drawn against a five-point one and read as a worse day than it was.
  const points = Math.max(...scored.map((r) => r.q.scale?.length ?? 5));

  const s = pptx.addSlide({ masterName: 'BASE' });
  const top = heading(
    s,
    'Overall assessments',
    `Mean of each rating question, out of ${points}.`,
  );
  s.addChart(
    pptx.ChartType.bar,
    [{
      name: 'Mean score',
      labels: topDown(scored).map(
        (r) => wrapText(`${r.q.code} ${r.q.label}`, 5.4, 2, TYPE.category),
      ),
      values: topDown(scored).map((r) => Number(r.b.meanScore!.toFixed(1))),
    }],
    {
      ...place({ x: PAD.x, y: top, w: CONTENT.w, h: PAD.bottom - top }, 'ratings chart'),
      ...BARE,
      barDir: 'bar', chartColors: [ACCENT_DEEP],
      showValue: true, dataLabelPosition: 'outEnd',
      dataLabelColor: MUTED, dataLabelFontSize: TYPE.dataLabel,
      // Without an explicit format PowerPoint inherits the cell's General
      // format and prints a mean of 3.5 as "3", which is the one number on
      // this slide where the decimal is the whole point. One place, as
      // `scoreLabel` writes it everywhere else.
      // The locale prefix asks for a full stop: a chart label is otherwise
      // written with whatever decimal separator the reader's Windows is
      // set to, and these decks are read in several of them.
      dataLabelFormatCode: `${DECIMAL}0.0`,
      catAxisLabelFontSize: TYPE.category, showLegend: false,
      valAxisMinVal: 0, valAxisMaxVal: points,
    },
  );
}

/* ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ */
/* Question slides                                                     */
/* ------------------------------------------------------------------ */

/**
 * Reverse a horizontal bar chart's data so it reads top to bottom.
 *
 * PowerPoint draws the first category of a bar chart at the BOTTOM of the
 * axis, so data in the order it should be read comes out upside down: a
 * chart sorted commonest-first displayed rarest-first, and a rating scale
 * ran from "Very good" at the bottom to "Very bad" at the top. Every
 * horizontal bar chart therefore hands PowerPoint its categories reversed,
 * and only here, so the ordering decided in `analyse` stays the ordering a
 * reader sees. Column charts are unaffected: they run left to right in data
 * order, which is why a time question is drawn as columns.
 */
function topDown<T>(items: T[]): T[] {
  return [...items].reverse();
}

/** A question and everything the slide needs to know about it. */
interface Planned {
  q: Question;
  b: ReturnType<typeof analyse>;
  counts: ReturnType<typeof displayCounts>;
  /** The groups to stack answers across. Either may be empty. */
  parties: string[];
  areas: string[];
  /** Set for a prose question: the words to draw instead of a chart. */
  words?: WordCount[];
  /** Set for a text question the tool does not chart: the answers as written. */
  written?: WrittenAnswer[];
  /** Set for the team question: one chart per team type. */
  teams?: TeamPanel[];
  /** The answers as shares - nationally, by station type, by area. */
  shares: Shares | null;
  full: boolean;
  /** The period filter this deck was built under, where there is one. */
  filter?: boolean[];
}

/** See `needsCountsPage`, which the export dialogue counts from. */
function countsNeeded(dataset: Dataset, p: Planned): boolean {
  // A count asked only of the stations where something happened is
  // named rather than charted. See `namesStationsOnly`.
  if (namesStationsOnly(dataset, p.q)) return false;
  return needsCountsPage(p.shares !== null, p.parties);
}

function plan(dataset: Dataset, q: Question, filter: boolean[] | undefined): Planned | null {
  const b = analyse(dataset, q, filter);
  /*
   * The teams first, whatever the column classifies as.
   *
   * Eight reports from eight different teams is a column of distinct
   * values, which is free text by every test this tool has, and the
   * closing form's A.1 was being turned into a word cloud of team
   * numbers - or, since the cloud needs a canvas, into nothing at all.
   * See `teamReports`.
   */
  /*
   * Sixty teams on one axis is a wall; one chart per team type is a
   * page that can be read, and every column the form prints a team
   * number in is on it - the ones after the first draw nothing of
   * their own rather than repeating the page.
   */
  if (isTeamQuestion(dataset, q)) {
    const teams = teamReports(dataset, filter);
    if (teams.length === 0) return null;
    const first = teamQuestion(dataset);
    if (first && first.columns[0] !== q.columns[0]) return null;
    return { q, b, counts: [], parties: [], areas: [], teams, shares: null, full: true, filter };
  }
  // The constituency question is a list of places: it is charted, in
  // geographic order, not turned into a cloud of place names.
  /*
   * Prose gets the cloud; anything else written in is listed as it was
   * written. "A.5 Specific location of the event" is prose and "A.4
   * Village / Community" is a place name, and until now the second kind
   * was dropped from the export list altogether - the form asked the
   * question, an observer answered it, and the deck did not mention it.
   * See `listsAnswers`.
   */
  if (listsAnswers(dataset, q, filter)) {
    const written = writtenAnswers(dataset, q, filter);
    if (written.length === 0) return null;
    return { q, b, counts: [], parties: [], areas: [], written, shares: null, full: true, filter };
  }
  if (q.kind === 'text' && !isConstituencyQuestion(dataset, q)) {
    // Clouds are drawn on a canvas, so a Node build has none to draw on.
    if (typeof document === 'undefined') return null;
    const words = wordFrequencies(textValues(dataset, q, filter));
    if (words.length === 0) return null;
    return { q, b, counts: [], parties: [], areas: [], words, shares: null, full: true, filter };
  }
  if (b.total.length === 0) return null;
  const { parties, areas } = slideBreakdown(q, b);
  return {
    q,
    b,
    counts: displayCounts(q, b),
    parties,
    areas,
    shares: sharesAcross(dataset, q, filter, b),
    full: needsOwnSlide(q, b),
    filter,
  };
}

/** The section the turnout curve is read after. */
const TURNOUT_AFTER = 'C';

function addQuestionSlides(
  pptx: PptxGenJS,
  dataset: Dataset,
  questions: Question[],
  filter: boolean[] | undefined,
  canDrawMaps = false,
  /** The turnout page, drawn once section C has had its pages. */
  afterSection?: () => void,
): void {
  const planned = questions
    .map((q) => plan(dataset, q, filter))
    .filter((x): x is Planned => x !== null);
  // The reports this deck covers, which under a period filter is not
  // every row in the file. A base printed under a table has to be the
  // base the table was drawn from.
  const reports = filter ? filter.filter(Boolean).length : dataset.table.rows.length;

  // A section of questions asked the same way opens with all of them on
  // one chart. See `sectionOverviews`.
  const overviews = sectionOverviews(dataset, questions, filter);
  const opened = new Set<string>();

  let pending = afterSection;
  for (let i = 0; i < planned.length; ) {
    const first = planned[i]!;
    if (first.q.section && !opened.has(first.q.section)) {
      if (pending && opened.has(TURNOUT_AFTER)) {
        pending();
        pending = undefined;
      }
      opened.add(first.q.section);
      for (const o of overviews.filter((x) => x.section === first.q.section)) {
        addSectionSlide(pptx, o);
      }
    }
    if (first.teams) {
      addTeamSlides(pptx, first.q, first.teams);
      i += 1;
      continue;
    }
    // A question listed rather than charted has no map and no shares:
    // "Fajara" is not an answer a second page can say anything more about.
    if (first.written) {
      addWrittenAnswersSlide(pptx, first.q, first.written, reports);
      i += 1;
      continue;
    }
    const drawn = [first];
    i += 1;
    if (countsNeeded(dataset, first)) {
      const second = planned[i];
      // Two share a slide only when neither needs the room, and only
      // where both have a page of counts to put on it.
      const pair =
        !first.full && second && !second.full && countsNeeded(dataset, second)
          ? second
          : undefined;
      const slide = pptx.addSlide({ masterName: 'BASE' });
      if (pair) {
        const cols = columns(2);
        drawQuestion(pptx, slide, dataset, first, cols[0]!);
        drawQuestion(pptx, slide, dataset, pair, cols[1]!);
        drawn.push(pair);
        i += 1;
      } else {
        drawQuestion(pptx, slide, dataset, first, { x: PAD.x, w: CONTENT.w });
      }
    }

    /*
     * The question's own page, then the map of the same answers.
     *
     * Where the question has a page of counts the map follows it, as the
     * reference deck sets it, and the shares come after. Where the shares
     * page is the question's own page it comes first and the map follows
     * that instead. A question with nothing to add in one of the three
     * draws no slide for it.
     */
    for (const p of drawn) {
      const sharesFirst = !countsNeeded(dataset, p);
      if (sharesFirst) addSharesSlide(pptx, dataset, p);
      if (canDrawMaps) {
        const kind = mapKindFor(dataset, p.q, p.b);
        if (kind === 'area') {
          // The question naming the area is followed by both maps: the
          // areas, and then where the reports came from inside them.
          addMapSlide(pptx, dataset, filter);
          addConstituencyMapSlide(pptx, dataset, filter);
        }
        else if (kind === 'rate') {
          addRateMapSlide(pptx, dataset, filter, p);
          // And the same answer by constituency, which the areas cannot
          // show: Brikama is twelve of them.
          // Every answer, as wedges of the circle, rather than the one
          // the map above shades: the area map carries the rate and
          // this carries the reports it was worked out from.
          addAnswerConstituencyMapSlide(pptx, dataset, p.q, displayCounts(p.q, p.b), filter);
        } else if (kind === 'poor') {
          addRateMapSlide(pptx, dataset, filter, p, poorLabels(p.q));
          addAnswerConstituencyMapSlide(pptx, dataset, p.q, displayCounts(p.q, p.b), filter);
        }
        else if (kind === 'pie') {
          addPieMapSlide(pptx, dataset, p);
          /*
           * And the same pies by constituency.
           *
           * Section G asks how the procedure went on a four-point
           * scale, and the areas are seven: Brikama is twelve
           * constituencies and one pie, so a page of them says where
           * the name was not called out only to the nearest region.
           * The constituency map is the same drawing a rating
           * question has had after its shaded map all along, and the
           * reason is the same - an area holds twelve of them.
           */
          addAnswerConstituencyMapSlide(pptx, dataset, p.q, displayCounts(p.q, p.b), filter);
        }
      }
      if (!sharesFirst) addSharesSlide(pptx, dataset, p);
      // The table of the stations behind the map, which needs no canvas
      // and so is drawn whether or not the maps are.
      if (isRatingQuestion(p.q)) {
        const poor = poorReports(dataset, p.q, filter);
        addStationTableSlide(
          pptx,
          dataset,
          p.q,
          poor,
          'Rating',
          `Rated ${poorLabels(p.q).join(' or ').toLowerCase()} on ${poor.length} of ${
            dataset.table.rows.length
          } reports.`,
        );
      }
      // And the stations behind a follow-up, which is a list of where
      // something went wrong however few of them answered it.
      if (namesStations(dataset, p.q)) {
        const named = answeredReports(dataset, p.q, filter);
        addStationTableSlide(
          pptx,
          dataset,
          p.q,
          named,
          answerHead(p.q),
          `Answered on ${named.length} of ${dataset.table.rows.length} reports.`,
        );
      }
      addRatingHourSlide(pptx, dataset, p.q, filter);
      addCampaignDaySlide(pptx, dataset, p.q, filter);
    }
  }
  // Where section C is the last one in the deck, the curve closes it.
  if (pending && opened.has(TURNOUT_AFTER)) pending();
}

/** A word as a column heading: "Region", not "region". */
function title(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

/**
 * The stations behind the map of the worse end of a scale.
 *
 * The map says how much of an area was rated badly; a mission then asks
 * which stations those were, and the reference deck answers it with a
 * table beside the map. A column the form does not ask for is left out
 * rather than filled with blanks, and ten rows to a page: a table a
 * reader cannot read from the back of the room is not a briefing slide.
 */
/**
 * The last column's heading, read off the question's own wording.
 *
 * "If No to D.1  the delay was:" is a sentence about one column of a
 * table, and the table wants the noun out of it. Anything this cannot
 * shorten to a heading keeps the generic word rather than printing the
 * question twice.
 */
export function answerHead(q: Question): string {
  // A count's column is headed by what it counts off. "If Yes, how
  // many approximately?" shortens to nothing a table can use, and the
  // figures under it are plainly how many.
  if (q.kind === 'numeric') return /how many/i.test(q.label) ? 'How many' : 'Number';
  const word = q.label
    // "If No to D.1" and no further, or the clause eats the sentence it
    // was meant to introduce and every table is headed "Answer".
    .replace(/^if\s+(yes|no)\b(\s+to\s+\S+)?\s*[,:]?\s*/i, '')
    .replace(/\s+(was|were|is|are)\b.*$/i, '')
    .replace(/^the\s+/i, '')
    .replace(/[.:?]\s*$/, '')
    .trim();
  if (word.length === 0 || word.length > 18) return 'Answer';
  return word.charAt(0).toUpperCase() + word.slice(1);
}

function addStationTableSlide(
  pptx: PptxGenJS,
  dataset: Dataset,
  q: Question,
  reports: PoorReport[],
  lastHead: string,
  sub: string,
): void {
  if (reports.length === 0) return;

  const columns: { head: string; of: (r: PoorReport) => string; w: number }[] = [];
  if (reports.some((r) => r.area)) {
    columns.push({
      head: title(AREA_WORDS[dataset.division].one),
      of: (r) => r.area,
      w: 3,
    });
  }
  if (reports.some((r) => r.constituency)) {
    columns.push({ head: 'Constituency', of: (r) => r.constituency, w: 3.6 });
  }
  if (reports.some((r) => r.station)) {
    // "Polling station" on the polling-day forms, "Collation centre" on
    // the collation form, because that is what each of them asks for.
    columns.push({ head: placeHead(stationQuestion(dataset)), of: (r) => r.station, w: 3.6 });
  }
  // A rating is a word or two; "Between 16-30 minutes" is not, and the
  // column it is in should not wrap every row of the table.
  const widest = Math.max(...reports.map((r) => r.rating.length));
  columns.push({ head: lastHead, of: (r) => r.rating, w: widest > 12 ? 3.4 : 2.2 });

  const total = columns.reduce((t, c) => t + c.w, 0);
  const widths = columns.map((c) => (c.w / total) * CONTENT.w);

  for (let i = 0; i < reports.length; i += POOR_ROWS) {
    const page = reports.slice(i, i + POOR_ROWS);
    const s = pptx.addSlide({ masterName: 'BASE' });
    const top = heading(s, `${q.code} ${q.label}`.trim(), sub);
    s.addTable(
      [
        columns.map((c) => ({
          text: c.head,
          options: { bold: true, color: INK, fill: { color: PANEL } },
        })),
        ...page.map((r) => columns.map((c) => ({ text: c.of(r), options: { color: INK } }))),
      ],
      {
        ...place(
          { x: PAD.x, y: top, w: CONTENT.w, h: PAD.bottom - top },
          `poor table ${q.code} ${i}`,
        ),
        colW: widths,
        // A row is as tall as a line of it needs; left to fill the box,
        // two rows of a ten-row table were an inch and a half each.
        rowH: 0.42,
        fontSize: TYPE.table,
        fontFace: FONT,
        border: { type: 'solid', color: RULE, pt: 1 },
        valign: 'middle',
        autoPage: false,
      },
    );
  }
}

/**
 * The answers to a question the deck does not chart, as written.
 *
 * Thirteen village names written by thirteen observers are thirteen
 * bars of one, and a chart of them says only that thirteen different
 * things were written down. Listed, they are what the form actually
 * collected - and they were not in the deck at all before this, because
 * a question the tool could not chart was dropped from the export list
 * without saying so.
 *
 * Commonest first, so an answer two observers gave is at the top of the
 * first page, and the count column only where some answer was given
 * twice: a column of ones is a column of nothing. Ten rows to a page,
 * as the station tables are, and nothing merged by similarity - two
 * spellings of a place stay two rows, because collapsing them would be
 * the tool deciding which one the observer meant.
 */
function addWrittenAnswersSlide(
  pptx: PptxGenJS,
  q: Question,
  written: WrittenAnswer[],
  reports: number,
): void {
  if (written.length === 0) return;
  const repeated = written.some((w) => w.n > 1);
  const answered = written.reduce((t, w) => t + w.n, 0);
  const sub = `Answers as written, from ${answered} of ${reports} reports.`;
  const widths = repeated ? [CONTENT.w - 1.8, 1.8] : [CONTENT.w];

  answerPages(written).forEach((page, i) => {
    const s = pptx.addSlide({ masterName: 'BASE' });
    const top = heading(s, `${q.code} ${q.label}`.trim(), sub);
    const head = [
      { text: answerHead(q), options: { bold: true, color: INK, fill: { color: PANEL } } },
      ...(repeated
        ? [{ text: 'Reports', options: { bold: true, color: INK, fill: { color: PANEL } } }]
        : []),
    ];
    s.addTable(
      [
        head,
        ...page.map((w) => [
          { text: w.answer, options: { color: INK } },
          ...(repeated ? [{ text: String(w.n), options: { color: INK } }] : []),
        ]),
      ],
      {
        ...place(
          { x: PAD.x, y: top, w: CONTENT.w, h: PAD.bottom - top },
          `answers table ${q.code} ${i}`,
        ),
        colW: widths,
        rowH: 0.42,
        fontSize: TYPE.table,
        fontFace: FONT,
        border: { type: 'solid', color: RULE, pt: 1 },
        valign: 'middle',
        autoPage: false,
      },
    );
  });
}

/**
 * The headline rating against the hour the observer left.
 *
 * How the day went is the question the deck opens on; when it went that
 * way is the question a mission asks next, and the reference deck gives
 * it a page of its own. Drawn for the first rating question only - five
 * of these would be five pages saying the same thing in five ways - and
 * as counts rather than shares, because an hour holding two reports and
 * an hour holding forty are not the same evidence and the columns say
 * so by their height.
 */
function addRatingHourSlide(
  pptx: PptxGenJS,
  dataset: Dataset,
  q: Question,
  filter: boolean[] | undefined,
): void {
  if (ratingQuestions(dataset)[0]?.columns[0] !== q.columns[0]) return;
  const read = ratingByHour(dataset, q, filter);
  if (!read || read.hours.length < 2) return;

  const s = pptx.addSlide({ masterName: 'BASE' });
  const top = heading(s, `${q.code} ${q.label}`.trim());
  const colours = read.answers.map((label, i) => colourFor(label, i, q.scale));

  // As many rows as the answers need, so a wide legend takes room
  // from the chart rather than running off the slide.
  const legendH = LEGEND_ROW * legendRows(read.answers, CONTENT.w).length;
  const totalH = (TYPE.category * 1.7) / 72;
  const band = ((TYPE.category * 1.4) / 72) * 2.4;
  const frameH = PAD.bottom - legendH - top;
  const plotH = frameH - totalH - band;
  // The top of the axis is stated, so each hour's total can be written
  // just over its own column rather than along a line of its own.
  const tall = axisTop(Math.max(...read.hours.map((h) => h.n)));

  s.addChart(
    pptx.ChartType.bar,
    read.answers.map((label) => ({
      name: label,
      labels: read.hours.map((h) => h.label),
      values: read.hours.map((h) => h.counts.find((c) => c.label === label)?.n ?? 0),
    })),
    {
      ...place({ x: PAD.x, y: top, w: CONTENT.w, h: frameH }, 'rating by hour'),
      ...BARE,
      layout: { x: 0, y: totalH / frameH, w: 1, h: plotH / frameH },
      barDir: 'col',
      barGrouping: 'stacked',
      barGapWidthPct: 40,
      chartColors: colours,
      showValue: true,
      dataLabelPosition: 'ctr',
      dataLabelColor: ON_FILL,
      dataLabelFontSize: TYPE.dataLabel,
      // An hour nobody rated that way is not labelled nought.
      dataLabelFormatCode: '0;;;',
      catAxisLabelFontSize: TYPE.category,
      // No axis title. The hours are a clock, which reads as one
      // without being told, and a line of small print under a chart is
      // the first thing a projector loses.
      valAxisMinVal: 0,
      valAxisMaxVal: tall,
      showLegend: false,
    },
  );

  /*
   * The hour's own total, just over its own column.
   *
   * Written along one line at the head of the chart it sat an inch
   * above the short columns and touching the tall ones, and a reader
   * had to work out which figure belonged to which hour.
   */
  const slot = CONTENT.w / read.hours.length;
  read.hours.forEach((h, i) => {
    const colTop = top + totalH + plotH * (1 - h.n / tall);
    s.addText(String(h.n), {
      ...place(
        { x: PAD.x + i * slot, y: colTop - totalH, w: slot, h: totalH },
        `hour total ${i}`,
      ),
      fontSize: TYPE.category, color: MUTED, fontFace: FONT,
      align: 'center', valign: 'bottom',
    });
  });

  addLegendRow(pptx, s, read.answers, colours, {
    x: PAD.x, y: PAD.bottom - legendH, w: CONTENT.w, h: legendH,
  });
}

/**
 * One question across the days of the campaign.
 *
 * How big the events were and what they cost, day after day: the two
 * things the form asks about the event itself, and the only pages in
 * the deck whose axis is the calendar. A campaign is read this way -
 * whether the crowds came in the last week, whether the costly
 * rallies waited for the official period - and a single total cannot
 * show it.
 *
 * The columns are counts and not shares, because a day often holds one
 * or two events and "100% high cost" off one rally is the figure this
 * tool exists not to print. Every day between the first and the last
 * is on the axis, so a day nobody observed is a gap a reader can see.
 *
 * The line is the start of the official campaign period, drawn between
 * the day before it and the day itself. Faint, because it is the
 * ground the columns stand on rather than a thing to read, and named
 * in the line under the heading: a rule across a chart that nothing
 * explains is a mark a reader has to guess at.
 */
function addCampaignDaySlide(
  pptx: PptxGenJS,
  dataset: Dataset,
  q: Question,
  filter: boolean[] | undefined,
): void {
  const read = byCampaignDay(dataset, q, filter);
  if (!read || read.days.length < 2) return;

  const s = pptx.addSlide({ masterName: 'BASE' });
  const straddles = read.before > 0 && read.before < read.days.length;
  const top = heading(
    s,
    `${q.code} ${q.label}`.trim(),
    straddles
      ? `Events by day. The line is the start of the official campaign period, ${CAMPAIGN_START_LABEL}.`
      : 'Events by day.',
  );
  // The same colours this question wears on every other page of the
  // deck, through `answerFills`: a band is not one colour here and
  // another three slides back.
  const colours = answerFills(read.answers, q.scale);

  const legendH = LEGEND_ROW * legendRows(read.answers, CONTENT.w).length;
  const totalH = (TYPE.category * 1.7) / 72;
  const band = ((TYPE.category * 1.4) / 72) * 2.4;
  const frameH = PAD.bottom - legendH - top;
  const plotH = frameH - totalH - band;
  // The top of the axis is stated, so the day's own total can be
  // written just over its own column.
  const tall = axisTop(Math.max(...read.days.map((d) => d.n)));

  s.addChart(
    pptx.ChartType.bar,
    read.answers.map((label) => ({
      name: label,
      labels: read.days.map((d) => d.label),
      values: read.days.map((d) => d.counts.find((c) => c.label === label)?.n ?? 0),
    })),
    {
      ...place({ x: PAD.x, y: top, w: CONTENT.w, h: frameH }, 'campaign day'),
      ...BARE,
      layout: { x: 0, y: totalH / frameH, w: 1, h: plotH / frameH },
      barDir: 'col',
      barGrouping: 'stacked',
      barGapWidthPct: 40,
      chartColors: colours,
      showValue: true,
      dataLabelPosition: 'ctr',
      dataLabelColor: ON_FILL,
      dataLabelFontSize: TYPE.dataLabel,
      // A day on which nothing was that size is not labelled nought.
      dataLabelFormatCode: '0;;;',
      catAxisLabelFontSize: TYPE.category,
      // No axis title: a row of dates reads as a calendar without
      // being told, and a line of small print under a chart is the
      // first thing a projector loses.
      valAxisMinVal: 0,
      valAxisMaxVal: tall,
      showLegend: false,
    },
  );

  const slot = CONTENT.w / read.days.length;

  /*
   * The line between the two periods, and what each side of it is.
   *
   * On the boundary between two columns rather than on a column, which
   * is where the calendar changes: the day before the campaign period
   * belongs to one side and the first day of it to the other.
   */
  if (straddles) {
    const x = PAD.x + slot * read.before;
    s.addShape(pptx.ShapeType.line, {
      ...place({ x, y: top + totalH, w: 0, h: plotH }, 'campaign period line'),
      line: { color: MUTED, width: 1.25, dashType: 'dash', transparency: 55 },
    });
  }

  /*
   * The day's own total, just over its own column.
   *
   * Written along one line at the head of the chart it sat an inch
   * above the short columns, and a reader had to work out which figure
   * belonged to which day.
   */
  read.days.forEach((d, i) => {
    if (d.n === 0) return;
    const colTop = top + totalH + plotH * (1 - d.n / tall);
    s.addText(String(d.n), {
      ...place({ x: PAD.x + i * slot, y: colTop - totalH, w: slot, h: totalH }, `day total ${i}`),
      fontSize: TYPE.category, color: MUTED, fontFace: FONT,
      align: 'center', valign: 'bottom',
    });
  });

  addLegendRow(pptx, s, read.answers, colours, {
    x: PAD.x, y: PAD.bottom - legendH, w: CONTENT.w, h: legendH,
  });
}

/**
 * The figures a chart cannot carry, in a strip under the question.
 *
 * Two things the mission asked for that no chart on these pages says.
 * A tick box per party says what share of stations each party's agent
 * was at and never says what share had one at all - which for "E.2
 * Polling agents present" is the finding, because a station nobody was
 * watching is the thing a briefing is read for. And a count charted as
 * a composition says what share of stations had none and what share
 * had four or more, but not how many there were on average.
 *
 * A strip rather than a line of prose under the heading: these are
 * figures, and the page they sit on is read at the back of a room. It
 * takes its half-inch from the chart, which is cheaper than the corner
 * of a slide that a two-line heading would reach into.
 */
const STRIP_ROW = 0.46;

/** One row where the figures fit side by side, and one each where they do not. */
function stripLayout(
  figures: [string, string][],
  w: number,
): { perRow: number; height: number } {
  const fits = (perRow: number) =>
    figures.every(([caption, value]) =>
      fitsAt(`${caption}  ${value}`, w / perRow - 0.36, 1, TYPE.figureLabel),
    );
  // Side by side where they fit, which on a full slide they do. Half a
  // slide holds "None of these  1 of 8 (13%)" and not two of them, and a
  // figure wrapped onto a second line reads as two figures.
  const perRow = fits(figures.length) ? figures.length : 1;
  return { perRow, height: STRIP_ROW * Math.ceil(figures.length / perRow) };
}

export function stripHeight(figures: [string, string][], w: number): number {
  return figures.length === 0 ? 0 : stripLayout(figures, w).height + 0.12;
}

export function questionFigures(
  dataset: Dataset,
  q: Question,
  b: ReturnType<typeof analyse>,
  filter: boolean[] | undefined,
): [string, string][] {
  const out: [string, string][] = [];

  const presence = blockPresence(dataset, q, filter);
  if (presence) {
    const share = (n: number) => `${n} of ${presence.reports} (${Math.round((n / presence.reports) * 100)}%)`;
    out.push(['At least one of these', share(presence.any)]);
    out.push(['None of these', share(presence.none)]);
  }

  const avg = countAverage(q, b);
  if (avg) {
    out.push(['Mean per report', countLabel(avg.mean)]);
    // The answer that set the mean, where one report wrote most of the
    // total: a mean of 86.9 citizen observers off a station that saw 678
    // is true of nowhere, and unexplained it is the figure this tool
    // exists not to print.
    if (avg.outlier) out.push(['Highest answer', avg.highest.toLocaleString('en-GB')]);
    /*
     * And the total, named by what was counted where the page already
     * carries a second one.
     *
     * A share of a parent count writes the whole over each column -
     * 110 polling staff - so "Total counted 50" under it is two totals
     * and nothing to tell a reader which is which. The legend beside
     * it says "Female", so the caption does too.
     */
    out.push([
      b.percent?.counted ? `Total ${partLabel(q).toLowerCase()}` : 'Total counted',
      avg.total.toLocaleString('en-GB'),
    ]);
  }

  return out;
}

function drawFigureStrip(
  pptx: PptxGenJS,
  slide: PptxGenJS.Slide,
  figures: [string, string][],
  box: { x: number; y: number; w: number },
): void {
  if (figures.length === 0) return;
  const { perRow, height } = stripLayout(figures, box.w);
  slide.addShape(pptx.ShapeType.rect, {
    ...place({ ...box, h: height }, 'figure strip'),
    fill: { color: PANEL },
    line: { color: PANEL },
  });
  const w = box.w / perRow;
  figures.forEach(([caption, value], i) => {
    slide.addText(
      [
        { text: `${caption}  `, options: { color: MUTED } },
        { text: value, options: { color: INK, bold: true } },
      ],
      {
        ...place(
          {
            x: box.x + (i % perRow) * w + 0.18,
            y: box.y + Math.floor(i / perRow) * STRIP_ROW + 0.03,
            w: w - 0.3,
            h: STRIP_ROW - 0.06,
          },
          `figure ${i}`,
        ),
        fontSize: TYPE.figureLabel,
        fontFace: FONT,
        valign: 'middle',
      },
    );
  });
}

/**
 * A whole section of questions asked the same way, on one page.
 *
 * One row per question, each row a full-width 100% stacked bar, so the
 * section reads as one picture: the reference deck's "Section F" page,
 * where the one question answered No on a third of reports stands out from
 * nine answered No on a twentieth without a number being read.
 */
function addSectionSlide(pptx: PptxGenJS, o: SectionOverview): void {
  const s = pptx.addSlide({ masterName: 'BASE' });
  // No heading either: every row on the page is named with its own code,
  // so "Section C" over a page of C.1 to C.8 is a word the rows have
  // already said, and the bars take the inch instead.
  const top = PAD.top;
  const rows = topDown(o.rows);
  // The polarity of ten questions at once is not one question's polarity,
  // so the colours are the fixed ones: Yes light, No dark, NA grey, and a
  // scale shaded along itself.
  const colours = fillsFor(
    o.answers.map((label) => ({ label })),
    { judged: false, scale: o.rows[0]?.question.scale, perMark: true },
  );

  // The question text, at the one size the deck allows, in the width a
  // category axis gets before PowerPoint starts dropping labels - over two
  // lines, because a section's questions are sentences and one line of
  // them ended at "Did you observe any particular problem ...".
  const names = rows.map((r) =>
    wrapText(`${r.question.code} ${r.question.label}`.trim(), 5.6, 2, TYPE.category),
  );

  // Each row is one whole, so its shares are rounded to make one. See
  // `wholePercents`: 77.5 and 22.5 both round up, and the bar printed
  // 78% beside 23%.
  const shares = rows.map((r) => wholePercents(o.answers.map((_, i) => r.counts[i]?.pct ?? 0)));

  s.addChart(
    pptx.ChartType.bar,
    o.answers.map((label, i) => ({
      name: label,
      labels: names,
      values: rows.map((_, j) => shares[j]![i]!),
    })),
    {
      ...place({ x: PAD.x, y: top, w: CONTENT.w, h: PAD.bottom - top }, 'section chart'),
      ...BARE,
      // Nought to all of it, stated rather than left to the renderer.
      // See `FULL_SCALE`: eight rows all answered Yes on nine reports in
      // ten were drawn as half a bar each.
      ...FULL_SCALE,
      barDir: 'bar',
      barGrouping: 'percentStacked',
      barGapWidthPct: 40,
      chartColors: colours,
      showValue: true,
      dataLabelPosition: 'ctr',
      dataLabelColor: ON_FILL,
      dataLabelFontSize: TYPE.dataLabel,
      // Hide the zeros: a stacked bar labels every series on every row,
      // including the answers nobody gave.
      dataLabelFormatCode: '0"%";;;',
      catAxisLabelFontSize: TYPE.category,
      showLegend: true,
      legendPos: 't',
      legendFontSize: TYPE.legend,
    },
  );
}

/**
 * One question's answers as shares: nationally, by station type, by area.
 *
 * The question's own slide counts the answers, which is what a briefing
 * opens with; this is the page that bears comparison between places, since
 * a count cannot be compared between an area holding eighty reports and
 * one holding nine. Every column carries the reports behind it.
 */
/**
 * The gap between two columns, as a share of a column's own width.
 *
 * Stated here because the figures written on the columns have to know
 * where the columns are, and PowerPoint is told the same number.
 */
const SHARE_GAP = 0.2;

/*
 * The room a panel's turned names need, as a share of the chart's box.
 *
 * A stated plot area is honoured only as far as the names below it
 * allow: a name turned through 45 degrees hangs down and to the left
 * of its own tick, and where the first one would run off the left edge
 * of the chart the renderer moves the plot right until it fits and
 * takes the room off the columns. The figures this tool writes are
 * placed against the plot area it stated, so they came out left of
 * their columns by three points on the first and nothing by the last -
 * which on a panel of eight parties put the "1" of "100%" off the
 * column and onto the paper, where white type is not there at all.
 *
 * So the reservation is the one the renderer would make and a little
 * over: the room a name needs beyond its own half-slot, measured on
 * every name rather than on the longest, because a long name in the
 * middle of the panel has the slots before it to hang over and costs
 * the columns nothing. It is reserved on both sides although the names
 * hang on one, because the renderers do not read a one-sided plot area
 * the same way - PowerPoint drew a plot stated 70% wide and 30% in as
 * 70% wide and centred - and because a symmetric one puts the columns
 * under the middle of the panel's own title. Stated this way the
 * rectangle this tool draws on is the rectangle the renderer draws.
 *
 * Each pass narrows the slots, which leaves the names more to hang
 * over, so the reservation is settled rather than solved.
 */
function insetFor(panel: SharePanel, w: number, rotate: number): number {
  if (rotate === 0) return 0;
  /* Arial, generously: the measurement may only ever be the large one. */
  const reach = panel.groups.map(
    (g) => (g.label.length * TYPE.category * 0.58 * Math.SQRT1_2) / 72,
  );
  let inset = 0;
  for (let pass = 0; pass < 4; pass += 1) {
    const slot = ((1 - inset) * w) / panel.groups.length;
    const over = Math.max(0, ...reach.map((r, j) => r - (j + 0.5) * slot));
    inset = Math.min(0.45, (2 * over) / w);
  }
  return inset;
}

/** Where a panel's plot area starts, inside the chart's own box. */
function plotXOf(x: number, w: number, inset: number): number {
  return x + (inset / 2) * w;
}

/** How wide it is. */
function plotWOf(w: number, inset: number): number {
  return w * (1 - inset);
}

/**
 * A panel's columns, each rounded to shares that make one whole.
 *
 * Every column of a 100% stacked chart is a whole of its own, so each
 * is rounded on its own: the figures written on it have to add to 100
 * because the column they are written on does. See `wholePercents`.
 */
function columnShares(panel: SharePanel, answers: string[]): number[][] {
  return panel.groups.map((g) => wholePercents(answers.map((_, k) => g.counts[k]?.pct ?? 0)));
}

/** How wide a figure is at 1pt, in points. Arial, which the deck is set in. */
function figureWidth(text: string): number {
  return [...text].reduce((w, c) => w + (c === '%' ? 0.889 : 0.556), 0);
}

/** The widest figure a panel writes. */
function widestFigure(panel: SharePanel, answers: string[]): string {
  let widest = '';
  columnShares(panel, answers).forEach((values) => {
    if (values.reduce((a, v) => a + v, 0) <= 0) return;
    values.forEach((v) => {
      const text = `${v}%`;
      if (v > 0 && figureWidth(text) > figureWidth(widest)) widest = text;
    });
  });
  return widest;
}

/**
 * The largest a panel may set its figures at and keep them on their
 * columns. A hair inside the column, so a figure never touches an edge.
 */
function columnFit(panel: SharePanel, answers: string[], colW: number): number {
  const widest = widestFigure(panel, answers);
  if (widest === '') return 0;
  return Math.floor((colW * 0.96 * 72) / figureWidth(widest));
}

/*
 * The size a panel's figures are set at, or nothing.
 *
 * `TYPE.dataLabel` wherever the columns have room for it, which is what
 * every other figure in the deck is set at and what the briefing team
 * reads across the four forms. It is the panel's own columns that take
 * it below that and nothing else: eight parties leave a column a third
 * of an inch wide, "100%" at 12pt is four tenths, and white type that
 * runs off the end of its column onto the page is not small print but
 * no print at all - the briefing team read it as the figure having
 * slipped sideways.
 *
 * The widest figure the panel writes decides it, so a panel sets all
 * of its figures one size: sized to its own segment, the national
 * column came out at 20 beside a panel of eight at 15, and sized to
 * its own text "100%" came out smaller than the "19%" beneath it, both
 * of which read as a figure saying something the figure did not say.
 * A panel whose columns cannot hold `COLUMN_MIN` goes without its
 * figures rather than carrying ones nobody can read.
 */
function panelFigureSize(fit: number): number | null {
  return fit >= COLUMN_MIN ? Math.min(TYPE.dataLabel, fit) : null;
}

/*
 * The share written on each segment, by this tool rather than by
 * PowerPoint.
 *
 * A data label gets a text box PowerPoint sizes itself, and it is far
 * narrower than the column it sits on: at 18pt "100%" did not fit one
 * and PowerPoint drew nothing at all, at 14pt it broke "11%" over two
 * lines, and at 12pt - the floor, and as low as a figure on a slide
 * goes - "100%" came out as "10", "0" and "%" on three lines, which a
 * reader at the back counts as three figures. There is nothing to set
 * against it: pptxgenjs writes `<a:bodyPr/>` for a data label with no
 * attributes, so the box cannot be told not to wrap.
 *
 * The plot area is stated rather than fitted, though - that is what
 * makes every panel's columns the same height - so where each segment
 * is drawn is known here, exactly, and the figure can be written on it
 * as a text box of the slide's own: one line, never wrapped, and never
 * dropped for want of room that the chart thought it did not have.
 * This is what the tick-box page already does with its counts.
 *
 * The shares are the rounded figures the chart itself was given, out of
 * their own total, because that is what PowerPoint stacks: three
 * answers rounding to 101 draw a column of 101 parts, and a label
 * placed on a hundred would drift off its segment.
 */
function drawShareValues(
  slide: PptxGenJS.Slide,
  q: Question,
  panel: SharePanel,
  answers: string[],
  plot: { x: number; y: number; w: number; h: number },
  pt: number | null,
): void {
  if (pt === null) return;
  const slot = plot.w / panel.groups.length;
  /*
   * The figure's box is the column itself, not the slot.
   *
   * A column is its slot less the gap PowerPoint leaves beside it, and
   * the figure is white: the part of it that overhangs the column is
   * drawn on the page, where white on white is invisible, so "100%"
   * centred on a narrow column read as "00%" sitting off to one side.
   * The box is the column, and `pageFigureSize` sets the type to fit it.
   */
  const room = slot / (1 + SHARE_GAP);
  const columns = columnShares(panel, answers);
  panel.groups.forEach((_g, j) => {
    const values = columns[j]!;
    const whole = values.reduce((a, v) => a + v, 0);
    if (whole <= 0) return;
    const centre = plot.x + (j + 0.5) * slot;
    let below = 0;
    values.forEach((value, k) => {
      const segH = (plot.h * value) / whole;
      // The first answer is drawn at the foot of the column, as
      // PowerPoint stacks the first series there.
      const segTop = plot.y + plot.h - ((below + value) / whole) * plot.h;
      below += value;
      if (value <= 0) return;
      // A segment too short to hold a line of it is left without a
      // figure: two figures on top of one another are worse than one
      // missing, and the exported table has every one of them.
      const lineH = (pt * 1.5) / 72;
      if (segH < lineH) return;
      slide.addText(`${value}%`, {
        ...place(
          { x: centre - room / 2, y: segTop + segH / 2 - lineH / 2, w: room, h: lineH },
          `share value ${q.code} ${j} ${k}`,
        ),
        fontSize: pt, color: ON_FILL, fontFace: FONT,
        align: 'center', valign: 'middle', wrap: false,
      });
    });
  });
}

function addSharesSlide(pptx: PptxGenJS, dataset: Dataset, planned: Planned): void {
  const { q, shares } = planned;
  if (!shares) return;

  const s = pptx.addSlide({ masterName: 'BASE' });
  // No line explaining the page - it is the same page for every
  // question - except where a column is not made of reports, which is
  // the unit and not a sentence about the chart. See `Shares.unit`.
  const headTop = heading(s, `${q.code} ${q.label}`.trim(), shares.unit);
  // And the mean, where the question counts something: the composition
  // says what share of stations had none, not how many there were.
  const figures = questionFigures(dataset, q, planned.b, planned.filter);
  drawFigureStrip(pptx, s, figures, { x: PAD.x, y: headTop, w: CONTENT.w });
  const top = headTop + stripHeight(figures, CONTENT.w);
  const colours = fillsFor(
    shares.answers.map((label) => ({ label })),
    { judged: JUDGED.test(q.label), scale: chartScale(q, planned.b.total), perMark: true },
  );

  /*
   * A panel is as wide as the columns in it.
   *
   * Given an equal share of the slide each, the national panel drew one
   * column four inches wide beside eight areas drawn as slivers. The
   * constant is the room the panel's own title and axis labels need
   * whatever is in it.
   */
  /*
   * The floor is for the panel of one column: at two and a bit it was
   * narrow enough that PowerPoint broke "11%" after the digits and set
   * the per cent sign on a line of its own, under the number.
   */
  const weights = shares.panels.map((p) => Math.max(p.groups.length + 1.2, 2.8));
  const total = weights.reduce((a, w) => a + w, 0);
  const free = CONTENT.w - PAD.gap * (shares.panels.length - 1);
  const titleH = 0.56;
  /*
   * One legend, drawn under the panels rather than inside one of them.
   *
   * A chart that carries a legend gives it the bottom of its own plot
   * area, so the panel that had it drew columns an inch shorter than the
   * two beside it - and the whole point of this page is that the columns
   * are the same height and can be read across. The legend is the same
   * for all three, so it belongs to the slide.
   */
  const legendH = LEGEND_ROW * legendRows(shares.answers, CONTENT.w).length;
  /** The row of bases, above the columns rather than under them. */
  const baseH = (TYPE.category * 1.7) / 72;

  /*
   * Every panel's columns are drawn against the same height, exactly.
   *
   * A chart gives its category names the bottom of its own box, so the
   * panel of seven area names - too long to sit side by side, and turned
   * through 45 degrees - drew columns shorter than the one headed
   * "National" beside it, and a reader comparing the two was comparing
   * two different scales. Sizing each box as the columns plus the room
   * its own names need came close and no closer, because the room
   * PowerPoint gives a label is PowerPoint's own measurement of it. So
   * the plot area is set rather than left to be fitted: every panel is
   * the same box, and inside it the columns occupy the same rectangle,
   * whatever its names do underneath. `layoutTarget` is the plot area
   * itself, so the figure is the columns and not the chart around them.
   */
  const widths = shares.panels.map((_, i) => (free * weights[i]!) / total);
  const bands = shares.panels.map((p, i) => labelBand(p, widths[i]!));
  const frameY = top + titleH;
  const frameH = PAD.bottom - legendH - frameY;
  const plotH = frameH - baseH - Math.max(...bands.map((b) => b.height));

  const insets = shares.panels.map((panel, i) => insetFor(panel, widths[i]!, bands[i]!.rotate));
  /** The width of one column in a panel, which is its slot less the gap. */
  const columnOf = (i: number) =>
    plotWOf(widths[i]!, insets[i]!) / shares.panels[i]!.groups.length / (1 + SHARE_GAP);

  let x = PAD.x;
  shares.panels.forEach((panel, i) => {
    const w = widths[i]!;
    const band = bands[i]!;
    s.addText(panel.title, {
      ...place({ x, y: top, w, h: titleH }, 'shares title'),
      fontSize: TYPE.chartTitleSmall, color: INK, fontFace: FONT,
      align: 'center', valign: 'middle',
    });

    const inset = insets[i]!;
    // Each column rounded as the one whole it is drawn as. See
    // `columnShares`.
    const columns = columnShares(panel, shares.answers);

    s.addChart(
      pptx.ChartType.bar,
      shares.answers.map((label, j) => ({
        name: label,
        labels: panel.groups.map((g) => g.label),
        values: columns.map((values) => values[j]!),
      })),
      {
        ...place({ x, y: frameY, w, h: frameH }, `shares ${q.code} ${i}`),
        ...BARE,
        // Nought to all of it. See `FULL_SCALE`: the National panel holds
        // one column, so PowerPoint scaled its axis to the two values in
        // it and drew 85% as two fifths of the column.
        ...FULL_SCALE,
        // Half the room each side. See `plotXOf`.
        layout: { x: inset / 2, y: baseH / frameH, w: 1 - inset, h: plotH / frameH },
        barDir: 'col',
        barGrouping: 'percentStacked',
        barGapWidthPct: SHARE_GAP * 100,
        chartColors: colours,
        // The shares are written on the slide instead. See `drawShareValues`.
        showValue: false,
        catAxisLabelFontSize: TYPE.category,
        catAxisLabelRotate: band.rotate,
        showLegend: false,
      },
    );

    drawShareValues(s, q, panel, shares.answers, {
      x: plotXOf(x, w, inset),
      y: frameY + baseH,
      w: plotWOf(w, inset),
      h: plotH,
    },
      panelFigureSize(columnFit(panel, shares.answers, columnOf(i))),
    );

    /*
     * The base over each column rather than inside its name.
     *
     * "Mansa Konko (1)" is half again as long as "Mansa Konko", and the
     * names are what decides how much of the slide is left for the
     * columns. A share of nine reports and a share of eighty are drawn
     * at the same height and are not the same evidence, so the figure
     * stays on the page - above the column it belongs to, where every
     * column is full height and the row of them reads straight across.
     */
    const plotX = plotXOf(x, w, inset);
    const plotW = plotWOf(w, inset);
    panel.groups.forEach((g, j) => {
      const centre = plotX + ((j + 0.5) * plotW) / panel.groups.length;
      s.addText(String(g.n), {
        ...place(
          { x: centre - plotW / (2 * panel.groups.length), y: frameY, w: plotW / panel.groups.length, h: baseH },
          `shares base ${q.code} ${i} ${j}`,
        ),
        fontSize: TYPE.category, color: MUTED, fontFace: FONT,
        // A text box keeps a tenth of an inch of margin at each side
        // unless it is told not to, and the column of a panel of eight
        // is not much wider than the base written on it: "21" came out
        // as "2" over "1", which reads as two bases.
        align: 'center', valign: 'bottom', margin: 0, wrap: false,
      });
    });
    x += w + PAD.gap;
  });

  addLegendRow(pptx, s, shares.answers, colours, {
    x: PAD.x,
    y: PAD.bottom - legendH,
    w: CONTENT.w,
    h: legendH,
  });
}

/**
 * The height a panel's category names will take, and how they are set.
 *
 * Names that fit side by side are left level and take one line. Names
 * that do not are turned through 45 degrees, which is what PowerPoint
 * does to them anyway, and then the band they need is the height of the
 * longest one on the diagonal.
 */
export function labelBand(panel: SharePanel, w: number): { height: number; rotate: number } {
  const pt = TYPE.category;
  const line = (pt * 1.4) / 72;
  const longest = Math.max(...panel.groups.map((g) => g.label.length));
  /*
   * Arial averages a little over half its point size per character, and
   * the band is generous with what is left over: the plot area is set by
   * hand, so a name with less room than it needs is cut off rather than
   * given more - "Mansa Konko" was drawn as "Mansa K...".
   */
  const textW = (longest * pt * 0.58) / 72;
  /*
   * A name sits level only with room to spare on either side of it, and
   * is given two lines of band rather than one: PowerPoint puts a gap
   * between the plot area and the labels, and with the plot area stated
   * by hand there is nothing to push the names down into - "National"
   * and "Mansa Konko" were drawn with their descenders cut off at the
   * foot of the chart, and the names either side of "Mansa Konko" were
   * touching it.
   */
  if (textW * 1.2 <= w / panel.groups.length) return { height: line * 2, rotate: 0 };
  return { height: textW * Math.SQRT1_2 + line, rotate: -45 };
}

/**
 * A legend of the slide's own, under the charts it describes.
 *
 * Only for a slide whose charts must be the same height as each other:
 * everywhere else PowerPoint's own legend is better, because it follows
 * the chart when the briefing team edits it.
 */
const LEGEND_SWATCH = 0.2;
const LEGEND_GAP = 0.11;
const LEGEND_SPACE = 0.3;
/** The height one row of the legend takes. */
export const LEGEND_ROW = 0.46;

/*
 * Room for the widest Arial a label is likely to be, not the average.
 * At half the point size a character fits the average and "Sometimes"
 * came out as "Sometim" over "es": a legend entry is one line or it is
 * not a legend, so `wrap` is off and the room is measured generously.
 */
const legendWidth = (label: string): number =>
  LEGEND_SWATCH + LEGEND_GAP + (label.length * TYPE.legend * 0.62) / 72 + 0.1;

/**
 * An entry shortened to the row it has to fit on.
 *
 * `place` refuses a shape that runs off the slide, which is the defence
 * that keeps a deck from going out wrong - but a key entry wider than the
 * whole band took the deck with it: nothing was built at all, and the
 * analyst was left with the dialogue and no file. A question whose
 * answers are sentences does that. Shortened it is still a key, and the
 * ellipsis says the answer is longer than the swatch beside it; the
 * answer in full is on the chart it names, in the export and on screen.
 */
function fitLegendLabel(label: string, width: number): string {
  if (legendWidth(label) <= width) return label;
  const room = width - LEGEND_SWATCH - LEGEND_GAP - 0.1;
  const chars = Math.floor((room * 72) / (TYPE.legend * 0.62)) - 1;
  if (chars < 1) return '…';
  return `${label.slice(0, chars).trimEnd()}…`;
}

/**
 * The legend's entries, packed into the rows they need.
 *
 * One row until one row will not hold them. "B.4 Which
 * candidate/party/coalition organised this event" is answered by five
 * alliances, one of them "Team Gambia Alliance", and laid along a
 * single row they came to 13.9 inches on a 13.3-inch slide - so
 * `place` threw and the whole deck refused to build rather than one
 * page coming out wrong. A legend that needs two rows takes two.
 */
export function legendRows(labels: string[], width: number): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let used = 0;
  for (const whole of labels) {
    const label = fitLegendLabel(whole, width);
    const need = legendWidth(label) + (row.length > 0 ? LEGEND_SPACE : 0);
    if (row.length > 0 && used + need > width) {
      rows.push(row);
      row = [];
      used = 0;
    }
    used += legendWidth(label) + (row.length > 0 ? LEGEND_SPACE : 0);
    row.push(label);
  }
  if (row.length > 0) rows.push(row);
  return rows;
}

/** The width one row of key entries takes. */
function keyRowWidth(labels: string[]): number {
  return (
    labels.reduce((w, l) => w + legendWidth(l), 0) + LEGEND_SPACE * (labels.length - 1)
  );
}

/**
 * Whether the key fits on the heading's own line.
 *
 * A key over the chart costs the bars its own height, and on a page of
 * sixteen category names that height is the difference between every name
 * being printed and PowerPoint dropping every other one. Beside a heading
 * reading "by Party" there is room for three or four answers and no more,
 * so this is asked rather than assumed: a key that will not fit stays in
 * the chart, where it follows the chart if the briefing team edits it.
 */
function keyFitsBeside(labels: string[], heading: string, w: number): boolean {
  const headW = (heading.length * TYPE.chartTitleSmall * 0.6) / 72;
  return keyRowWidth(labels) + headW + LEGEND_SPACE <= w;
}

function addLegendRow(
  pptx: PptxGenJS,
  slide: PptxGenJS.Slide,
  labels: string[],
  colours: string[],
  box: { x: number; y: number; w: number; h: number },
): void {
  const rows = legendRows(labels, box.w);
  const rowH = box.h / rows.length;
  let i = 0;
  rows.forEach((row, r) => {
    const widths = row.map(legendWidth);
    const total = widths.reduce((a, w) => a + w, 0) + LEGEND_SPACE * (row.length - 1);
    let x = box.x + Math.max(0, (box.w - total) / 2);
    const y = box.y + r * rowH;
    for (const label of row) {
      const colour = colours[i % colours.length]!;
      slide.addShape(pptx.ShapeType.rect, {
        ...place(
          { x, y: y + (rowH - LEGEND_SWATCH) / 2, w: LEGEND_SWATCH, h: LEGEND_SWATCH },
          'legend key',
        ),
        fill: { color: colour },
        line: { color: colour },
      });
      slide.addText(label, {
        ...place(
          {
            x: x + LEGEND_SWATCH + LEGEND_GAP,
            y,
            w: legendWidth(label) - LEGEND_SWATCH - LEGEND_GAP + 0.02,
            h: rowH,
          },
          'legend label',
        ),
        fontSize: TYPE.legend, color: MUTED, fontFace: FONT, valign: 'middle',
        wrap: false,
      });
      x += legendWidth(label) + LEGEND_SPACE;
      i += 1;
    }
  });
}

/**
 * Every team, with the reports it filed, grouped by team type.
 *
 * The form asks for the team number once per team type, so the columns are
 * the types and the answers in them are the teams. A chart per type puts
 * each team beside the others doing the same job, which is the comparison
 * worth making: a long-term team that filed nine reports beside one that
 * filed none.
 */
/**
 * The chart height one category name needs.
 *
 * A category name needs about 1.6 times its own type size before PowerPoint
 * starts printing every other one and dropping the rest, which it does
 * silently: the campaign deck's "by Party" charts named four of the eight
 * parties, and a reader has no way of telling that from a form answered by
 * four. It is a property of the axis and not of the page, so everything that
 * decides how many rows a chart may hold reads it here.
 */
const CAT_ROW = (TYPE.category * 1.6) / 72;

/** The band a comparison chart's own heading takes, over the chart. */
const GROUP_TITLE = 0.38;

/**
 * The most teams one column of the page can show.
 *
 * What the page has to give is the slide's height less its heading and the
 * column's own title, and a team missing from the axis reads as a team that
 * filed nothing. See `CAT_ROW`.
 */
const TEAMS_PER_COLUMN = Math.floor((PAD.bottom - 1.55) / CAT_ROW);
/** The most columns that fit across the slide with their names readable. */
const COLUMNS_PER_SLIDE = 4;

function addTeamSlides(pptx: PptxGenJS, q: Question, panels: TeamPanel[]): void {
  /*
   * A team type with forty teams runs down more than one column.
   *
   * Twenty bars is what a slide's height holds at 18pt, which is the
   * smallest type this deck sets; the forty short-term teams of a real
   * deployment would otherwise be drawn at six point or, worse, drawn with
   * every other name missing, which reads as teams that filed nothing.
   */
  const chunks: TeamPanel[] = [];
  for (const panel of panels) {
    // Evenly: twenty-seven teams in columns of thirteen leaves a column
    // holding one bar across the full width of it, and three columns of
    // nine are the same teams drawn as a chart.
    if (panel.counts.length === 0) {
      chunks.push(panel);
      continue;
    }
    const columns = Math.max(1, Math.ceil(panel.counts.length / TEAMS_PER_COLUMN));
    const size = Math.ceil(panel.counts.length / columns);
    for (let i = 0; i < panel.counts.length; i += size) {
      chunks.push({ label: panel.label, counts: panel.counts.slice(i, i + size) });
    }
  }

  // Evenly across the slides it needs, as a section fills its pages:
  // five team types at four to a slide left CT alone on the second.
  const slides = Math.max(1, Math.ceil(chunks.length / COLUMNS_PER_SLIDE));
  const perSlide = Math.ceil(chunks.length / slides);
  // Across the whole question, not just this slide: ten short-term
  // teams on one page and three members of parliament on the next drew
  // the three as blocks four times the depth, which reads as a
  // different unit rather than as a shorter list.
  const deepest = Math.max(1, ...chunks.map((p) => p.counts.length));

  for (let i = 0; i < chunks.length; i += perSlide) {
    const page = chunks.slice(i, i + perSlide);
    const s = pptx.addSlide({ masterName: 'BASE' });
    // The page is every team type, so its title is the question without
    // the one type the first column happened to be headed with.
    const title = `${q.code} ${splitBase(q.label)?.base ?? q.label}`.trim();
    const top = heading(s, i === 0 ? title : `${title} (continued)`);
    const titleH = 0.44;
    const w = (CONTENT.w - PAD.gap * (page.length - 1)) / page.length;
    // A column of two teams and a column of twenty, both given the full
    // height, draw bars of very different thickness and the short one
    // reads as a different unit. Every bar on the slide is the same depth
    // instead, set by the longest column, and a short column is a short
    // chart.
    const most = deepest;
    const barH = (PAD.bottom - top - titleH) / most;

    page.forEach((panel, j) => {
      const x = PAD.x + j * (w + PAD.gap);
      s.addText(panel.label, {
        ...place({ x, y: top, w, h: titleH }, 'team panel title'),
        fontSize: TYPE.chartTitleSmall, color: INK, fontFace: FONT,
        align: 'center', valign: 'middle',
      });
      // A type nobody filed from has no team numbers to draw, so it
      // says what it is rather than standing as an empty heading.
      if (panel.counts.length === 0) {
        s.addText('No reports', {
          ...place({ x, y: top + titleH, w, h: 0.5 }, `teams ${panel.label} none`),
          fontSize: TYPE.caption, color: MUTED, fontFace: FONT,
          align: 'center', valign: 'middle',
        });
        return;
      }
      s.addChart(
        pptx.ChartType.bar,
        [{
          name: 'Reports',
          labels: topDown(panel.counts.map((c) => c.label)),
          values: topDown(panel.counts.map((c) => c.n)),
        }],
        {
          ...place(
            { x, y: top + titleH, w, h: panel.counts.length * barH + 0.1 },
            `teams ${panel.label} ${j}`,
          ),
          ...BARE,
          barDir: 'bar',
          chartColors: [ACCENT_DEEP],
          barGapWidthPct: 45,
          showValue: true,
          dataLabelPosition: 'outEnd',
          dataLabelColor: MUTED,
          dataLabelFontSize: TYPE.dataLabel,
          catAxisLabelFontSize: TYPE.category,
          showLegend: false,
        },
      );
    });
  }
}

/**
 * One question, as a pie on each area.
 *
 * "Type of event by Local Government Area" is already on the question's own
 * slide as a stacked bar, which answers it precisely and says nothing about
 * where the areas are. The map answers a different question - whether the
 * caravans are a coastal thing and the rallies upriver - which a list of
 * area names in alphabetical order cannot.
 */
function addPieMapSlide(pptx: PptxGenJS, dataset: Dataset, planned: Planned): void {
  const { q, b } = planned;

  const order = b.total.filter((c) => !NON_ANSWERS.has(c.label)).map((c) => c.label);
  const colours = fillsFor(b.total, {
    judged: JUDGED.test(q.label),
    scale: chartScale(q, b.total),
    perMark: true,
  })
    .slice(0, order.length)
    .map((c) => `#${c}`);

  const data = Object.entries(b.byArea).map(([place, counts]) => ({
    place,
    counts: counts.filter((c) => !NON_ANSWERS.has(c.label)),
  }));
  if (data.length === 0) return;

  const s = pptx.addSlide({ masterName: 'BASE' });
  const top = heading(s, `${q.code} ${q.label}`.trim());
  const img = pieMapPng(data, order, colours, 1400, dataset.division);
  const w = CONTENT.w;
  const h = (w / img.width) * img.height;
  if (top + h > PAD.bottom) return;
  s.addImage({
    data: `data:image/png;base64,${toBase64(img.data)}`,
    ...place({ x: PAD.x, y: top, w, h }, `pie map ${q.code}`),
  });
}

/**
 * One question, in the space it was given.
 *
 * Title, then the chart, and nothing else. The deck used to print the number
 * of reports under every title and a written sentence under every chart; both
 * are gone. The figures are on the marks, and a sentence restating them is
 * read by nobody and shrinks the chart for everybody. The written description
 * still exists in the Word report, which is a document rather than a slide.
 */
function drawQuestion(
  pptx: PptxGenJS,
  slide: PptxGenJS.Slide,
  dataset: Dataset,
  planned: Planned,
  col: { x: number; w: number },
): void {
  const { q, b, counts, parties, areas } = planned;
  const judged = JUDGED.test(q.label);
  const words = planned.words;

  /*
   * The question's own answers on the left, the comparisons on the right.
   *
   * Two comparisons stack in the right-hand column rather than taking a
   * third of the slide each: a stacked bar needs width for its category
   * names, and "Team Gambia Alliance" at 18pt does not fit a four-inch
   * column. Three columns were tried and taken out again - the bars came
   * out short and the pair needed a key each, and a briefing is read for
   * the bars.
   */
  const comparisons: { by: 'party' | 'area'; groups: string[] }[] = [];
  if (parties.length > 0) comparisons.push({ by: 'party', groups: parties });
  if (areas.length > 0) comparisons.push({ by: 'area', groups: areas });

  /*
   * A cloud of words and an averaged percentage take the whole column and
   * draw no comparison beside them, so their title stays where it was,
   * across the page and centred.
   */
  const split = !words && !b.percent && comparisons.length > 0;
  const panes = split ? columns(2) : [{ x: col.x, w: col.w }];
  const mainPane = panes[0]!;

  /*
   * The title goes over the question's own chart, not across the slide.
   *
   * A band the width of the page pushed everything under it down an inch
   * and a half, and the inch and a half came out of the two charts beside
   * it: eight parties over eight areas in what was left is twenty points
   * of chart for a category name that needs twenty-six, and PowerPoint
   * prints every other one and drops the rest silently. Over its own
   * column the title costs the comparisons nothing, and the pair runs the
   * full height of the slide. The ring gives up the height instead, which
   * it can afford - it carries two numbers.
   *
   * Never below 24pt: a question that cannot fit at that size was given
   * the whole slide by `needsOwnSlide`. In a column half as wide it takes
   * the lines it needs rather than being cut to three of them, because
   * what would be cut is the question's own wording.
   */
  const titleW = mainPane.w;
  const asked = `${q.code} ${q.label}`.trim();
  const wanted = Math.max(3, Math.min(6, linesNeeded(asked, titleW, TYPE.chartTitle)));
  const title = fitText(asked, titleW, wanted, TYPE.chartTitle, TYPE.chartTitle);
  const titleLines = linesNeeded(title.text, titleW, title.fontSize);
  const titleH = 0.1 + (titleLines * title.fontSize * 1.25) / 72;
  slide.addText(title.text, {
    ...place({ x: mainPane.x, y: PAD.top, w: titleW, h: titleH }, 'question title'),
    fontSize: title.fontSize, color: INK, fontFace: FONT,
    align: split ? 'left' : 'center', valign: 'top',
  });

  let top = PAD.top + titleH + 0.06;
  // The figures no chart on this page carries, under the title and in the
  // same column as it. See `questionFigures`.
  const figures = questionFigures(dataset, q, b, planned.filter);
  drawFigureStrip(pptx, slide, figures, { x: mainPane.x, y: top, w: mainPane.w });
  top += stripHeight(figures, mainPane.w);
  const height = PAD.bottom - top;

  // Prose gets a word cloud and the whole space. There is nothing to tally.
  if (words) {
    drawWordCloud(slide, words, { x: col.x, y: top, w: col.w, h: height });
    return;
  }

  // A percentage is averaged, not banded. See `percentageOf`.
  if (b.percent) {
    drawPercentage(pptx, slide, q, b.percent, dataset.division, {
      x: col.x,
      y: top,
      w: col.w,
      h: height,
    });
    return;
  }

  const gap = 0.18;
  // The chart that carries the legend loses the height it takes, and the
  // legend wraps: five answers take two lines.
  const legendLines = Math.max(1, Math.ceil(b.total.length / 3));
  const legendH = (legendLines * TYPE.legend * 1.6) / 72;
  /** What a comparison needs before PowerPoint starts dropping names. */
  const needs = (rows: number, legend: boolean): number =>
    GROUP_TITLE + rows * CAT_ROW + (legend ? legendH : 0);

  /*
   * The comparisons have the slide's full height, title or no title.
   *
   * Height goes to the chart with more bars in it.
   *
   * Split evenly, eight Local Government Areas got the same inch and a half
   * as five parties, and PowerPoint responded by printing every other area
   * name and dropping the rest. Each chart takes what its own names need,
   * and what is left over is shared in the same proportion.
   */
  const free = PAD.bottom - PAD.top - gap * (comparisons.length - 1);
  const heights = (legendOn: boolean) =>
    comparisons.map((c, i) => needs(c.groups.length, legendOn && i === 0));
  /*
   * A key over the top chart costs the pair a row of names.
   *
   * Eight parties over eight areas need every point of the slide before
   * PowerPoint will print all sixteen names, and the key is the one thing
   * on the page that can be moved without taking room from the bars. It
   * goes under the question's own ring, in the other column: the ring is
   * drawn in the same colours, it can afford the half inch, and the
   * comparison headings stay centred over their own charts. A question
   * whose own chart is bars cannot take it - five bars of one colour
   * under five swatches read as a key to them rather than to the
   * comparisons across the page - so there it goes on the first heading's
   * line, where "by Party" leaves most of the width unused, and where
   * that will not hold the answers either the chart keeps its own legend.
   * Only where the pair is squeezed: everywhere else PowerPoint's own
   * legend is better, because it follows the chart when the briefing team
   * edits it.
   */
  const answers = b.total.map((c) => c.label);
  const squeezed =
    comparisons.length > 1 && heights(true).reduce((a, w) => a + w, 0) > free;
  const keyBelow = squeezed && isRing(q, counts);
  const keyBeside =
    squeezed &&
    !keyBelow &&
    keyFitsBeside(answers, groupHeading(comparisons[0]!.by, dataset), panes[1]!.w);
  const keyH = keyBelow ? LEGEND_ROW * legendRows(answers, mainPane.w).length : 0;
  const needed = heights(!keyBeside && !keyBelow);
  const totalNeeded = needed.reduce((a, w) => a + w, 0);

  drawAnswerChart(pptx, slide, q, b, counts, judged, {
    x: mainPane.x, y: top, w: mainPane.w, h: height - keyH,
    pageKey: keyBeside || keyBelow,
  });
  if (keyBelow) {
    addLegendRow(
      pptx, slide, answers,
      fillsFor(b.total, { judged, scale: chartScale(q, b.total), perMark: true }),
      { x: mainPane.x, y: PAD.bottom - keyH, w: mainPane.w, h: keyH },
    );
  }

  let y = PAD.top;
  comparisons.forEach((c, i) => {
    const h = (free * needed[i]!) / totalNeeded;
    drawByGroup(pptx, slide, q, b, c.by, c.groups, judged, dataset, {
      x: panes[1]!.x,
      y,
      w: panes[1]!.w,
      h,
      // One key for the pair. The colours are the same in both and the
      // charts sit one above the other, so repeating it spends height that
      // the bars need.
      legend: !keyBeside && !keyBelow && i === 0,
      keyBeside: keyBeside && i === 0,
    });
    y += h + gap;
  });
}

/** A prose question's words, rasterised and dropped on the slide. */
function drawWordCloud(
  slide: PptxGenJS.Slide,
  words: WordCount[],
  box: { x: number; y: number; w: number; h: number },
): void {
  // Drawn at three times the slide size so it stays sharp on a projector.
  const img = wordCloudPng(words, CAT.map((c) => `#${c}`), Math.round(box.w * 150), Math.round(box.h * 150));
  slide.addImage({
    data: `data:image/png;base64,${toBase64(img.data)}`,
    ...place(box, 'word cloud'),
  });
}

/** The question's own answers: a ring for a few, bars for more. */
/**
 * A question that asks for a percentage.
 *
 * The figure, then the same figure by party and by Local Government Area.
 * It used to be drawn as bands - how many events were 40 to 59% female -
 * which answers a question nobody asked of it and cannot be compared
 * across parties without reading twenty numbers off a stacked bar.
 *
 * Both charts are drawn to a fixed 0-100 axis. Left to themselves they
 * would each scale to their own largest bar, and a party averaging 30%
 * would fill as much width as one averaging 95%.
 */
function drawPercentage(
  pptx: PptxGenJS,
  slide: PptxGenJS.Slide,
  q: Question,
  p: Percentage,
  division: Division,
  box: { x: number; y: number; w: number; h: number },
): void {
  const headH = 0.78;
  // The figure alone. "mean of 36 estimates" beside it read as a hedge
  // rather than as a base; the reports behind each average are on the
  // bars, and the deck's coverage slide carries the total.
  slide.addText(
    [{ text: `${meanLabel(p.mean)}%`, options: { fontSize: TYPE.figure, bold: true, color: INK } }],
    {
      ...place({ x: box.x, y: box.y, w: box.w, h: headH }, 'percentage mean'),
      fontFace: FONT,
      align: 'center',
      valign: 'middle',
    },
  );

  /*
   * What the figure is a share of, where the form did not ask for a share.
   *
   * "32%" under "Total number of voters who had already voted" is not a
   * hedge needing removal but a unit: without the line the reader cannot
   * tell a share of the station's list from a share of the reports.
   */
  let figureH = headH;
  const basis = basisLine(p);
  if (basis) {
    slide.addText(basis, {
      ...place({ x: box.x, y: box.y + headH, w: box.w, h: 0.34 }, 'percentage basis'),
      fontSize: TYPE.caption, color: MUTED, fontFace: FONT,
      align: 'center', valign: 'middle',
    });
    figureH += 0.34;
  }

  const charts: { title: string; rows: GroupMean[] }[] = [];
  if (p.byParty.length > 1) charts.push({ title: 'By party', rows: p.byParty });
  // The kind of place, where the figure is worked out from counts: the
  // rest of the section is split urban and rural on its own pages, and a
  // share of the staff is as readable that way as a share of the reports.
  if (p.byType && p.byType.length > 1) {
    charts.push({ title: 'By station type', rows: p.byType });
  }
  if (p.byArea.length > 1) {
    charts.push({ title: `By ${AREA_WORDS[division].one}`, rows: p.byArea });
  }
  if (charts.length === 0) return;

  const top = box.y + figureH + 0.1;
  const h = box.h - figureH - 0.1;
  const gap = PAD.gap;
  const w = (box.w - gap * (charts.length - 1)) / charts.length;

  charts.forEach((c, i) => {
    const x = box.x + i * (w + gap);
    // A chart of small averages needs a decimal place: B.10 runs at well
    // under 1%, and whole numbers would draw every bar as 0% or 1%.
    const fine = c.rows.some((r) => r.mean < 10 && Math.round(r.mean * 10) % 10 !== 0);
    const value = (v: number) => (fine ? Math.round(v * 10) / 10 : Math.round(v));
    /*
     * A bar is a bar at any number of them.
     *
     * The gap is a share of the bar's own thickness, so a fixed one
     * draws two categories as two blocks a third of the page deep -
     * urban and rural beside a chart of seven regions did not read as
     * the same kind of chart. The gap grows instead, until the bar is
     * about as thick as it would be on a chart of seven.
     */
    const slot = (h - 0.42) / c.rows.length;
    const thickness = Math.min(0.42, slot * 0.65);
    const gapPct = Math.min(500, Math.round((slot / thickness - 1) * 100));
    slide.addText(c.title, {
      ...place({ x, y: top, w, h: 0.4 }, 'percentage chart title'),
      fontSize: TYPE.chartTitleSmall,
      color: INK,
      fontFace: FONT,
      align: 'center',
      valign: 'middle',
    });
    slide.addChart(
      pptx.ChartType.bar,
      [
        {
          name: q.code || 'Percentage',
          labels: topDown(c.rows.map((r) => `${r.label} (${r.n})`)),
          values: topDown(c.rows.map((r) => value(r.mean))),
        },
      ],
      {
        ...place({ x, y: top + 0.42, w, h: h - 0.42 }, 'percentage chart'),
        ...BARE,
        barDir: 'bar',
        chartColors: [ACCENT_DEEP],
        barGapWidthPct: gapPct,
        valAxisMaxVal: 100,
        valAxisMinVal: 0,
        showValue: true,
        dataLabelPosition: 'outEnd',
        dataLabelFormatCode: '0"%"',
        dataLabelColor: MUTED,
        dataLabelFontSize: TYPE.dataLabel,
        catAxisLabelFontSize: TYPE.category,
        showLegend: false,
      },
    );
  });
}

/**
 * Whether the question's own chart is a ring, and so carries the answers'
 * colours a mark at a time. A page key may only stand under one of those:
 * under a bar chart drawn in a single colour, a key of five colours reads
 * as a key to the bars it is under rather than to the comparisons across
 * the page.
 */
/**
 * A whole percentage, as every percentage in this deck is.
 *
 * "<1%" rather than "0%" where a share is too small to round to a
 * point: nought says nobody, and the reports behind it said somebody.
 */
function pctText(pct: number): string {
  return pct > 0 && pct < 0.5 ? '<1%' : `${Math.round(pct)}%`;
}

function isRing(q: Question, counts: ReturnType<typeof displayCounts>): boolean {
  return (q.kind === 'binary' || q.kind === 'categorical') && counts.length <= 4;
}

function drawAnswerChart(
  pptx: PptxGenJS,
  slide: PptxGenJS.Slide,
  q: Question,
  b: ReturnType<typeof analyse>,
  counts: ReturnType<typeof displayCounts>,
  judged: boolean,
  box: { x: number; y: number; w: number; h: number; pageKey?: boolean },
): void {
  const labels = counts.map((c) => c.label);
  const values = counts.map((c) => Number(c.n));
  const ring = isRing(q, counts);
  const colours = fillsFor(counts, { judged, scale: chartScale(q, counts), perMark: ring });
  const placed = place(
    { x: box.x, y: box.y, w: box.w, h: box.h },
    `answers ${q.code}`,
  );

  /*
   * A time question is drawn as columns, not bars.
   *
   * Times are bucketed to the hour and belong on an axis that runs left to
   * right, early to late, the way every reader already expects a day to be
   * drawn. As horizontal bars the same data read bottom-to-top, so the
   * morning sat under the evening.
   */
  if (q.kind === 'time') {
    slide.addChart(pptx.ChartType.bar, [{ name: 'Reports', labels, values }], {
      ...placed,
      ...BARE,
      barDir: 'col', chartColors: [ACCENT_DEEP], barGapWidthPct: 40,
      showValue: true, dataLabelPosition: 'outEnd',
      dataLabelColor: MUTED, dataLabelFontSize: TYPE.dataLabel,
      catAxisLabelFontSize: TYPE.category,
      showLegend: false,
    });
    return;
  }

  if (ring) {
    slide.addChart(pptx.ChartType.doughnut, [{ name: q.code || q.label, labels, values }], {
      ...placed,
      ...BARE,
      chartColors: colours,
      holeSize: 52,
      // Legend directly under the title and above the ring, horizontal, as
      // the reference sets every one of its own - unless the page carries
      // a key of its own, which names the same answers in the same
      // colours and is there because the comparisons beside it cannot
      // spare the room for one. Two keys on a page is what the briefing
      // team asked to be rid of.
      showLegend: box.pageKey !== true, legendPos: 't', legendFontSize: TYPE.legend,
      showValue: true, showPercent: true,
      dataLabelColor: ON_FILL, dataLabelFontSize: TYPE.dataLabel,
      dataLabelPosition: 'ctr',
    });
    return;
  }

  /*
   * A block of tick boxes says the share of the reports.
   *
   * One report ticks several options, so a count answers "how many
   * reports named the army" and leaves the reader to remember how many
   * reports there were in order to know whether that is many. The
   * reference deck prints the share of all its reports for exactly these
   * questions - "unauthorised persons: 1.9%" - with the count beside it.
   * The share is of every report in the export and not of the ones that
   * reached the question, so two of these blocks can be read against
   * each other: a follow-up asked only of the reports that answered Yes
   * would otherwise be a share of a different denominator on every page.
   */
  if (q.kind === 'multi' && b.reports > 0) {
    /*
     * The bar is the count; the share is written beside it.
     *
     * It was drawn from the share rounded to a whole number, so an
     * option ticked on 1 report of 228 is 0% and its bar had no
     * length at all - "E.5.1 If Yes, please specify" came out as a
     * page of two names and two labels over an empty chart, while the
     * option on 2 reports beside it had a bar. A count of 1 and a
     * count of 0 are the difference between something happening and
     * nothing happening, and the page may not draw them the same.
     */
    const rows = counts.map((c) => ({
      label: c.label,
      n: c.n,
      share: pctText((c.n / b.reports) * 100),
    }));

    /*
     * The count and the share are written together, after the bar.
     *
     * A PowerPoint data label holds one number, and the count was in
     * the option's name at the far end of the row from the share, so a
     * reader had to carry "(7)" across the chart to put it beside
     * "78%". The pair is written here instead - "7 of 9 (78%)" - which
     * means knowing where each bar ends: the plot area is stated
     * rather than fitted and the axis top is `axisTop` of the largest
     * count, capped at the base.
     */
    const pt = TYPE.category;
    // The gap PowerPoint keeps between a name and a stated plot area.
    // See the bar chart below, where a one-character name was clipped.
    const nameW = Math.min(
      box.w * 0.45,
      (Math.max(...rows.map((r) => r.label.length)) * pt * 0.58) / 72 + 0.3,
    );
    /*
     * The axis stops a little above the longest bar, not at the base.
     *
     * Drawn against every report, a block whose commonest answer was
     * ticked on two reports in thirteen was five stubs in an acre of
     * white. The base is written into every label instead, so the page
     * still says what the share is of and a reader comparing two of
     * these pages has the number rather than the length to go on.
     */
    const top100 = axisTop(Math.max(...rows.map((r) => r.n)), b.reports);
    const text = (r: { n: number; share: string }) =>
      `${r.n.toLocaleString('en-GB')} of ${b.reports} (${r.share})`;
    const valueW =
      (Math.max(...rows.map((r) => text(r).length)) * TYPE.dataLabel * 0.62) / 72 + 0.14;
    const plotX = box.x + nameW;
    const plotW = box.w - nameW - valueW;
    const plotY = box.y;
    const plotH = box.h;

    slide.addChart(
      pptx.ChartType.bar,
      [{
        name: 'Reports',
        labels: topDown(rows.map((r) => r.label)),
        values: topDown(rows.map((r) => r.n)),
      }],
      {
        ...placed,
        ...BARE,
        layout: { x: nameW / box.w, y: 0, w: plotW / box.w, h: 1 },
        barDir: 'bar', chartColors: topDown(colours), barGapWidthPct: 55,
        showValue: false,
        catAxisLabelFontSize: pt,
        showLegend: false,
        valAxisMinVal: 0,
        valAxisMaxVal: top100,
      },
    );

    const slot = plotH / rows.length;
    const lineH = (TYPE.dataLabel * 1.7) / 72;
    rows.forEach((r, i) => {
      const end = plotX + (plotW * r.n) / top100;
      slide.addText(text(r), {
        ...place(
          { x: end + 0.06, y: plotY + i * slot + slot / 2 - lineH / 2, w: valueW, h: lineH },
          `tick share ${q.code} ${i}`,
        ),
        fontSize: TYPE.dataLabel, color: MUTED, fontFace: FONT,
        align: 'left', valign: 'middle', wrap: false,
      });
    });
    return;
  }

  /*
   * The count and the share it is of the reports that answered.
   *
   * "14" against a question answered by 29 reports is a figure a reader
   * has to divide before it says anything; the deck prints the share
   * beside it on every other kind of page, and a bar chart of answers
   * was the one that did not. A PowerPoint data label holds one number,
   * so the pair is written here instead - which means knowing where
   * each bar ends, so the plot is stated and the axis top is the
   * largest count rather than whatever the renderer would pick. The
   * figures sit in a gutter the plot does not use.
   *
   * Each share is rounded on its own, which is where this parts
   * company with a stacked column. The bars are read one at a time
   * and the count is printed beside the share, so two bars reading
   * "1 (3%)" and "1 (2%)" - which is what rounding the chart as one
   * whole does to 25 constituencies of one report each - is a fault
   * a reader can see without adding anything up. Nobody adds 25 bars;
   * everybody notices the same count written two ways.
   */
  const answered = counts.reduce((a, c) => a + c.n, 0);
  const rows = counts.map((c) => ({ label: c.label, n: c.n, share: pctText(c.pct) }));
  const biggest = Math.max(...rows.map((r) => r.n));
  if (answered === 0 || biggest <= 0) return;

  const pt = TYPE.category;
  /*
   * The names on the left, and the gap PowerPoint puts between a name
   * and the plot - about a fifth of an inch, whatever the name is. The
   * pad was a tenth, and "5" against E.1 came out as a sliver clipped
   * by the left edge of the chart: a stated plot area does not grow for
   * the names beside it, so the room has to be reserved here.
   */
  const nameW = Math.min(
    box.w * 0.45,
    (Math.max(...rows.map((r) => r.label.length)) * pt * 0.58) / 72 + 0.3,
  );
  const text = (r: { n: number; share: string }) =>
    `${r.n.toLocaleString('en-GB')} (${r.share})`;
  const valueW =
    (Math.max(...rows.map((r) => text(r).length)) * TYPE.dataLabel * 0.62) / 72 + 0.14;
  const plotW = box.w - nameW - valueW;

  slide.addChart(
    pptx.ChartType.bar,
    [{ name: 'Reports', labels: topDown(labels), values: topDown(values) }],
    {
    ...placed,
    ...BARE,
    layout: { x: nameW / box.w, y: 0, w: plotW / box.w, h: 1 },
    barDir: 'bar', chartColors: topDown(colours), barGapWidthPct: 55,
    showValue: false,
    catAxisLabelFontSize: TYPE.category,
    showLegend: false,
    valAxisMinVal: 0,
    valAxisMaxVal: biggest,
    },
  );

  const slot = box.h / rows.length;
  const lineH = (TYPE.dataLabel * 1.7) / 72;
  rows.forEach((r, i) => {
    const end = box.x + nameW + (plotW * r.n) / biggest;
    slide.addText(text(r), {
      ...place(
        { x: end + 0.06, y: box.y + i * slot + slot / 2 - lineH / 2, w: valueW, h: lineH },
        `count share ${q.code} ${i}`,
      ),
      fontSize: TYPE.dataLabel, color: MUTED, fontFace: FONT,
      align: 'left', valign: 'middle', wrap: false,
    });
  });
}

/** What a comparison is headed, which is also what the key must fit beside. */
function groupHeading(by: 'party' | 'area', dataset: Dataset): string {
  if (by === 'party') return 'by Party';
  return dataset.geo ? `by ${AREA_WORDS[dataset.division].one}` : 'by area';
}

/**
 * The same answers, stacked across a grouping.
 *
 * Counts rather than shares, stacked, with the count written inside each
 * segment: the reference's "by Political Party" chart, which it is here too
 * when the form records a party, and by Local Government Area otherwise.
 */
function drawByGroup(
  pptx: PptxGenJS,
  slide: PptxGenJS.Slide,
  q: Question,
  b: ReturnType<typeof analyse>,
  by: 'party' | 'area',
  groups: string[],
  judged: boolean,
  dataset: Dataset,
  box: { x: number; y: number; w: number; h: number; legend?: boolean; keyBeside?: boolean },
): void {
  const source: Record<string, Count[]> =
    by === 'party'
      ? b.byParty
      : // The reports that resolved to no place are a row of this chart
        // too, so its rows add to the ring's own total. See `areaGroups`.
        Object.fromEntries(areaGroups(b).map((g) => [g.label, g.counts]));
  const answers = b.total.map((c) => c.label);
  const colours = fillsFor(b.total, { judged, scale: chartScale(q, b.total), perMark: true });

  // Largest area at the top, so the chart opens with the places that carry
  // the most observation rather than with whatever order the file had.
  const weight = (group: string) =>
    (source[group] ?? []).reduce((t, x) => t + x.n, 0);
  // A gap is not a place, so it reads last however many reports are in
  // it: the chart is a comparison between places first.
  const gaps = new Set(b.unplaced.map((g) => g.label));
  const ordered = topDown(
    [...groups].sort(
      (a, c) =>
        Number(gaps.has(a)) - Number(gaps.has(c)) || weight(c) - weight(a),
    ),
  );

  const series = answers.map((label, i) => ({
    name: label,
    labels: ordered,
    values: ordered.map((g) => source[g]?.find((c) => c.label === label)?.n ?? 0),
    // Kept so the colour of an answer is the same in both charts.
    _colour: colours[i],
  }));

  const heading = groupHeading(by, dataset);
  // The key on the heading's own line, where the caller has given the
  // chart the height a key of its own would have taken. See `keyFitsBeside`.
  const keyW = box.keyBeside ? keyRowWidth(answers) : 0;
  slide.addText(heading, {
    ...place({ x: box.x, y: box.y, w: box.w - keyW, h: GROUP_TITLE - 0.04 }, 'by-area title'),
    fontSize: TYPE.chartTitleSmall, color: INK, fontFace: FONT,
    align: keyW > 0 ? 'left' : 'center', valign: 'middle',
  });
  if (keyW > 0) {
    addLegendRow(pptx, slide, answers, colours, {
      x: box.x + box.w - keyW, y: box.y, w: keyW, h: GROUP_TITLE - 0.04,
    });
  }

  slide.addChart(
    pptx.ChartType.bar,
    series.map(({ name, labels, values }) => ({ name, labels, values })),
    {
      ...place(
        { x: box.x, y: box.y + GROUP_TITLE, w: box.w, h: box.h - GROUP_TITLE },
        `by-area ${q.code}`,
      ),
      ...BARE,
      // From nought, as every count chart is. A renderer left to scale
      // this itself may start the axis above it. See `FULL_SCALE`.
      valAxisMinVal: 0,
      barDir: 'bar',
      barGrouping: 'stacked',
      barGapWidthPct: 55,
      chartColors: series.map((x) => x._colour!),
      showValue: true, dataLabelPosition: 'ctr',
      dataLabelColor: ON_FILL, dataLabelFontSize: TYPE.dataLabel,
      // Hide the zeros. A stacked bar prints a label for every series on
      // every row, including the ones that are not there, so an area where
      // only two of five answers occurred came out reading "2 0 0 1 0" with
      // the labels on top of each other. The empty third section of the
      // number format is what suppresses a zero.
      dataLabelFormatCode: '#,##0;;;',
      catAxisLabelFontSize: TYPE.category,
      // Every name, and not PowerPoint's idea of how many will fit: the
      // page is laid out to give each of them the room it needs, and a
      // skipped name is a party or an area a reader never learns was there.
      catAxisLabelFrequency: '1',
      showLegend: box.legend !== false, legendPos: 't', legendFontSize: TYPE.legend,
    },
  );
}
