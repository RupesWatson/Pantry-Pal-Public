import { useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

export type InfoRow = { label: string; value: string; accent?: boolean };
/** Position within the usual reorder cycle, for the little meter. */
export type Cycle = { pct: number; daysSince: number; intervalDays: number; overdue: boolean };
/** Monthly buy counts + month labels, for the frequency sparkline. */
export type Spark = { counts: number[]; labels: string[] };
export type Facts = { title?: string; rows: InfoRow[]; note?: string; cycle?: Cycle; spark?: Spark };

/**
 * Wraps an inline trigger (a product name) and, on hover/focus, shows a small
 * fixed-positioned card with that product's history. Rendered via a portal so it
 * never gets clipped by scrolling cards, and it flips above the trigger when near
 * the bottom of the viewport. If there are no rows, the trigger renders plainly
 * (no affordance) — so only items with real history look hoverable.
 */
export function HoverInfo({ title, rows, note, cycle, spark, children }: Facts & { children: ReactNode }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [pos, setPos] = useState<{ left: number; top?: number; bottom?: number } | null>(null);

  if (!rows.length) return <>{children}</>;

  const open = () => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    const W = 256;
    const left = Math.max(8, Math.min(r.left, window.innerWidth - W - 8));
    // Flip above when the trigger sits low in the viewport.
    if (r.bottom > window.innerHeight - 210) setPos({ left, bottom: window.innerHeight - r.top + 8 });
    else setPos({ left, top: r.bottom + 8 });
  };
  const close = () => setPos(null);

  return (
    <span
      ref={ref}
      className="hoverTrigger"
      tabIndex={0}
      onMouseEnter={open}
      onMouseLeave={close}
      onFocus={open}
      onBlur={close}
    >
      {children}
      {pos &&
        createPortal(
          <div className="hoverCard" role="tooltip" style={{ left: pos.left, top: pos.top, bottom: pos.bottom }}>
            {title && <div className="hoverCardTitle">{title}</div>}
            {rows.map((r, i) => (
              <div className={`hoverRow${r.accent ? " accent" : ""}`} key={i}>
                <span className="hoverLabel">{r.label}</span>
                <span className="hoverValue">{r.value}</span>
              </div>
            ))}
            {spark && spark.counts.length > 1 && (
              <div className="hoverSpark">
                <div className="hoverSparkHead">
                  <span>Buys / month</span>
                  <span>{spark.counts.reduce((a, b) => a + b, 0)} in {spark.counts.length} mo</span>
                </div>
                <div className="hoverSparkBars">
                  {(() => {
                    const max = Math.max(1, ...spark.counts);
                    return spark.counts.map((n, i) => (
                      <span className="hoverBar" key={i} title={`${spark.labels[i] ?? ""}: ${n}`}>
                        <span className="hoverBarFill" style={{ height: `${Math.round((n / max) * 100)}%` }} />
                      </span>
                    ));
                  })()}
                </div>
                <div className="hoverSparkAxis">
                  <span>{spark.labels[0]}</span>
                  <span>{spark.labels[spark.labels.length - 1]}</span>
                </div>
              </div>
            )}
            {cycle && (
              <div className="hoverCycle">
                <div className="hoverCycleHead">
                  <span>Reorder cycle</span>
                  <span className={cycle.overdue ? "over" : ""}>
                    {cycle.overdue
                      ? `overdue ${cycle.daysSince - cycle.intervalDays}d`
                      : `day ${cycle.daysSince} of ${cycle.intervalDays}`}
                  </span>
                </div>
                <div className="hoverCycleTrack">
                  <div
                    className="hoverCycleFill"
                    data-state={cycle.overdue ? "over" : cycle.pct >= 0.6 ? "soon" : "ok"}
                    style={{ width: `${Math.max(4, Math.min(100, cycle.pct * 100))}%` }}
                  />
                </div>
              </div>
            )}
            {note && <div className="hoverNote">{note}</div>}
          </div>,
          document.body
        )}
    </span>
  );
}
