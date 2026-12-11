"use client";
// The drawn chart of Tortola, Beef Island and Virgin Gorda from design B.
// Geography is hand-drawn and approximate. Shows where each shipment is.
import { useId } from "react";
import type { RouteKind, Stage, VendorOrder } from "@/domain/types";

type LonLat = [number, number];
const PJ = (lon: number, lat: number): [number, number] => [(lon + 64.75) * 2000, (18.56 - lat) * 2000];

function smooth(pts: LonLat[], closed: boolean): string {
  const p = pts.map((a) => PJ(a[0], a[1]));
  const n = p.length;
  if (n < 2) return "";
  const g = (i: number) => (closed ? p[(i + n) % n] : p[Math.max(0, Math.min(n - 1, i))]);
  let d = `M${p[0][0].toFixed(1)},${p[0][1].toFixed(1)}`;
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const p0 = g(i - 1), p1 = g(i), p2 = g(i + 1), p3 = g(i + 2);
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += `C${c1[0].toFixed(1)},${c1[1].toFixed(1)} ${c2[0].toFixed(1)},${c2[1].toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
  }
  return d + (closed ? "Z" : "");
}

const ISL: LonLat[][] = [
  [[-64.705,18.385],[-64.685,18.393],[-64.66,18.402],[-64.638,18.41],[-64.622,18.416],[-64.612,18.417],[-64.6,18.42],[-64.585,18.424],[-64.565,18.432],[-64.548,18.44],[-64.54,18.448],[-64.548,18.455],[-64.565,18.452],[-64.585,18.447],[-64.605,18.445],[-64.625,18.44],[-64.648,18.432],[-64.668,18.425],[-64.688,18.417],[-64.705,18.405],[-64.715,18.393]],
  [[-64.538,18.441],[-64.525,18.438],[-64.512,18.442],[-64.515,18.45],[-64.528,18.452]],
  [[-64.447,18.425],[-64.437,18.43],[-64.428,18.44],[-64.42,18.452],[-64.408,18.463],[-64.395,18.474],[-64.38,18.482],[-64.36,18.484],[-64.342,18.486],[-64.325,18.492],[-64.322,18.499],[-64.333,18.503],[-64.35,18.497],[-64.365,18.495],[-64.378,18.496],[-64.392,18.499],[-64.405,18.498],[-64.414,18.49],[-64.418,18.48],[-64.426,18.47],[-64.436,18.462],[-64.446,18.452],[-64.452,18.44]],
  [[-64.375,18.51],[-64.36,18.508],[-64.35,18.512],[-64.36,18.518],[-64.372,18.517]],
  [[-64.41,18.511],[-64.4,18.51],[-64.398,18.518],[-64.407,18.521]],
  [[-64.58,18.47],[-64.57,18.47],[-64.568,18.48],[-64.578,18.482]],
  [[-64.542,18.458],[-64.53,18.459],[-64.528,18.468],[-64.54,18.47]],
  [[-64.515,18.466],[-64.505,18.468],[-64.508,18.475],[-64.516,18.472]],
  [[-64.518,18.382],[-64.508,18.384],[-64.506,18.392],[-64.515,18.39]],
  [[-64.478,18.39],[-64.468,18.391],[-64.47,18.397],[-64.478,18.396]],
  [[-64.535,18.368],[-64.527,18.369],[-64.528,18.376],[-64.534,18.376]],
  [[-64.6,18.352],[-64.57,18.355],[-64.565,18.362],[-64.59,18.363]],
  [[-64.76,18.443],[-64.73,18.44],[-64.72,18.448],[-64.75,18.452]],
];
const PL: Record<"rt" | "srt" | "tb" | "st" | "gc", LonLat> = { rt: [-64.619, 18.421], srt: [-64.608, 18.419], tb: [-64.527, 18.452], st: [-64.444, 18.45], gc: [-64.379, 18.495] };
const PIN: Record<string, LonLat> = {
  "saba-rock": [-64.356, 18.5045], "oil-nut-bay": [-64.334, 18.501], "leverick-bay": [-64.392, 18.4985], "little-dix": [-64.435, 18.463], cocomaya: [-64.441, 18.457],
  ikigai: [-64.349, 18.4935], "the-mangrove": [-64.353, 18.4925],
};
const ROUTE = {
  ferry: [PL.srt, [-64.6, 18.408], [-64.575, 18.4], [-64.53, 18.402], [-64.49, 18.418], [-64.462, 18.436], PL.st] as LonLat[],
  road: [PL.st, [-64.433, 18.458], [-64.422, 18.468], [-64.41, 18.477], [-64.395, 18.486], PL.gc] as LonLat[],
  toTB: [PL.rt, [-64.59, 18.431], [-64.56, 18.443], [-64.54, 18.448], PL.tb] as LonLat[],
  bargeNS: [PL.tb, [-64.515, 18.46], [-64.49, 18.48], [-64.45, 18.5], [-64.42, 18.507], [-64.4, 18.506], [-64.378, 18.505]] as LonLat[],
  bargeV: [PL.tb, [-64.505, 18.449], [-64.475, 18.456], [-64.452, 18.46]] as LonLat[],
};

export interface MapLeg {
  route: RouteKind;
  /** Last stage done, or null before packing. */
  at: Stage | null;
  propertyId: string;
}

const order: Stage[] = ["packed", "dropped", "departed", "collected", "handed_over", "checked_in"];

/** Where a vendor order is now, for the map. */
export function mapLeg(vo: VendorOrder): MapLeg {
  let at: Stage | null = null;
  for (const cp of vo.checkpoints) if (!at || order.indexOf(cp.stage) > order.indexOf(at)) at = cp.stage;
  if (vo.status === "checked_in") at = "checked_in";
  if (!at && vo.boxesPacked) at = "packed";
  return { route: vo.shipment.route, at, propertyId: vo.propertyId };
}

interface Seg { p: LonLat[]; sea?: boolean }
function legRoute(l: MapLeg) {
  const dest = PIN[l.propertyId] ?? PL.gc;
  const segs: Seg[] = [];
  let here: LonLat | null = null;
  let moving = -1;
  const s = l.at ? order.indexOf(l.at) : -1;
  if (l.route === "speedys_gun_creek") {
    segs.push({ p: ROUTE.ferry, sea: true }, { p: ROUTE.road }, { p: [PL.gc, [-64.37, 18.5], dest], sea: true });
    if (s <= 0) here = PL.rt; else if (s === 1) here = PL.srt; else if (s === 2) moving = 0; else if (s === 3) moving = 1; else if (s === 4) moving = 2; else here = dest;
  } else if (l.route === "vendor_delivers") {
    // Already on Virgin Gorda: no ferry, no barge. Shown at its destination once delivered.
    here = s >= 1 ? dest : PL.st;
  } else if (l.route === "speedys_spanish_town") {
    segs.push({ p: ROUTE.ferry, sea: true });
    if (s <= 0) here = PL.rt; else if (s === 1) here = PL.srt; else if (s === 2) moving = 0; else here = PL.st;
  } else {
    const ns = !["little-dix", "cocomaya"].includes(l.propertyId);
    segs.push({ p: ROUTE.toTB }, { p: [...(ns ? ROUTE.bargeNS : ROUTE.bargeV), dest], sea: true });
    if (s <= 0) here = PL.rt; else if (s === 1) here = PL.tb; else if (s === 2) moving = 1; else here = dest;
  }
  const done = moving >= 0 ? moving : here === PL.rt || here === PL.srt ? 0 : here === PL.tb ? 1 : segs.length;
  return { segs, here, moving, done, dest };
}

export function IslandMap({ legs, focus, label, note, className }: { legs: MapLeg[]; focus?: boolean; label?: string; note?: string; className?: string }) {
  const uid = useId().replace(/:/g, "");
  const routes = legs.map(legRoute);
  let vb = [196, 24, 680, 425];
  if (focus && routes.length) {
    const xs: number[] = [], ys: number[] = [];
    routes.forEach((r) => r.segs.forEach((sg) => sg.p.forEach((q) => { const a = PJ(q[0], q[1]); xs.push(a[0]); ys.push(a[1]); })));
    const x0 = Math.min(...xs) - 50, x1 = Math.max(...xs) + 95, y0 = Math.min(...ys) - 45, y1 = Math.max(...ys) + 45;
    let w = Math.max(x1 - x0, 320), h = Math.max(y1 - y0, 200);
    if (w / h > 1.6) h = w / 1.6; else w = h * 1.6;
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    vb = [cx - w / 2, cy - h / 2, w, h];
  }
  const sc = vb[2] / 680;
  const land = ISL.map((p) => smooth(p, true));
  const dests = [...new Map(routes.map((r) => [r.dest.join(), r.dest])).values()];
  const places: [LonLat, string, number][] = [[PL.rt, "Road Town", 2], [PL.tb, "Trellis Bay", 1], [PL.st, "Spanish Town", -1], [PL.gc, "Gun Creek", 1]];
  const lbl = { fontFamily: "var(--font-sans)", fontWeight: 600, fill: "var(--color-ink)", paintOrder: "stroke" as const, stroke: "var(--color-sea2)", strokeWidth: 3, strokeLinejoin: "round" as const };

  return (
    <div className={className ?? "relative -mx-1.5 my-3.5 aspect-[1.6] overflow-hidden rounded-[28px] bg-sea2 shadow-[inset_0_0_0_1px_rgba(18,52,59,0.06)]"}>
      <svg className="block h-full w-full" viewBox={vb.join(" ")} preserveAspectRatio="xMidYMid slice" role="img" aria-label="Map of Tortola and Virgin Gorda showing where your order is">
        <rect x={vb[0] - 50} y={vb[1] - 50} width={vb[2] + 100} height={vb[3] + 100} fill="var(--color-sea2)" />
        {land.map((d, i) => <path key={`a${i}`} d={d} fill="none" stroke="#D3E5E0" strokeWidth={26 * sc} strokeLinejoin="round" />)}
        {land.map((d, i) => <path key={`b${i}`} d={d} fill="none" stroke="#C3DCD5" strokeWidth={11 * sc} strokeLinejoin="round" />)}
        {land.map((d, i) => <path key={`c${i}`} d={d} fill="var(--color-sand)" stroke="#D8C9A6" strokeWidth={1.2 * sc} />)}
        {routes.map((r, ri) =>
          r.segs.map((sg, si) => {
            const d = smooth(sg.p, false);
            const st = si < r.done ? "done" : si === r.moving ? "now" : "next";
            if (st === "now")
              return <path key={`${ri}-${si}`} id={`${uid}p${ri}`} d={d} fill="none" stroke="var(--color-mango)" strokeWidth={3.6 * sc} strokeLinecap="round" strokeDasharray={`${2 * sc} ${7 * sc}`} className="map-flow" />;
            return <path key={`${ri}-${si}`} d={d} fill="none" stroke={st === "done" ? "var(--color-palm)" : "var(--color-ink)"} strokeOpacity={st === "done" ? 0.85 : 0.28} strokeWidth={(st === "done" ? 3 : 2) * sc} strokeLinecap="round" strokeDasharray={st === "next" ? `${sc} ${6 * sc}` : undefined} />;
          }),
        )}
        {places.map(([p, n, side]) => {
          const a = PJ(p[0], p[1]);
          return (
            <g key={n}>
              <circle cx={a[0]} cy={a[1]} r={3.4 * sc} fill="var(--color-ink)" />
              <text x={a[0] + (side > 0 ? 7 : -7) * sc} y={a[1] + (side === 2 ? 20 : side > 0 ? -6 : 16) * sc} textAnchor={side > 0 ? "start" : "end"} style={{ ...lbl, fontSize: 13 * sc }}>{n}</text>
            </g>
          );
        })}
        {dests.map((p) => {
          const a = PJ(p[0], p[1]);
          return (
            <g key={p.join()} transform={`translate(${a[0]},${a[1]}) scale(${sc})`}>
              <path d="M0,0 C-7,-9 -9,-13 -9,-17 a9,9 0 1 1 18,0 c0,4 -2,8 -9,17z" fill="var(--color-palm)" stroke="#fff" strokeWidth={1.6} />
              <circle cy={-17} r={3.4} fill="#fff" />
            </g>
          );
        })}
        {label && dests[0] && (() => { const a = PJ(dests[0][0], dests[0][1]); return <text x={a[0] + 12 * sc} y={a[1] - 20 * sc} style={{ ...lbl, fontFamily: "var(--font-display)", fontWeight: 700, fill: "var(--color-palm)", fontSize: 14 * sc }}>{label}</text>; })()}
        {routes.map((r, ri) => {
          if (!r.here || r.here === r.dest) return null;
          const a = PJ(r.here[0], r.here[1]);
          return (
            <g key={`h${ri}`} transform={`translate(${a[0]},${a[1]}) scale(${sc})`}>
              <circle r={15} fill="var(--color-mango)" opacity={0.25} className="map-pulse" />
              <circle r={8} fill="#fff" stroke="var(--color-mango)" strokeWidth={3.5} />
            </g>
          );
        })}
        {routes.map((r, ri) => {
          if (r.moving < 0) return null;
          const sea = r.segs[r.moving].sea;
          return (
            <g key={`m${ri}`}>
              <g>
                <animateMotion dur="9s" repeatCount="indefinite" keyPoints="0.08;0.92" keyTimes="0;1" calcMode="linear">
                  <mpath href={`#${uid}p${ri}`} />
                </animateMotion>
                <g transform={`scale(${sc})`}>
                  <circle r={15} fill="var(--color-mango)" opacity={0.25} />
                  <circle r={10} fill="var(--color-mango)" stroke="#fff" strokeWidth={2.5} />
                  {sea ? (
                    <path d="M-5,1 h10 l-2,3.5 h-6z M0,-5 v6 M0,-5 l4,4.5 h-4" fill="#fff" stroke="#fff" strokeWidth={1.3} strokeLinejoin="round" />
                  ) : (
                    <path d="M-5.5,-3 h7 v5.5 h-7z M1.5,-1 h2.5 l1.5,2 v1.5 h-4z" fill="#fff" />
                  )}
                </g>
              </g>
            </g>
          );
        })}
        <g transform={`translate(${vb[0] + vb[2] - 28 * sc},${vb[1] + 30 * sc}) scale(${sc})`} opacity={0.55}>
          <path d="M0,-12 L5,6 L0,2 L-5,6Z" fill="var(--color-ink)" />
          <text y={20} textAnchor="middle" style={{ ...lbl, fontSize: 11 }}>N</text>
        </g>
      </svg>
      {note && <div className="absolute bottom-3 left-3.5 rounded-full bg-white/92 px-3 py-1.5 text-[13px] font-semibold">{note}</div>}
    </div>
  );
}
