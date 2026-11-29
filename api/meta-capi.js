import crypto from "crypto";

function sha256(value) {
  if (!value) return undefined;
  return crypto
    .createHash("sha256")
    .update(String(value).trim().toLowerCase())
    .digest("hex");
}

function getClientIp(req) {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.length > 0) {
    return forwarded.split(",")[0].trim();
  }
  return req.socket?.remoteAddress || undefined;
}

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const pixelId = process.env.META_PIXEL_ID;
  const accessToken = process.env.META_ACCESS_TOKEN;

  if (!pixelId || !accessToken) {
    return res.status(500).json({ error: "Missing Meta CAPI environment variables" });
  }

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : (req.body || {});
    const {
      event_name,
      event_id,
      event_time,
      is_custom,
      event_source_url,
      custom_data = {}
    } = body;

    if (!event_name) {
      return res.status(400).json({ error: "event_name is required" });
    }

    const userData = {
      client_ip_address: getClientIp(req),
      client_user_agent: req.headers["user-agent"] || undefined,
      country: sha256("sa")
    };

    if (custom_data.fbc) {
      userData.fbc = custom_data.fbc;
    }
    if (custom_data.fbp) {
      userData.fbp = custom_data.fbp;
    }

    const eventPayload = {
      event_name: is_custom ? `custom:${event_name}` : event_name,
      event_time: Number(event_time) || Math.floor(Date.now() / 1000),
      event_id: event_id,
      action_source: "website",
      event_source_url: event_source_url || req.headers.referer || "https://tadawul-guide-sa.vercel.app/",
      user_data: userData,
      custom_data: custom_data
    };

    const metaUrl = `https://graph.facebook.com/v21.0/${pixelId}/events?access_token=${encodeURIComponent(accessToken)}`;

    const metaResponse = await fetch(metaUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ data: [eventPayload] })
    });

    const result = await metaResponse.json();
    return res.status(metaResponse.status).json(result);
  } catch (err) {
    return res.status(500).json({ error: "Failed to dispatch CAPI event", details: err.message });
  }
}
