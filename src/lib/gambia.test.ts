import { describe, expect, it } from 'vitest';
import { GAMBIA_BBOX, LGA_BOUNDARIES } from '@/data/boundaries';
import {
  ALL_CONSTITUENCIES,
  LGAS,
  LGA_SHAPES,
  REGISTERED_2026,
  TOTAL_REGISTERED_2026,
  registeredOf,
  resolveConstituency,
  resolveLga,
  TOWNS,
} from './gambia';
import { makeProjector, pathFor } from './projection';

describe('geography', () => {
  it('has the eight Local Government Areas', () => {
    expect(LGAS).toHaveLength(8);
    expect(LGAS.map((a) => a.name)).toContain('Kuntaur');
  });

  it('has 53 constituencies', () => {
    expect(ALL_CONSTITUENCIES).toHaveLength(53);
    expect(new Set(ALL_CONSTITUENCIES).size).toBe(53);
  });

  it('reconciles to the official 2026 register', () => {
    expect(TOTAL_REGISTERED_2026).toBe(1_119_143);
  });

  it('knows the register of every constituency it lists', () => {
    // The LGA figures are sums of these, so a constituency with no entry
    // would quietly shrink its area's electorate.
    for (const c of ALL_CONSTITUENCIES) expect(REGISTERED_2026[c]).toBeGreaterThan(0);
    expect(Object.keys(REGISTERED_2026)).toHaveLength(53);
  });

  it('splits Central River back into Kuntaur and Janjanbureh', () => {
    expect(registeredOf('KUN') + registeredOf('JAN')).toBe(140_899);
  });
});

describe('name matching', () => {
  it('accepts the LGA name, the IEC name and the code', () => {
    for (const raw of ['West Coast', 'Brikama', 'BRI', 'brikama ', 'West Coast Region']) {
      expect(resolveLga(raw)).toBe('BRI');
    }
  });

  it('tolerates the common spelling variants', () => {
    // These all appear in official Gambian documents.
    expect(resolveConstituency('Lower Niumi')?.name).toBe('Lower Nuimi');
    expect(resolveConstituency('Wuli East')?.name).toBe('Wulli East');
    expect(resolveConstituency('Lower Fuladu West')?.name).toBe('Lower Fulladu West');
    expect(resolveConstituency('Illiasa')?.name).toBe('Illiassa');
    expect(resolveConstituency('Central Badibu')?.name).toBe('Central Baddibu');
    expect(resolveConstituency('Sabach Sanjar')?.name).toBe('Sabach Sanjal');
  });

  it('maps every constituency to its LGA', () => {
    for (const c of ALL_CONSTITUENCIES) {
      expect(resolveConstituency(c), c).not.toBeNull();
    }
  });

  it('still resolves the IEC seven-area name', () => {
    expect(resolveLga('Central River')).not.toBeNull();
  });

  it('forgives a letter, which is what observers actually write', () => {
    // Both of these are in the live campaign export.
    expect(resolveConstituency('Kantoro')?.name).toBe('Kantora');
    expect(resolveConstituency('Foni Jarol')?.name).toBe('Foni Jarrol');
  });

  it('completes a name that can only be one constituency', () => {
    expect(resolveConstituency('Latrikunda')?.name).toBe('Latrikunda Sabiji');
    // The other way round too: an entry that opens with a constituency
    // and goes on to say where in it.
    expect(resolveConstituency('Basse Santa Su')?.name).toBe('Basse');
  });

  it('refuses a name that could be two', () => {
    // "Brikama" starts both Brikama North and Brikama South, so it names
    // the area. Picking one would put a report in a constituency nobody
    // reported from.
    expect(resolveConstituency('Brikama')).toBeNull();
    expect(resolveConstituency('Niamina')).toBeNull();
    // As an area, though, it is unambiguous: both are in Brikama.
    expect(resolveLga('Brikama')).toBe('BRI');
  });

  it('refuses what is not a constituency at all', () => {
    for (const raw of ['Westfield', 'URR', 'Kanifing', 'the village hall', '']) {
      expect(resolveConstituency(raw), raw).toBeNull();
    }
  });
});

