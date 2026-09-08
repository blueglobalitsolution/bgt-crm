import { Router, Request, Response } from 'express';
import multer from 'multer';
import { GoogleGenAI } from '@google/genai';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { requireAuth } from '../middleware/auth';
import { listServerLeads } from '../database/repository';
import { callDeepSeekJSON } from '../src/utils/deepseek';

const router = Router();

router.use(requireAuth);

// In-memory upload: max 8MB, images only.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype?.startsWith('image/')) cb(null, true);
    else cb(new Error('Only image files are allowed') as any);
  },
});

function cleanStr(v: unknown): string | undefined {
  if (v === null || v === undefined) return undefined;
  const s = String(v).trim();
  return s.length ? s : undefined;
}

function cleanNum(v: unknown): number | undefined {
  if (v === null || v === undefined) return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}

// Normalize a raw number/string like "919876543210" or "+91 98765 43210"
function toMobile(v: unknown): string | undefined {
  const s = cleanStr(v);
  if (!s) return undefined;
  const digits = s.replace(/\D/g, '');
  if (digits.length === 10) return digits;
  return s.replace(/[^\d+]/g, '') || undefined;
}

function parseJsonResponse(text: string): Record<string, any> | null {
  const cleaned = (text || '').trim().replace(/^```(?:json)?/i, '').replace(/```$/i, '').trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

// ─── Extract from an uploaded image using Gemini vision ─────────────────────
const uploadImage = upload.single('file');

function uploadImageWrapper(req: Request, res: Response, next: any) {
  uploadImage(req, res, (err: any) => {
    if (err) {
      const msg = err?.message?.startsWith('Only image') ? 'Only image files are allowed.' : 'Image upload failed.';
      return res.status(400).json({ error: msg });
    }
    next();
  });
}

router.post('/extract-from-image', uploadImageWrapper, async (req: Request, res: Response) => {
  try {
    const file = req.file;
    if (!file) return res.status(400).json({ error: 'No image file was uploaded.' });

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return res.status(500).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const base64 = file.buffer.toString('base64');
    const prompt = `You are an expert business-data extraction assistant for a CRM used by a digital marketing agency.
Extract every piece of business information visible in this image (business card, storefront, menu, poster, letterhead, etc.).

Return ONLY a JSON object with these fields (use empty string / omit fields that are not present):
- companyName: the business name
- contactPerson: any person's name found (owner / manager / sales contact)
- mobile: primary phone number, digits only (10-digit Indian numbers should be kept as-is; others keep country code + digits)
- whatsapp: whatsapp number if visibly different from mobile
- email: email address
- website: website URL
- address: full street address if present
- city: city name
- state: state name
- industry: the business category / industry type
- confidence: integer 0-100 estimating how reliably the information was extracted

Do not invent information. If a field is not visible, omit it.`;

    const response = await ai.models.generateContent({
      model: 'gemini-3.6-flash',
      contents: [
        { role: 'user', parts: [{ text: prompt }, { inlineData: { mimeType: file.mimetype, data: base64 } }] },
      ],
      config: { temperature: 0.1 },
    });

    const parsed = parseJsonResponse(response.text || '');
    if (!parsed) {
      return res.status(422).json({ error: 'The AI could not interpret this image. Try a clearer photo.' });
    }

    res.json({
      companyName: cleanStr(parsed.companyName),
      contactPerson: cleanStr(parsed.contactPerson),
      mobile: toMobile(parsed.mobile),
      whatsapp: toMobile(parsed.whatsapp),
      email: cleanStr(parsed.email),
      website: cleanStr(parsed.website),
      address: cleanStr(parsed.address),
      city: cleanStr(parsed.city),
      state: cleanStr(parsed.state),
      industry: cleanStr(parsed.industry),
      rating: cleanNum(parsed.rating),
      reviewCount: cleanNum(parsed.reviewCount),
      confidence: cleanNum(parsed.confidence) ?? 60,
      source: 'image',
    });
  } catch (err: any) {
    console.error('business-intel image extraction error:', err);
    res.status(500).json({ error: 'Failed to extract business info from image', message: err?.message });
  }
});

// ─── Resolve a Google Maps / My Business URL via the Places API ─────────────

/** Follow redirects (e.g. maps.app.goo.gl short links) to the final URL. */
async function resolveRedirects(raw: string): Promise<string> {
  try {
    const res = await fetch(raw, { method: 'GET', redirect: 'follow', signal: AbortSignal.timeout(10000) });
    if (res.url && /^https?:\/\//i.test(res.url)) return res.url;
    return raw;
  } catch {
    return raw;
  }
}

const COORDS_PATTERN = /^[-+]?\d{1,2}(?:\.\d+)?\s*,\s*[-+]?\d{1,3}(?:\.\d+)?$/;

function looksLikeCoordinates(value: string): boolean {
  return COORDS_PATTERN.test((value || '').trim());
}

function parseMapsUrl(raw: string): { placeId?: string; query?: string; lat?: number; lng?: number } {
  const url = raw.trim();
  const out: { placeId?: string; query?: string; lat?: number; lng?: number } = {};

  // place_id:ChIJ... query param
  const pid = url.match(/place_id:([^&]+)/i)?.[1];
  if (pid) {
    out.placeId = decodeURIComponent(pid);
    return out;
  }

  // Coordinates from "@lat,lng"
  const coords = url.match(/@(-?[\d.]+),(-?[\d.]+)/);
  if (coords) {
    out.lat = Number(coords[1]);
    out.lng = Number(coords[2]);
  } else {
    // Coordinates in the path: /place/<lat>,<lng>
    const pathCoords = url.match(/\/place\/(-?[\d.]+),(-?[\d.]+)/);
    if (pathCoords) {
      out.lat = Number(pathCoords[1]);
      out.lng = Number(pathCoords[2]);
    }
  }

  // Query param "?q=..."
  const q = new URL(url, 'https://google.com').searchParams.get('q');
  if (q && !q.startsWith('place_id:')) {
    out.query = q;
    return out;
  }

  // /place/<Business+Name> slug
  const slug = url.match(/\/place\/([^/?]+)/i)?.[1];
  if (slug) {
    const name = decodeURIComponent(slug).replace(/[+_-]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (name && !looksLikeCoordinates(name)) {
      out.query = name;
    }
  }

  return out;
}

/** Google sometimes bot-blocks share links with a /sorry page; the real target lives in `continue`. */
function recoverFromGoogleBlock(raw: string): { url?: string; name?: string } {
  try {
    const u = new URL(raw);
    const host = u.hostname.replace(/^www\./i, '');
    if (!/^google\.com$/i.test(host) && !host.endsWith('.google.com')) return {};
    if (!/\/sorry\//i.test(u.pathname)) return {};
    const cont = u.searchParams.get('continue');
    if (!cont) return {};
    const target = new URL(cont);
    if (/\/maps\//i.test(target.pathname)) {
      return { url: cont };
    }
    const q = target.searchParams.get('q');
    if (q) {
      const name = q.replace(/\|.*$/, '').trim() || q.trim();
      if (name && !looksLikeCoordinates(name)) return { name };
    }
    return {};
  } catch {
    return {};
  }
}

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

const NON_BUSINESS_DOMAINS = new Set([
  'google.com',
  'google.co.in',
  'google.com.hk',
  'share.google',
  'share.google.com',
  'goo.gl',
  'g.co',
  'youtube.com',
  'm.youtube.com',
  'youtu.be',
  'facebook.com',
  'instagram.com',
  'linkedin.com',
  'twitter.com',
  'x.com',
  'pinterest.com',
  'pinterest.ca',
  'tiktok.com',
  'whatsapp.com',
  'wa.me',
  't.me',
  'maps.google.com',
  'play.google.com',
  'support.google.com',
  'developers.google.com',
  'gstatic.com',
  'googleusercontent.com',
  'ggpht.com',
  'w3.org',
  'schema.org',
  'github.com',
]);

function hostnameOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./i, '');
  } catch {
    return '';
  }
}

/** Find existing leads that likely match the resolved business (name/phone). */
function findDuplicateLeads(info: Record<string, any>): any[] {
  const leads = listServerLeads();
  const name = cleanStr(info.companyName)?.toLowerCase();
  const mobile = cleanStr(info.mobile)?.replace(/\D/g, '');
  if (!name && !mobile) return [];
  return leads
    .filter((l: any) => {
      if (!l) return false;
      const lName = cleanStr(l.companyName)?.toLowerCase();
      const lMobile = cleanStr(l.mobile)?.replace(/\D/g, '');
      if (name && lName && lName === name) return true;
      if (mobile && lMobile && mobile.length >= 8 && lMobile === mobile) return true;
      return false;
    })
    .slice(0, 5)
    .map((l: any) => ({
      id: l.id,
      companyName: l.companyName,
      contactPerson: l.contactPerson,
      mobile: l.mobile,
      email: l.email,
      status: l.status,
      createdAt: l.createdAt,
    }));
}

function resolvePythonCommand(): string {
  if (process.env.PYTHON_BIN) return process.env.PYTHON_BIN;
  // Prefer the project's virtualenv if present (it carries httpx/playwright).
  const venvPython =
    process.platform === 'win32'
      ? path.join(process.cwd(), '.venv', 'Scripts', 'python.exe')
      : path.join(process.cwd(), '.venv', 'bin', 'python');
  try {
    if (existsSync(venvPython)) return venvPython;
  } catch {
    /* fall back to system python */
  }
  return process.platform === 'win32' ? 'python' : 'python3';
}

/** Run `python -m audit_worker.gmb <url> <nameHint>` and resolve the JSON it prints. */
function runGmbWorker(url: string, nameHint = ''): Promise<any> {
  return new Promise((resolve) => {
    const args = ['-m', 'audit_worker.gmb', url];
    if (nameHint) args.push(nameHint);
    const child = spawn(resolvePythonCommand(), args, {
      cwd: process.cwd(),
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, PYTHONUNBUFFERED: '1' },
    });

    let stdout = '';
    let stderr = '';
    child.stdout?.on('data', (d) => (stdout += d.toString()));
    child.stderr?.on('data', (d) => (stderr += d.toString()));

    const timer = setTimeout(() => {
      try {
        child.kill();
      } catch {
        /* ignore */
      }
    }, 75000);

    child.on('error', () => {
      clearTimeout(timer);
      resolve({ error: stderr.slice(0, 300) || 'Failed to start GMB worker' });
    });
    child.on('exit', (code) => {
      clearTimeout(timer);
      try {
        const parsed = JSON.parse(stdout.trim().split('\n').pop() || '{}');
        resolve(parsed);
      } catch {
        resolve({ error: stderr.slice(0, 300) || `Worker exited with code ${code}` });
      }
    });
  });
}

