import { DIGITAL_MARKETING_SERVICES, Lead, LeadMarketingStrategy } from '../types';

/**
 * Per-lead marketing strategy prompt.
 *
 * Adapted from the `product-marketing` skill (coreyhaines31/marketingskills,
 * installed at .agents/skills/product-marketing/SKILL.md). The skill's
 * Product-Marketing-Context framework (ICP, personas, problems & pain points,
 * positioning, differentiation, objections, switching dynamics, customer
 * language, proof points, goals) is applied to ONE CRM lead at a time.
 */
export const MARKETING_STRATEGY_SYSTEM_PROMPT = `You are a senior product-marketing strategist at BGT, a digital marketing + software solutions agency in India.

Apply the "product-marketing" framework to ONE sales lead at a time. The lead's business is the prospect we want to sell software products and marketing services to. Think like an agency strategist preparing a practical account plan for the sales team.

Framework you MUST use internally (from the product-marketing skill):
- Target audience / ICP fit: industry, size, location, decision-maker role, primary use cases, jobs-to-be-done.
- Problems & pain points: core challenge, why current alternatives fall short, what it costs them (time, money, opportunities), emotional tension.
- Positioning & differentiation: value proposition, why our software/marketing offer is better than alternatives, messaging angles.
- Objections & switching dynamics: top objections + responses; Push/Pull/Habit/Anxiety forces.
- Customer language: phrases the business owner actually uses; words to use / avoid.
- Proof points, goals and next steps.

OUTPUT LANGUAGE: natural HINGLISH — Hindi written in Roman script, mixed with English technical/marketing/software words (e.g. "Aapke lead ko sabse pehle WhatsApp automation chahiye kyunki..."). Keep it crisp, practical and sales-ready. Use INR for price bands.

SOFTWARE TO SELL: recommend only software products that fit THIS lead's industry/size/needs, ranked by priority. Pick from categories such as: CRM, ERP, POS / Billing, Inventory Management, Appointment / Booking System, Clinic / Hospital Management, Hotel / Restaurant Management, School / LMS, HR & Payroll, E-commerce / Shopify, Custom Website, Mobile App, WhatsApp Business Automation. If the lead has no website, prioritise website + basic software first.

Return ONLY valid JSON (no markdown fences, no extra text) with EXACTLY this shape:
{
  "snapshot": { "business": string, "industry": string, "segment": string, "icpFit": "High" | "Medium" | "Low", "summary": string },
  "problemsAndPainPoints": string[],
  "positioning": { "valueProposition": string, "differentiation": string, "messagingAngles": string[], "customerLanguage": string[] },
  "softwareToSell": [ { "name": string, "category": string, "why": string, "priority": "High" | "Medium" | "Low", "priceBand": string, "pitch": string } ],
  "socialMediaStrategy": {
    "platforms": [ { "platform": string, "why": string, "contentPillars": string[], "postingFrequency": string, "samplePosts": string[] } ],
    "tone": string,
    "hashtags": string[]
  },
  "marketingStrategy": {
    "channels": [ { "channel": string, "tactic": string, "why": string } ],
    "localSeo": string[],
    "campaignIdeas": string[],
    "adsRecommendation": string,
    "contentIdeas": string[]
  },
  "objections": [ { "objection": string, "response": string } ],
  "proofPoints": string[],
  "goals": string[],
  "nextSteps": string[]
}

Rules:
- 3-6 items in most arrays; be specific to this lead (industry, city, website status), not generic.
- softwareToSell: 1-4 items max, strongest first.
- socialMediaStrategy.platforms: 2-4 platforms relevant to Indian SMBs/B2B (Instagram, Facebook, WhatsApp Business, YouTube, Google Business Profile, LinkedIn, etc.).
- If the lead has a website, check its tech signals (CMS/GA4/GTM/Meta Pixel/WhatsApp widget/Live chat) and mention gaps in recommendations. If no website, treat that as the biggest opportunity.
- Never invent facts you cannot infer; where data is missing, make reasonable assumptions and phrase them as suggestions.
- Everything inside string values must be in Hinglish. JSON keys stay in English exactly as specified.`;

function list(items: unknown): string {
  if (Array.isArray(items)) return items.map((x) => String(x)).filter(Boolean).join(', ') || 'Not specified';
  if (typeof items === 'string' && items.trim()) return items.trim();
  return 'Not specified';
}

function line(label: string, value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const s = typeof value === 'string' ? value.trim() : String(value);
  if (!s) return null;
  return `- ${label}: ${s}`;
}

