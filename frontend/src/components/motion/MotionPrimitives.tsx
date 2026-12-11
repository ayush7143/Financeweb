import React, { useEffect, useRef, useState } from 'react';
import { Link, type LinkProps } from 'react-router-dom';
import { motion, useReducedMotion, type Variants } from 'framer-motion';

export const TIMINGS = {
  micro: 0.14,
  button: 0.18,
  card: 0.22,
  page: 0.21,
} as const;

export const EASE_OUT: [number, number, number, number] = [0.16, 1, 0.3, 1];

export const pageVariants: Variants = {
  initial: { opacity: 0, y: 6 },
  animate: {
    opacity: 1,
    y: 0,
    transition: { duration: TIMINGS.page, ease: EASE_OUT },
  },
  exit: {
    opacity: 0,
    y: -4,
    transition: { duration: 0.14, ease: 'easeIn' },
  },
};

export const cardVariants: Variants = {
  initial: { opacity: 0, y: 10 },
  animate: {
    opacity: 1,
    y: 0,
    transition: { duration: TIMINGS.card, ease: EASE_OUT },
  },
};

export const staggerContainer: Variants = {
  initial: {},
  animate: {
    transition: {
      staggerChildren: 0.04,
    },
  },
};

export const dropdownVariants: Variants = {
  initial: { opacity: 0, scale: 0.96, y: -4 },
  animate: {
    opacity: 1,
    scale: 1,
    y: 0,
    transition: { duration: TIMINGS.button, ease: EASE_OUT },
  },
  exit: {
    opacity: 0,
    scale: 0.97,
    y: -4,
    transition: { duration: 0.12, ease: 'easeIn' },
  },
};

export const AnimatedPage: React.FC<{ children: React.ReactNode; className?: string }> = ({
  children,
  className = '',
}) => {
  const reduced = useReducedMotion();
  return (
    <motion.div
      initial={reduced ? false : 'initial'}
      animate="animate"
      exit={reduced ? undefined : 'exit'}
      variants={pageVariants}
      className={className}
    >
      {children}
    </motion.div>
  );
};

export const AnimatedCard: React.FC<{
  children: React.ReactNode;
  className?: string;
  hoverable?: boolean;
}> = ({ children, className = '', hoverable = false }) => {
  const reduced = useReducedMotion();
  return (
    <motion.div
      variants={cardVariants}
      whileHover={
        !reduced && hoverable
          ? { y: -2.5, transition: { duration: TIMINGS.micro, ease: EASE_OUT } }
          : undefined
      }
      className={`bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-card transition-all duration-200 ${
        hoverable
          ? 'hover:shadow-card-hover hover:border-slate-300/90 dark:hover:border-slate-700'
          : ''
      } ${className}`}
    >
      {children}
    </motion.div>
  );
};

