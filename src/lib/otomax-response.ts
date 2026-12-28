// Callback data can be a raw form, a JSON string, or an exchange with no request.
function unpack(value: unknown): unknown {
  for (let i = 0; i < 3 && typeof value === "string"; i++) {
    const text = value.trim();
    if (!text.startsWith("{") && !text.startsWith('"')) break;
    try { value = JSON.parse(text); } catch { break; }
  }
  return value;
}

// Read identifiers from the complete message before shortening the admin display.
export function otomaxResponse(raw: unknown, code?: string) {
  if (!raw) return null;
  const value = unpack(raw);
  const exchange = value as { request?: { provider?: string }, response?: unknown } | null;
  const response = exchange?.response !== undefined ? unpack(exchange.response) : value;
  if (!response) return null;
  const fields = response as { message?: unknown, parsed_status?: unknown, refid?: unknown };
  const provider = String(code || exchange?.request?.provider || "").trim();
  if (provider && !/^(?:otomax[-_ ]?)?[abc]$/i.test(provider)) return null;

  let message = typeof fields?.message === "string" ? fields.message :
    typeof response === "string" ? response : "";
  let websiteRef = typeof fields?.refid === "string" ? fields.refid : "";
  if (typeof response === "string" && /(?:^\s*\??|&)message=/i.test(message)) {
    const form = new URLSearchParams(message.trim());
    message = "";
    form.forEach((value, key) => {
      if (key.toLowerCase() === "refid") websiteRef = value;
      if (key.toLowerCase() === "message") message = value;
    });
  }
  message = message.trim();
  if (!message) return null;
  // Without a provider code, only recognize the OtomaX member callback format.
  if (!provider && (!/^OtomaX:/i.test(message) ||
      (!websiteRef && typeof fields.parsed_status !== "string"))) return null;
  const ids = message.match(/\bRefId\s*:\s*[^\s.]+/gi);
  const orderId = ids?.[ids.length - 1]?.replace(/^RefId\s*:\s*/i, "");
  const summary = message.match(/^OtomaX:.*?\sSUKSES\.(?=\s|$)/i)?.[0] ?? message;
  const text = `message=${summary}`;
  return { text, orderId: orderId === "-" ? undefined : orderId, websiteRef };
}
