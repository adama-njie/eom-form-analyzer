/**
 * Gambian electoral geography.
 *
 * The country has eight Local Government Areas and 53 constituencies. The
 * IEC reports presidential results across seven tabulation areas, combining
 * Kuntaur and Janjanbureh into "Central River", which is why an earlier
 * version of this file had seven. Eight is correct for anything an observer
 * will be reporting against, so the LGA is the unit used here and the
 * Central River electorate has been split back out from the IEC's own
 * constituency table.
 *
 * Registered-voter figures are the 2026 register, totalled from the IEC's
 * "Total Number of Registered Voters Per Polling Station 2026". They are
 * held per constituency and summed per LGA, so there is one number to
 * check rather than two; they come to 1,119,143 nationally. The same
 * document is where this file's constituency list is checked against: all
 * 53 names below appear in it, under the IEC's seven reporting regions,
 * with Central River split back into Kuntaur and Janjanbureh here.
 *
 * Boundaries are real, from geoBoundaries gbOpen, in `../data/boundaries`.
 */

import { LGA_BOUNDARIES, type BoundaryShape } from '@/data/boundaries';
import { boxOf } from './projection';

export type LgaCode = 'BJL' | 'KMC' | 'BRI' | 'KER' | 'MAN' | 'KUN' | 'JAN' | 'BAS';

export interface Lga {
  code: LgaCode;
  /**
   * How the LGA is named in this mission's reporting: its administrative
   * capital, which is what observers write on the form and what the EOM
   * uses in its own documents. Brikama rather than West Coast, Kerewan
   * rather than North Bank. The regional name is kept as the alias, so a
   * file using it still resolves.
   */
  name: string;
  /** Name in the boundary file, where it differs. */
  boundaryName: string;
  /** Alternative name people use for the same place. */
  alias?: string;
  constituencies: string[];
}

export const LGAS: Lga[] = [
  {
    code: 'BJL',
    name: 'Banjul',
    boundaryName: 'Banjul',
    constituencies: ['Banjul North', 'Banjul Central', 'Banjul South'],
  },
  {
    code: 'KMC',
    name: 'Kanifing',
    boundaryName: 'Kanifing',
    constituencies: [
      'Bakau',
      'Jeshwang',
      'Serekunda',
      'Serekunda West',
      'Bundungka Kunda',
      'Latrikunda Sabiji',
      'Tallinding Kunjang',
    ],
  },
  {
    code: 'BRI',
    name: 'Brikama',
    boundaryName: 'Brikama',
    alias: 'West Coast',
    constituencies: [
      'Sanneh Mentereng',
      'Old Yundum',
      'Busumbala',
      'Kombo South',
      'Kombo East',
      'Brikama North',
      'Brikama South',
      'Foni Brefet',
      'Foni Bintang',
      'Foni Kansala',
      'Foni Bondali',
      'Foni Jarrol',
    ],
  },
  {
    code: 'KER',
    name: 'Kerewan',
    boundaryName: 'Kerewan',
    alias: 'North Bank',
    constituencies: [
      'Lower Nuimi',
      'Upper Nuimi',
      'Jokadou',
      'Lower Baddibu',
      'Central Baddibu',
      'Illiassa',
      'Sabach Sanjal',
    ],
  },
  {
    code: 'MAN',
    name: 'Mansa Konko',
    boundaryName: 'Mansakonko',
    alias: 'Lower River',
    constituencies: [
      'Jarra West',
      'Jarra Central',
      'Jarra East',
      'Kiang West',
      'Kiang Central',
      'Kiang East',
    ],
  },
  {
    code: 'KUN',
    name: 'Kuntaur',
    boundaryName: 'Kuntaur',
    // Central River West in the IEC's own table; both resolve.
    alias: 'Central River North',
    constituencies: ['Lower Saloum', 'Upper Saloum', 'Nianija', 'Niani', 'Sami'],
  },
  {
    code: 'JAN',
    name: 'Janjanbureh',
    boundaryName: 'Janjanbureh',
    alias: 'Central River South',
    constituencies: [
      'Niamina Dankunku',
      'Niamina West',
      'Niamina East',
      'Lower Fulladu West',
      'Upper Fulladu West',
      'Janjanbureh',
    ],
  },
  {
    code: 'BAS',
    name: 'Basse',
    boundaryName: 'Basse',
    alias: 'Upper River',
    constituencies: [
      'Jimara',
      'Basse',
      'Tumana',
      'Kantora',
      'Sandu',
      'Wulli West',
      'Wulli East',
    ],
  },
];

