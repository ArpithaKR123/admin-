import crypto from 'node:crypto';

const TRACKER_SECRET_KEY = '12345678901234567890123456789012';
const ALLOWED_TRACKER_HOSTS = new Set(['niksviks.in', 'www.niksviks.in']);

interface DecryptedTrackerPayload {
  id?: string;
  label?: string;
  pin?: string;
}

export interface TrackerResolveResult {
  ok: boolean;
  statusCode?: number;
  pinRequired?: boolean;
  gpsUnavailable?: boolean;
  error?: string;
  androidId?: string;
  deviceLabel?: string;
  pinVerified?: boolean;
  datetime?: string;
  isoTimestamp?: string;
  lat?: number;
  lng?: number;
  battery?: string;
  isCharging?: boolean;
  accuracy?: string;
  accuracyMeters?: number;
}

export function decryptTrackerData(encryptedBase64Url: string): DecryptedTrackerPayload | null {
  try {
    const normalized = encryptedBase64Url.replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
    const combined = Buffer.from(padded, 'base64');
    if (combined.length < 29) return null;

    const iv = combined.subarray(0, 12);
    const authTag = combined.subarray(combined.length - 16);
    const ciphertext = combined.subarray(12, combined.length - 16);

    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      Buffer.from(TRACKER_SECRET_KEY, 'utf8'),
      iv
    );
    decipher.setAuthTag(authTag);
    const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString(
      'utf8'
    );
    return JSON.parse(plaintext) as DecryptedTrackerPayload;
  } catch {
    return null;
  }
}

export function parseTrackerUrl(rawUrl: string): {
  valid: boolean;
  error?: string;
  id?: string;
  label?: string;
  expectedPin?: string;
} {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { valid: false, error: 'Please enter a valid REAL TRACKER URL.' };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { valid: false, error: 'Tracker URL must use https://.' };
  }

  if (!ALLOWED_TRACKER_HOSTS.has(parsed.hostname.toLowerCase())) {
    return {
      valid: false,
      error: 'Unsupported tracker domain. Use a valid REAL TRACKER link (niksviks.in).',
    };
  }

  const encryptedData = parsed.searchParams.get('data');
  if (encryptedData) {
    const decrypted = decryptTrackerData(encryptedData);
    if (!decrypted || !decrypted.id) {
      return {
        valid: false,
        error: 'Unable to decode tracker link payload. Verify the full REAL TRACKER URL.',
      };
    }
    return {
      valid: true,
      id: String(decrypted.id).trim(),
      label: String(decrypted.label || 'Tracked Phone').trim(),
      expectedPin: decrypted.pin ? String(decrypted.pin).trim() : undefined,
    };
  }

  const queryId = parsed.searchParams.get('id');
  if (!queryId) {
    return {
      valid: false,
      error: 'Tracker link is missing tracking parameters (?data= or ?id=).',
    };
  }

  return {
    valid: true,
    id: queryId.trim(),
    label: (parsed.searchParams.get('label') || 'Tracked Phone').trim(),
    expectedPin: parsed.searchParams.get('pin')?.trim() || undefined,
  };
}

