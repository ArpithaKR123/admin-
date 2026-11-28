export interface CallServiceStatus {
  configured: boolean;
  message: string;
}

export interface VoiceCallResult {
  ok: boolean;
  callStatus: 'queued' | 'failed' | 'not_configured';
  sid?: string;
  error?: string;
}

export function getCallServiceStatus(): CallServiceStatus {
  const sid = (process.env.TWILIO_ACCOUNT_SID || '').trim();
  const token = (process.env.TWILIO_AUTH_TOKEN || '').trim();
  const from = (process.env.TWILIO_FROM_NUMBER || '').trim();
  const configured = Boolean(sid && token && from);

  return {
    configured,
    message: configured ? 'Twilio voice call service ready' : 'Phone call service not configured',
  };
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function normalizeE164(phone: string): string | null {
  const cleaned = phone.replace(/[^\d+]/g, '');
  if (!cleaned || cleaned.length < 8) return null;
  return cleaned.startsWith('+') ? cleaned : `+${cleaned}`;
}

export async function initiateVoiceCall(
  toPhoneRaw: string,
  spokenMessage: string
): Promise<VoiceCallResult> {
  const sid = (process.env.TWILIO_ACCOUNT_SID || '').trim();
  const token = (process.env.TWILIO_AUTH_TOKEN || '').trim();
  const from = (process.env.TWILIO_FROM_NUMBER || '').trim();

  if (!sid || !token || !from) {
    return {
      ok: false,
      callStatus: 'not_configured',
      error: 'Phone call service not configured',
    };
  }

  const toPhone = normalizeE164(toPhoneRaw);
  if (!toPhone) {
    return {
      ok: false,
      callStatus: 'failed',
      error: 'Invalid recipient phone number',
    };
  }

  const twiml = `<Response><Say voice="alice">${escapeXml(spokenMessage)}</Say></Response>`;
  const body = new URLSearchParams({
    To: toPhone,
    From: from,
    Twiml: twiml,
  });

  try {
    const authHeader = Buffer.from(`${sid}:${token}`).toString('base64');
    const response = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Calls.json`,
      {
        method: 'POST',
        headers: {
          Authorization: `Basic ${authHeader}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: body.toString(),
        signal: AbortSignal.timeout(10000),
      }
    );

    const data = (await response.json().catch(() => ({}))) as {
      sid?: string;
      status?: string;
      message?: string;
    };

    if (!response.ok) {
      return {
        ok: false,
        callStatus: 'failed',
        error: data.message || `Twilio error (${response.status})`,
      };
    }

    return {
      ok: true,
      callStatus: 'queued',
      sid: data.sid,
    };
  } catch {
    return {
      ok: false,
      callStatus: 'failed',
      error: 'Unable to reach Twilio API',
    };
  }
}