/**
 * Registered voters per constituency, 2026.
 *
 * From the IEC's published polling-station register, summed over every
 * stream of every station in the constituency. It is the only place a
 * voter figure is written: an LGA's electorate is the sum of its
 * constituencies, so the two can never drift apart.
 */
export const REGISTERED_2026: Record<string, number> = Object.fromEntries([
  ['Banjul North', 7_986],
  ['Banjul Central', 9_673],
  ['Banjul South', 7_161],
  ['Bakau', 16_549],
  ['Jeshwang', 31_040],
  ['Serekunda', 15_444],
  ['Serekunda West', 51_522],
  ['Bundungka Kunda', 28_506],
  ['Latrikunda Sabiji', 39_243],
  ['Tallinding Kunjang', 25_102],
  ['Sanneh Mentereng', 57_604],
  ['Old Yundum', 60_985],
  ['Busumbala', 61_114],
  ['Kombo South', 72_986],
  ['Kombo East', 31_917],
  ['Brikama North', 40_636],
  ['Brikama South', 41_500],
  ['Foni Brefet', 10_887],
  ['Foni Bintang', 12_366],
  ['Foni Kansala', 10_806],
  ['Foni Bondali', 5_735],
  ['Foni Jarrol', 6_184],
  ['Lower Nuimi', 31_925],
  ['Upper Nuimi', 19_318],
  ['Jokadou', 13_144],
  ['Lower Baddibu', 10_931],
  ['Central Baddibu', 11_533],
  ['Illiassa', 25_124],
  ['Sabach Sanjal', 15_206],
  ['Jarra West', 18_574],
  ['Jarra Central', 7_016],
  ['Jarra East', 12_841],
  ['Kiang West', 12_533],
  ['Kiang Central', 8_450],
  ['Kiang East', 6_528],
  ['Lower Saloum', 10_342],
  ['Upper Saloum', 12_041],
  ['Nianija', 6_239],
  ['Niani', 16_835],
  ['Sami', 16_484],
  ['Niamina Dankunku', 4_302],
  ['Niamina West', 5_797],
  ['Niamina East', 14_858],
  ['Lower Fulladu West', 24_355],
  ['Upper Fulladu West', 27_795],
  ['Janjanbureh', 1_851],
  ['Jimara', 28_167],
  ['Basse', 27_483],
  ['Tumana', 19_693],
  ['Kantora', 21_437],
  ['Sandu', 15_641],
  ['Wulli West', 13_208],
  ['Wulli East', 14_546],
]);

export const ALL_CONSTITUENCIES: string[] = LGAS.flatMap((a) => a.constituencies);

/** The 2026 register of one LGA: the sum of its constituencies. */
export function registeredOf(code: LgaCode): number {
  const a = LGAS.find((x) => x.code === code);
  if (!a) return 0;
  return a.constituencies.reduce((n, c) => n + (REGISTERED_2026[c] ?? 0), 0);
}

export const TOTAL_REGISTERED_2026 = ALL_CONSTITUENCIES.reduce(
  (n, c) => n + (REGISTERED_2026[c] ?? 0),
  0,
);

/* ------------------------------------------------------------------ */
/* Name matching                                                       */
/* ------------------------------------------------------------------ */

function key(s: string): string {
  return s
    .toLowerCase()
    // Gambian place names are spelled several ways in official documents:
    // Niumi/Nuimi, Baddibu/Badibu, Fulladu/Fuladu, Wuli/Wulli, Illiasa/
    // Illiassa, Sanjal/Sanjar. Fold them so an observer's spelling does not
    // silently drop their report.
    .replace(/niumi|nuimi/g, 'numi')
    .replace(/baddibu|badibu/g, 'badibu')
    .replace(/fulladu|fuladu/g, 'fuladu')
    .replace(/wulli|wuli/g, 'wuli')
    .replace(/serrekunda|serekunda/g, 'serekunda')
    .replace(/illiassa|illiasa/g, 'iliasa')
    .replace(/sanjal|sanjar/g, 'sanja')
    .replace(/jokadou|jokadu/g, 'jokadu')
    .replace(/mentereng|menterreng/g, 'menterng')
    .replace(/karanai|karenai/g, 'karanai')
    .replace(/[^a-z0-9]/g, '');
}

