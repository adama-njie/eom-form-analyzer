import { useId, useMemo, useState } from 'react';
import type { PlaceRate } from '@/lib/analyse';
import {
  AREA_WORDS,
  areaShapes,
  inInset,
  INSET_BOX,
  TOWNS,
  type Division,
} from '@/lib/gambia';
import {
  fitProjector,
  labelPoint,
  makeProjector,
  pathFor,
  shapeCentre,
  shapeWidth,
  type Projector,
} from '@/lib/projection';

/**
 * Choropleth of The Gambia on its real boundaries.
 *
 * Two rules it must not break:
 *
 *  - A place with no reports is hatched, never shaded at the bottom of the
 *    ramp. "Nobody observed here" and "nobody reported a problem here" are
 *    different statements, and an observation map that conflates them is
 *    misleading in the direction that matters most.
 *  - Every figure on the map is also available as text beside it, because a
 *    colour ramp is not a readable substitute for a number.
 */

const VIEW_W = 980;

export interface MapProps {
  rates: PlaceRate[];
  /** "%" for rates, "" for counts. */
  suffix: '%' | '';
  colour?: string;
  selected?: string | null;
  onSelect?: (place: string | null) => void;
  /** Hide in-shape labels, for small renders. */
  compact?: boolean;
  /** Which division the file counts: eight LGAs, or seven regions. */
  division?: Division;
}

