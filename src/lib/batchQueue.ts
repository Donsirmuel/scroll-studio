export interface ParsedBatchUrlsResult {
  validUrls: Array<{ url: string; hostname: string }>;
  invalidEntries: string[];
}

function normalizeCandidateUrl(raw: string): { url: string; hostname: string } | null {
  let cleaned = raw.trim().replace(/^["'`(<[]+|[)"'`>,;\]]+$/g, '').trim();
  if (!cleaned) return null;

  // Skip obvious CSV column header words
  if (/^(url|urls|website|link|links|site|href)$/i.test(cleaned)) {
    return null;
  }

  // Reject dangerous or non-web schemes explicitly
  if (/^(javascript|data|file|vbscript|mailto|tel):/i.test(cleaned)) {
    return null;
  }

  if (!/^https?:\/\//i.test(cleaned)) {
    // Allow bare domains like stripe.com/pricing or linear.app
    if (/^[a-z0-9.-]+\.[a-z]{2,}(?:[/:?#].*)?$/i.test(cleaned)) {
      cleaned = `https://${cleaned}`;
    } else {
      return null;
    }
  }

  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (!parsed.hostname || !parsed.hostname.includes('.')) return null;
    return {
      url: parsed.toString(),
      hostname: parsed.hostname.replace(/^www\./i, ''),
    };
  } catch {
    return null;
  }
}

export function parseBatchUrlInput(
  rawText: string,
  existingUrls: string[] = []
): ParsedBatchUrlsResult {
  const seen = new Set(existingUrls.map((u) => u.trim()));
  const validUrls: Array<{ url: string; hostname: string }> = [];
  const invalidEntries: string[] = [];

  const tokens = rawText
    .split(/[\r\n,;]+/)
    .flatMap((line) => line.trim().split(/\s+/))
    .map((t) => t.trim())
    .filter(Boolean);

  for (const token of tokens) {
    // Skip CSV header labels silently
    if (/^(url|urls|website|link|links|site|href)$/i.test(token)) continue;

    const normalized = normalizeCandidateUrl(token);
    if (!normalized) {
      invalidEntries.push(token);
      continue;
    }
    if (!seen.has(normalized.url)) {
      seen.add(normalized.url);
      validUrls.push(normalized);
    }
  }

  return { validUrls, invalidEntries };
}