const lgaLookup = new Map<string, LgaCode>();
for (const a of LGAS) {
  for (const n of [a.code, a.name, a.boundaryName, a.alias].filter(Boolean) as string[]) {
    lgaLookup.set(key(n), a.code);
  }
  for (const c of a.constituencies) lgaLookup.set(key(c), a.code);
}
// The IEC's seven-area reporting name, so older files still resolve.
lgaLookup.set(key('Central River'), 'JAN');

export function resolveLga(raw: string): LgaCode | null {
  const k = key(raw);
  if (!k) return null;
  const hit = lgaLookup.get(k);
  if (hit) return hit;
  // A prefix, but only when every name it could be is in the same area.
  // "Brikama" starts both Brikama North and Brikama South and they are
  // both in Brikama, so it resolves; a prefix that straddles two areas
  // does not.
  const codes = new Set<LgaCode>();
  for (const [candidate, code] of lgaLookup) {
    if (candidate.length >= 4 && (k.startsWith(candidate) || candidate.startsWith(k))) {
      codes.add(code);
    }
  }
  return codes.size === 1 ? [...codes][0]! : null;
}

export function lgaName(code: LgaCode): string {
  return LGAS.find((a) => a.code === code)?.name ?? code;
}

const constituencyLookup = new Map<string, { name: string; lga: LgaCode }>();
for (const a of LGAS) {
  for (const c of a.constituencies) constituencyLookup.set(key(c), { name: c, lga: a.code });
}

/**
 * Levenshtein distance, abandoned as soon as it passes `max`.
 *
 * Only ever asked whether two names are a letter or two apart, so the
 * whole matrix is never worth computing.
 */
function distance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const row = [i];
    let best = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      const v = Math.min(prev[j]! + 1, row[j - 1]! + 1, prev[j - 1]! + cost);
      row.push(v);
      if (v < best) best = v;
    }
    if (best > max) return max + 1;
    prev = row;
  }
  return prev[b.length]!;
}

/**
 * The constituency an observer's entry names, or null.
 *
 * Three ways in, each narrower than it looks.
 *
 * The name itself, spelling folded. Then a prefix, but only where it
 * points at exactly one constituency: "Latrikunda" can only be Latrikunda
 * Sabiji, while "Brikama" is the start of both Brikama North and Brikama
 * South, so it names the area rather than a constituency and used to be
 * filed under whichever of the two the lookup reached first - a report
 * placed in a constituency nobody reported from. Then a near miss, for
 * the spellings observers actually write: Kantoro for Kantora, Foni Jarol
 * for Foni Jarrol. One letter, or two in a long name, and only when
 * exactly one constituency is that close.
 *
 * What is left over is left over. "Westfield" is a neighbourhood, "URR" is
 * a region and "Kanifing" is an area: none of them is a constituency, and
 * the honest answer is to say so rather than to pick the nearest.
 */
export function resolveConstituency(raw: string): { name: string; lga: LgaCode } | null {
  const k = key(raw);
  if (k.length < 4) return null;
  const hit = constituencyLookup.get(k);
  if (hit) return hit;

  const prefixes = [...constituencyLookup].filter(
    ([c]) => c.length >= 5 && (k.startsWith(c) || c.startsWith(k)),
  );
  if (prefixes.length > 0) return prefixes.length === 1 ? prefixes[0]![1] : null;

  if (k.length < 5) return null;
  const max = k.length >= 12 ? 2 : 1;
  const near = [...constituencyLookup].filter(([c]) => distance(k, c, max) <= max);
  return near.length === 1 ? near[0]![1] : null;
}

