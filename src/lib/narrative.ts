/**
 * Turn a computed breakdown into a sentence.
 *
 * Writing the prose around each chart is the slowest part of producing a
 * report, and most of it is mechanical: what was asked, how many answered,
 * what the split was, and where it was worse. This writes that much, so the
 * analyst is left with the judgement rather than the typing.
 *
 * It deliberately never says what a figure means. It reports the shape of
 * the answers and stops, because an automatically generated interpretation
 * of an election observation finding would be worse than none.
 */

import type { Breakdown, Dataset, Finding, Turnout } from './analyse';
import {
  analyse,
  basisLine,
  blockPresence,
  countAverage,
  countLabel,
  coverage,
  findings,
  meanLabel,
  realTotal,
  scoreLabel,
} from './analyse';
import type { Question } from './schema';

function pct(v: number): string {
  return `${v.toFixed(v < 10 ? 1 : 0)}%`;
}

function list(items: string[], conjunction = 'and'): string {
  if (items.length === 0) return '';
  if (items.length === 1) return items[0]!;
  return `${items.slice(0, -1).join(', ')} ${conjunction} ${items[items.length - 1]}`;
}

/**
 * What the turnout curve rests on.
 *
 * A reading needs the departure count, the hour it was taken and that
 * station's own list total, so the curve is often drawn from fewer
 * reports than the export holds - and "from 26 readings" under a front
 * page saying 29 stations visited is a gap the reader is left to guess
 * at. Where every report gave one, the base says nothing the count has
 * not already said and is left off.
 */
export function readingBase(t: Turnout): string {
  return t.readings < t.reports
    ? `from ${t.readings} of ${t.reports} reports`
    : `from ${t.readings} readings`;
}

