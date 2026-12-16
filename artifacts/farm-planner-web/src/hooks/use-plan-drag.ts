import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type { FarmTask } from '@workspace/api-client-react';
import type { MoveWarning } from '@workspace/planner-rules';
import { dayLabel } from '@/lib/plan-layout';
import { canLift, dropSlot, edgeSpeed, insertAt, weekJump } from '@/lib/plan-drag-maths';

/** Touch: hold this long to lift. Mouse: move this far to start dragging. */
export const LONG_PRESS_MS = 420;
export const MOUSE_START_PX = 8;
/** Hold at an edge this long to change week, then wait this long before the next change. */
export const EDGE_HOLD_MS = 650;
export const EDGE_COOLDOWN_MS = 900;
const EDGE_ZONE_PX = 56;

export type DragSpot = { date: string; beforeId: string | null; pos: number };
export type DragView = {
  taskId: string;
  from: string | null;
  title: string;
  spot: DragSpot | null;
  /** The line under the job name: where it lands and any warnings. */
  sub: string;
  band: string | null;
  touch: boolean;
};

type Options = {
  containerRef: RefObject<HTMLElement | null>;
  tasks: FarmTask[];
  isHarnold: boolean;
  today: string;
  weekStart: string;
  setWeekStart: (week: string) => void;
  /** The day's jobs in their current order. */
  dayIds: (date: string) => string[];
  warningsFor: (task: FarmTask, date: string) => MoveWarning[];
  onMove: (task: FarmTask, from: string | null, to: string, order: string[]) => void;
  onReorder: (date: string, order: string[]) => void;
  onBlocked: (reason: string) => void;
};

function blocking(warning: MoveWarning, isHarnold: boolean): boolean {
  return warning.kind === 'past' || (!isHarnold && warning.kind === 'afterDoBy');
}

function softText(warnings: MoveWarning[]): string {
  return warnings.map((warning) => warning.text).join(' · ');
}

/**
 * Long-press (touch) or drag (mouse) a job to another day or to another spot in
 * its day. Holding at the top or bottom edge scrolls, then changes week.
 */
