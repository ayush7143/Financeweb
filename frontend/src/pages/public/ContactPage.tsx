import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { CheckCircle2, HelpCircle, Info, Send } from 'lucide-react';
import { usePageSeo } from '../../utils/seo';
import { EASE_OUT, ScrollRevealSection } from '../../components/motion/MotionPrimitives';

export const ContactPage: React.FC = () => {
  const reduced = useReducedMotion();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [topic, setTopic] = useState<'sales' | 'support' | 'security'>('sales');
  const [message, setMessage] = useState('');
  const [submittedDraft, setSubmittedDraft] = useState(false);

  usePageSeo({
    title: 'Contact Us — Fincore ERP',
    description:
      'Contact Fincore ERP for workspace onboarding questions, subscription inquiries, and product support.',
    path: '/contact',
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !email.trim() || !message.trim()) return;
    setSubmittedDraft(true);
  };

  return (
    <div className="bg-slate-950">
      <section className="border-b border-slate-800/80 bg-gradient-to-b from-slate-950 to-slate-900/70 py-14 sm:py-16">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 space-y-4">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs font-semibold">
            Contact &amp; Help
          </span>
          <h1 className="text-3xl sm:text-4xl font-bold text-white tracking-tight">
            Connect With Fincore ERP
          </h1>
          <p className="text-sm text-slate-300 max-w-2xl">
            Have questions about Personal workspaces, Business Finance ERP onboarding, or subscription
            options? Prepare an inquiry or explore self-service documentation below.
          </p>
        </div>
      </section>

      <section className="py-14">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <ScrollRevealSection className="lg:col-span-5 space-y-5">
            <div id="support" className="scroll-mt-20 p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-3">
              <h2 className="text-sm font-bold text-white flex items-center gap-2">
                <HelpCircle className="w-4 h-4 text-emerald-400" /> Help &amp; Support Channels
              </h2>
              <p className="text-xs text-slate-400 leading-relaxed">
                Public contact email addresses, telephone numbers, and office addresses should be
                configured with your verified company details before public marketing launch.
              </p>
              <div className="p-3 rounded-xl bg-amber-950/30 border border-amber-800/50 text-[11px] text-amber-200 flex items-start gap-2">
                <Info className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <span>
                  Existing workspace users can also manage sessions, passwords, and notifications
                  directly inside{' '}
                  <Link to="/login" className="underline text-emerald-300">
                    Sign In → Settings
                  </Link>
                  .
                </span>
              </div>
            </div>

            <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-2.5 text-xs">
              <h3 className="font-semibold text-white">Helpful Resources</h3>
              <ul className="space-y-2 text-slate-300">
                <li>
                  <Link to="/features" className="hover:text-emerald-400 transition-colors">
                    Explore Implemented ERP Features →
                  </Link>
                </li>
                <li>
                  <Link to="/pricing" className="hover:text-emerald-400 transition-colors">
                    Compare Personal &amp; Business Plans →
                  </Link>
                </li>
                <li>
                  <Link to="/register" className="hover:text-emerald-400 transition-colors">
                    Create Your Fincore Account →
                  </Link>
                </li>
              </ul>
            </div>
          </ScrollRevealSection>

          <ScrollRevealSection delay={0.05} className="lg:col-span-7">
            <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800 space-y-4">
              <h2 className="text-base font-bold text-white">Send an Inquiry</h2>
              <AnimatePresence mode="wait" initial={false}>
                {submittedDraft ? (
                  <motion.div
                    key="contact-submitted"
                    initial={reduced ? false : { opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={reduced ? undefined : { opacity: 0, y: -6 }}
                    transition={{ duration: reduced ? 0 : 0.2, ease: EASE_OUT }}
                    className="p-4 rounded-xl bg-emerald-950/40 border border-emerald-700/60 space-y-2"
                  >
                  <div className="flex items-center gap-2 text-emerald-300 text-sm font-semibold">
                    <CheckCircle2 className="w-4 h-4" /> Inquiry Prepared
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    Notice: Direct public email dispatch requires configuring an official support
                    recipient address in deployment settings. Your inquiry details ({topic}) are
                    ready — meanwhile you can{' '}
                    <Link to="/register" className="text-emerald-400 underline">
                      register a workspace immediately
                    </Link>
                    .
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSubmittedDraft(false);
                      setMessage('');
                    }}
                    className="text-xs font-semibold text-emerald-400 hover:underline"
                  >
                    Compose another inquiry
                  </button>
                </motion.div>
              ) : (
                <motion.form
                  key="contact-form"
                  initial={reduced ? false : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduced ? undefined : { opacity: 0, y: -6 }}
                  transition={{ duration: reduced ? 0 : 0.2, ease: EASE_OUT }}
                  onSubmit={handleSubmit}
                  className="space-y-4"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="contact-name" className="block text-xs font-medium text-slate-300 mb-1.5">
                        Your Name *
                      </label>
                      <input
                        id="contact-name"
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Full name"
                        className="w-full h-10 px-3 rounded-xl bg-slate-800 border border-slate-700 text-white text-sm focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                    <div>
                      <label htmlFor="contact-email" className="block text-xs font-medium text-slate-300 mb-1.5">
                        Email Address *
                      </label>
                      <input
                        id="contact-email"
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@example.com"
                        className="w-full h-10 px-3 rounded-xl bg-slate-800 border border-slate-700 text-white text-sm focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="contact-topic" className="block text-xs font-medium text-slate-300 mb-1.5">
                      Topic
                    </label>
                    <select
                      id="contact-topic"
                      value={topic}
                      onChange={(e) => setTopic(e.target.value as 'sales' | 'support' | 'security')}
                      className="w-full h-10 px-3 rounded-xl bg-slate-800 border border-slate-700 text-white text-sm focus:outline-none focus:border-emerald-500"
                    >
                      <option value="sales">Business &amp; Plan Onboarding</option>
                      <option value="support">Workspace &amp; Account Support</option>
                      <option value="security">Security &amp; Compliance Inquiry</option>
                    </select>
                  </div>

                  <div>
                    <label htmlFor="contact-message" className="block text-xs font-medium text-slate-300 mb-1.5">
                      Message *
                    </label>
                    <textarea
                      id="contact-message"
                      rows={4}
                      required
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      placeholder="Describe your question or workspace requirements..."
                      className="w-full p-3 rounded-xl bg-slate-800 border border-slate-700 text-white text-sm focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  <button
                    type="submit"
                    className="btn-wave btn-wave-primary inline-flex items-center gap-2 h-10 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
                  >
                    <Send className="w-3.5 h-3.5" /> Prepare Inquiry
                  </button>
                </motion.form>
              )}
              </AnimatePresence>
            </div>
          </ScrollRevealSection>
        </div>
      </section>
    </div>
  );
};