/** One or two sentences describing a single question's result. */
export function describe(
  q: Question,
  b: Breakdown,
  dataset: Dataset,
  filter?: boolean[],
): string {
  if (b.answered === 0) return 'No reports answered this question.';
  const area = dataset.geo ? 'area' : 'district';

  if (b.percent) {
    // A percentage is already a rate, so the thing to report is its
    // average and where it is highest - not which band most events fell in.
    const p = b.percent;
    const reports = `${p.n} ${p.n === 1 ? 'report' : 'reports'}`;
    /*
     * An estimate and a worked-out share are not the same claim.
     *
     * "Observers estimated 32% on average" was written under the turnout
     * figure too, which no observer estimated: it is the votes counted
     * divided by the list they were counted against. Where the figure
     * has a basis it was worked out, and the sentence says what from.
     */
    const line = basisLine(p);
    const sentences = [
      line
        ? `${meanLabel(p.mean)}%, ${line.charAt(0).toLowerCase()}${line.slice(1)}, across ${reports}.`
        : `Observers estimated ${meanLabel(p.mean)}% on average, across ${reports}.`,
    ];
    const top = (rows: typeof p.byParty) =>
      rows.reduce((a, c) => (c.mean > a.mean ? c : a), rows[0]!);
    if (p.byParty.length > 1) {
      const t = top(p.byParty);
      sentences.push(
        `It was highest for ${t.label}, at ${meanLabel(t.mean)}% across ${t.n} ${
          t.n === 1 ? 'report' : 'reports'
        }.`,
      );
    }
    if (p.byArea.length > 1) {
      const t = top(p.byArea);
      sentences.push(
        `By ${area}, the highest was ${t.label} at ${meanLabel(t.mean)}%.`,
      );
    }
    /*
     * And the mean of the count itself, where the share was summed from
     * counts rather than averaged from estimates.
     *
     * "45% of the polling staff observed were women" is true of the
     * whole deployment and says nothing about a polling station; how
     * many women were standing in one is the mission's next question,
     * and the answers behind the share are headcounts that can be
     * averaged. See `countAverage`.
     */
    const counted = countAverage(q, b);
    if (counted) {
      sentences.push(`The mean is ${countLabel(counted.mean)} per report.`);
    }
    return sentences.join(' ');
  }

  if (q.kind === 'numeric' && b.numeric) {
    /*
     * Where the answers cluster first, and the mean after it.
     *
     * The mean came last here for a long time and then not at all: an
     * average of a count with a long tail describes a station that
     * does not exist. It is what a mission asks of "how many citizen
     * observers are present", so it is written - with the answer that
     * set it, where one report wrote most of the total, which is the
     * sentence that stops 86.9 being read as a typical station. See
     * `countAverage`.
     */
    const bins = b.numeric.bins;
    const top = bins.reduce((a, c) => (c.n > a.n ? c : a), bins[0]!);
    const highest = [...bins].reverse().find((c) => c.n > 0);
    const sentences = [
      `Reported by ${b.numeric.n} ${b.numeric.n === 1 ? 'team' : 'teams'}, totalling ${b.numeric.sum.toLocaleString('en-GB')}.`,
      `Most gave ${top.label} (${top.n}, ${pct(top.pct)}).`,
    ];
    const avg = countAverage(q, b);
    if (avg) {
      sentences.push(
        avg.outlier
          ? `The mean is ${countLabel(avg.mean)} per report, set by a single answer of ${avg.highest.toLocaleString('en-GB')}.`
          : `The mean is ${countLabel(avg.mean)} per report.`,
      );
    }
    if (highest && highest.label !== top.label) {
      sentences.push(
        `The highest was ${highest.label}, from ${highest.n} ${highest.n === 1 ? 'team' : 'teams'}.`,
      );
    }
    return sentences.join(' ');
  }

  if (q.kind === 'time') {
    const busiest = b.total.reduce((a, c) => (c.n > a.n ? c : a), b.total[0]!);
    return `${b.answered} reports. The commonest hour was ${busiest.label}, with ${busiest.n} reports (${pct(busiest.pct)}).`;
  }

  if (q.kind === 'multi') {
    const picked = b.total.filter((c) => c.n > 0);
    if (picked.length === 0) return 'No option was selected on any report.';
    // By count, not by the order the form lists the options. "Most often A,
    // B and C" with A, B and C in form order is simply a false statement,
    // and it was one: an option picked 4 times led one picked 5 times.
    const top = [...picked]
      .sort((a, c) => c.n - a.n)
      .slice(0, 3)
      .map((c) => `${c.label} (${c.n})`);
    const sentences = [`Selected on ${b.answered} reports. Most often ${list(top)}.`];
    /*
     * And how many reports ticked nothing at all.
     *
     * The options are read one against another here, and the question
     * a briefing asks of "E.2 Polling agents present" is the one the
     * list cannot answer: how many stations had an agent of any party
     * in the room. See `blockPresence`.
     */
    const presence = blockPresence(dataset, q, filter);
    if (presence) {
      sentences.push(
        `${presence.none} of ${presence.reports} reports (${Math.round((presence.none / presence.reports) * 100)}%) ticked none of them.`,
      );
    }
    return sentences.join(' ');
  }

  /*
   * The commonest answer, which is the biggest count and not the first
   * one listed. A scale is listed in the scale's own order, so this
   * used to name whichever end of it the chart happened to start at.
   */
  const ranked = [...b.total].sort((x, y) => y.n - x.n);
  const top = ranked[0];
  if (!top) return `${b.answered} reports answered.`;

  const sentences: string[] = [];

  if (q.kind === 'binary') {
    const yes = b.total.find((c) => c.label === 'Yes');
    // Of the reports that could answer, not of all of them: NA is counted
    // in the chart but it is not part of this rate.
    const n = yes ? yes.n : 0;
    const rate = b.answered > 0 ? (n / b.answered) * 100 : 0;
    sentences.push(
      `${pct(rate)} of ${b.answered} reports answered Yes (${n}${n === 1 ? ' report' : ' reports'}).`,
    );
  } else if (q.kind === 'ordinal' && b.meanScore !== undefined) {
    sentences.push(
      `${b.answered} ratings, averaging ${scoreLabel(b.meanScore)} on a ${q.scale?.length}-point scale. The commonest answer was "${top.label}" (${pct(top.pct)}).`,
    );
  } else {
    sentences.push(
      `${b.answered} reports. "${top.label}" was the commonest answer at ${pct(top.pct)}${ranked[1] ? `, ahead of "${ranked[1].label}" at ${pct(ranked[1].pct)}` : ''}.`,
    );
  }

  if (b.notApplicable > 0) {
    sentences.push(
      `${b.notApplicable} answered NA or DK, shown separately and left out of the rate.`,
    );
  }

  // Where does this question vary most by area?
  const groups = Object.entries(b.byArea);
  if (groups.length > 2 && (q.kind === 'binary' || q.kind === 'ordinal')) {
    const target = q.kind === 'binary' ? 'Yes' : top.label;
    const rates = groups
      .map(([g, counts]) => {
        const total = realTotal(counts);
        const hit = counts.find((c) => c.label === target)?.n ?? 0;
        return { g, total, pct: total > 0 ? (hit / total) * 100 : 0 };
      })
      .filter((r) => r.total >= 5)
      .sort((a, c) => c.pct - a.pct);
    if (rates.length >= 2 && rates[0]!.pct - rates[rates.length - 1]!.pct > 15) {
      sentences.push(
        `Highest in ${rates[0]!.g} at ${pct(rates[0]!.pct)}, lowest in ${rates[rates.length - 1]!.g} at ${pct(rates[rates.length - 1]!.pct)}, by ${area}.`,
      );
    }
  }

  return sentences.join(' ');
}

