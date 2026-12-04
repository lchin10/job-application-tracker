import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import type { Job } from "../types";
import { formatDate } from "../lib/format";
import {
  MIN_PX,
  RESULTS,
  daysBetween,
  rowsInWindow,
  timelineRows,
  zoomAt,
  type TimelineView,
} from "../lib/interviews";

interface Props {
  jobs: Job[];
  today: string;
  showEnded: boolean;
  onSelect: (job: Job) => void;
  toolbar: ReactNode;
}

const RESULT_LABEL = Object.fromEntries(RESULTS.map((r) => [r.value, r.label]));
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** The day `i` days after `iso` (UTC, so no DST drift). */
function addDays(iso: string, i: number): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + i));
}
const isoOf = (d: Date) => d.toISOString().slice(0, 10);

// ponytail: fixed range (first applications were early 2026); derive from the data if it outgrows this.
const EARLIEST = "2026-01-01";
const LATEST = "2027-06-30";

/** Map-like timeline: wheel zooms around the cursor, drag pans. One row per process in view. */
export default function InterviewsTimeline({ jobs, today, showEnded, onSelect, toolbar }: Props) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [view, setView] = useState<TimelineView | null>(null);
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const minStart = daysBetween(today, EARLIEST);
  const maxEnd = daysBetween(today, LATEST) + 1;

  /** Keep the view inside EARLIEST..LATEST; zooming out stops once the whole range fits. */
  function clampView(n: TimelineView): TimelineView {
    const w = boxRef.current?.clientWidth ?? 0;
    const px = Math.max(n.px, MIN_PX, w / (maxEnd - minStart));
    return { px, start: Math.min(Math.max(n.start, minStart), maxEnd - w / px) };
  }

  const update = (f: (v: TimelineView) => TimelineView) => setView((v) => v && clampView(f(v)));

  // Track the box width; open on the last and next 7 days, today in the middle.
  useLayoutEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const w = el.clientWidth;
    setWidth(w);
    setView(clampView({ start: -7, px: w / 15 }));
    const ro = new ResizeObserver(() => {
      setWidth(el.clientWidth);
      setView((v) => v && clampView(v)); // a wider box may now show past the range ends
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Wheel zooms around the cursor (pinch arrives as ctrl + wheel); sideways swipe pans.
  // Non-passive so the page and the browser don't scroll or zoom.
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const line = e.deltaMode === 1 ? 16 : 1;
      const dy = e.deltaY * line;
      const dx = e.deltaX * line;
      const x = e.clientX - el.getBoundingClientRect().left;
      update((v) => {
        const z = dy ? zoomAt(v, Math.exp(-dy * (e.ctrlKey ? 0.01 : 0.002)), x) : v;
        return dx ? { ...z, start: z.start + dx / z.px } : z;
      });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    if (e.button === 0) drag.current = { x: e.clientX, y: e.clientY, moved: false };
  }

  // Capture only once the pointer really moves, so a plain click on a name still opens it.
  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    const el = boxRef.current;
    if (!d || !el) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.moved) {
      if (Math.hypot(dx, dy) < 3) return;
      d.moved = true;
      el.setPointerCapture(e.pointerId);
    }
    d.x = e.clientX;
    d.y = e.clientY;
    update((v) => ({ ...v, start: v.start - dx / v.px }));
    el.scrollTop -= dy;
  }

  const endDrag = () => {
    drag.current = null;
  };

  const zoomCenter = (factor: number) => update((v) => zoomAt(v, factor, width / 2));
  const goToday = () => update((v) => ({ ...v, start: 0.5 - width / 2 / v.px }));

  const controls = (
    <div className="tl-controls">
      {toolbar}
      <div className="tl-zoom">
        <button className="btn btn-ghost" onClick={() => zoomCenter(1 / 1.5)} aria-label="Zoom out">
          −
        </button>
        <button className="btn btn-primary" onClick={goToday}>
          Today
        </button>
        <button className="btn btn-ghost" onClick={() => zoomCenter(1.5)} aria-label="Zoom in">
          +
        </button>
      </div>
      <span className="muted tl-hint">Scroll to zoom · drag to move</span>
    </div>
  );

  const box = (children?: ReactNode) => (
    <div className="timeline-wrap">
      {controls}
      <div
        className="timeline"
        ref={boxRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        {children}
      </div>
    </div>
  );

  if (!view) return box();

  const { start, px } = view;
  const from = isoOf(addDays(today, Math.floor(start)));
  const to = isoOf(addDays(today, Math.ceil(start + width / px)));
  const all = timelineRows(jobs, today, showEnded);
  const rows = rowsInWindow(all, from, to);
  const xOf = (date: string) => (daysBetween(today, date) - start) * px;

  // Months in view. Labels shrink as months narrow; when very zoomed out only years show.
  const monthW = px * 30;
  const months: { x: number; label: string }[] = [];
  for (
    let d = new Date(Date.UTC(Number(from.slice(0, 4)), Number(from.slice(5, 7)) - 1, 1));
    isoOf(d) <= to;
    d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1))
  ) {
    const [y, m] = [d.getUTCFullYear(), d.getUTCMonth()];
    const label =
      monthW >= 90 ? `${MONTHS[m]} ${y}` : monthW >= 40 ? (m === 0 ? `Jan ${y}` : MONTHS[m]) : m === 0 ? `${y}` : "";
    if (label) months.push({ x: xOf(isoOf(d)), label });
  }

  // Day ticks when zoomed in, Monday ticks in between, none when zoomed out.
  const ticks: { x: number; label: string }[] = [];
  if (px >= 8) {
    for (let i = Math.floor(start); i <= Math.ceil(start + width / px); i++) {
      const d = addDays(today, i);
      if (px < 40 && d.getUTCDay() !== 1) continue;
      ticks.push({
        x: (i - start) * px,
        label:
          px >= 40 ? `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()}` : `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`,
      });
    }
  }

  const showNames = px >= 15;

  // Same date axis above and below the rows.
  const axis = (where: "top" | "bottom") => (
    <div className={`tl-axis is-${where}`}>
      {months.map((m, i) => {
        // Keep the current month's label on screen until the next month pushes it off.
        const left = Math.max(m.x, 0);
        const next = months[i + 1]?.x ?? Infinity;
        return (
          <span key={`m${m.x}`} className="tl-month" style={{ left, maxWidth: next - left }}>
            {m.label}
          </span>
        );
      })}
      {ticks.map((t) => (
        <span key={`t${t.x}`} className="tl-tick" style={{ left: t.x }}>
          {t.label}
        </span>
      ))}
    </div>
  );

  return box(
    <>
      {axis("top")}
      <div className="tl-body">
        {months.map((m) => (
          <div key={`g${m.x}`} className="tl-grid" style={{ left: m.x }} />
        ))}
        <div className="tl-today" style={{ left: xOf(today) + px / 2 }} title="Today" />

        {all.length === 0 ? (
          <p className="muted tl-empty">No dated interviews yet. Add dates to steps in List view.</p>
        ) : rows.length === 0 ? (
          <p className="muted tl-empty">No interviews in this range. Zoom out or press Today.</p>
        ) : (
          rows.map(({ job, ended, steps }) => {
            const first = xOf(steps[0].date as string) + px / 2;
            const last = xOf(steps[steps.length - 1].date as string) + px / 2;
            const company = job.company || "Untitled";
            return (
              <div key={job.id} className={ended ? "tl-row is-ended" : "tl-row"}>
                <div className="tl-line" style={{ left: first, width: last - first }} />
                {steps.map((s, i) => {
                  const name = s.name?.trim() || "Untitled step";
                  return (
                    <span
                      key={i}
                      className={`tl-step step-${s.result ?? "not_done"}`}
                      style={{ left: xOf(s.date as string) + px / 2 }}
                      title={`${name} · ${formatDate(s.date)} · ${RESULT_LABEL[s.result] ?? "Not done yet"}`}
                    >
                      <span className="step-dot" />
                      {showNames && <span className="tl-name">{name}</span>}
                    </span>
                  );
                })}
                {/* Name sits just left of the first dot; `safe` pins it to the left edge when it doesn't fit. */}
                <span className="tl-label-slot" style={{ width: Math.max(0, first - 18) }}>
                  <button
                    className="tl-label"
                    onClick={() => onSelect(job)}
                    title={job.role ? `${company} · ${job.role}` : company}
                  >
                    {company}
                  </button>
                </span>
              </div>
            );
          })
        )}
      </div>
      {axis("bottom")}
    </>,
  );
}
