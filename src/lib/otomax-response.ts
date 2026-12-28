// Read identifiers from the complete message before shortening the admin display.
export function otomaxResponse(raw: unknown, code?: string) {
  if (!raw) return null;
  let value = raw;
  if (typeof value === "string" && value.trimStart().startsWith("{")) {
    try { value = JSON.parse(value); } catch { return null; }
  }
  const exchange = value as { request?: { provider?: string }, response?: unknown } | null;
  let response = exchange?.request ? exchange.response : value;
  if (!response) return null;
  if (typeof response === "string" && response.trimStart().startsWith("{")) {
    try { response = JSON.parse(response); } catch { return null; }
  }
  const fields = response as { message?: unknown, parsed_status?: unknown, refid?: unknown } | null;
  const legacy = typeof fields?.parsed_status === "string" &&
    typeof fields.message === "string" && /^OtomaX:/i.test(fields.message);
  const provider = code || exchange?.request?.provider;
  if (provider ? !/^[abc]$/i.test(provider) : !legacy) return null;

  let message = typeof fields?.message === "string" ? fields.message :
    typeof response === "string" ? response : "";
  let websiteRef = typeof fields?.refid === "string" ? fields.refid : "";
  if (/^\s*\??(?:message|status|refid|price)=/i.test(message)) {
    const form = new URLSearchParams(message.trim());
    websiteRef = form.get("refid") || form.get("refID") || websiteRef;
    message = form.get("message") || "";
  }
  message = message.trim();
  if (!message) return null;
  const ids = message.match(/\bRefId\s*:\s*[^\s.]+/gi);
  const orderId = ids?.[ids.length - 1]?.replace(/^RefId\s*:\s*/i, "");
  const summary = message.match(/^OtomaX:.*?\sSUKSES\.(?=\s|$)/i)?.[0] ?? message;
  const text = `message=${summary}`;
  return { text, orderId: orderId === "-" ? undefined : orderId, websiteRef };
}
