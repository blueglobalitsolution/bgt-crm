import { Router, Request, Response } from 'express';
import {
  listLabels,
  createLabel,
  updateLabel,
  deleteLabel,
  clearLabelFromLeads,
  getLabel,
  labelUsingColor,
  labelUsingName,
} from '../database/repository';
import { requireAuth, requirePerm } from '../middleware/auth';

const router = Router();

router.use(requireAuth);

function cleanName(v: unknown): string {
  return String(v ?? '').trim().slice(0, 60);
}

function cleanColor(v: unknown): string {
  const s = String(v ?? '').trim();
  return /^#[0-9a-fA-F]{6}$/.test(s) ? s.toLowerCase() : '#0a84ff';
}

router.get('/labels', (req: Request, res: Response) => {
  res.json({ labels: listLabels() });
});

router.post('/labels', requirePerm('settings.manage'), (req: Request, res: Response) => {
  const { name, color } = req.body || {};
  const clean = cleanName(name);
  if (!clean) return res.status(400).json({ error: 'Label name is required' });

  const dupName = labelUsingName(clean);
  if (dupName) return res.status(400).json({ error: `A label named "${dupName.name}" already exists.` });

  const colorHex = cleanColor(color);
  const dupColor = labelUsingColor(colorHex);
  if (dupColor) {
    return res.status(400).json({ error: `Color is already used by label "${dupColor.name}". Please pick a different color.` });
  }

  const label = createLabel(clean, colorHex);
  res.status(201).json({ ok: true, label });
});

router.put('/labels/:id', requirePerm('settings.manage'), (req: Request, res: Response) => {
  const { name, color } = req.body || {};
  const clean = cleanName(name);
  if (!clean) return res.status(400).json({ error: 'Label name is required' });

  const existing = getLabel(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Label not found' });

  const dupName = labelUsingName(clean, req.params.id);
  if (dupName) return res.status(400).json({ error: `A label named "${dupName.name}" already exists.` });

  const colorHex = cleanColor(color);
  const dupColor = labelUsingColor(colorHex, req.params.id);
  if (dupColor) {
    return res.status(400).json({ error: `Color is already used by label "${dupColor.name}". Please pick a different color.` });
  }

  const label = updateLabel(req.params.id, clean, colorHex);
  res.json({ ok: true, label });
});

router.delete('/labels/:id', requirePerm('settings.manage'), (req: Request, res: Response) => {
  clearLabelFromLeads(req.params.id);
  deleteLabel(req.params.id);
  res.json({ ok: true });
});

export { router as labelsRouter };