/** A paragraph describing one ranked finding. */
/**
 * A finding's figures, without restating the question.
 *
 * Split out because a slide whose title is the question does not want the
 * question again underneath it, which is what it used to get.
 */
export function describeFindingBody(f: Finding): string {
  const base = `${f.n} reports (${pct(f.pct)}) answered ${f.label}.`;
  if (f.hotspots.length === 0) return `${base} No area was materially above that rate.`;
  const spots = f.hotspots
    .slice(0, 3)
    .map((h) => `${h.group} at ${pct(h.pct)} (${h.n} of ${h.total})`);
  return `${base} Above that rate in ${list(spots)}.`;
}

/** The same, named, for lists where the question is not already a heading. */
export function describeFinding(f: Finding): string {
  return `${f.question.code} ${f.question.label} — ${describeFindingBody(f)}`;
}

/** The opening summary of the report. */
export function executiveSummary(dataset: Dataset, filter?: boolean[]): string[] {
  const cov = coverage(dataset, filter);
  const probs = findings(dataset, filter, 5);
  const paras: string[] = [];

  const where = dataset.geo
    ? `${cov.groupsCovered} of the ${cov.groupsTotal} administrative areas`
    : `${cov.groupsCovered} districts`;
  const reach =
    cov.registerShare !== null
      ? `, covering areas that hold ${pct(cov.registerShare)} of the 2026 register`
      : '';
  paras.push(
    `This analysis covers ${cov.reports} observer reports from ${where}${reach}.${
      cov.byTeam.length > 0
        ? ` Reports came from ${cov.byTeam.length} ${cov.byTeam.length === 1 ? 'team' : 'teams'}, led by ${list(cov.byTeam.slice(0, 3).map((t) => `${t.team} (${t.reports})`))}.`
        : ''
    }`,
  );

  if (probs.length > 0) {
    const lead = probs[0]!;
    // Name the answer, not just the question: several of these are inverted,
    // where "No" is the answer that indicates a problem, and the sentence is
    // misleading without it. Question text keeps its own case, because
    // lowercasing it mangles PS, IEC and the rest.
    paras.push(
      `The most frequently recorded issue was ${lead.question.code} "${lead.question.label}", answered ${lead.label} on ${pct(lead.pct)} of reports (${lead.n}).` +
        (probs.length > 1
          ? ` Next are ${list(probs.slice(1, 3).map((p) => `${p.question.code} at ${pct(p.pct)}`))}.`
          : ''),
    );
  } else {
    paras.push('No question indicating an irregularity recorded a positive answer.');
  }

  const ratings = dataset.questions.filter((q) => q.kind === 'ordinal' && /^J\./.test(q.code));
  const scored = ratings
    .map((q) => ({ q, b: analyse(dataset, q, filter) }))
    .filter((r) => r.b.meanScore !== undefined)
    .sort((a, b) => a.b.meanScore! - b.b.meanScore!);
  if (scored.length > 0) {
    const worst = scored[0]!;
    const best = scored[scored.length - 1]!;
    paras.push(
      `Across the overall assessment questions, the lowest mean was ${worst.q.code} "${worst.q.label}" at ${scoreLabel(worst.b.meanScore!)}, and the highest ${best.q.code} "${best.q.label}" at ${scoreLabel(best.b.meanScore!)}.`,
    );
  }

  paras.push(
    'These are observer reports, not results, and observers are deployed to a plan rather than drawn at random. The figures describe what was observed and cannot be projected onto the election as a whole.',
  );
  return paras;
}