export function usePlanDrag(options: Options) {
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const [view, setView] = useState<DragView | null>(null);
  const labelRef = useRef<HTMLDivElement | null>(null);
  const state = useRef<{
    press: { el: HTMLElement; x: number; y: number; touch: boolean; timer: number | undefined } | null;
    drag: (DragView & { task: FarmTask; x: number; y: number; edge: number; edgeSince: number; cool: number; frame: number }) | null;
    justDragged: boolean;
  }>({ press: null, drag: null, justDragged: false });

  const placeLabel = useCallback(() => {
    const drag = state.current.drag;
    const label = labelRef.current;
    if (!drag || !label) return;
    const width = label.offsetWidth;
    label.style.left = `${Math.max(6, Math.min(window.innerWidth - width - 6, drag.x - width / 2))}px`;
    label.style.top = `${Math.max(4, drag.y - (label.offsetHeight + (drag.touch ? 78 : 40)))}px`;
  }, []);

  const locate = useCallback(() => {
    const drag = state.current.drag;
    if (!drag) return;
    const { isHarnold, warningsFor, dayIds } = optionsRef.current;
    const under = typeof document.elementFromPoint === 'function' ? document.elementFromPoint(drag.x, drag.y) : null;
    const box = under?.closest<HTMLElement>('[data-drop-day]');
    let spot: DragSpot | null = null;
    let sub = 'Drop on a day';
    if (box) {
      const date = box.dataset.dropDay ?? '';
      const warnings = date === drag.from ? [] : warningsFor(drag.task, date);
      const block = warnings.find((warning) => blocking(warning, isHarnold));
      if (block) {
        sub = block.kind === 'past' ? 'Past day' : 'After do-by';
      } else {
        const rows = [...box.querySelectorAll<HTMLElement>('[data-task-id]')].filter((row) => row.dataset.taskId !== drag.taskId);
        const index = dropSlot(drag.y, rows.map((row) => row.getBoundingClientRect()));
        const beforeId = rows[index]?.dataset.taskId ?? null;
        const order = insertAt(dayIds(date), drag.taskId, beforeId);
        const pos = order.indexOf(drag.taskId) + 1;
        spot = { date, beforeId, pos };
        const soft = softText(warnings.filter((warning) => !blocking(warning, isHarnold) && warning.kind !== 'fixed' && warning.kind !== 'pending'));
        sub = `${date === drag.from ? 'No.' : `${dayLabel(date)}, no.`} ${pos}${soft ? ` · ${soft}` : ''}`;
      }
    }
    const same = drag.spot?.date === spot?.date && drag.spot?.beforeId === spot?.beforeId && drag.sub === sub;
    drag.spot = spot;
    drag.sub = sub;
    if (!same) setView((current) => current && { ...current, spot, sub });
    placeLabel();
  }, [placeLabel]);

  const tick = useCallback((time: number) => {
    const drag = state.current.drag;
    if (!drag) return;
    const nav = document.querySelector<HTMLElement>('.mobile-nav');
    const navHeight = nav && nav.offsetParent !== null ? nav.offsetHeight : 0;
    const top = EDGE_ZONE_PX;
    const bottom = window.innerHeight - navHeight - EDGE_ZONE_PX;
    const edge = drag.y < top ? -1 : drag.y > bottom ? 1 : 0;
    if (edge !== drag.edge) { drag.edge = edge; drag.edgeSince = time; }
    let band: string | null = null;
    if (edge) {
      const scroller = document.scrollingElement ?? document.documentElement;
      const canScroll = edge > 0 ? window.innerHeight + window.scrollY < scroller.scrollHeight - 2 : window.scrollY > 0;
      const depth = edge > 0 ? (drag.y - bottom) / EDGE_ZONE_PX : (top - drag.y) / EDGE_ZONE_PX;
      if (canScroll) {
        window.scrollBy(0, edge * edgeSpeed(depth));
        drag.edgeSince = time;
        locate();
      } else {
        const { weekStart, today, setWeekStart } = optionsRef.current;
        const next = weekJump(edge as -1 | 1, weekStart, today, drag.task.doBy ?? '');
        if (!next) band = edge < 0 ? 'This is the earliest week' : `Must be done by ${dayLabel(drag.task.doBy ?? '')}`;
        else if (time > drag.cool) {
          band = edge < 0 ? 'Keep holding: last week' : 'Keep holding: next week';
          if (time - drag.edgeSince > EDGE_HOLD_MS) {
            setWeekStart(next);
            if (navigator.vibrate) navigator.vibrate(20);
            drag.cool = time + EDGE_COOLDOWN_MS;
            drag.edgeSince = time + EDGE_COOLDOWN_MS;
            window.scrollTo(0, 0);
            requestAnimationFrame(() => locate());
          }
        }
      }
    }
    if (band !== drag.band) {
      drag.band = band;
      setView((current) => current && { ...current, band });
    }
    drag.frame = requestAnimationFrame(tick);
  }, [locate]);

  const lift = useCallback((el: HTMLElement, x: number, y: number, touch: boolean) => {
    const { tasks, isHarnold, onBlocked } = optionsRef.current;
    const task = tasks.find((item) => item.id === el.dataset.taskId);
    if (!task) return;
    const allowed = canLift(task, isHarnold);
    if (!allowed.ok) { onBlocked(allowed.reason); return; }
    const from = el.dataset.from || null;
    if (touch && navigator.vibrate) navigator.vibrate(30);
    const drag = { taskId: task.id, from, title: task.task, spot: null, sub: '', band: null, touch, task, x, y, edge: 0, edgeSince: 0, cool: 0, frame: 0 };
    state.current.drag = drag;
    document.body.classList.add('plan-dragging');
    setView({ taskId: drag.taskId, from, title: drag.title, spot: null, sub: '', band: null, touch });
    requestAnimationFrame(() => locate());
    drag.frame = requestAnimationFrame(tick);
  }, [locate, tick]);

  const finish = useCallback((cancelled: boolean) => {
    const drag = state.current.drag;
    state.current.drag = null;
    if (!drag) return;
    cancelAnimationFrame(drag.frame);
    document.body.classList.remove('plan-dragging');
    setView(null);
    state.current.justDragged = true;
    window.setTimeout(() => { state.current.justDragged = false; }, 50);
    if (cancelled || !drag.spot) return;
    const { dayIds, onMove, onReorder } = optionsRef.current;
    const order = insertAt(dayIds(drag.spot.date), drag.taskId, drag.spot.beforeId);
    if (drag.spot.date === drag.from) onReorder(drag.spot.date, order);
    else onMove(drag.task, drag.from, drag.spot.date, order);
  }, []);

  useEffect(() => {
    const container = options.containerRef.current;
    if (!container) return undefined;
    const current = state.current;
    const clearPress = () => {
      if (current.press) window.clearTimeout(current.press.timer);
      current.press = null;
    };
    const onDown = (event: PointerEvent) => {
      const el = (event.target as HTMLElement | null)?.closest<HTMLElement>('[data-task-id]');
      if (!el || event.button > 0 || !container.contains(el)) return;
      const touch = event.pointerType !== 'mouse';
      current.press = { el, x: event.clientX, y: event.clientY, touch, timer: undefined };
      if (touch) {
        current.press.timer = window.setTimeout(() => {
          const press = current.press;
          current.press = null;
          if (press) lift(press.el, press.x, press.y, true);
        }, LONG_PRESS_MS);
      }
    };
    const onMovePointer = (event: PointerEvent) => {
      const drag = current.drag;
      if (drag) {
        event.preventDefault();
        drag.x = event.clientX;
        drag.y = event.clientY;
        locate();
        return;
      }
      const press = current.press;
      if (!press) return;
      const far = Math.hypot(event.clientX - press.x, event.clientY - press.y) > MOUSE_START_PX;
      if (!press.touch && far) {
        clearPress();
        lift(press.el, press.x, press.y, false);
        if (current.drag) { current.drag.x = event.clientX; current.drag.y = event.clientY; locate(); }
      } else if (far) {
        clearPress();
      }
    };
    const onUp = () => { clearPress(); if (current.drag) finish(false); };
    const onCancel = () => { clearPress(); if (current.drag) finish(true); };
    const onTouchMove = (event: TouchEvent) => { if (current.drag) event.preventDefault(); };
    const onContext = (event: Event) => { if ((event.target as HTMLElement | null)?.closest?.('[data-task-id]')) event.preventDefault(); };
    const onClick = (event: MouseEvent) => { if (current.justDragged) { event.stopPropagation(); event.preventDefault(); } };
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape' && current.drag) finish(true); };
    container.addEventListener('pointerdown', onDown);
    container.addEventListener('contextmenu', onContext);
    document.addEventListener('pointermove', onMovePointer, { passive: false });
    document.addEventListener('pointerup', onUp);
    document.addEventListener('pointercancel', onCancel);
    document.addEventListener('touchmove', onTouchMove, { passive: false });
    document.addEventListener('click', onClick, true);
    document.addEventListener('keydown', onKey);
    return () => {
      clearPress();
      container.removeEventListener('pointerdown', onDown);
      container.removeEventListener('contextmenu', onContext);
      document.removeEventListener('pointermove', onMovePointer);
      document.removeEventListener('pointerup', onUp);
      document.removeEventListener('pointercancel', onCancel);
      document.removeEventListener('touchmove', onTouchMove);
      document.removeEventListener('click', onClick, true);
      document.removeEventListener('keydown', onKey);
    };
  }, [options.containerRef, finish, lift, locate]);

  return { drag: view, labelRef };
}