export const AnimatedNumber: React.FC<{
  value: number;
  formatter: (n: number) => string;
}> = ({ value, formatter }) => {
  const reduced = useReducedMotion();
  const [display, setDisplay] = useState(value);
  const prevRef = useRef(value);

  useEffect(() => {
    if (reduced) {
      setDisplay(value);
      prevRef.current = value;
      return;
    }

    const start = prevRef.current;
    const end = value;
    if (start === end) return;

    const duration = 380;
    let frameId = 0;
    const startTime = performance.now();

    const tick = (now: number) => {
      const progress = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(start + (end - start) * eased);
      if (progress < 1) {
        frameId = requestAnimationFrame(tick);
      } else {
        prevRef.current = end;
      }
    };

    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, [value, reduced]);

  return <>{formatter(display)}</>;
};

export interface TabOption<T extends string> {
  id: T;
  label: string;
}

export function AnimatedTabs<T extends string>({
  tabs,
  activeTab,
  onChange,
  layoutId = 'active-tab-pill',
}: {
  tabs: TabOption<T>[];
  activeTab: T;
  onChange: (id: T) => void;
  layoutId?: string;
}) {
  return (
    <div
      role="tablist"
      className="inline-flex flex-wrap gap-1 p-1 rounded-xl bg-slate-100/90 dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700/70"
    >
      {tabs.map((t) => {
        const active = t.id === activeTab;
        return (
          <button
            key={t.id}
            role="tab"
            type="button"
            aria-selected={active}
            onClick={() => onChange(t.id)}
            className={`relative px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              active
                ? 'text-slate-900 dark:text-white'
                : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            {active && (
              <motion.span
                layoutId={layoutId}
                transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                className="absolute inset-0 rounded-lg bg-white dark:bg-slate-900 shadow-xs border border-slate-200/60 dark:border-slate-700"
              />
            )}
            <span className="relative z-10">{t.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * Reusable interactive link pairing a left-to-right underline reveal
 * with subtle horizontal text glide and accessible focus feedback.
 */
export const HoverSlideLink: React.FC<
  LinkProps & { slide?: boolean }
> = ({ children, className = '', slide = true, ...rest }) => (
  <Link
    {...rest}
    className={`group inline-flex items-center gap-1 hover-underline-ltr transition-colors ${className}`}
  >
    <span className={slide ? 'hover-slide-text' : undefined}>{children}</span>
  </Link>
);

export const scrollSectionVariants: Variants = {
  hidden: { opacity: 0, y: 18 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.36, ease: EASE_OUT },
  },
};

export const scrollStaggerVariants: Variants = {
  hidden: {},
  visible: {
    transition: {
      staggerChildren: 0.055,
      delayChildren: 0.04,
    },
  },
};

export const scrollCardVariants: Variants = {
  hidden: { opacity: 0, y: 16, scale: 0.985 },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { duration: 0.32, ease: EASE_OUT },
  },
};

/**
 * Scroll-triggered section entrance that gracefully falls back to immediate
 * visibility under reduced motion or test environments lacking IntersectionObserver.
 */
export const ScrollRevealSection: React.FC<{
  children: React.ReactNode;
  className?: string;
  delay?: number;
}> = ({ children, className = '', delay = 0 }) => {
  const reduced = useReducedMotion();
  const canObserve = !reduced && typeof IntersectionObserver !== 'undefined';

  return (
    <motion.div
      initial={canObserve ? 'hidden' : false}
      whileInView={canObserve ? 'visible' : undefined}
      animate={!canObserve ? 'visible' : undefined}
      viewport={{ once: true, amount: 0.14 }}
      variants={{
        hidden: { opacity: 0, y: 18 },
        visible: {
          opacity: 1,
          y: 0,
          transition: { duration: reduced ? 0 : 0.36, delay: reduced ? 0 : delay, ease: EASE_OUT },
        },
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
};

export const ScrollRevealGrid: React.FC<{
  children: React.ReactNode;
  className?: string;
}> = ({ children, className = '' }) => {
  const reduced = useReducedMotion();
  const canObserve = !reduced && typeof IntersectionObserver !== 'undefined';

  return (
    <motion.div
      initial={canObserve ? 'hidden' : false}
      whileInView={canObserve ? 'visible' : undefined}
      animate={!canObserve ? 'visible' : undefined}
      viewport={{ once: true, amount: 0.1 }}
      variants={scrollStaggerVariants}
      className={className}
    >
      {children}
    </motion.div>
  );
};

export const ScrollRevealCard: React.FC<{
  children: React.ReactNode;
  className?: string;
  id?: string;
  hoverLift?: number;
}> = ({ children, className = '', id, hoverLift = 4 }) => {
  const reduced = useReducedMotion();

  return (
    <motion.div
      id={id}
      variants={scrollCardVariants}
      whileHover={
        !reduced && hoverLift > 0
          ? { y: -hoverLift, transition: { duration: TIMINGS.button, ease: EASE_OUT } }
          : undefined
      }
      className={className}
    >
      {children}
    </motion.div>
  );
};