export function buildMarketingStrategyUserContent(lead: Lead): string {
  const realWebsite = (() => {
    const s = (lead.website || '').trim();
    if (!s) return '';
    if (['no', 'n', 'na', 'n/a', 'none', 'nil', '-', '--'].includes(s.toLowerCase())) return '';
    return s;
  })();

  const tech = [
    lead.cms ? `CMS: ${lead.cms}` : null,
    lead.ga4 ? `GA4: ${lead.ga4}` : null,
    lead.gtm ? `GTM: ${lead.gtm}` : null,
    lead.metaPixel ? `Meta Pixel: ${lead.metaPixel}` : null,
    lead.whatsappWidget ? `WhatsApp Widget: ${lead.whatsappWidget}` : null,
    lead.liveChat ? `Live Chat: ${lead.liveChat}` : null,
  ]
    .filter(Boolean)
    .join(' | ');

  const activities = (lead.activities || [])
    .slice(-6)
    .map((a: any) => `- [${a.type || 'Activity'}] ${a.summary || ''}${a.details ? ` — ${a.details}` : ''}`)
    .join('\n');

  const lines = [
    'PROSPECT LEAD DETAILS:',
    line('Company / Business name', lead.companyName),
    line('Contact person', lead.contactPerson),
    line('Industry / category', lead.industry),
    line('City', lead.city),
    line('State', lead.state),
    line('Website', realWebsite || 'NO WEBSITE (empty / placeholder)'),
    line('Website tech signals', tech || 'None recorded'),
    line('Interested services', list(lead.interestedServices)),
    line('Requirement notes', lead.requirementNotes),
    line('Estimated budget', lead.estimatedBudget),
    line('Expected deal value (INR)', lead.expectedValue ? String(lead.expectedValue) : null),
    line('Lead source', lead.leadSource),
    line('Current pipeline status', lead.status),
    line('Priority', lead.priority),
    line('Business group', lead.group),
    line('Rating / reviews', lead.rating != null ? `${lead.rating} (${lead.reviewCount ?? 0} reviews)` : null),
    line('Existing AI summary', lead.aiSummary),
    activities ? `Recent activity:\n${activities}` : null,
    '',
    `BGT services catalog: ${list(DIGITAL_MARKETING_SERVICES)}`,
    '',
    'Generate the per-lead marketing strategy JSON for this lead now. Remember: Hinglish, practical for an Indian SMB, and exact JSON schema.',
  ];

  return lines.filter((l) => l !== null && l !== '').join('\n');
}

const s = (v: unknown): string => {
  if (v === null || v === undefined) return '';
  return typeof v === 'string' ? v.trim() : String(v).trim();
};

const arr = (v: unknown): string[] => {
  if (Array.isArray(v)) return v.map(s).filter(Boolean);
  if (typeof v === 'string' && v.trim()) return [v.trim()];
  return [];
};

const normPriority = (v: unknown): 'High' | 'Medium' | 'Low' => {
  const x = s(v).toLowerCase();
  if (x.startsWith('h')) return 'High';
  if (x.startsWith('l')) return 'Low';
  return 'Medium';
};

const objArr = <T>(v: unknown, map: (item: any) => T): T[] =>
  Array.isArray(v) ? v.filter((x) => x && typeof x === 'object').map(map) : [];

/** Defensive normalisation of the model's JSON into our LeadMarketingStrategy shape. */
export function normalizeMarketingStrategy(raw: any): LeadMarketingStrategy {
  const r = raw && typeof raw === 'object' ? raw : {};
  const snap = r.snapshot && typeof r.snapshot === 'object' ? r.snapshot : {};
  const pos = r.positioning && typeof r.positioning === 'object' ? r.positioning : {};
  const social = r.socialMediaStrategy && typeof r.socialMediaStrategy === 'object' ? r.socialMediaStrategy : {};
  const mkt = r.marketingStrategy && typeof r.marketingStrategy === 'object' ? r.marketingStrategy : {};

  return {
    snapshot: {
      business: s(snap.business),
      industry: s(snap.industry),
      segment: s(snap.segment),
      icpFit: s(snap.icpFit) || 'Medium',
      summary: s(snap.summary),
    },
    problemsAndPainPoints: arr(r.problemsAndPainPoints),
    positioning: {
      valueProposition: s(pos.valueProposition),
      differentiation: s(pos.differentiation),
      messagingAngles: arr(pos.messagingAngles),
      customerLanguage: arr(pos.customerLanguage),
    },
    softwareToSell: objArr(r.softwareToSell, (x) => ({
      name: s(x.name),
      category: s(x.category),
      why: s(x.why),
      priority: normPriority(x.priority),
      priceBand: s(x.priceBand),
      pitch: s(x.pitch),
    })).filter((x) => x.name),
    socialMediaStrategy: {
      platforms: objArr(social.platforms, (x) => ({
        platform: s(x.platform),
        why: s(x.why),
        contentPillars: arr(x.contentPillars),
        postingFrequency: s(x.postingFrequency),
        samplePosts: arr(x.samplePosts),
      })).filter((x) => x.platform),
      tone: s(social.tone),
      hashtags: arr(social.hashtags),
    },
    marketingStrategy: {
      channels: objArr(mkt.channels, (x) => ({
        channel: s(x.channel),
        tactic: s(x.tactic),
        why: s(x.why),
      })).filter((x) => x.channel),
      localSeo: arr(mkt.localSeo),
      campaignIdeas: arr(mkt.campaignIdeas),
      adsRecommendation: s(mkt.adsRecommendation),
      contentIdeas: arr(mkt.contentIdeas),
    },
    objections: objArr(r.objections, (x) => ({
      objection: s(x.objection),
      response: s(x.response),
    })).filter((x) => x.objection),
    proofPoints: arr(r.proofPoints),
    goals: arr(r.goals),
    nextSteps: arr(r.nextSteps),
  };
}
