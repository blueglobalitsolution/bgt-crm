import React, { useEffect, useMemo, useState } from 'react';
import { useCRM } from '../context/CRMContext';
import { useAuth } from '../context/AuthContext';
import { Lead, LeadMarketingStrategy } from '../types';
import { auditApi } from '../utils/auditApi';
import { LeadGroupTag } from './LeadGroupTag';
import {
  Megaphone,
  Search,
  Sparkles,
  Loader2,
  RefreshCw,
  Copy,
  Check,
  Laptop,
  Share2,
  TrendingUp,
  Target,
  AlertTriangle,
  Lightbulb,
  ArrowRight,
  Building2,
  Globe,
  MapPin,
  User,
  CheckCircle2,
  ClipboardList,
  ShieldCheck,
} from 'lucide-react';

interface MarketingViewProps {
  /** Lead id to auto-select (used by the Lead drawer "Marketing Strategy" shortcut). */
  initialLeadId?: string | null;
  /** Called after the initialLeadId has been consumed so the parent can clear it. */
  onConsumedInitialLead?: () => void;
  onSelectLead?: (lead: Lead) => void;
}

const formatWhen = (iso?: string) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const priorityClass = (p: string) =>
  p === 'High'
    ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 border-rose-200 dark:border-rose-900'
    : p === 'Low'
      ? 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300 border-slate-200 dark:border-slate-700'
      : 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 border-amber-200 dark:border-amber-900';

const icpClass = (fit?: string) => {
  const f = (fit || '').toLowerCase();
  if (f === 'high') return 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300';
  if (f === 'low') return 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300';
  return 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300';
};

function strategyToText(leadName: string, s: LeadMarketingStrategy): string {
  const lines: string[] = [`MARKETING STRATEGY — ${leadName}`, ''];
  const pushList = (title: string, items?: string[]) => {
    if (!items || items.length === 0) return;
    lines.push(title);
    items.forEach((it) => lines.push(`- ${it}`));
    lines.push('');
  };

  if (s.snapshot?.summary) {
    lines.push(`SNAPSHOT (ICP Fit: ${s.snapshot.icpFit || '—'}): ${s.snapshot.summary}`, '');
  }
  pushList('PROBLEMS & PAIN POINTS', s.problemsAndPainPoints);
  if (s.positioning) {
    lines.push('POSITIONING');
    if (s.positioning.valueProposition) lines.push(`Value proposition: ${s.positioning.valueProposition}`);
    if (s.positioning.differentiation) lines.push(`Differentiation: ${s.positioning.differentiation}`);
    pushList('Messaging angles', s.positioning.messagingAngles);
    pushList('Customer language', s.positioning.customerLanguage);
  }
  if (s.softwareToSell?.length) {
    lines.push('SOFTWARE TO SELL');
    s.softwareToSell.forEach((sw, i) => {
      lines.push(`${i + 1}. ${sw.name} (${sw.category}) — [${sw.priority}] ${sw.priceBand ? `~${sw.priceBand}` : ''}`);
      if (sw.why) lines.push(`   Why: ${sw.why}`);
      if (sw.pitch) lines.push(`   Pitch: ${sw.pitch}`);
    });
    lines.push('');
  }
  if (s.socialMediaStrategy?.platforms?.length) {
    lines.push('SOCIAL MEDIA STRATEGY');
    if (s.socialMediaStrategy.tone) lines.push(`Tone: ${s.socialMediaStrategy.tone}`);
    s.socialMediaStrategy.platforms.forEach((p) => {
      lines.push(`• ${p.platform} (${p.postingFrequency || 'regular'}): ${p.why}`);
      if (p.contentPillars?.length) lines.push(`   Content pillars: ${p.contentPillars.join(', ')}`);
      if (p.samplePosts?.length) lines.push(`   Sample posts: ${p.samplePosts.join(' | ')}`);
    });
    if (s.socialMediaStrategy.hashtags?.length) lines.push(`Hashtags: ${s.socialMediaStrategy.hashtags.join(' ')}`);
    lines.push('');
  }
  if (s.marketingStrategy) {
    lines.push('MARKETING STRATEGY');
    s.marketingStrategy.channels?.forEach((c) => lines.push(`• ${c.channel}: ${c.tactic}${c.why ? ` — ${c.why}` : ''}`));
    pushList('Local SEO', s.marketingStrategy.localSeo);
    pushList('Campaign ideas', s.marketingStrategy.campaignIdeas);
    if (s.marketingStrategy.adsRecommendation) lines.push(`Ads: ${s.marketingStrategy.adsRecommendation}`);
    pushList('Content ideas', s.marketingStrategy.contentIdeas);
  }
  if (s.objections?.length) {
    lines.push('OBJECTIONS');
    s.objections.forEach((o) => lines.push(`• "${o.objection}" → ${o.response}`));
    lines.push('');
  }
  pushList('PROOF POINTS', s.proofPoints);
  pushList('GOALS', s.goals);
  pushList('NEXT STEPS', s.nextSteps);
  return lines.join('\n');
}