export function GambiaMap({
  rates,
  suffix,
  colour = '#12239E',
  selected,
  onSelect,
  compact,
  division = 'lga',
}: MapProps) {
  const titleId = useId();
  const [hover, setHover] = useState<string | null>(null);

  const projector = useMemo(() => makeProjector(VIEW_W), []);
  const shapes = useMemo(() => areaShapes(division), [division]);
  const byPlace = useMemo(() => new Map(rates.map((r) => [r.place, r])), [rates]);

  const max = useMemo(() => {
    const vals = rates.map((r) => r.pct).filter((v): v is number => v !== null);
    return vals.length ? Math.max(...vals, 0.0001) : 1;
  }, [rates]);

  const drawn = useMemo(
    () =>
      shapes.map(({ key, label, shape }) => ({
        key,
        name: label,
        d: pathFor(shape, projector),
        label: labelPoint(shape, projector),
        width: shapeWidth(shape, projector),
      })),
    [shapes, projector],
  );

  const active = hover ?? selected ?? null;
  const activeRate = active ? byPlace.get(active) : undefined;

  /*
   * A few towns as landmarks, as the deck's map draws them.
   *
   * A shaded map is the country with eight words written in it, so a
   * reader who does not know The Gambia had nothing to place an area by
   * but those eight. Not a town its own area is already named after -
   * every LGA is named for its capital - and dropped rather than drawn
   * over anything, because a landmark that obscures the figure beside it
   * is worse than no landmark. See `TOWNS`.
   */
  const towns = useMemo(() => {
    if (compact) return [];
    const size = 15;
    const townSize = size * 0.62;
    // The same measure the names are dropped by, for the same reason:
    // an SVG text node cannot be measured before it is drawn.
    const widthOf = (text: string, at: number) => text.length * at * 0.55;
    /*
     * A box rather than a circle. Measured as a circle on the
     * half-width, "Mansa Konko" kept a town clear for half the height
     * of the country, and Farafenni was dropped for standing on the
     * same latitude as a name it was nowhere near.
     */
    const taken = drawn.flatMap(({ name, label, width }) => {
      const fits = widthOf(name, size) <= width;
      const halfH = size * 0.6;
      return [
        ...(fits
          ? [{ cx: label[0], cy: label[1] - 4, halfW: widthOf(name, size) / 2, halfH }]
          : []),
        { cx: label[0], cy: label[1] + 13, halfW: size, halfH },
      ];
    });
    const named = new Set(shapes.map((sh) => sh.key.toLowerCase()));
    const out: {
      name: string;
      x: number;
      y: number;
      at: [number, number];
      size: number;
    }[] = [];
    for (const town of TOWNS.filter((t) => !named.has(t.name.toLowerCase()))) {
      const [tx, ty] = projector.project(town.lon, town.lat);
      const w = widthOf(town.name, townSize);
      if (tx < 0 || ty < 0 || ty > projector.height) continue;
      const gap = townSize * 0.5;
      // The dot cannot move, so a dot that lands on a label is a town
      // this map has no room for, whatever the name beside it does.
      const dot = townSize * 0.36;
      if (
        taken.some(
          (sp) =>
            Math.abs(sp.cx - tx) < sp.halfW + dot && Math.abs(sp.cy - ty) < sp.halfH + dot,
        )
      ) {
        continue;
      }
      // Beside the dot, or under it, or over it, as the deck's map
      // places them: Farafenni and Soma both stand where an area name
      // is written across the middle of the country.
      const at = (
        [
          [tx + gap, ty],
          [tx - gap - w, ty],
          [tx - w / 2, ty + townSize * 1.2],
          [tx - w / 2, ty - townSize * 1.2],
        ] as [number, number][]
      ).find(([x, y]) => {
        if (x < 0 || x + w > projector.width) return false;
        if (y < townSize || y > projector.height) return false;
        return !taken.some(
          (sp) =>
            Math.abs(sp.cx - (x + w / 2)) < sp.halfW + w / 2 + 4 &&
            Math.abs(sp.cy - y) < sp.halfH + townSize * 0.6,
        );
      });
      if (at === undefined) continue;
      out.push({ name: town.name, x: tx, y: ty, at, size: townSize });
      taken.push({ cx: at[0] + w / 2, cy: at[1], halfW: w / 2, halfH: townSize * 0.6 });
      taken.push({ cx: tx, cy: ty, halfW: townSize * 0.4, halfH: townSize * 0.4 });
    }
    return out;
  }, [compact, drawn, shapes, projector]);

  return (
    <figure className="m-0">
      <svg
        viewBox={`0 0 ${projector.width} ${projector.height}`}
        className="map"
        role="group"
        aria-labelledby={titleId}
        onMouseLeave={() => setHover(null)}
      >
        <title id={titleId}>
          Map of The Gambia by {AREA_WORDS[division].one}. The same figures appear in the
          table beside the map.
        </title>
        <defs>
          <pattern
            id="gm-nodata"
            width="7"
            height="7"
            patternTransform="rotate(45)"
            patternUnits="userSpaceOnUse"
          >
            <rect width="7" height="7" fill="#F0F3F5" />
            <line x1="0" y1="0" x2="0" y2="7" stroke="#C3CBD1" strokeWidth="2.5" />
          </pattern>
        </defs>

        {drawn.map(({ key, d }) => {
          const r = byPlace.get(key);
          const has = r && r.pct !== null;
          const intensity = has ? 0.14 + (r.pct! / max) * 0.86 : 0;
          const isSel = selected === key;
          const isHot = active === key;
          return (
            <path
              key={key}
              d={d}
              fill={has ? colour : 'url(#gm-nodata)'}
              fillOpacity={has ? intensity : 1}
              stroke={isSel ? '#101518' : '#FFFFFF'}
              strokeWidth={isSel ? 2.6 : isHot ? 1.8 : 0.9}
              strokeLinejoin="round"
              tabIndex={0}
              role="button"
              aria-pressed={isSel}
              aria-label={
                has
                  ? `${key}: ${r!.pct!.toFixed(1)}${suffix}, ${r!.n} of ${r!.total} reports`
                  : `${key}: no reports`
              }
              className="map-shape"
              onMouseEnter={() => setHover(key)}
              onFocus={() => setHover(key)}
              onBlur={() => setHover(null)}
              onClick={() => onSelect?.(isSel ? null : key)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelect?.(isSel ? null : key);
                }
              }}
            />
          );
        })}


        {!compact &&
          drawn.map(({ key, name, label, width }) => {
            const r = byPlace.get(key);
            const has = r && r.pct !== null;
            const size = 15;
            /*
             * A name wider than the shape it names is dropped.
             *
             * On the areas every name fits. On the constituencies the
             * urban ones are a few pixels across, and "Banjul North"
             * written over them lands on Bakau and then neither can be
             * read. The figure stays, the name is on hover, and the
             * list below the map names them all.
             */
            const fits = name.length * size * 0.55 <= width;
            return (
              <g key={`t-${key}`} pointerEvents="none">
                {fits && (
                  <text
                    x={label[0]}
                    y={label[1] - 4}
                    textAnchor="middle"
                    className="map-name"
                    style={{ fontSize: size }}
                  >
                    {name}
                  </text>
                )}
                <text
                  x={label[0]}
                  y={label[1] + 13}
                  textAnchor="middle"
                  className="map-figure"
                  style={{ fontSize: size + 1 }}
                >
                  {has ? `${r!.pct!.toFixed(0)}${suffix}` : '–'}
                </text>
              </g>
            );
          })}

        {towns.map((town) => (
          <g key={`town-${town.name}`} pointerEvents="none">
            <circle
              cx={town.x}
              cy={town.y}
              r={town.size * 0.18}
              fill="#252423"
              stroke="rgb(255 255 255 / 85%)"
              strokeWidth={town.size * 0.16}
              paintOrder="stroke"
            />
            <text
              x={town.at[0]}
              y={town.at[1]}
              dominantBaseline="central"
              className="map-town"
              style={{ fontSize: town.size }}
            >
              {town.name}
            </text>
          </g>
        ))}
      </svg>

      {activeRate && (
        <div className="card map-readout" role="status">
          <strong>{activeRate.place}</strong>
          {activeRate.pct === null ? (
            <span className="muted"> · no reports</span>
          ) : (
            <span>
              {' '}
              · <strong>
                {activeRate.pct.toFixed(1)}
                {suffix}
              </strong>
              <span className="muted">
                {' '}
                ({activeRate.n} of {activeRate.total} reports)
              </span>
            </span>
          )}
        </div>
      )}

      <Legend colour={colour} max={max} suffix={suffix} />
    </figure>
  );
}

