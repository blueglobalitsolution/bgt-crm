import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { callDeepSeekText, callDeepSeekJSON } from './src/utils/deepseek';
import { requireAuth } from './middleware/auth';
import {
  MARKETING_STRATEGY_SYSTEM_PROMPT,
  buildMarketingStrategyUserContent,
  normalizeMarketingStrategy,
} from './src/server/marketingPrompt';
import { auditRouter, seedWebsitesFromLeads } from './routes/audit';
import { datacenterRouter } from './routes/datacenter';
import { usersRouter } from './routes/users';
import { leadsRouter } from './routes/leads';
import { adminRouter } from './routes/admin';
import { clientsRouter } from './routes/clients';
import { followupsRouter } from './routes/followups';
import { businessIntelRouter } from './routes/business-intel';
import { labelsRouter } from './routes/labels';
import { seedDefaultData, sweepOrphanedAudits, backupDatabase, seedClientsFromWonLeads, seedClientSubscriptions, migrateLegacyStatuses, seedDefaultLabels } from './database/repository';
import { getDb } from './database/db';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 8000;

  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true, limit: '10mb' }));

  // Initialize SQLite + seed websites from sample leads (idempotent)
  const seeded = seedWebsitesFromLeads();
  if (seeded > 0) {
    console.log(`Website Audit: created ${seeded} website record(s) from leads.`);
  }

  // Seed default designations + default admin user on first run
  seedDefaultData();
  console.log('Users & roles: initialized.');

  // Mark audits orphaned by a previous crash/restart as failed
  const swept = sweepOrphanedAudits();
  if (swept > 0) {
    console.log(`Audit sweeper: marked ${swept} orphaned audit(s) as failed.`);
  }

  // One-time migration: legacy 'Follow-up' status -> 'Contacted'
  const statusMigrated = migrateLegacyStatuses();
  if (statusMigrated > 0) {
    console.log(`Lead statuses: migrated ${statusMigrated} legacy 'Follow-up' lead(s) to 'Contacted'.`);
  }

  // One-time migration: create client records for existing Won leads
  const clientsSeeded = seedClientsFromWonLeads();
  if (clientsSeeded > 0) {
    console.log(`Clients: created ${clientsSeeded} client record(s) from Won leads.`);
  }

  // One-time migration: create subscriptions from existing client retainer/contract data
  const subsSeeded = seedClientSubscriptions();
  if (subsSeeded > 0) {
    console.log(`Subscriptions: created ${subsSeeded} subscription row(s) from client data.`);
  }

  // Keep the SQLite WAL small and the connection warm so reads never stall
  // on the first request (the mobile follow-ups endpoint is hit frequently).
  const keepWarm = () => {
    try {
      const db = getDb();
      db.prepare('SELECT 1').get();
      db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
    } catch {
      /* ignore */
    }
  };
  keepWarm();
  setInterval(keepWarm, 15000).unref?.();

  // Users / roles / login API (mounted FIRST so the public login route is reachable)
  app.use('/api', usersRouter);

  // Public follow-ups API (for the mobile app notification sync).
  // MUST be mounted before routers with a blanket requireAuth (audit/leads/etc.)
  // so the endpoint stays publicly reachable.
  app.use('/api', followupsRouter);

  // Website Audit Engine API
  app.use('/api', auditRouter);

  // Datacenter (deleted-lead archive) API
  app.use('/api', datacenterRouter);

  // Shared leads API
  app.use('/api', leadsRouter);

  // Clients (converted leads) API
  app.use('/api', clientsRouter);

  // Admin ops (backup)
  app.use('/api', adminRouter);

  // Business intelligence (OCR image extraction + Google Maps / GMB resolution)
  app.use('/api/business-intel', businessIntelRouter);

  // Lead labels (WhatsApp-style colored tags)
  app.use('/api', labelsRouter);

  // Seed default lead labels (idempotent)
  const labelsSeeded = seedDefaultLabels();
  if (labelsSeeded > 0) {
    console.log(`Lead labels: created ${labelsSeeded} default label(s).`);
  }

  // API Health Endpoint
  app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  // AI Endpoint 1: Lead Summary Generator
  app.post('/api/ai/lead-summary', async (req, res) => {
    try {
      const { lead } = req.body;
      if (!lead) {
        return res.status(400).json({ error: 'Lead data is required' });
      }

      if (!process.env.DEEPSEEK_API_KEY) {
        return res.status(500).json({ error: 'DEEPSEEK_API_KEY is not configured on the server.' });
      }
      const services = Array.isArray(lead.interestedServices)
        ? lead.interestedServices.join(', ')
        : lead.interestedServices || 'Digital Marketing Services';

      const activityContext = Array.isArray(lead.activities) && lead.activities.length > 0
        ? lead.activities.map((a: any) => `- ${a.timestamp?.slice(0,10)} [${a.type}]: ${a.summary} (${a.details || ''})`).join('\n')
        : 'No previous activities recorded.';

      const prompt = `
You are an expert sales manager at a Digital Marketing Agency ("BGT CRM").
Analyze the following lead details and generate a concise, actionable 2-3 sentence executive summary for the sales representative.

Lead Information:
- Company Name: ${lead.companyName || 'Unknown'}
- Contact Person: ${lead.contactPerson || 'N/A'}
- Industry: ${lead.industry || 'Not specified'}
- Interested Services: ${services}
- Current Status: ${lead.status || 'New'}
- Lead Priority: ${lead.priority || 'Warm'}
- Estimated Budget: ${lead.estimatedBudget || 'Not specified'}
- Customer Requirement Notes: "${lead.requirementNotes || 'No specific notes.'}"

Recent Activity Timeline:
${activityContext}

Instructions:
1. Briefly state what the customer needs and their potential value or urgency.
2. Provide a clear, immediate next step recommendation (e.g. "Send revised quotation with case studies", "Schedule a quick phone call").
3. Keep the tone sharp, professional, direct, and under 70 words. Do not use generic filler words.
`;

      const text = await callDeepSeekText(
        'You are a CRM AI Sales Assistant providing quick executive lead summaries.',
        prompt,
        0.3
      );

      if (!text) {
        return res.status(502).json({ error: 'DeepSeek could not generate a lead summary. Please try again.' });
      }
      return res.json({ summary: text });
    } catch (err: any) {
      console.error('Error generating AI lead summary:', err);
      return res.status(500).json({
        error: 'Failed to generate AI summary',
        message: err?.message || 'Server error',
      });
    }
  });

  // AI Endpoint 2: Generate Personalized WhatsApp / Email Followup Script
  app.post('/api/ai/followup-script', async (req, res) => {
    try {
      const { lead, channel = 'WhatsApp' } = req.body;
      if (!lead) {
        return res.status(400).json({ error: 'Lead data is required' });
      }

      if (!process.env.DEEPSEEK_API_KEY) {
        return res.status(500).json({ error: 'DEEPSEEK_API_KEY is not configured on the server.' });
      }
      const services = Array.isArray(lead.interestedServices)
        ? lead.interestedServices.join(' and ')
        : lead.interestedServices || 'Digital Marketing';

      const prompt = `
Generate a friendly, high-converting ${channel} message draft for a client lead.

Client Details:
- Contact Name: ${lead.contactPerson || 'Client'}
- Company: ${lead.companyName}
- Services of Interest: ${services}
- Notes: ${lead.requirementNotes || 'Follow up regarding digital marketing inquiry.'}
- Sender Agency: BGT Digital Marketing CRM Team

Format guidelines for ${channel}:
${channel === 'WhatsApp' ? '- Short, engaging, polite, 3-4 lines max, with professional emojis.' : '- Professional email layout with Subject line and body.'}
`;

      const text = await callDeepSeekText(
        'You are a CRM AI Sales Assistant writing outreach messages for leads.',
        prompt,
        0.5
      );

      if (!text) {
        return res.status(502).json({ error: 'DeepSeek could not generate a follow-up script. Please try again.' });
      }
      return res.json({ script: text });
    } catch (err: any) {
      console.error('Error generating followup script:', err);
      return res.status(500).json({ error: 'Failed to generate script' });
    }
  });

  // AI Endpoint 3: Per-lead Product Marketing Strategy (DeepSeek + product-marketing skill framework)
  app.post('/api/ai/marketing-strategy', requireAuth, async (req, res) => {
    try {
      const { lead } = req.body || {};
      if (!lead || typeof lead !== 'object' || !lead.companyName) {
        return res.status(400).json({ error: 'Lead data with a company name is required' });
      }
      if (!process.env.DEEPSEEK_API_KEY) {
        return res.status(500).json({ error: 'DEEPSEEK_API_KEY is not configured on the server.' });
      }

      const raw = await callDeepSeekJSON(
        MARKETING_STRATEGY_SYSTEM_PROMPT,
        buildMarketingStrategyUserContent(lead)
      );
      if (!raw) {
        return res.status(502).json({ error: 'DeepSeek could not generate a marketing strategy. Please try again.' });
      }

      const strategy = normalizeMarketingStrategy(raw);
      return res.json({ strategy, generatedAt: new Date().toISOString() });
    } catch (err: any) {
      console.error('Error generating marketing strategy:', err);
      return res.status(500).json({
        error: 'Failed to generate marketing strategy',
        message: err?.message || 'Server error',
      });
    }
  });

  // Vite middleware in development
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);

    // Two scheduled SQLite backups per day (server-local time). Scheduling happens
    // only after a successful bind so a failing/crash-looping start never writes a snapshot.
    const scheduleDailyBackup = (hhmm: string) => {
      const [hours, minutes] = hhmm.split(':').map(Number);
      const now = new Date();
      const next = new Date();
      next.setHours(hours, minutes, 0, 0);
      if (next.getTime() <= now.getTime()) next.setDate(next.getDate() + 1);
      const delay = next.getTime() - now.getTime();
      setTimeout(() => {
        const dest = backupDatabase();
        if (dest) console.log(`Scheduled database backup created: ${dest}`);
        scheduleDailyBackup(hhmm);
      }, delay).unref?.();
    };
    scheduleDailyBackup('11:00');
    scheduleDailyBackup('18:00');
  });
}

startServer();
