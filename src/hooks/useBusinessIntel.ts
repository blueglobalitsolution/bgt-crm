import { useState, useCallback } from 'react';
import { ExtractedBusinessInfo } from '../types';
import { getAuthToken } from '../utils/auditApi';

interface BusinessIntelResult {
  loading: boolean;
  error: string | null;
  extractFromImage: (imageDataUrl: string) => Promise<ExtractedBusinessInfo | null>;
  extractFromUrl: (url: string) => Promise<ExtractedBusinessInfo | null>;
  clearError: () => void;
}

/**
 * Extracts business information using DeepSeek:
 *  - from an image (visiting card / business photo) via DeepSeek Vision
 *  - from a Google Maps / share / website URL via DeepSeek text extraction
 */
export function useBusinessIntel(): BusinessIntelResult {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const clearError = useCallback(() => setError(null), []);

  const run = useCallback(async (url: string, init: RequestInit): Promise<ExtractedBusinessInfo | null> => {
    const token = getAuthToken();
    const headers: Record<string, string> = {};
    if (token) headers['Authorization'] = `Bearer ${token}`;

    setLoading(true);
    setError(null);
    try {
      const res = await fetch(url, { ...init, headers: { ...init.headers, ...headers } });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body.error || `Request failed (${res.status})`);
      }
      return body as ExtractedBusinessInfo;
    } catch (e: any) {
      setError(e?.message || 'Failed to extract business information.');
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  const extractFromImage = useCallback(
    async (imageDataUrl: string): Promise<ExtractedBusinessInfo | null> =>
      run('/api/business-intel/extract-from-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageBase64: imageDataUrl }),
      }),
    [run]
  );

  const extractFromUrl = useCallback(
    async (url: string): Promise<ExtractedBusinessInfo | null> =>
      run('/api/business-intel/extract', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url }),
      }),
    [run]
  );

  return { loading, error, extractFromImage, extractFromUrl, clearError };
}
