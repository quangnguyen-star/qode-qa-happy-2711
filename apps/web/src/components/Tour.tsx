import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { CommandPalette } from "@/components/CommandPalette";
import { Button } from "@/components/ui/button";
import { useMe } from "@/lib/auth";
import {
  TOUR_EVENT,
  consumeTourRequest,
  availableSteps,
  findAnchor,
  getTourStatus,
  setTourStatus,
  type TourStep,
} from "@/lib/tour";
import { useShortcuts, useShortcutsEnabled } from "@/lib/useShortcuts";

const AUTO_START_DELAY_MS = 600;
const CARD_MARGIN = 16;

export function Tour() {
  const me = useMe();
  const userId = typeof me.data?.id === "string" ? me.data.id : null;
  const [shortcuts] = useShortcutsEnabled();
  const [steps, setSteps] = useState<TourStep[] | null>(null);
  const [index, setIndex] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [placeTop, setPlaceTop] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);

  useShortcuts(shortcuts && userId !== null);

  const start = useCallback(() => {
    const found = availableSteps();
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

  useLayoutEffect(() => {
    if (!rect) {
      setPlaceTop(false);
      return;
    }
    const viewport = window.innerHeight || document.documentElement.clientHeight;
    const cardHeight = cardRef.current?.getBoundingClientRect().height ?? 0;
    const overlapsTop = CARD_MARGIN + cardHeight > rect.top;
    const overlapsBottom = viewport - CARD_MARGIN - cardHeight < rect.bottom;
    const preferTop = rect.top + rect.height / 2 > viewport / 2;
    setPlaceTop(preferTop ? !overlapsTop || overlapsBottom : overlapsBottom && !overlapsTop);
  }, [rect, step]);

  useEffect(() => {
    if (step) cardRef.current?.focus();
  }, [step]);

  useEffect(() => {
    if (!steps) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close("skipped");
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
          className="pointer-events-none fixed z-50 rounded-md ring-2 ring-[var(--color-ring)] ring-offset-2"
          style={{ top: rect.top - 4, left: rect.left - 4, width: rect.width + 8, height: rect.height + 8 }}
        />
      )}
      <div
        ref={cardRef}
        role="dialog"
        aria-label="Product tour"
        tabIndex={-1}
        data-placement={placeTop ? "top" : "bottom"}
        className={`fixed right-4 ${placeTop ? "top-4" : "bottom-4"} z-50 w-80 max-w-[calc(100vw-2rem)] space-y-3 rounded-lg border border-[var(--color-input)] bg-[var(--color-background)] p-4 shadow-lg`}
      >
        <p className="text-xs text-[var(--color-muted-foreground)]">
          {index + 1} of {steps.length}
        </p>
        <h2 className="text-base font-semibold">{step.title}</h2>
        <p className="text-sm">{step.body}</p>
        <div className="flex items-center justify-between gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={() => close("skipped")}>
            Skip
          </Button>
          <div className="flex gap-2">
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
