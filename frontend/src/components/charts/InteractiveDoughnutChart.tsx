import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ResponsiveContainer, PieChart, Pie, Cell, Sector } from 'recharts';
import { EASE_OUT } from '../motion/MotionPrimitives';

export interface DoughnutTooltipField {
  label: string;
  value: string;
  dotColor?: string;
  emphasize?: boolean;
}

export interface DoughnutSegmentDatum {
  name: string;
  value: number;
  amount: number;
  color: string;
  tooltipSubtitle?: string;
  tooltipRows: DoughnutTooltipField[];
  tooltipFooter?: DoughnutTooltipField;
  legendRightText: string;
}

export interface RectBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

export type TooltipPlacement = 'left' | 'right' | 'top' | 'bottom';

export interface OuterTooltipResult {
  mode: 'floating' | 'docked';
  placement: TooltipPlacement;
  x: number;
  y: number;
}

function clamp(val: number, min: number, max: number): number {
  if (max < min) return min;
  return Math.min(Math.max(val, min), max);
}

/**
 * Computes tooltip placement strictly outside the doughnut ring & center label
 * with viewport collision checks and responsive fallback to a docked info strip.
 */
export function computeOuterTooltipPlacement(params: {
  containerRect: RectBox;
  outerRadius: number;
  midAngle: number;
  tooltipSize: { width: number; height: number };
  viewport: { width: number; height: number };
}): OuterTooltipResult {
  const { containerRect, outerRadius, midAngle, tooltipSize, viewport } = params;
  const pad = 12;
  const ringBuffer = 18;
  const w = Math.max(180, tooltipSize.width);
  const h = Math.max(80, tooltipSize.height);

  if (viewport.width < 768 || containerRect.width <= 0 || containerRect.height <= 0) {
    return { mode: 'docked', placement: 'bottom', x: 0, y: 0 };
  }

  const cx = containerRect.left + containerRect.width / 2;
  const cy = containerRect.top + containerRect.height / 2;
  const protectedRadius = outerRadius + ringBuffer;

  const protectedBox = {
    left: cx - protectedRadius,
    right: cx + protectedRadius,
    top: cy - protectedRadius,
    bottom: cy + protectedRadius,
  };

  // Recharts angles advance counter-clockwise starting at 3 o'clock (0 deg).
  const rad = (-midAngle * Math.PI) / 180;
  const ux = Math.cos(rad);
  const uy = Math.sin(rad);

  const primaryHorizontal: TooltipPlacement = ux >= 0 ? 'right' : 'left';
  const secondaryHorizontal: TooltipPlacement = ux >= 0 ? 'left' : 'right';
  const primaryVertical: TooltipPlacement = uy < 0 ? 'top' : 'bottom';
  const secondaryVertical: TooltipPlacement = uy < 0 ? 'bottom' : 'top';

  const preferredOrder: TooltipPlacement[] =
    Math.abs(ux) >= Math.abs(uy)
      ? [primaryHorizontal, primaryVertical, secondaryVertical, secondaryHorizontal]
      : [primaryVertical, primaryHorizontal, secondaryHorizontal, secondaryVertical];

  const candidateCoords = (side: TooltipPlacement): { x: number; y: number } => {
    const anchorY = cy + uy * (outerRadius * 0.55) - h / 2;
    const anchorX = cx + ux * (outerRadius * 0.55) - w / 2;

    switch (side) {
      case 'right':
        return {
          x: protectedBox.right,
          y: clamp(anchorY, pad, viewport.height - h - pad),
        };
      case 'left':
        return {
          x: protectedBox.left - w,
          y: clamp(anchorY, pad, viewport.height - h - pad),
        };
      case 'top':
        return {
          x: clamp(anchorX, pad, viewport.width - w - pad),
          y: protectedBox.top - h,
        };
      case 'bottom':
        return {
          x: clamp(anchorX, pad, viewport.width - w - pad),
          y: protectedBox.bottom,
        };
    }
  };

  for (const side of preferredOrder) {
    const { x, y } = candidateCoords(side);
    const fitsViewport =
      x >= pad &&
      y >= pad &&
      x + w <= viewport.width - pad &&
      y + h <= viewport.height - pad;

    const overlapsProtectedRing =
      x + w > protectedBox.left &&
      x < protectedBox.right &&
      y + h > protectedBox.top &&
      y < protectedBox.bottom;

    if (fitsViewport && !overlapsProtectedRing) {
      return { mode: 'floating', placement: side, x, y };
    }
  }

  return { mode: 'docked', placement: 'bottom', x: 0, y: 0 };
}

interface InteractiveDoughnutChartProps {
  segments: DoughnutSegmentDatum[];
  centerLabel: string;
  centerValue: string;
  innerRadius?: number;
  outerRadius?: number;
  chartHeightClass?: string;
  ariaLabel: string;
}