export const MarketingView: React.FC<MarketingViewProps> = ({
  initialLeadId,
  onConsumedInitialLead,
  onSelectLead,
}) => {
  const { leads, updateLead } = useCRM();
  const { can } = useAuth();

  const [leadQuery, setLeadQuery] = useState('');
  const [selectedLeadId, setSelectedLeadId] = useState<string>(initialLeadId || '');
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [localResult, setLocalResult] = useState<{
    leadId: string;
    strategy: LeadMarketingStrategy;
    generatedAt: string;
  } | null>(null);

  // Deep-link from Lead drawer: select the requested lead once.
  useEffect(() => {
    if (initialLeadId) {
      setSelectedLeadId(initialLeadId);
      onConsumedInitialLead?.();
    }
  }, [initialLeadId]);

  useEffect(() => {
    setError(null);
    setCopied(false);
  }, [selectedLeadId]);

  const filteredLeads = useMemo(() => {
    const q = leadQuery.trim().toLowerCase();
    if (!q) return leads;
    return leads.filter(
      (l) =>
        (l.companyName || '').toLowerCase().includes(q) ||
        (l.contactPerson || '').toLowerCase().includes(q) ||
        (l.city || '').toLowerCase().includes(q) ||
        (l.group || '').toLowerCase().includes(q) ||
        (l.mobile || '').includes(q)
    );
  }, [leads, leadQuery]);

  const selectedLead = useMemo(
    () => leads.find((l) => l.id === selectedLeadId) || null,
    [leads, selectedLeadId]
  );

  const optionLeads = useMemo(() => {
    if (selectedLead && !filteredLeads.some((l) => l.id === selectedLead.id)) {
      return [selectedLead, ...filteredLeads];
    }
    return filteredLeads;
  }, [selectedLead, filteredLeads]);

  const strategy: LeadMarketingStrategy | undefined =
    localResult && localResult.leadId === selectedLeadId
      ? localResult.strategy
      : selectedLead?.marketingStrategy;
  const generatedAt: string | undefined =
    localResult && localResult.leadId === selectedLeadId
      ? localResult.generatedAt
      : selectedLead?.marketingStrategyGeneratedAt;

  const handleGenerate = async () => {
    if (!selectedLead || generating) return;
    setGenerating(true);
    setError(null);
    setCopied(false);
    try {
      const res = await auditApi.generateMarketingStrategy(selectedLead);
      setLocalResult({
        leadId: selectedLead.id,
        strategy: res.strategy,
        generatedAt: res.generatedAt,
      });
      // Persist on the lead so it is available next time (best-effort).
      if (can('leads.edit')) {
        try {
          await updateLead(selectedLead.id, {
            marketingStrategy: res.strategy,
            marketingStrategyGeneratedAt: res.generatedAt,
          });
        } catch {
          /* keep locally generated result even if save failed */
        }
      }
    } catch (e: any) {
      setError(e?.message || 'Marketing strategy generate nahi ho payi. Please try again.');
    } finally {
      setGenerating(false);
    }
  };

  const handleCopy = async () => {
    if (!selectedLead || !strategy) return;
    try {
      await navigator.clipboard.writeText(strategyToText(selectedLead.companyName, strategy));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* ignore clipboard errors */
    }
  };

  return (
    <div className="space-y-5 pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Megaphone className="w-5 h-5 text-fuchsia-600" />
            <span>Marketing Strategy</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Select a lead and generate a Hinglish product-marketing plan — software to sell, social media strategy
            and marketing actions (product-marketing skill framework, powered by DeepSeek).
          </p>
        </div>
      </div>

      {/* Lead picker */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs p-4 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={leadQuery}
              onChange={(e) => setLeadQuery(e.target.value)}
              placeholder="Search lead by company, contact, city, group…"
              className="w-full text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/50 pl-9 pr-3 py-2.5 focus:ring-2 focus:ring-fuchsia-500 dark:text-slate-100"
            />
          </div>
          <select
            value={selectedLeadId}
            onChange={(e) => setSelectedLeadId(e.target.value)}
            className="w-full text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-2.5 focus:ring-2 focus:ring-fuchsia-500 dark:text-slate-100"
          >
            <option value="">— Select a lead ({optionLeads.length}) —</option>
            {optionLeads.map((l) => (
              <option key={l.id} value={l.id}>
                {l.companyName}
                {l.contactPerson ? ` — ${l.contactPerson}` : ''}
                {l.city ? ` · ${l.city}` : ''}
                {l.group ? ` · [${l.group}]` : ''}
              </option>
            ))}
          </select>
        </div>

        {selectedLead && (
          <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 p-3.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <Building2 className="w-4 h-4 text-fuchsia-600 shrink-0" />
                <span className="font-bold text-sm text-slate-900 dark:text-slate-100">
                  {selectedLead.companyName}
                </span>
                <LeadGroupTag group={selectedLead.group} size="xs" />
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                  {selectedLead.status}
                </span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-300">
                  {selectedLead.priority}
                </span>
              </div>
              {onSelectLead && (
                <button
                  onClick={() => onSelectLead(selectedLead)}
                  className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                >
                  Open lead
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-[11px] text-slate-600 dark:text-slate-300">
              <span className="flex items-center gap-1.5">
                <User className="w-3.5 h-3.5 text-slate-400" />
                {selectedLead.contactPerson || '—'}
              </span>
              <span className="flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-slate-400" />
                {[selectedLead.city, selectedLead.state].filter(Boolean).join(', ') || '—'}
              </span>
              <span className="flex items-center gap-1.5">
                <Globe className="w-3.5 h-3.5 text-slate-400" />
                {(() => {
                  const w = (selectedLead.website || '').trim();
                  const has = !!w && !['no', 'n', 'na', 'n/a', 'none', 'nil', '-', '--'].includes(w.toLowerCase());
                  return has ? w : 'No website';
                })()}
              </span>
              <span className="truncate">
                {selectedLead.industry || selectedLead.interestedServices?.slice(0, 2).join(', ') || '—'}
              </span>
            </div>
            {selectedLead.requirementNotes && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400 italic">
                Notes: {selectedLead.requirementNotes}
              </p>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-[11px] text-slate-400">
            {selectedLead
              ? generatedAt
                ? `Last generated: ${formatWhen(generatedAt)}`
                : 'Is lead ke liye abhi tak koi strategy generate nahi hui.'
              : 'Pehle ek lead select karein.'}
          </div>
          <div className="flex items-center gap-2">
            {strategy && (
              <button
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copied' : 'Copy strategy'}
              </button>
            )}
            <button
              onClick={handleGenerate}
              disabled={!selectedLead || generating}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-gradient-to-r from-fuchsia-600 to-indigo-600 hover:from-fuchsia-500 hover:to-indigo-500 text-white shadow-md shadow-fuchsia-600/20 transition-all disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              {generating ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : strategy ? (
                <RefreshCw className="w-3.5 h-3.5" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              {generating ? 'Generating… (30-60 sec)' : strategy ? 'Regenerate Strategy' : 'Generate Strategy'}
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/60 text-xs text-rose-700 dark:text-rose-300">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {generating && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-10 text-center space-y-3">
          <Loader2 className="w-8 h-8 animate-spin text-fuchsia-600 mx-auto" />
          <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
            Marketing strategy ban rahi hai…
          </p>
          <p className="text-xs text-slate-400">
            Lead data + software catalog DeepSeek ko bheja ja raha hai. Isme 30–60 seconds lag sakte hain.
          </p>
        </div>
      )}

      {!generating && !selectedLead && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center">
          <Megaphone className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
          <p className="font-bold text-slate-700 dark:text-slate-200">Select a lead to start</p>
          <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
            Upar search karke ya list se lead select karein, phir "Generate Strategy" dabayein. Har lead ki strategy uske
            record me save hogi.
          </p>
        </div>
      )}

      {!generating && selectedLead && strategy && (
        <StrategyResult strategy={strategy} />
      )}
    </div>
  );
};

// ─── Result rendering ───────────────────────────────────────────────────────

const Card: React.FC<{
  icon: React.ReactNode;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}> = ({ icon, title, subtitle, children }) => (
  <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs p-4 sm:p-5">
    <div className="flex items-start gap-2 mb-3">
      <div className="w-8 h-8 rounded-xl bg-fuchsia-50 dark:bg-fuchsia-950/40 text-fuchsia-600 dark:text-fuchsia-400 flex items-center justify-center shrink-0">
        {icon}
      </div>
      <div>
        <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">{title}</h3>
        {subtitle && <p className="text-[11px] text-slate-400">{subtitle}</p>}
      </div>
    </div>
    {children}
  </div>
);

const Bullets: React.FC<{ items?: string[] }> = ({ items }) => {
  if (!items || items.length === 0) return <p className="text-xs text-slate-400 italic">—</p>;
  return (
    <ul className="space-y-1.5">
      {items.map((it, i) => (
        <li key={i} className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
          <span className="w-1.5 h-1.5 rounded-full bg-fuchsia-500 mt-1.5 shrink-0" />
          <span>{it}</span>
        </li>
      ))}
    </ul>
  );
};

const Chips: React.FC<{ items?: string[] }> = ({ items }) => {
  if (!items || items.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((it, i) => (
        <span
          key={i}
          className="text-[10px] font-semibold px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200/70 dark:border-slate-700/60"
        >
          {it}
        </span>
      ))}
    </div>
  );
};

const StrategyResult: React.FC<{ strategy: LeadMarketingStrategy }> = ({ strategy: s }) => {
  return (
    <div className="space-y-4">
      {/* Snapshot */}
      {s.snapshot && (s.snapshot.summary || s.snapshot.segment || s.snapshot.icpFit) && (
        <div className="bg-gradient-to-br from-fuchsia-500/10 via-indigo-500/5 to-blue-500/10 border border-fuchsia-200/70 dark:border-fuchsia-900/50 rounded-2xl p-4 sm:p-5">
          <div className="flex flex-wrap items-center gap-2 mb-1.5">
            <Target className="w-4 h-4 text-fuchsia-600" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Business Snapshot</h3>
            {s.snapshot.icpFit && (
              <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${icpClass(s.snapshot.icpFit)}`}>
                ICP Fit: {s.snapshot.icpFit}
              </span>
            )}
            {s.snapshot.segment && (
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white/70 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                {s.snapshot.segment}
              </span>
            )}
          </div>
          {s.snapshot.summary && (
            <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">{s.snapshot.summary}</p>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Problems & pain points */}
        <Card icon={<AlertTriangle className="w-4 h-4" />} title="Problems & Pain Points">
          <Bullets items={s.problemsAndPainPoints} />
        </Card>

        {/* Positioning */}
        <Card icon={<Target className="w-4 h-4" />} title="Positioning & Messaging">
          {s.positioning?.valueProposition && (
            <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed mb-2">
              <span className="font-bold text-slate-900 dark:text-slate-100">Value proposition: </span>
              {s.positioning.valueProposition}
            </p>
          )}
          {s.positioning?.differentiation && (
            <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed mb-3">
              <span className="font-bold text-slate-900 dark:text-slate-100">Differentiation: </span>
              {s.positioning.differentiation}
            </p>
          )}
          {s.positioning?.messagingAngles?.length ? (
            <div className="mb-3">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                Messaging angles
              </div>
              <Bullets items={s.positioning.messagingAngles} />
            </div>
          ) : null}
          {s.positioning?.customerLanguage?.length ? (
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                Customer language
              </div>
              <Chips items={s.positioning.customerLanguage} />
            </div>
          ) : null}
        </Card>
      </div>

      {/* Software to sell */}
      {s.softwareToSell && s.softwareToSell.length > 0 && (
        <Card
          icon={<Laptop className="w-4 h-4" />}
          title="Software to Sell"
          subtitle="Is lead ko ye software products bech sakte hain — priority order me"
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {s.softwareToSell.map((sw, i) => (
              <div
                key={i}
                className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 p-3.5 space-y-1.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-bold text-xs text-slate-900 dark:text-slate-100">{sw.name}</div>
                    <div className="text-[10px] text-slate-500">{sw.category}</div>
                  </div>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full border shrink-0 ${priorityClass(sw.priority)}`}
                  >
                    {sw.priority}
                  </span>
                </div>
                {sw.why && <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">{sw.why}</p>}
                {sw.pitch && (
                  <p className="text-[11px] text-slate-700 dark:text-slate-200 leading-relaxed bg-white/70 dark:bg-slate-900/60 rounded-lg px-2.5 py-1.5 border border-slate-200/60 dark:border-slate-700/60">
                    <span className="font-bold">Pitch: </span>
                    {sw.pitch}
                  </p>
                )}
                {sw.priceBand && (
                  <div className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                    Price band: {sw.priceBand}
                  </div>
                )}
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Social media strategy */}
      {s.socialMediaStrategy && (s.socialMediaStrategy.platforms?.length || s.socialMediaStrategy.tone) && (
        <Card
          icon={<Share2 className="w-4 h-4" />}
          title="Social Media Strategy"
          subtitle="Kaunse platform, kya content aur kitni frequency"
        >
          {s.socialMediaStrategy.tone && (
            <p className="text-xs text-slate-700 dark:text-slate-200 mb-3">
              <span className="font-bold">Tone: </span>
              {s.socialMediaStrategy.tone}
            </p>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {s.socialMediaStrategy.platforms?.map((p, i) => (
              <div
                key={i}
                className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 p-3.5 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-xs text-slate-900 dark:text-slate-100">{p.platform}</span>
                  {p.postingFrequency && (
                    <span className="text-[10px] font-semibold text-fuchsia-600 dark:text-fuchsia-400">
                      {p.postingFrequency}
                    </span>
                  )}
                </div>
                {p.why && <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">{p.why}</p>}
                {p.contentPillars?.length ? (
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                      Content pillars
                    </div>
                    <Chips items={p.contentPillars} />
                  </div>
                ) : null}
                {p.samplePosts?.length ? (
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                      Sample post ideas
                    </div>
                    <Bullets items={p.samplePosts} />
                  </div>
                ) : null}
              </div>
            ))}
          </div>
          {s.socialMediaStrategy.hashtags?.length ? (
            <div className="mt-3">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">Hashtags</div>
              <Chips items={s.socialMediaStrategy.hashtags} />
            </div>
          ) : null}
        </Card>
      )}

      {/* Marketing strategy */}
      {s.marketingStrategy && (
        <Card
          icon={<TrendingUp className="w-4 h-4" />}
          title="Marketing Strategy"
          subtitle="Channels, local SEO, campaigns aur content plan"
        >
          <div className="space-y-4">
            {s.marketingStrategy.channels?.length ? (
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                  Channels & tactics
                </div>
                <div className="space-y-2">
                  {s.marketingStrategy.channels.map((c, i) => (
                    <div
                      key={i}
                      className="flex flex-col sm:flex-row sm:items-start gap-1 sm:gap-3 text-xs rounded-lg bg-slate-50/60 dark:bg-slate-800/40 border border-slate-200/60 dark:border-slate-800 px-3 py-2"
                    >
                      <span className="font-bold text-slate-900 dark:text-slate-100 sm:w-40 shrink-0">
                        {c.channel}
                      </span>
                      <span className="text-slate-600 dark:text-slate-300 leading-relaxed">
                        {c.tactic}
                        {c.why ? <span className="text-slate-400"> — {c.why}</span> : null}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {s.marketingStrategy.localSeo?.length ? (
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-2 flex items-center gap-1">
                    <Globe className="w-3.5 h-3.5" /> Local SEO
                  </div>
                  <Bullets items={s.marketingStrategy.localSeo} />
                </div>
              ) : null}
              {s.marketingStrategy.campaignIdeas?.length ? (
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-2 flex items-center gap-1">
                    <Lightbulb className="w-3.5 h-3.5" /> Campaign ideas
                  </div>
                  <Bullets items={s.marketingStrategy.campaignIdeas} />
                </div>
              ) : null}
            </div>

            {s.marketingStrategy.adsRecommendation && (
              <div className="rounded-xl bg-amber-50/60 dark:bg-amber-950/20 border border-amber-200/70 dark:border-amber-900/40 p-3 text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
                <span className="font-bold">Ads recommendation: </span>
                {s.marketingStrategy.adsRecommendation}
              </div>
            )}

            {s.marketingStrategy.contentIdeas?.length ? (
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                  Content ideas
                </div>
                <Bullets items={s.marketingStrategy.contentIdeas} />
              </div>
            ) : null}
          </div>
        </Card>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Objections */}
        {s.objections && s.objections.length > 0 && (
          <Card icon={<ShieldCheck className="w-4 h-4" />} title="Objections & Responses">
            <div className="space-y-2.5">
              {s.objections.map((o, i) => (
                <div key={i} className="text-xs rounded-xl bg-slate-50/60 dark:bg-slate-800/40 p-3 border border-slate-200/60 dark:border-slate-800">
                  <div className="font-bold text-slate-900 dark:text-slate-100 mb-1">“{o.objection}”</div>
                  <div className="text-slate-600 dark:text-slate-300 leading-relaxed">{o.response}</div>
                </div>
              ))}
            </div>
          </Card>
        )}

        <div className="space-y-4">
          {s.proofPoints && s.proofPoints.length > 0 && (
            <Card icon={<CheckCircle2 className="w-4 h-4" />} title="Proof Points">
              <Bullets items={s.proofPoints} />
            </Card>
          )}
          {s.goals && s.goals.length > 0 && (
            <Card icon={<Target className="w-4 h-4" />} title="Goals">
              <Bullets items={s.goals} />
            </Card>
          )}
        </div>
      </div>

      {/* Next steps */}
      {s.nextSteps && s.nextSteps.length > 0 && (
        <Card
          icon={<ClipboardList className="w-4 h-4" />}
          title="Next Steps"
          subtitle="Sales team ke liye immediate action plan"
        >
          <ol className="space-y-2">
            {s.nextSteps.map((step, i) => (
              <li key={i} className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                <span className="w-5 h-5 rounded-full bg-fuchsia-100 dark:bg-fuchsia-950/50 text-fuchsia-700 dark:text-fuchsia-300 text-[10px] font-bold flex items-center justify-center shrink-0">
                  {i + 1}
                </span>
                <span className="pt-0.5">{step}</span>
              </li>
            ))}
          </ol>
          <div className="mt-3 flex items-center gap-1.5 text-[10px] text-slate-400">
            <ArrowRight className="w-3 h-3" />
            Strategy lead record me save ho gayi hai — dobara dekhne ke liye yehi lead select karein.
          </div>
        </Card>
      )}
    </div>
  );
};