/* ------------------------------------------------------------------ */
/* Boundaries                                                          */
/* ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ */
/* Which division of the country a form uses                           */
/* ------------------------------------------------------------------ */

/**
 * The two divisions the mission's forms report against.
 *
 * The campaign form asks for the Local Government Area and offers all
 * eight. The polling-day forms - opening, voting, closing, counting - ask
 * for the region and offer seven, because the IEC treats Kuntaur and
 * Janjanbureh as one Central River region and names it after its
 * administrative capital, Janjanbureh.
 *
 * Which one a file uses is read from the file itself, in `divisionOf`. It
 * cannot be read from the name: both divisions call that place
 * Janjanbureh, and in one it is half of Central River and in the other it
 * is all of it.
 */
export type Division = 'lga' | 'region';

/** The LGAs the IEC reports together as Central River. */
export const CENTRAL_RIVER: LgaCode[] = ['KUN', 'JAN'];
/** The one of them that names the region. */
export const CENTRAL_RIVER_UNIT: LgaCode = 'JAN';

/**
 * One area as a given form counts them: an LGA, or a region made of two.
 *
 * Everything that groups, counts, shades or divides by area goes through
 * this list, so a file that reports seven areas is never counted against
 * eight. Central River's electorate and its constituencies are the two
 * LGAs' put together, which is what makes the coverage figures add up.
 */
export interface AreaUnit {
  /** The LGA code this unit is keyed by; Central River is keyed by JAN. */
  code: LgaCode;
  /** What the form calls it, and what every chart and table prints. */
  name: string;
  /**
   * What the map prints, which is longer where the unit covers two LGAs: a
   * shape twice the size of the Janjanbureh on a campaign map needs to say
   * so on the map itself, not in the deck that happens to hold it.
   */
  mapLabel: string;
  /** The LGAs inside it. One, except for Central River. */
  lgas: LgaCode[];
  constituencies: string[];
  registered: number;
}

function unitOf(lgas: LgaCode[], name: string, mapLabel: string): AreaUnit {
  const members = lgas.map((c) => LGAS.find((a) => a.code === c)!);
  const constituencies = members.flatMap((a) => a.constituencies);
  return {
    code: lgas[lgas.length - 1]!,
    name,
    mapLabel,
    lgas,
    constituencies,
    registered: constituencies.reduce((n, c) => n + (REGISTERED_2026[c] ?? 0), 0),
  };
}

/** The areas of the country as one division counts them, west to east. */
export function areaUnits(division: Division): AreaUnit[] {
  if (division === 'lga') {
    return LGAS.map((a) => unitOf([a.code], a.name, a.name));
  }
  const out: AreaUnit[] = [];
  for (const a of LGAS) {
    if (a.code === 'KUN') continue; // folded into the unit below
    if (a.code === CENTRAL_RIVER_UNIT) {
      out.push(unitOf(CENTRAL_RIVER, a.name, `${a.name} (Central River)`));
    } else {
      out.push(unitOf([a.code], a.name, a.name));
    }
  }
  return out;
}

/**
 * The unit an LGA belongs to under a division.
 *
 * A report filed from Kuntaur in a seven-region file does not exist - the
 * form offers no such answer - but a report whose constituency resolves to
 * Kuntaur does, so the fold has to happen on the way in rather than at the
 * chart.
 */
export function unitCodeFor(code: LgaCode, division: Division): LgaCode {
  return division === 'region' && CENTRAL_RIVER.includes(code) ? CENTRAL_RIVER_UNIT : code;
}

/** What to call an area, in the words the file's own division uses. */
export interface AreaWords {
  /** "Local Government Area" or "region". */
  one: string;
  /** "Local Government Areas" or "regions". */
  many: string;
  /** A tile's caption: "LGAs" or "Regions". */
  tile: string;
  /** A table's column heading: "Area" or "Region". */
  heading: string;
}

export const AREA_WORDS: Record<Division, AreaWords> = {
  lga: {
    one: 'Local Government Area',
    many: 'Local Government Areas',
    tile: 'LGAs',
    heading: 'Area',
  },
  region: { one: 'region', many: 'regions', tile: 'Regions', heading: 'Region' },
};

