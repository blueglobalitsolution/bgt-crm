const DEEPSEEK_URL = process.env.DEEPSEEK_API_URL || 'https://api.deepseek.com';
// `deepseek-flash` supports text, JSON output and vision (image input).
export const DEEPSEEK_MODEL = process.env.DEEPSEEK_MODEL || 'deepseek-flash';
export const DEEPSEEK_VISION_MODEL = process.env.DEEPSEEK_VISION_MODEL || 'deepseek-flash';

/**
 * Calls the DeepSeek API (OpenAI-compatible chat completions) and returns the
 * parsed JSON object, or null on any failure. Used for business-data extraction
 * from a Google Maps / My Business page.
 */
/**
 * Calls the DeepSeek API and returns the assistant's plain-text reply,
 * or null on any failure. Used for AI lead summaries & follow-up scripts.
 */
export async function callDeepSeekText(
  systemPrompt: string,
  userContent: string,
  temperature = 0.4
): Promise<string | null> {
  const apiKey = process.env.DEEPSEEK_API_KEY;
  if (!apiKey) {
    console.warn('DEEPSEEK_API_KEY is not set — skipping DeepSeek.');
    return null;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 60000);
  try {
    const res = await fetch(`${DEEPSEEK_URL}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      signal: controller.signal,
      body: JSON.stringify({
        model: DEEPSEEK_MODEL,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userContent },
        ],
        temperature,
      }),
    });
    if (!res.ok) {
      console.error(`DeepSeek responded with status ${res.status}`);
      return null;
    }
    const data = await res.json();
    const content = data?.choices?.[0]?.message?.content;
    return typeof content === 'string' && content.trim() ? content.trim() : null;
  } catch (err) {
    console.error('DeepSeek call failed:', err);
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

export async function callDeepSeekJSON(
  systemPrompt: string,
  userContent: string,
  imageDataUrls?: string[]
): Promise<Record<string, any> | null> {
  const apiKey = process.env.DEEPSEEK_API_KEY;
  if (!apiKey) {
    console.warn('DEEPSEEK_API_KEY is not set — skipping DeepSeek.');
    return null;
  }

  const images = (imageDataUrls || []).filter(Boolean);
  const hasImages = images.length > 0;
  const model = hasImages ? DEEPSEEK_VISION_MODEL : DEEPSEEK_MODEL;

  // Vision requests (image + JSON) can take longer than text-only calls.
  const timeoutMs = hasImages ? 90000 : 60000;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const userMessage = hasImages
      ? {
          role: 'user',
          content: [
            { type: 'text', text: userContent },
            ...images.map((url) => ({
              type: 'image_url',
              image_url: { url, detail: 'high' },
            })),
          ],
        }
      : { role: 'user', content: userContent };

    const res = await fetch(`${DEEPSEEK_URL}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      signal: controller.signal,
      body: JSON.stringify({
        model,
        messages: [{ role: 'system', content: systemPrompt }, userMessage],
        temperature: 0,
        response_format: { type: 'json_object' },
      }),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      console.error(`DeepSeek responded with status ${res.status}`, errText.slice(0, 500));
      return null;
    }
    const data = await res.json();
    const content = data?.choices?.[0]?.message?.content;
    if (typeof content === 'string' && content.trim()) {
      const cleaned = content.trim().replace(/^```(?:json)?/i, '').replace(/```$/i, '').trim();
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
    return null;
  } catch (err) {
    console.error('DeepSeek call failed:', err);
    return null;
  } finally {
    clearTimeout(timeout);
  }
}
