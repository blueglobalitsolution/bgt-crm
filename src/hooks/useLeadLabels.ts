import { useState, useCallback, useEffect } from 'react';
import { LeadLabel } from '../types';
import { getAuthToken } from '../utils/auditApi';

interface UseLeadLabels {
  labels: LeadLabel[];
  loading: boolean;
  reload: () => Promise<void>;
  createLabel: (name: string, color: string) => Promise<string | null>;
  updateLabel: (id: string, name: string, color: string) => Promise<string | null>;
  deleteLabel: (id: string) => Promise<boolean>;
}

async function api(path: string, method = 'GET', body?: unknown): Promise<any> {
  const token = getAuthToken();
  const headers: Record<string, string> = {};
  if (token) headers['Authorization'] = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`/api${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || `Request failed (${res.status})`);
  return data;
}

export function useLeadLabels(): UseLeadLabels {
  const [labels, setLabels] = useState<LeadLabel[]>([]);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    try {
      const data = await api('/labels');
      setLabels(Array.isArray(data.labels) ? data.labels : []);
    } catch {
      /* keep current */
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  const createLabel = useCallback(async (name: string, color: string) => {
    try {
      await api('/labels', 'POST', { name, color });
      await reload();
      return null;
    } catch (e: any) {
      return e?.message || 'Could not create label.';
    }
  }, [reload]);

  const updateLabel = useCallback(async (id: string, name: string, color: string) => {
    try {
      await api(`/labels/${id}`, 'PUT', { name, color });
      await reload();
      return null;
    } catch (e: any) {
      return e?.message || 'Could not update label.';
    }
  }, [reload]);

  const deleteLabel = useCallback(async (id: string) => {
    try {
      await api(`/labels/${id}`, 'DELETE');
      await reload();
      return true;
    } catch {
      return false;
    }
  }, [reload]);

  return { labels, loading, reload, createLabel, updateLabel, deleteLabel };
}