/**
 * The shapes to draw for a division, keyed by the name charts use.
 *
 * In region mode Central River is one shape made of both its LGAs' rings,
 * so the region gets one fill, one figure and one label across the pair.
 * The hairline still visible between them is the Gambia river, which is
 * where their boundary runs and where the river belongs anyway.
 */
export function areaShapes(
  division: Division,
): { key: string; label: string; shape: BoundaryShape }[] {
  return areaUnits(division).map((unit) => {
    const parts = unit.lgas.map((code) => {
      const a = LGAS.find((x) => x.code === code)!;
      const shape = LGA_BOUNDARIES.find((b) => key(b.name) === key(a.boundaryName));
      if (!shape) throw new Error(`No boundary for LGA ${a.name}`);
      return shape;
    });
    return {
      key: unit.name,
      label: unit.mapLabel,
      shape: { name: unit.name, rings: parts.flatMap((p) => p.rings) },
    };
  });
}

/** LGA boundaries, keyed by the name this app uses rather than the file's. */
export const LGA_SHAPES: { key: string; shape: BoundaryShape }[] = LGAS.map((a) => {
  const shape = LGA_BOUNDARIES.find((b) => key(b.name) === key(a.boundaryName));
  if (!shape) throw new Error(`No boundary for LGA ${a.name}`);
  return { key: a.name, shape };
});


/* ------------------------------------------------------------------ */
/* The deployment                                                      */
/* ------------------------------------------------------------------ */

/**
 * Every team the mission deployed, by the type the form asks for.
 *
 * This is the mission's own figure, as the register is the IEC's, and
 * it is the only place it is written. The teams page is read during a
 * deployment to see who has not filed yet, and that question cannot be
 * answered from the reports alone: a team that has sent nothing in is
 * absent from the file by definition. Inferring the range from the
 * numbers that did file got LTO right - 01 to 08 with two gaps - and
 * could not get STO right at all, because "STO 0401" is a region and a
 * team rather than team four hundred and one.
 *
 * The listed teams are shown whether or not they filed. A team that
 * filed and is not listed here is still shown, after them, because a
 * roster that silently swallowed a report would be worse than one that
 * is out of date; if that happens, this list is what needs correcting.
 */
export const DEPLOYMENT: Record<string, readonly string[]> = {
  LTO: ['LTO 01', 'LTO 02', 'LTO 03', 'LTO 04', 'LTO 05', 'LTO 06', 'LTO 07', 'LTO 08'],
  STO: [
    'STO 0101',
    'STO 0201',
    'STO 0301',
    'STO 0401',
    'STO 0402',
    'STO 0501',
    'STO 0601',
    'STO 0701',
    'STO 0702',
    'STO 0801',
  ],
  LSTO: [
    'LSTO 0102',
    'LSTO 0103',
    'LSTO 0104',
    'LSTO 0105',
    'LSTO 0202',
    'LSTO 0203',
    'LSTO 0502',
  ],
  MEP: ['MEP 1', 'MEP 2', 'MEP 3'],
  CT: ['CT 1', 'CT 2', 'CT 3', 'CO', 'FPI/EEAS'],
};

/** How a team name is compared, so "lto01" and "LTO 01" are one team. */
export function teamKey(name: string): string {
  return name.replace(/\s+/g, '').toUpperCase();
}

/** The teams deployed as this type, or null where the mission lists none. */
export function deployedTeams(type: string): readonly string[] | null {
  return DEPLOYMENT[teamKey(type)] ?? null;
}

/* ------------------------------------------------------------------ */
/* Constituencies on the map                                           */
/* ------------------------------------------------------------------ */