export async function resolveRealTracker(
  trackerLink: string,
  enteredPin: string
): Promise<TrackerResolveResult> {
  if (!trackerLink.trim()) {
    return { ok: false, statusCode: 400, error: 'REAL TRACKER link is required first.' };
  }

  const parsed = parseTrackerUrl(trackerLink);
  if (!parsed.valid || !parsed.id) {
    return { ok: false, statusCode: 400, error: parsed.error || 'Invalid tracker link.' };
  }

  if (parsed.expectedPin) {
    if (!enteredPin.trim()) {
      return {
        ok: false,
        statusCode: 403,
        pinRequired: true,
        error: 'Tracking PIN is required for this device.',
      };
    }
    if (enteredPin.trim() !== parsed.expectedPin) {
      return {
        ok: false,
        statusCode: 403,
        pinRequired: true,
        error: 'Incorrect Tracking PIN. Location access denied.',
      };
    }
  }

  try {
    const apiUrl = new URL('https://niksviks.in/apis/gpsandroid/getlive.php');
    apiUrl.searchParams.set('id', parsed.id);
    apiUrl.searchParams.set('name', parsed.label || 'Tracked Phone');
    apiUrl.searchParams.set('timestamp', String(Date.now()));

    const upstream = await fetch(apiUrl.toString(), {
      method: 'GET',
      headers: {
        Referer: 'https://niksviks.in/trackyourphone/',
        Origin: 'https://niksviks.in',
        'User-Agent': 'Mozilla/5.0 (compatible; NexviaFleetCommand/1.0)',
      },
      signal: AbortSignal.timeout(10000),
    });

    const rawText = (await upstream.text()).trim();
    const lowerRaw = rawText.toLowerCase();
    const isGpsDisabledText =
      lowerRaw.includes('gps') &&
      (lowerRaw.includes('off') ||
        lowerRaw.includes('disabled') ||
        lowerRaw.includes('unavailable') ||
        lowerRaw.includes('turn on'));
    if (!upstream.ok || !rawText.includes(',')) {
      return {
        ok: false,
        statusCode: 502,
        gpsUnavailable: isGpsDisabledText,
        error: isGpsDisabledText
          ? 'Phone GPS is disabled or unavailable.'
          : 'Tracker device is currently offline or returned no live GPS coordinates.',
      };
    }

    const [datetime, latStr, lngStr, battery, isChargingStr, accuracy] = rawText.split(',');
    const lat = Number.parseFloat(latStr);
    const lng = Number.parseFloat(lngStr);

    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      return {
        ok: false,
        statusCode: 502,
        error: 'Tracker returned invalid coordinates.',
      };
    }

    const accuracyNum = accuracy ? Number.parseFloat(accuracy) : undefined;
    const accuracyMeters =
      accuracyNum !== undefined && Number.isFinite(accuracyNum)
        ? Math.round(accuracyNum)
        : undefined;

    const trimmedDatetime = (datetime || '').trim();
    const parseTrackerDatetimeToIso = (rawDt: string): string | undefined => {
      if (!rawDt) return undefined;
      // 1. ISO with explicit offset/Z
      if (/[zZ]$|[+-]\d{2}:?\d{2}$/.test(rawDt)) {
        const ms = Date.parse(rawDt);
        if (!Number.isNaN(ms)) return new Date(ms).toISOString();
      }
      // 2. YYYY-MM-DD HH:MM(:SS)? (optional AM/PM)
      const ymd = rawDt.match(
        /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*(AM|PM))?$/i
      );
      if (ymd) {
        let hour = Number(ymd[4]);
        const ampm = ymd[7]?.toUpperCase();
        if (ampm === 'PM' && hour < 12) hour += 12;
        if (ampm === 'AM' && hour === 12) hour = 0;
        const iso = `${ymd[1]}-${ymd[2].padStart(2, '0')}-${ymd[3].padStart(2, '0')}T${String(
          hour
        ).padStart(2, '0')}:${ymd[5]}:${(ymd[6] || '00').padStart(2, '0')}+05:30`;
        const ms = Date.parse(iso);
        if (!Number.isNaN(ms)) return new Date(ms).toISOString();
      }
      // 3. DD-MM-YYYY or DD/MM/YYYY HH:MM(:SS)? (optional AM/PM)
      const dmy = rawDt.match(
        /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*(AM|PM))?$/i
      );
      if (dmy) {
        let hour = Number(dmy[4]);
        const ampm = dmy[7]?.toUpperCase();
        if (ampm === 'PM' && hour < 12) hour += 12;
        if (ampm === 'AM' && hour === 12) hour = 0;
        const iso = `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}T${String(
          hour
        ).padStart(2, '0')}:${dmy[5]}:${(dmy[6] || '00').padStart(2, '0')}+05:30`;
        const ms = Date.parse(iso);
        if (!Number.isNaN(ms)) return new Date(ms).toISOString();
      }
      return undefined;
    };

    const parsedIsoTimestamp = parseTrackerDatetimeToIso(trimmedDatetime);

    return {
      ok: true,
      statusCode: 200,
      androidId: parsed.id,
      deviceLabel: parsed.label || 'Tracked Phone',
      pinVerified: true,
      datetime: trimmedDatetime,
      isoTimestamp: parsedIsoTimestamp,
      lat,
      lng,
      battery: battery ? `${battery.trim()}%` : undefined,
      isCharging: isChargingStr ? isChargingStr.trim().toLowerCase() === 'true' : undefined,
      accuracy: accuracyMeters !== undefined ? `±${accuracyMeters}m` : undefined,
      accuracyMeters,
    };
  } catch {
    return {
      ok: false,
      statusCode: 502,
      error: 'Unable to reach REAL TRACKER server right now. Please try again.',
    };
  }
}
