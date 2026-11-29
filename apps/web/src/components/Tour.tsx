import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { useMe } from "@/lib/auth";
import {
  TOUR_EVENT,
  TOUR_STEPS,
  consumeTourRequest,
  findAnchor,
  getTourStatus,
  setTourStatus,
  type TourStep,
} from "@/lib/tour";
import "./tour.css";

const AUTO_START_DELAY_MS = 600;
const CARD_MARGIN = 16;

export function Tour() {
  const me = useMe();
  const userId = typeof me.data?.id === "string" ? me.data.id : null;
  const [steps, setSteps] = useState<TourStep[] | null>(null);
  const [index, setIndex] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [placeTop, setPlaceTop] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);

  // The design's order, not page order: the rail sits before the page in the DOM, but "Switch views" is step 4.
  const start = useCallback(() => {
    const found = TOUR_STEPS.filter((s) => findAnchor(s.anchor));
    if (found.length === 0) return;
    returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setIndex(0);
    setSteps(found);
  }, []);

  const close = useCallback(
    (status: "done" | "skipped") => {
      if (userId) setTourStatus(userId, status);
      setSteps(null);
      setRect(null);
      returnFocus.current?.focus?.();
      returnFocus.current = null;
    },
    [userId],
  );

  useEffect(() => {
    window.addEventListener(TOUR_EVENT, start);
    return () => window.removeEventListener(TOUR_EVENT, start);
  }, [start]);

  useEffect(() => {
    if (!userId) return;
    const timer = window.setTimeout(() => {
      const requested = consumeTourRequest();
      if (requested || !getTourStatus(userId)) start();
    }, AUTO_START_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [userId, start]);

  const step = steps ? steps[index] : null;

  useLayoutEffect(() => {
    if (!step) return;
    const el = findAnchor(step.anchor);
    if (!el) {
      setRect(null);
      return;
    }
    el.scrollIntoView?.({ block: "center", behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    const measure = () => setRect(el.getBoundingClientRect());
    measure();
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [step]);

  // The card sits bottom-right, as in the design. It moves to the top only when that spot would cover the anchor.
  useLayoutEffect(() => {
    if (!rect) {
      setPlaceTop(false);
      return;
    }
    const viewport = window.innerHeight || document.documentElement.clientHeight;
    const cardHeight = cardRef.current?.getBoundingClientRect().height ?? 0;
    const overlapsTop = CARD_MARGIN + cardHeight > rect.top;
    const overlapsBottom = viewport - CARD_MARGIN - cardHeight < rect.bottom;
    setPlaceTop(overlapsBottom && !overlapsTop);
  }, [rect, step]);

  useEffect(() => {
    if (step) cardRef.current?.focus();
  }, [step]);

  useEffect(() => {
    if (!steps) return;
    // An open modal takes Esc first and the tour waits, as in the design's close order. The modal's own listener may
    // run before or after this one, so check both that it is on the page and that it already handled the key.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || document.querySelector("[aria-modal='true']")) return;
      close("skipped");
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [steps, close]);

  if (!steps || !step) return null;
  const last = index === steps.length - 1;

  return (
    <>
      {rect && (
        <div
          aria-hidden="true"
          data-testid="tour-ring"
          className="tour-ring"
          style={{ top: rect.top, left: rect.left, width: rect.width, height: rect.height }}
        />
      )}
      <div
        ref={cardRef}
        role="dialog"
        aria-modal="false"
        aria-label="Product tour"
        tabIndex={-1}
        data-placement={placeTop ? "top" : "bottom"}
        className="tour-card"
      >
        <p className="tour-n">
          {index + 1} of {steps.length}
        </p>
        <h2 className="h tour-title">{step.title}</h2>
        <p className="tour-body">{step.body}</p>
        <div className="tour-foot">
          <Button type="button" variant="ghost" size="sm" onClick={() => close("skipped")}>
            Skip
          </Button>
          <div className="tour-nav">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={index === 0}
              onClick={() => setIndex((i) => i - 1)}
            >
              Back
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={() => (last ? close("done") : setIndex((i) => i + 1))}
            >
              {last ? "Finish" : "Next"}
            </Button>
          </div>
        </div>
      </div>
    </>
  );
}