/**
 * A point for each of the 53 constituencies.
 *
 * From "The Gambia - 2026 IEC Constituency Reference Points": the IEC
 * names a polling site in each constituency and the point is that site
 * where a second source places it, the named locality where it does
 * not. Eighteen are verified polling sites, two probable venues and
 * thirty-three locality proxies - which is enough, because the map
 * draws a circle to say "reports came from this constituency" and not
 * a measurement of where anything happened.
 *
 * Points rather than boundaries, and that is the whole reason this
 * works. The published boundaries are the 48 districts, and the nine
 * constituencies in Serrekunda and the Kombos were made by splitting
 * three of them, so a shaded map could only draw those nine as two
 * blobs. A point does not have that problem: every constituency gets
 * its own.
 *
 * `[longitude, latitude]`, to match the boundary data. Checked against
 * the LGA boundaries: 52 of the 53 fall inside their own area, and
 * Upper Fulladu West's point at Galleh Manda sits in the river
 * channel, which on a map still reads as the right place.
 *
 * The coordinates are compiled from third-party gazetteers, not
 * published by the IEC; the constituency names and the polling-stream
 * numbers behind them are the IEC's. Nothing should describe these as
 * official IEC geography.
 */
export const CONSTITUENCY_POINTS: Record<string, [number, number]> = {
  'Banjul Central': [-16.57401, 13.45416],
  'Banjul North': [-16.58365, 13.45977],
  'Banjul South': [-16.57576, 13.44605],
  'Basse': [-14.21092, 13.31069],
  'Jimara': [-14.29459, 13.27589],
  'Kantora': [-13.89103, 13.39925],
  'Sandu': [-14.40567, 13.38829],
  'Tumana': [-14.17724, 13.33271],
  'Wulli East': [-14.05092, 13.47142],
  'Wulli West': [-14.21646, 13.38498],
  'Brikama North': [-16.67786, 13.28094],
  'Brikama South': [-16.64831, 13.21256],
  'Busumbala': [-16.66754, 13.34342],
  'Foni Bintang': [-16.21420, 13.24970],
  'Foni Bondali': [-15.96020, 13.22975],
  'Foni Brefet': [-16.38520, 13.18669],
  'Foni Jarrol': [-15.81602, 13.23399],
  'Foni Kansala': [-16.10972, 13.20222],
  'Kombo East': [-16.57806, 13.28056],
  'Kombo South': [-16.75613, 13.17926],
  'Old Yundum': [-16.70461, 13.36118],
  'Sanneh Mentereng': [-16.74727, 13.38636],
  'Janjanbureh': [-14.76120, 13.53910],
  'Lower Fulladu West': [-14.97216, 13.54691],
  'Lower Saloum': [-15.33361, 13.71006],
  'Niamina Dankunku': [-15.29858, 13.63951],
  'Niamina East': [-15.06022, 13.66215],
  'Niamina West': [-15.29139, 13.54833],
  'Niani': [-14.87881, 13.69240],
  'Nianija': [-15.10000, 13.75000],
  'Sami': [-14.76060, 13.55161],
  'Upper Fulladu West': [-14.78333, 13.43333],
  'Upper Saloum': [-15.14752, 13.78221],
  'Bakau': [-16.67691, 13.47531],
  'Bundungka Kunda': [-16.68323, 13.42337],
  'Jeshwang': [-16.68050, 13.45292],
  'Latrikunda Sabiji': [-16.66080, 13.39812],
  'Serekunda': [-16.67874, 13.43301],
  'Serekunda West': [-16.67811, 13.44706],
  'Tallinding Kunjang': [-16.67083, 13.42652],
  'Central Baddibu': [-15.91312, 13.55474],
  'Illiassa': [-15.60204, 13.57486],
  'Jokadou': [-16.22236, 13.53444],
  'Lower Baddibu': [-16.08909, 13.49364],
  'Lower Nuimi': [-16.47480, 13.48280],
  'Sabach Sanjal': [-15.41329, 13.53355],
  'Upper Nuimi': [-16.38570, 13.33880],
  'Jarra Central': [-15.45118, 13.43771],
  'Jarra East': [-15.24356, 13.52016],
  'Jarra West': [-15.56144, 13.48147],
  'Kiang Central': [-15.70000, 13.41667],
  'Kiang East': [-15.60816, 13.40923],
  'Kiang West': [-16.00899, 13.33170],
};

/**
 * The corner of the country a national map cannot show.
 *
 * Banjul and Kanifing together are a hundredth of the land and a sixth
 * of the electorate, and their constituencies sit within a kilometre
 * of one another - Jeshwang and Serekunda West are 700 metres apart.
 * At national scale their circles land on top of each other, so they
 * are drawn again in an inset beside the country. The Brikama
 * townships are not in it: they are far enough apart to separate where
 * they are, and taking them in made the panel taller than the country.
 */