function Legend({ colour, max, suffix }: { colour: string; max: number; suffix: '%' | '' }) {
  const steps = [0.14, 0.355, 0.57, 0.785, 1];
  return (
    <div className="map-legend">
      <span className="muted small">0</span>
      {steps.map((s) => (
        <span key={s} className="legend-step" style={{ background: colour, opacity: s }} />
      ))}
      <span className="muted small">
        {max.toFixed(0)}
        {suffix}
      </span>
      <span className="legend-nodata" />
      <span className="muted small">no reports</span>
    </div>
  );
}

/** The map's data as a table, always rendered alongside it. */
export function MapTable({
  rates,
  suffix,
  answerLabel,
  division = 'lga',
}: {
  rates: PlaceRate[];
  suffix: '%' | '';
  answerLabel: string;
  division?: Division;
}) {
  const withData = rates.filter((r) => r.total > 0).sort((a, b) => (b.pct ?? 0) - (a.pct ?? 0));
  const without = rates.filter((r) => r.total === 0);
  return (
    <div className="overflow-x">
      <table className="plain">
        <thead>
          <tr>
            <th>{AREA_WORDS[division].heading}</th>
            <th style={{ textAlign: 'right' }}>{answerLabel}</th>
            <th style={{ textAlign: 'right' }}>Reports</th>
            <th style={{ textAlign: 'right' }}>{suffix === '%' ? 'Rate' : 'Count'}</th>
          </tr>
        </thead>
        <tbody>
          {withData.map((r) => (
            <tr key={r.place}>
              <th scope="row">{r.place}</th>
              <td style={{ textAlign: 'right' }}>{r.n}</td>
              <td style={{ textAlign: 'right' }}>{r.total}</td>
              <td style={{ textAlign: 'right', fontWeight: 600 }}>
                {r.pct === null ? '—' : `${r.pct.toFixed(1)}${suffix}`}
              </td>
            </tr>
          ))}
          {without.length > 0 && (
            <tr>
              <th scope="row" className="muted">
                No reports
              </th>
              <td colSpan={3} className="muted">
                {without.map((r) => r.place).join(', ')}
              </td>
            </tr>
          )}
        </tbody>
      </table>
      {without.length > 0 && (
        <p className="muted small mt">
          {without.length} of the {rates.length} {AREA_WORDS[division].many} returned no
          reports.
        </p>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */

/** One constituency's reports, and where to draw them. */
export interface BubblePoint {
  key: string;
  label: string;
  n: number;
  lon: number;
  lat: number;
}

/**
 * Where the reports came from, as a circle on each constituency.
 *
 * The same picture the deck draws, and for the same reasons: a
 * choropleth of 46 shapes is mostly hatching with thin ribbons along
 * the river, and the names do not fit. The circle says where and how
 * much; which constituency it is, is on hover and in the list under
 * the map.
 */
export function BubbleMap({
  points,
  colour = '#12239E',
  division = 'lga',
}: {
  points: BubblePoint[];
  colour?: string;
  division?: Division;
}) {
  const titleId = useId();
  const [hover, setHover] = useState<string | null>(null);

  const projector = useMemo(() => makeProjector(VIEW_W), []);
  const shapes = useMemo(() => areaShapes(division), [division]);

  const size = VIEW_W / 45;
  const gap = size * 0.8;
  const titleH = size * 1.5;
  const [bminLon, bminLat, bmaxLon, bmaxLat] = INSET_BOX;
  const aspect =
    ((bmaxLon - bminLon) * Math.cos((((bminLat + bmaxLat) / 2) * Math.PI) / 180)) /
    (bmaxLat - bminLat);
  // As on the deck: a wide picture is scaled to its column by width,
  // so height is the scarce dimension and the inset takes what is left.
  const insetW = Math.min(VIEW_W * 0.3, (VIEW_W * 0.47 - projector.height - gap - titleH) * aspect);
  const insetH = insetW / aspect;
  const x0 = size * 0.6;
  const y0 = projector.height + gap + titleH;
  const height = y0 + insetH;

  const inset = useMemo(() => {
    const fitted = fitProjector(INSET_BOX, insetW, insetH, 2);
    return {
      width: insetW,
      height: insetH,
      project: (lon: number, lat: number): [number, number] => {
        const [px, py] = fitted.project(lon, lat);
        return [x0 + px, y0 + py];
      },
    };
  }, [insetW, insetH, x0, y0]);

  const biggest = Math.max(1, ...points.map((p) => p.n));
  // The deck sizes them the same way, and for the same reason: every
  // circle carries its figure, so the smallest must hold one.
  const rMin = size * 0.6;
  const rMax = size * 1.45;
  const radiusOf = (n: number): number => rMin + (rMax - rMin) * Math.sqrt(n / biggest);

  const circles = (p: Projector, which: BubblePoint[], spots: { cx: number; cy: number; r: number }[]) =>
    which
      .map((point, i) => {
        const { cx, cy, r } = spots[i]!;
        return (
          <g
            key={`${p === projector ? 'c' : 'i'}-${point.key}`}
            onMouseEnter={() => setHover(point.key)}
            onMouseLeave={() => setHover(null)}
            tabIndex={0}
            onFocus={() => setHover(point.key)}
            onBlur={() => setHover(null)}
          >
            <title>{`${point.label}: ${point.n} reports`}</title>
            <circle
              cx={cx}
              cy={cy}
              r={r}
              fill={colour}
              fillOpacity={hover === point.key ? 1 : 0.85}
              stroke="#FFFFFF"
              strokeWidth={Math.max(1, size / 12)}
            />
            <text
              x={cx}
              y={cy}
              textAnchor="middle"
              dominantBaseline="central"
              fill="#FFFFFF"
              style={{ fontSize: size * 0.8, fontWeight: 700 }}
              pointerEvents="none"
            >
              {point.n}
            </text>
          </g>
        );
      });

  /*
   * The country, and the name of each area on it. The circles carry no
   * names - fifty-three will not fit - so the area under them is what
   * says where a reader is looking. An area too narrow for its own
   * name goes without one; Banjul and Kanifing are named in the inset.
   */
  /*
   * Circles pushed off one another where they would overlap, as the
   * deck does it. Latrikunda Sabiji, Serekunda, Tallinding Kunjang
   * and Bundungka Kunda are inside two kilometres of each other, so
   * even in the inset their circles sit on top of one another.
   */
  type Box = { x0: number; y0: number; x1: number; y1: number };

  const spread = (spots: { cx: number; cy: number; r: number }[], box: Box) => {
    const out = spots.map((sp) => ({ ...sp }));
    const gap = size * 0.12;
    // And inside its own panel, or the circle is drawn clipped: the
    // inset holds five constituencies within a mile of each other.
    const hold = (sp: { cx: number; cy: number; r: number }) => {
      sp.cx = Math.min(Math.max(sp.cx, box.x0 + sp.r), box.x1 - sp.r);
      sp.cy = Math.min(Math.max(sp.cy, box.y0 + sp.r), box.y1 - sp.r);
    };
    for (let step = 0; step < 80; step += 1) {
      let moved = false;
      for (let i = 0; i < out.length; i += 1) {
        for (let j = i + 1; j < out.length; j += 1) {
          const a = out[i]!;
          const b = out[j]!;
          const dx = b.cx - a.cx;
          const dy = b.cy - a.cy;
          const d = Math.hypot(dx, dy) || 0.01;
          const want = a.r + b.r + gap;
          if (d >= want) continue;
          const push = (want - d) / 2;
          a.cx -= (dx / d) * push;
          a.cy -= (dy / d) * push;
          b.cx += (dx / d) * push;
          b.cy += (dy / d) * push;
          moved = true;
        }
      }
      out.forEach(hold);
      if (!moved) break;
    }
    return out;
  };

  const spotsOf = (p: Projector, which: BubblePoint[], box: Box) =>
    spread(
      which.map((point) => {
        const [cx, cy] = p.project(point.lon, point.lat);
        return { cx, cy, r: radiusOf(point.n) };
      }),
      box,
    );

  const land = (
    p: Projector,
    keyPrefix: string,
    spots: { cx: number; cy: number; r: number }[],
    box: Box,
  ) => {
    const townSize = size * 0.62;
    // The deck measures the text; an SVG cannot, so this is the width
    // of an average character in this face.
    const widthOf = (text: string, at: number) => text.length * at * 0.55;
    /*
     * What a town has to keep clear of: every circle, and every area
     * name as it is placed. A circle is a circle, but a name is a box -
     * measured as a circle on its half-width, "Mansa Konko" cleared
     * half the height of the country and took the towns near it off
     * the map.
     */
    const taken = spots.map((sp) => ({
      cx: sp.cx,
      cy: sp.cy,
      halfW: sp.r,
      halfH: sp.r,
    }));
    return [
    ...shapes.map(({ key, shape }) => (
      <path
        key={`${keyPrefix}-${key}`}
        d={pathFor(shape, p)}
        fill="#EDF0F3"
        stroke="#FFFFFF"
        strokeWidth={1.2}
      />
    )),
    ...shapes
      .map(({ key, label, shape }) => {
        // The deck measures the text; an SVG cannot, so this is the
        // width of an average character in this face, and a shade
        // under it rather than over: a name dropped that would have
        // fitted is the worse mistake of the two.
        const w = label.length * size * 0.38;
        if (w > shapeWidth(shape, p)) return null;
        const [nx, ny] = p.project(...shapeCentre(shape));
        // Clear of the circles, which are drawn over the names: an
        // area's centroid is often where one of its circles lands.
        const clear = (at: number): boolean =>
          !spots.some(
            (sp) =>
              Math.abs(sp.cx - nx) < sp.r + w / 2 + size * 0.2 &&
              Math.abs(sp.cy - at) < sp.r + size * 0.6,
          );
        // And inside the drawing: Kuntaur's own circle sits on its
        // centroid, so the name stepped up and off the top edge.
        const inside = (at: number): boolean =>
          at - size * 0.6 >= box.y0 && at + size * 0.6 <= box.y1;
        const at = [0, -1.3, 1.3, -2.6, 2.6]
          .map((k) => ny + k * size)
          .find((y) => inside(y) && clear(y));
        if (at === undefined) return null;
        // A name just placed is something for the next one to avoid.
        spots.push({ cx: nx, cy: at, r: Math.max(w, size) / 2 });
        taken.push({ cx: nx, cy: at, halfW: w / 2, halfH: size * 0.6 });
        return (
          <text
            key={`${keyPrefix}-n-${key}`}
            x={nx}
            y={at}
            textAnchor="middle"
            dominantBaseline="central"
            fill="#5D6B76"
            style={{ fontSize: size * 0.78 }}
            pointerEvents="none"
          >
            {label}
          </text>
        );
      })
      .filter((n) => n !== null),
    /*
     * And the towns, off the same list and placed as the shaded map
     * places them: not one the area is already named after, and
     * dropped rather than drawn over anything.
     *
     * This map had towns of its own first, named only to the right of
     * their dot - which on a country carrying fifty-three circles is a
     * side that is almost always taken, so the constituency maps came
     * out with two or three towns on them beside a shaded map of the
     * same question carrying nine. Four places are tried for the name,
     * and it is dark on a white halo, which holds over the pale land
     * and over a circle alike. See `TOWNS`.
     */
    ...TOWNS.filter(
      (t) => !shapes.some((sh) => sh.key.toLowerCase() === t.name.toLowerCase()),
    )
      .map((town) => {
        const [tx, ty] = p.project(town.lon, town.lat);
        if (tx < box.x0 || tx > box.x1 || ty < box.y0 || ty > box.y1) return null;
        const w = widthOf(town.name, townSize);
        const gap = townSize * 0.5;
        const dot = townSize * 0.36;
        // The dot cannot move, so a dot that lands on a label is a
        // town this map has no room for, whatever the name beside it
        // does: "Soma" written clear of "Mansa Konko" still had its
        // marker in the middle of the word.
        if (
          taken.some(
            (sp) =>
              Math.abs(sp.cx - tx) < sp.halfW + dot && Math.abs(sp.cy - ty) < sp.halfH + dot,
          )
        ) {
          return null;
        }
        const at = (
          [
            [tx + gap, ty],
            [tx - gap - w, ty],
            [tx - w / 2, ty + townSize * 1.2],
            [tx - w / 2, ty - townSize * 1.2],
          ] as [number, number][]
        ).find(([x, y]) => {
          if (x < box.x0 || x + w > box.x1) return false;
          if (y - townSize < box.y0 || y + townSize > box.y1) return false;
          return !taken.some(
            (sp) =>
              Math.abs(sp.cx - (x + w / 2)) < sp.halfW + w / 2 + townSize * 0.3 &&
              Math.abs(sp.cy - y) < sp.halfH + townSize * 0.6,
          );
        });
        if (at === undefined) return null;
        taken.push({ cx: at[0] + w / 2, cy: at[1], halfW: w / 2, halfH: townSize * 0.6 });
        taken.push({ cx: tx, cy: ty, halfW: dot, halfH: dot });
        return (
          <g key={`${keyPrefix}-t-${town.name}`} pointerEvents="none">
            <circle
              cx={tx}
              cy={ty}
              r={townSize * 0.18}
              fill="#252423"
              stroke="rgb(255 255 255 / 85%)"
              strokeWidth={2}
              paintOrder="stroke"
            />
            <text
              className="map-town"
              x={at[0]}
              y={at[1]}
              dominantBaseline="central"
              style={{ fontSize: townSize }}
            >
              {town.name}
            </text>
          </g>
        );
      })
      .filter((n) => n !== null),
    ];
  };

  // Biggest first, so a small circle lands on top of a large one.
  const bySize = (a: BubblePoint, b: BubblePoint) => b.n - a.n;
  const onCountry = [...points].filter((p) => !inInset(p.key)).sort(bySize);
  const urban = [...points].filter((p) => inInset(p.key)).sort(bySize);
  const countryBox: Box = { x0: 0, y0: 0, x1: projector.width, y1: projector.height };
  const insetBox: Box = { x0, y0, x1: x0 + insetW, y1: y0 + insetH };
  const countrySpots = spotsOf(projector, onCountry, countryBox);
  const urbanSpots = spotsOf(inset, urban, insetBox);
  const [bx1, by1] = projector.project(bminLon, bmaxLat);
  const [bx2, by2] = projector.project(bmaxLon, bminLat);
  const hovered = points.find((p) => p.key === hover);

  return (
    <figure className="m-0">
      <svg
        viewBox={`0 0 ${VIEW_W} ${height}`}
        className="map"
        role="group"
        aria-labelledby={titleId}
      >
        <title id={titleId}>
          Reports by constituency, as a circle on each one heard from, with Greater Banjul
          drawn again beside the country. The same figures are in the list below.
        </title>
        <defs>
          <clipPath id={`${titleId}-inset`}>
            <rect x={x0} y={y0} width={insetW} height={insetH} />
          </clipPath>
        </defs>

        {land(projector, 'c', countrySpots, countryBox)}
        {circles(projector, onCountry, countrySpots)}

        {/* The box on the country saying where the inset is: without it
            a reader has a second map of somewhere and no way of telling
            where. */}
        <rect
          x={bx1}
          y={by1}
          width={bx2 - bx1}
          height={by2 - by1}
          fill="none"
          stroke="#5D6B76"
          strokeWidth={1.2}
        />
        <path
          d={`M${bx1} ${by2} L${x0} ${y0} M${bx2} ${by2} L${x0 + insetW} ${y0}`}
          stroke="#5D6B76"
          strokeWidth={1.2}
          fill="none"
        />
        <text
          x={x0}
          y={y0 - size * 0.45}
          fill="#252423"
          style={{ fontSize: size * 0.8, fontWeight: 700 }}
        >
          Greater Banjul
        </text>

        <g clipPath={`url(#${titleId}-inset)`}>
          {land(inset, 'i', urbanSpots, insetBox)}
          {circles(inset, urban, urbanSpots)}
        </g>
        <rect
          x={x0}
          y={y0}
          width={insetW}
          height={insetH}
          fill="none"
          stroke="#5D6B76"
          strokeWidth={1.2}
        />
      </svg>

      {hovered && (
        <div className="card map-readout" role="status">
          <strong>{hovered.label}</strong>
          <span>
            {' '}
            · <strong>{hovered.n}</strong> {hovered.n === 1 ? 'report' : 'reports'}
          </span>
        </div>
      )}
    </figure>
  );
}