export const InteractiveDoughnutChart: React.FC<InteractiveDoughnutChartProps> = ({
  segments,
  centerLabel,
  centerValue,
  innerRadius = 54,
  outerRadius = 80,
  chartHeightClass = 'h-52',
  ariaLabel,
}) => {
  const reduced = useReducedMotion();
  const wrapperRef = useRef<HTMLDivElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);

  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [measuredAngles, setMeasuredAngles] = useState<Record<number, number>>({});
  const [tooltipSize, setTooltipSize] = useState<{ width: number; height: number }>({
    width: 248,
    height: 136,
  });
  const [position, setPosition] = useState<OuterTooltipResult | null>(null);

  // Fallback cumulative mid-angles matching Recharts counter-clockwise 0..360 layout
  const fallbackMidAngles = useMemo(() => {
    const total = segments.reduce((sum, s) => sum + Math.max(0, s.value), 0);
    let cursor = 0;
    return segments.map((s) => {
      const span = total > 0 ? (Math.max(0, s.value) / total) * 360 : 360 / Math.max(1, segments.length);
      const mid = cursor + span / 2;
      cursor += span;
      return mid;
    });
  }, [segments]);

  const activeSegment = activeIndex !== null ? segments[activeIndex] || null : null;

  useLayoutEffect(() => {
    if (tooltipRef.current && activeIndex !== null) {
      const rect = tooltipRef.current.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setTooltipSize((prev) =>
          Math.abs(prev.width - rect.width) > 2 || Math.abs(prev.height - rect.height) > 2
            ? { width: rect.width, height: rect.height }
            : prev
        );
      }
    }
  }, [activeIndex, activeSegment?.name]);

  useLayoutEffect(() => {
    if (activeIndex === null) {
      setPosition(null);
      return;
    }

    const recalculate = () => {
      if (!wrapperRef.current) return;
      const rect = wrapperRef.current.getBoundingClientRect();
      const midAngle = measuredAngles[activeIndex] ?? fallbackMidAngles[activeIndex] ?? 0;
      const next = computeOuterTooltipPlacement({
        containerRect: {
          left: rect.left,
          top: rect.top,
          width: rect.width,
          height: rect.height,
        },
        outerRadius,
        midAngle,
        tooltipSize,
        viewport: {
          width: window.innerWidth,
          height: window.innerHeight,
        },
      });
      setPosition(next);
    };

    recalculate();
    window.addEventListener('resize', recalculate);
    window.addEventListener('scroll', recalculate, true);
    return () => {
      window.removeEventListener('resize', recalculate);
      window.removeEventListener('scroll', recalculate, true);
    };
  }, [activeIndex, measuredAngles, fallbackMidAngles, outerRadius, tooltipSize]);

  useEffect(() => {
    if (activeIndex === null) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveIndex(null);
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [activeIndex]);

  const handlePieEnter = (pieData: unknown, idx: number) => {
    const maybeMid = (pieData as { midAngle?: number } | undefined)?.midAngle;
    if (typeof maybeMid === 'number' && Number.isFinite(maybeMid)) {
      setMeasuredAngles((prev) => (prev[idx] === maybeMid ? prev : { ...prev, [idx]: maybeMid }));
    }
    setActiveIndex(idx);
  };

  const renderTooltipContent = (seg: DoughnutSegmentDatum, compact = false) => (
    <div
      className={`${
        compact
          ? 'w-full rounded-xl px-3.5 py-2.5'
          : 'min-w-[232px] max-w-[290px] rounded-xl px-3.5 py-3 shadow-2xl'
      } bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm border border-slate-200/90 dark:border-slate-700/80 text-xs text-slate-700 dark:text-slate-200`}
    >
      <div className="flex items-start gap-2 pb-2 mb-2 border-b border-slate-100 dark:border-slate-800">
        <span
          className="w-2.5 h-2.5 rounded-full shrink-0 mt-1"
          style={{ backgroundColor: seg.color }}
          aria-hidden="true"
        />
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-slate-900 dark:text-white leading-snug break-words">
            {seg.name}
          </p>
          {seg.tooltipSubtitle && (
            <p className="text-[10px] text-slate-400 mt-0.5">{seg.tooltipSubtitle}</p>
          )}
        </div>
      </div>

      <div className="space-y-1.5 tabular-nums">
        {seg.tooltipRows.map((row) => (
          <div key={row.label} className="flex items-center justify-between gap-4">
            <span className="text-slate-500 dark:text-slate-400 whitespace-nowrap">
              {row.label}
            </span>
            <span
              className={`whitespace-nowrap ${
                row.emphasize
                  ? 'font-bold text-slate-900 dark:text-white'
                  : 'font-semibold text-slate-800 dark:text-slate-100'
              }`}
            >
              {row.value}
            </span>
          </div>
        ))}
      </div>

      {seg.tooltipFooter && (
        <div className="pt-2 mt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-4 tabular-nums">
          <span className="text-slate-500 dark:text-slate-400 whitespace-nowrap font-medium">
            {seg.tooltipFooter.label}
          </span>
          <span className="font-bold text-slate-900 dark:text-white whitespace-nowrap">
            {seg.tooltipFooter.value}
          </span>
        </div>
      )}
    </div>
  );

  return (
    <div
      className="flex-1 flex flex-col justify-between gap-3"
      onMouseLeave={() => setActiveIndex(null)}
    >
      {/* Doughnut Ring Container with Strictly Uncovered Center Label */}
      <div ref={wrapperRef} className={`relative ${chartHeightClass}`} aria-label={ariaLabel}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={segments}
              dataKey="value"
              nameKey="name"
              innerRadius={innerRadius}
              outerRadius={outerRadius}
              paddingAngle={2.5}
              activeIndex={activeIndex ?? undefined}
              activeShape={(props: unknown) => {
                const p = props as {
                  cx: number;
                  cy: number;
                  innerRadius: number;
                  outerRadius: number;
                  startAngle: number;
                  endAngle: number;
                  fill: string;
                };
                return (
                  <Sector
                    cx={p.cx}
                    cy={p.cy}
                    innerRadius={p.innerRadius}
                    outerRadius={p.outerRadius + 5}
                    startAngle={p.startAngle}
                    endAngle={p.endAngle}
                    fill={p.fill}
                  />
                );
              }}
              onMouseEnter={handlePieEnter}
              onClick={(pieData, idx) => {
                if (activeIndex === idx) {
                  setActiveIndex(null);
                } else {
                  handlePieEnter(pieData, idx);
                }
              }}
              onMouseLeave={() => setActiveIndex(null)}
              isAnimationActive={!reduced}
              animationDuration={460}
            >
              {segments.map((entry, idx) => (
                <Cell
                  key={`${entry.name}-${idx}`}
                  fill={entry.color}
                  stroke="transparent"
                  opacity={activeIndex === null || activeIndex === idx ? 1 : 0.55}
                  style={{ cursor: 'pointer' }}
                />
              ))}
            </Pie>
          </PieChart>
        </ResponsiveContainer>

        {/* Protected Center Label — never covered by tooltips */}
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none px-4 text-center">
          <span className="text-[10px] font-medium uppercase tracking-wider text-slate-400">
            {centerLabel}
          </span>
          <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white tabular-nums truncate max-w-[100px]">
            {centerValue}
          </span>
        </div>
      </div>

      {/* Tablet / Mobile / Constrained-Space Docked Info Strip (never overlaps doughnut) */}
      {reduced ? (
        activeSegment && position?.mode === 'docked' ? (
          <div role="status">{renderTooltipContent(activeSegment, true)}</div>
        ) : null
      ) : (
        <AnimatePresence initial={false}>
          {activeSegment && position?.mode === 'docked' && (
            <motion.div
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.14, ease: EASE_OUT }}
              role="status"
            >
              {renderTooltipContent(activeSegment, true)}
            </motion.div>
          )}
        </AnimatePresence>
      )}

      {/* Accessible Interactive Legend */}
      <div className="space-y-1 max-h-28 overflow-y-auto pr-1 text-[11px]">
        {segments.map((seg, idx) => {
          const active = activeIndex === idx;
          return (
            <button
              key={`${seg.name}-${idx}`}
              type="button"
              onMouseEnter={() => setActiveIndex(idx)}
              onMouseLeave={() => setActiveIndex(null)}
              onFocus={() => setActiveIndex(idx)}
              onBlur={() => setActiveIndex(null)}
              onClick={() => setActiveIndex((prev) => (prev === idx ? null : idx))}
              className={`group w-full flex items-center justify-between gap-2 px-2 py-1 rounded-lg text-left transition-colors ${
                active
                  ? 'bg-slate-100 dark:bg-slate-800'
                  : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
              }`}
            >
              <span className="flex items-center gap-2 min-w-0">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: seg.color }}
                />
                <span className="truncate text-slate-700 dark:text-slate-200 font-medium hover-nav-label">
                  {seg.name}
                </span>
              </span>
              <span className="tabular-nums text-slate-600 dark:text-slate-300 shrink-0 whitespace-nowrap font-semibold">
                {seg.legendRightText}
              </span>
            </button>
          );
        })}
      </div>

      {/* Desktop Portal Floating Tooltip placed strictly OUTSIDE the doughnut ring */}
      {typeof document !== 'undefined' &&
        createPortal(
          reduced ? (
            activeSegment && position?.mode === 'floating' ? (
              <div
                ref={tooltipRef}
                role="status"
                style={{
                  position: 'fixed',
                  left: position.x,
                  top: position.y,
                  zIndex: 60,
                }}
                className="pointer-events-none"
              >
                {renderTooltipContent(activeSegment)}
              </div>
            ) : null
          ) : (
            <AnimatePresence>
              {activeSegment && position?.mode === 'floating' && (
                <motion.div
                  ref={tooltipRef}
                  role="status"
                  initial={{ opacity: 0, scale: 0.96 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.96 }}
                  transition={{ duration: 0.14, ease: EASE_OUT }}
                  style={{
                    position: 'fixed',
                    left: position.x,
                    top: position.y,
                    zIndex: 60,
                  }}
                  className="pointer-events-none"
                >
                  {renderTooltipContent(activeSegment)}
                </motion.div>
              )}
            </AnimatePresence>
          ),
          document.body
        )}
    </div>
  );
};