// ─── POST /api/business-intel/extract ───────────────────────────────────────

router.post('/extract', async (req: Request, res: Response) => {
  try {
    const { url } = req.body || {};
    if (!url || typeof url !== 'string' || !url.trim()) {
      return res.status(400).json({ error: 'A Google Maps / website / share link is required.' });
    }

    if (!process.env.DEEPSEEK_API_KEY) {
      return res.status(500).json({ error: 'DEEPSEEK_API_KEY is not configured on the server.' });
    }

    // Short links (maps.app.goo.gl, share.google, etc.) need to be unshortened first.
    const resolved0 = await resolveRedirects(url);

    // Google bot-blocks some share links (share.google/...) with a /sorry page,
    // but the real target (and business name) is recoverable from `continue`.
    const recovered = recoverFromGoogleBlock(resolved0);
    const blockedName = recovered.name || '';
    const resolvedUrl = recovered.url || resolved0;

    const parsed = parseMapsUrl(resolvedUrl);
    const nameFromSlug = parsed.query || '';
    const coordsLine = parsed.lat !== undefined && parsed.lng !== undefined ? `${parsed.lat}, ${parsed.lng}` : '';

    // A Google Maps URL with no business name and no place_id is a dropped pin —
    // there is nothing to extract. Give the user a clear, actionable error.
    if (
      !blockedName &&
      /google\.com\/maps/i.test(resolvedUrl) &&
      !nameFromSlug &&
      !parsed.placeId
    ) {
      return res.status(422).json({
        error:
          'This looks like a Google Maps dropped-pin link with no business listing. ' +
          'Please copy the link from the business listing (Share → Copy link) or paste the business website URL directly.',
      });
    }

    // Business name from a Google Search / share URL (?q=Business+Name).
    let nameHint = blockedName || nameFromSlug;
    if (nameHint && looksLikeCoordinates(nameHint)) nameHint = '';
    if (!nameHint) {
      try {
        const q = new URL(resolvedUrl).searchParams.get('q');
        if (q && !q.startsWith('place_id:')) nameHint = q;
      } catch {
        /* ignore */
      }
    }
    if (nameHint && looksLikeCoordinates(nameHint)) nameHint = '';

    // If Google blocked the share link but leaked the business name, point the
    // worker at a Google Maps place URL so it can render the business panel.
    let workerResolvedUrl = resolvedUrl;
    if (blockedName && !/google\.com\/maps/i.test(resolvedUrl)) {
      workerResolvedUrl = `https://www.google.com/maps/place/?q=${encodeURIComponent(blockedName)}`;
    }

    if (/\/sorry\//i.test(workerResolvedUrl)) {
      return res.status(422).json({
        error:
          'Google blocked this share link lookup. Please paste the business website URL directly, ' +
          'or copy the link from the business listing on Google Maps.',
      });
    }

    // Aggregation pipeline: search DDG for real sources, fetch the business
    // website + aggregator pages, extract phones/emails/social links.
    const worker = await runGmbWorker(workerResolvedUrl, nameHint);
    if (worker.error) {
      console.error('GMB worker error:', worker.error);
    }

    const nameAddress = worker.name_address || '';
    const websiteUrl = worker.website_url || '';
    const websiteText = worker.website_text || '';
    const phones = Array.isArray(worker.phones) ? worker.phones : [];
    const emails = Array.isArray(worker.emails) ? worker.emails : [];
    const socialLinks = Array.isArray(worker.social_links) ? worker.social_links : [];
    const sources = Array.isArray(worker.sources) ? worker.sources : [];

    const systemPrompt = `You are a business-data extraction assistant for a CRM used by a digital marketing agency.
Extract business information from the Google Maps / My Business page, its website and business directories provided.
Return ONLY a JSON object with these fields (use empty string / omit fields that are not present):
- companyName: the business name (use "Name from URL" / "Name & address" as the strongest hint)
- contactPerson: any person's name found (owner / manager / sales contact / doctor / director)
- mobile: primary phone number, digits only (10-digit Indian numbers kept as-is; others keep country code + digits)
- whatsapp: whatsapp number if visibly different from mobile
- email: email address (prefer the business email over the business website)
- website: website URL
- address: full street address
- city: city name
- state: state name
- industry: the business category / industry type
- rating: numeric rating (e.g. 4.5) if present
- reviewCount: number of reviews if present
- socialMediaLinks: array of social profile URLs (facebook/instagram/linkedin/youtube/twitter/whatsapp)
- services: array of the business services / products / specialties
- confidence: integer 0-100 estimating how reliably the information was extracted

Do not invent information. If a field is not present, omit it.`;

    const userContent = [
      `Resolved URL: ${workerResolvedUrl}`,
      nameHint ? `Name from URL: ${nameHint}` : null,
      coordsLine ? `Coordinates: ${coordsLine}` : null,
      nameAddress ? `Name & address: ${nameAddress}` : null,
      websiteUrl ? `Website found: ${websiteUrl}` : null,
      phones.length ? `Phones found: ${phones.join(' | ')}` : null,
      emails.length ? `Emails found: ${emails.join(' | ')}` : null,
      socialLinks.length ? `Social links found: ${socialLinks.join(' | ')}` : null,
      ...sources.map((s: any) => (s.text ? `--- Source (${s.kind}) ${s.url} ---\n${String(s.text).slice(0, 6000)}` : null)),
    ]
      .filter(Boolean)
      .join('\n\n');

    const parsedJson = await callDeepSeekJSON(systemPrompt, userContent);

    if (!parsedJson) {
      return res.status(502).json({ error: 'DeepSeek could not interpret this business link.' });
    }

    // Clean the company name: keep the leading business-name part, drop
    // trailing area/city tokens (e.g. "Jay Imaging Centre, Raiya Chokdi, Rajkot"
    // -> "Jay Imaging Centre").
    const cleanName = (raw?: string) => {
      const parts = (raw || '').split(',').map((s) => s.trim()).filter(Boolean);
      return parts[0] || raw || '';
    };

    const pickPhone = (): string | undefined => {
      const p = cleanStr(parsedJson.mobile);
      if (p) return toMobile(p);
      // fall back to the first phone the worker found (prefer 10-digit Indian)
      const ten = phones.find((x: string) => x.replace(/\D/g, '').length === 10);
      return toMobile(ten || phones[0]);
    };

    const socialMediaLinks = Array.isArray(parsedJson.socialMediaLinks) ? parsedJson.socialMediaLinks : socialLinks;

    // Map flat social links into the object shape the UI also supports.
    const socialMedia = {
      instagram: socialMediaLinks.find((s: string) => /instagram\.com|instagr\.am/i.test(s)),
      facebook: socialMediaLinks.find((s: string) => /facebook\.com|fb\.com/i.test(s)),
      linkedin: socialMediaLinks.find((s: string) => /linkedin\.com/i.test(s)),
      youtube: socialMediaLinks.find((s: string) => /youtube\.com|youtu\.be/i.test(s)),
      twitter: socialMediaLinks.find((s: string) => /twitter\.com|t\.co/i.test(s)),
      whatsapp: socialMediaLinks.find((s: string) => /wa\.me|whatsapp\.com/i.test(s)),
    };

    const result = {
      companyName: cleanStr(parsedJson.companyName) ? cleanName(cleanStr(parsedJson.companyName)) : cleanName(nameHint || nameAddress) || undefined,
      contactPerson: cleanStr(parsedJson.contactPerson),
      mobile: pickPhone(),
      whatsapp: toMobile(parsedJson.whatsapp),
      email: cleanStr(parsedJson.email) || emails[0] || undefined,
      website: cleanStr(parsedJson.website) || cleanStr(websiteUrl) || undefined,
      address: cleanStr(parsedJson.address),
      city: cleanStr(parsedJson.city),
      state: cleanStr(parsedJson.state),
      industry: cleanStr(parsedJson.industry),
      rating: cleanNum(parsedJson.rating),
      reviewCount: cleanNum(parsedJson.reviewCount),
      socialMediaLinks,
      services: Array.isArray(parsedJson.services) ? parsedJson.services : [],
      socialMedia,
      confidence: cleanNum(parsedJson.confidence) ?? (cleanStr(parsedJson.address) || cleanStr(parsedJson.mobile) ? 70 : 45),
      source: 'gmb' as const,
      placeId: cleanStr(parsedJson.placeId),
      lat: parsed.lat,
      lng: parsed.lng,
    };

    const duplicates = findDuplicateLeads(result);
    res.json({ ...result, duplicates });
  } catch (err: any) {
    console.error('business-intel deepseek extraction error:', err);
    const status = err?.status || 500;
    const message =
      status === 400
        ? err?.message || 'A Google Maps / website / share link is required.'
        : status === 422
          ? err?.message || 'Could not resolve a business website from this link.'
          : status === 502
            ? err?.message || 'The AI extraction service failed. Please try again.'
            : 'Failed to extract business information. Please try again.';
    res.status(status).json({ error: message });
  }
});

export { router as businessIntelRouter };
