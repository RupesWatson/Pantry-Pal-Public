import { HoverInfo, type Facts } from "./HoverInfo";

/** "due" if overdue to reorder, "usual" if a known regular, else nothing. */
export function statusOf(facts: Facts): "due" | "usual" | null {
  if (facts.cycle?.overdue) return "due";
  if (facts.rows.length > 0) return "usual";
  return null;
}

/**
 * A product/ingredient name enriched with a status dot (due / usual) and the
 * full hover card. Names with no history render plainly (no dot, no underline),
 * so the markup only lights up for things the household actually buys.
 */
export function ProductName({ name, facts, have }: { name: string; facts: Facts; have?: boolean }) {
  const status = statusOf(facts);
  return (
    <span className={`prodName${have ? " have" : ""}`}>
      {status && (
        <span
          className={`statusDot ${status}`}
          title={status === "due" ? "Due to reorder — cooking this restocks it" : "One of your regulars"}
        />
      )}
      <HoverInfo {...facts}>{name}</HoverInfo>
    </span>
  );
}
