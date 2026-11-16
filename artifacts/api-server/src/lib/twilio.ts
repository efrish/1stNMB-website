// Direct Twilio SMS sender. Replaces the Replit connector proxy so the API can
// run on any host. Credentials come from environment variables that the
// deployment owner sets; this module never logs them.
//
// Required env: TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN.
// The caller decides whether to send (it checks TWILIO_FROM_PHONE and the
// recipient before calling).

export async function sendTwilioSms(to: string, from: string, body: string): Promise<void> {
  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  if (!accountSid || !authToken) {
    throw new Error("Twilio is not configured");
  }

  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(accountSid)}/Messages.json`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Authorization: `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString("base64")}`,
    },
    body: new URLSearchParams({ To: to, From: from, Body: body }).toString(),
    signal: AbortSignal.timeout(15_000),
  });

  if (!res.ok) {
    // Do not include the response body: it can echo request details.
    throw new Error(`Twilio SMS failed with status ${res.status}`);
  }
}
