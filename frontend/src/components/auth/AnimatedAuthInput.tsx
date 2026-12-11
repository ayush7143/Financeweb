import React, { useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { EASE_OUT } from '../motion/MotionPrimitives';

export interface AnimatedAuthInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'className'> {
  id: string;
  label: string;
  requiredMark?: boolean;
  icon: React.ComponentType<{ className?: string }>;
  labelRight?: React.ReactNode;
  rightElement?: React.ReactNode;
  hasError?: boolean;
  inputClassName?: string;
  inputRef?: React.Ref<HTMLInputElement>;
}

export const AnimatedAuthInput: React.FC<AnimatedAuthInputProps> = ({
  id,
  label,
  requiredMark = false,
  icon: Icon,
  labelRight,
  rightElement,
  hasError = false,
  inputClassName = '',
  inputRef,
  onFocus,
  onBlur,
  value,
  ...inputProps
}) => {
  const reduced = useReducedMotion();
  const [focused, setFocused] = useState(false);
  const hasValue = typeof value === 'string' ? value.length > 0 : Boolean(value);

  return (
    <div>
      <div className="flex items-center justify-between mb-1.5">
        <motion.label
          htmlFor={id}
          animate={
            reduced
              ? undefined
              : {
                  x: focused ? 2 : 0,
                  color: hasError
                    ? '#fda4af'
                    : focused
                      ? '#6ee7b7'
                      : '#cbd5e1',
                }
          }
          transition={{ duration: 0.18, ease: EASE_OUT }}
          className="block text-xs font-medium text-slate-300 transition-colors"
        >
          {label} {requiredMark && <span className="text-rose-400">*</span>}
        </motion.label>
        {labelRight}
      </div>

      <motion.div
        data-focused={focused ? 'true' : 'false'}
        data-filled={hasValue ? 'true' : 'false'}
        animate={
          reduced
            ? undefined
            : {
                y: focused ? -1 : 0,
              }
        }
        transition={{ duration: 0.2, ease: EASE_OUT }}
        className={`auth-input-shell border ${
          hasError
            ? 'border-rose-500/80 bg-rose-950/20 shadow-[0_0_0_3px_rgba(244,63,94,0.14)]'
            : focused
              ? 'border-emerald-500 bg-slate-800 shadow-[0_0_0_3px_rgba(16,185,129,0.16)]'
              : hasValue
                ? 'border-slate-600/90 bg-slate-800/95 hover:border-slate-500'
                : 'border-slate-700 bg-slate-800/90 hover:border-slate-600'
        }`}
      >
        <motion.span
          aria-hidden="true"
          animate={
            reduced
              ? undefined
              : {
                  scale: focused ? 1.1 : 1,
                  x: focused ? 1 : 0,
                }
          }
          transition={{ duration: 0.18, ease: EASE_OUT }}
          className={`absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none z-10 transition-colors duration-200 ${
            hasError
              ? 'text-rose-400'
              : focused
                ? 'text-emerald-400'
                : hasValue
                  ? 'text-emerald-500/80'
                  : 'text-slate-500'
          }`}
        >
          <Icon className="w-4 h-4" />
        </motion.span>

        <input
          ref={inputRef}
          id={id}
          value={value}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          {...inputProps}
          className={`relative z-10 w-full h-10 pl-10 ${
            rightElement ? 'pr-10' : 'pr-3'
          } bg-transparent text-white text-sm placeholder-slate-500 focus:outline-none ${inputClassName}`}
        />

        {rightElement && (
          <div className="absolute right-2.5 top-1/2 -translate-y-1/2 z-10 flex items-center">
            {rightElement}
          </div>
        )}

        {/* Centre-outward expanding & flowing active focus underline */}
        <motion.span
          aria-hidden="true"
          initial={false}
          animate={{
            scaleX: focused ? 1 : 0,
            opacity: focused ? 1 : 0,
          }}
          transition={
            reduced
              ? { duration: 0 }
              : { duration: 0.28, ease: EASE_OUT }
          }
          style={{ originX: 0.5 }}
          className={`pointer-events-none absolute bottom-0 left-0 right-0 h-[2px] z-20 ${
            hasError ? 'bg-rose-500' : 'auth-input-beam'
          }`}
        />
      </motion.div>
    </div>
  );
};