describe('boundaries', () => {
  it('has a real shape for all eight LGAs', () => {
    expect(LGA_BOUNDARIES).toHaveLength(8);
    expect(LGA_SHAPES).toHaveLength(8);
    for (const { shape } of LGA_SHAPES) expect(shape.rings.length).toBeGreaterThan(0);
  });

  it('stores rings as flat coordinate pairs', () => {
    for (const b of LGA_BOUNDARIES) {
      for (const ring of b.rings) {
        expect(ring.length % 2).toBe(0);
        expect(ring.length).toBeGreaterThanOrEqual(8);
      }
    }
  });

  it('keeps every vertex inside The Gambia', () => {
    const [minLon, minLat, maxLon, maxLat] = GAMBIA_BBOX;
    expect(minLon).toBeGreaterThan(-18);
    expect(maxLon).toBeLessThan(-13);
    expect(minLat).toBeGreaterThan(12);
    expect(maxLat).toBeLessThan(14);
    for (const b of LGA_BOUNDARIES) {
      for (const ring of b.rings) {
        for (let i = 0; i < ring.length; i += 2) {
          expect(ring[i]!).toBeGreaterThanOrEqual(minLon - 0.01);
          expect(ring[i]!).toBeLessThanOrEqual(maxLon + 0.01);
        }
      }
    }
  });

});

describe('projection', () => {
  it('produces a landscape canvas, as the country is wide and thin', () => {
    const p = makeProjector(900);
    expect(p.width).toBe(900);
    expect(p.height).toBeLessThan(p.width / 2);
  });

  it('draws every shape inside the canvas', () => {
    const p = makeProjector(900);
    for (const b of LGA_BOUNDARIES) {
      for (const ring of b.rings) {
        for (let i = 0; i < ring.length; i += 2) {
          const [x, y] = p.project(ring[i]!, ring[i + 1]!);
          expect(x).toBeGreaterThanOrEqual(-0.5);
          expect(x).toBeLessThanOrEqual(p.width + 0.5);
          expect(y).toBeGreaterThanOrEqual(-0.5);
          expect(y).toBeLessThanOrEqual(p.height + 0.5);
        }
      }
    }
  });

  it('emits a closed SVG path per shape', () => {
    const p = makeProjector(900);
    for (const b of LGA_BOUNDARIES) {
      const d = pathFor(b, p);
      expect(d.startsWith('M')).toBe(true);
      expect(d.endsWith('Z')).toBe(true);
    }
  });
});

describe('the towns', () => {
  /** Point in polygon, on the flat [lon, lat, ...] rings the shapes hold. */
  function inRing(lon: number, lat: number, ring: number[]): boolean {
    let inside = false;
    const n = ring.length / 2;
    for (let i = 0, j = n - 1; i < n; j = i, i += 1) {
      const xi = ring[i * 2]!;
      const yi = ring[i * 2 + 1]!;
      const xj = ring[j * 2]!;
      const yj = ring[j * 2 + 1]!;
      if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) {
        inside = !inside;
      }
    }
    return inside;
  }

  it('all stand inside the country they are drawn on', () => {
    /*
     * The list is fetched rather than remembered, and this is the check
     * that keeps it honest: a landmark a kilometre into Senegal is
     * worse than no landmark, and the first hand-placed version of this
     * list had two. Point in polygon against the LGA boundaries, which
     * is also how the list was cut down from what was fetched.
     */
    const outside = TOWNS.filter(
      (t) => !LGA_SHAPES.some((s) => s.shape.rings.some((r) => inRing(t.lon, t.lat, r))),
    );
    expect(outside.map((t) => t.name)).toEqual([]);
  });

  it('are not written twice, as a town and as the area named after it', () => {
    // Every LGA is named for its capital, so the map has written half
    // of these already; the drawing filters them on the name.
    const areas = new Set(LGAS.map((a) => a.name.toLowerCase()));
    const drawn = TOWNS.filter((t) => !areas.has(t.name.toLowerCase()));
    expect(drawn.length).toBeGreaterThanOrEqual(12);
    expect(drawn.some((t) => t.name === 'Basse Santa Su')).toBe(false);
  });
});