const INSET_LGAS: LgaCode[] = ['BJL', 'KMC'];

/** The box the inset covers, in degrees. */
export const INSET_BOX: [number, number, number, number] = boxOf(
  INSET_LGAS.map((code) => {
    const a = LGAS.find((x) => x.code === code)!;
    const shape = LGA_BOUNDARIES.find((b) => key(b.name) === key(a.boundaryName));
    if (!shape) throw new Error(`No boundary for LGA ${a.name}`);
    return shape;
  }),
  0.08,
);

/** Where a constituency is drawn, or null for a name off the gazetteer. */
export function pointOf(name: string): [number, number] | null {
  const hit = Object.entries(CONSTITUENCY_POINTS).find(([n]) => key(n) === key(name));
  return hit ? hit[1] : null;
}

/** Whether a constituency is drawn in the inset rather than on the country. */
export function inInset(name: string): boolean {
  const code = lgaLookup.get(key(name));
  return code !== undefined && INSET_LGAS.includes(code);
}

/**
 * The towns, as landmarks on an otherwise empty country.
 *
 * The maps draw real boundaries and nothing inside them, so a reader
 * who does not know The Gambia has only the area names to go on. These
 * are the places a Gambian reader would use to orient themselves,
 * drawn smaller and lighter than everything else.
 *
 * `[name, longitude, latitude]`, from OpenStreetMap: every node tagged
 * `place=city` or `place=town` in a box around the country, which is
 * also where the spellings come from - "Garowol", "Brikama Ba". The
 * first version of this list was hand-placed from general knowledge
 * and ran to twelve, with Barra and Kaur dropped for missing their own
 * area by a kilometre or more; both are back, and Soma and Fatoto
 * moved three and seven kilometres respectively.
 *
 * Every one of them was checked against the LGA boundaries by
 * point-in-polygon and sits inside its own area, and what is left out
 * of the fetched set is the suburbs of Greater Banjul, which no
 * national map has room to tell apart, and the places inside a named
 * area that are smaller than a town the reader already has. A town an
 * area is named after is never drawn: the map has written that name
 * already.
 */
export const TOWNS: { name: string; lon: number; lat: number }[] = [
  { name: 'Kartong', lon: -16.7597, lat: 13.0913 },
  { name: 'Gunjur', lon: -16.7599, lat: 13.176 },
  { name: 'Sukuta', lon: -16.7076, lat: 13.4148 },
  { name: 'Serekunda', lon: -16.6748, lat: 13.4388 },
  { name: 'Yundum', lon: -16.6697, lat: 13.3422 },
  { name: 'Busumbala', lon: -16.6667, lat: 13.3334 },
  { name: 'Brikama', lon: -16.6454, lat: 13.2744 },
  { name: 'Lamin', lon: -16.6439, lat: 13.3874 },
  { name: 'Banjul', lon: -16.5756, lat: 13.4553 },
  { name: 'Barra', lon: -16.5435, lat: 13.4856 },
  { name: 'Kerewan', lon: -16.09, lat: 13.495 },
  { name: 'Farafenni', lon: -15.5979, lat: 13.5721 },
  { name: 'Soma', lon: -15.5355, lat: 13.4446 },
  { name: 'Kudang', lon: -15.0602, lat: 13.6621 },
  { name: 'Brikama Ba', lon: -14.9275, lat: 13.5376 },
  { name: 'Kuntaur', lon: -14.8895, lat: 13.6706 },
  { name: 'Wassu', lon: -14.8788, lat: 13.6924 },
  { name: 'Janjanbureh', lon: -14.7612, lat: 13.5391 },
  { name: 'Bansang', lon: -14.6588, lat: 13.4358 },
  { name: 'Basse', lon: -14.215, lat: 13.31 },
  { name: 'Badja Kunda', lon: -14.0509, lat: 13.4714 },
  { name: 'Garowol', lon: -13.9399, lat: 13.414 },
  { name: 'Fatoto', lon: -13.891, lat: 13.3992 },
];
