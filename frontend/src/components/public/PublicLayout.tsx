import React, { Suspense, useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion, useScroll, useSpring } from 'framer-motion';
import { ArrowRight, Menu, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { EASE_OUT } from '../motion/MotionPrimitives';

const PUBLIC_NAV_ITEMS = [
  { to: '/', label: 'Home' },
  { to: '/features', label: 'Features' },
  { to: '/pricing', label: 'Pricing' },
  { to: '/about', label: 'About Us' },
  { to: '/contact', label: 'Contact Us' },
];

export const PublicLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isAuthenticated } = useAuth();
  const reduced = useReducedMotion();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const { scrollYProgress } = useScroll();
  const scrollScaleX = useSpring(scrollYProgress, {
    stiffness: 240,
    damping: 30,
    restDelta: 0.001,
  });

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname, location.hash]);

  useEffect(() => {
    if (location.hash) {
      const targetId = location.hash.slice(1);
      const timer = window.setTimeout(() => {
        const el = document.getElementById(targetId);
        if (el && typeof el.scrollIntoView === 'function') {
          el.scrollIntoView({
            behavior: reduced ? 'auto' : 'smooth',
            block: 'start',
          });
        }
      }, 170);
      return () => window.clearTimeout(timer);
    }

    if (typeof window.scrollTo === 'function') {
      try {
        window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
      } catch {
        // JSDOM fallback ignores ScrollToOptions objects in some versions
      }
    }
    return undefined;
  }, [location.pathname, location.hash, reduced]);

  useEffect(() => {
    if (!mobileOpen) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [mobileOpen]);

  return (
    <div className="min-h-screen flex flex-col bg-slate-950 text-slate-100">
      {/* Public Navigation Header */}
      <header className="sticky top-0 z-40 h-16 border-b border-slate-800/80 bg-slate-950/90 backdrop-blur-md">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-2.5 shrink-0 focus:outline-none">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-500 to-emerald-700 text-white flex items-center justify-center font-bold text-sm shadow-sm shadow-emerald-600/25">
              FC
            </div>
            <div>
              <span className="font-bold text-base tracking-tight text-white block leading-none">
                Fincore ERP
              </span>
              <span className="text-[10px] font-semibold uppercase tracking-wider text-emerald-400">
                Finance SaaS
              </span>
            </div>
          </Link>

          <nav aria-label="Public navigation" className="hidden md:flex items-center gap-1">
            {PUBLIC_NAV_ITEMS.map((item) => {
              const active =
                item.to === '/'
                  ? location.pathname === '/'
                  : location.pathname.startsWith(item.to);
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === '/'}
                  className={`relative px-3.5 py-2 rounded-xl text-sm font-medium transition-colors ${
                    active ? 'text-emerald-300' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId={reduced ? undefined : 'public-nav-pill'}
                      transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                      className="absolute inset-0 rounded-xl bg-emerald-500/12 border border-emerald-500/30"
                    />
                  )}
                  <span className="relative z-10">{item.label}</span>
                </NavLink>
              );
            })}
          </nav>

          <div className="hidden md:flex items-center gap-2.5 shrink-0">
            {isAuthenticated ? (
              <Link
                to="/"
                className="btn-wave btn-wave-primary inline-flex items-center gap-1.5 h-9 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold shadow-sm transition-colors"
              >
                Open Dashboard <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className="px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold text-slate-200 hover:text-white hover:bg-slate-900 transition-colors"
                >
                  Sign In
                </Link>
                <Link
                  to="/register"
                  className="btn-wave btn-wave-primary inline-flex items-center gap-1.5 h-9 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-semibold shadow-sm shadow-emerald-600/20 transition-colors"
                >
                  Get Started <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </>
            )}
          </div>

          <button
            type="button"
            aria-label={mobileOpen ? 'Close public menu' : 'Open public menu'}
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((s) => !s)}
            className="md:hidden p-2 rounded-xl text-slate-300 hover:text-white hover:bg-slate-900 transition-colors"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>

        {/* Mobile Public Navigation Drawer */}
        <AnimatePresence>
          {mobileOpen && (
            <motion.div
              initial={reduced ? false : { opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={reduced ? { opacity: 0 } : { opacity: 0, height: 0 }}
              transition={{ duration: reduced ? 0 : 0.2, ease: EASE_OUT }}
              className="md:hidden border-b border-slate-800 bg-slate-950/98 backdrop-blur-md overflow-hidden"
            >
              <nav aria-label="Mobile public navigation" className="px-4 py-4 space-y-1">
                {PUBLIC_NAV_ITEMS.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.to === '/'}
                    onClick={() => setMobileOpen(false)}
                    className={({ isActive }) =>
                      `block px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                        isActive
                          ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                          : 'text-slate-300 hover:text-white hover:bg-slate-900'
                      }`
                    }
                  >
                    {item.label}
                  </NavLink>
                ))}
                <div className="pt-3 mt-3 border-t border-slate-800 flex flex-col gap-2">
                  {isAuthenticated ? (
                    <Link
                      to="/"
                      onClick={() => setMobileOpen(false)}
                      className="w-full h-10 rounded-xl bg-emerald-600 text-white text-sm font-semibold flex items-center justify-center gap-1.5"
                    >
                      Open Dashboard <ArrowRight className="w-4 h-4" />
                    </Link>
                  ) : (
                    <>
                      <Link
                        to="/login"
                        onClick={() => setMobileOpen(false)}
                        className="w-full h-10 rounded-xl border border-slate-700 bg-slate-900 text-slate-200 text-sm font-semibold flex items-center justify-center"
                      >
                        Sign In
                      </Link>
                      <Link
                        to="/register"
                        onClick={() => setMobileOpen(false)}
                        className="w-full h-10 rounded-xl bg-emerald-600 text-white text-sm font-semibold flex items-center justify-center gap-1.5"
                      >
                        Get Started <ArrowRight className="w-4 h-4" />
                      </Link>
                    </>
                  )}
                </div>
              </nav>
            </motion.div>
          )}
        </AnimatePresence>
        {/* Scroll Progress Indicator */}
        {!reduced && (
          <motion.div
            aria-hidden="true"
            style={{ scaleX: scrollScaleX }}
            className="h-[2px] w-full bg-gradient-to-r from-emerald-500 via-teal-400 to-sky-400 origin-left"
          />
        )}
      </header>

      {/* Page Body with Smooth Route Transition */}
      <main className="flex-1 overflow-x-clip">
        <motion.div
          key={location.pathname}
          initial={reduced ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: reduced ? 0 : 0.24, ease: EASE_OUT }}
        >
          <Suspense
            fallback={
              <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20 space-y-6">
                <div className="h-8 w-56 rounded-xl bg-slate-900 animate-pulse" />
                <div className="h-44 rounded-2xl bg-slate-900/70 border border-slate-800 animate-pulse" />
              </div>
            }
          >
            {children}
          </Suspense>
        </motion.div>
      </main>

      {/* Consistent Public Footer */}
      <footer className="border-t border-slate-800/80 bg-slate-950 text-slate-400">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-8">
            <div className="col-span-2 sm:col-span-3 lg:col-span-1 space-y-3">
              <Link to="/" className="inline-flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-emerald-500 to-emerald-700 text-white flex items-center justify-center font-bold text-xs">
                  FC
                </div>
                <span className="font-bold text-sm text-white">Fincore ERP</span>
              </Link>
              <p className="text-xs text-slate-400 leading-relaxed max-w-xs">
                Unified personal and business finance platform built for double-entry clarity and
                workspace control.
              </p>
            </div>

            <div className="space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                Product
              </h3>
              <ul className="space-y-2 text-xs">
                <li>
                  <Link to="/features" className="hover:text-emerald-400 transition-colors">
                    Features
                  </Link>
                </li>
                <li>
                  <Link to="/pricing" className="hover:text-emerald-400 transition-colors">
                    Pricing
                  </Link>
                </li>
                <li>
                  <Link to="/features#coming-soon" className="hover:text-emerald-400 transition-colors">
                    Coming Soon
                  </Link>
                </li>
              </ul>
            </div>

            <div className="space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                Company
              </h3>
              <ul className="space-y-2 text-xs">
                <li>
                  <Link to="/about" className="hover:text-emerald-400 transition-colors">
                    About Us
                  </Link>
                </li>
                <li>
                  <Link to="/contact" className="hover:text-emerald-400 transition-colors">
                    Contact Us
                  </Link>
                </li>
              </ul>
            </div>

            <div className="space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                Resources
              </h3>
              <ul className="space-y-2 text-xs">
                <li>
                  <Link to="/contact#support" className="hover:text-emerald-400 transition-colors">
                    Help &amp; Support
                  </Link>
                </li>
                <li>
                  <Link to="/features#documentation" className="hover:text-emerald-400 transition-colors">
                    Documentation
                  </Link>
                </li>
              </ul>
            </div>

            <div className="space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                Legal
              </h3>
              <ul className="space-y-2 text-xs">
                <li>
                  <Link to="/privacy" className="hover:text-emerald-400 transition-colors">
                    Privacy Policy
                  </Link>
                </li>
                <li>
                  <Link to="/terms" className="hover:text-emerald-400 transition-colors">
                    Terms of Service
                  </Link>
                </li>
              </ul>
            </div>

            <div className="space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                Account
              </h3>
              <ul className="space-y-2 text-xs">
                <li>
                  <Link to="/login" className="hover:text-emerald-400 transition-colors">
                    Sign In
                  </Link>
                </li>
                <li>
                  <Link to="/register" className="hover:text-emerald-400 transition-colors">
                    Create Account
                  </Link>
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-10 pt-6 border-t border-slate-800/80 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
            <p>© 2026 Fincore ERP. All rights reserved.</p>
            <p className="text-[11px] text-slate-500">
              Personal Finance &amp; Multi-Company Finance ERP
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
};
