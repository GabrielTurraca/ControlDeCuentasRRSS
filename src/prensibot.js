const MAX_WHATSAPP_CHARS = 3800;

/**
 * Formats a list of posts into WhatsApp-compatible Markdown (*bold*, _italic_, • bullets).
 * @param {Array<object>} posts
 * @param {string} dateLabel
 * @returns {string}
 */
function formatWhatsAppReport(posts, dateLabel) {
  if (!posts || posts.length === 0) {
    return (
      `*Reporte Diario de Prensa — Educación Chaco* (${dateLabel})\n\n` +
      `• No se registraron publicaciones educativas nuevas en las últimas 24 hs.`
    );
  }

  const header = `*Reporte Diario de Prensa — Educación Chaco* (${dateLabel})\n_Publicaciones relevantes de las últimas 24 hs listas para reaccionar y comentar:_\n`;

  const blocks = posts.map((post, idx) => {
    const account = post.accountHandle || post.accountName || 'Cuenta';
    const topic = post.topic || 'Educación';
    const summary = post.summary || post.caption || '';
    const url = post.postUrl || '';
    const comments = (post.options || [])
      .map((opt, cIdx) => `  • _${opt.style}_: "${opt.text}"`)
      .join('\n');

    return (
      `\n*${idx + 1}. ${account}* — ${topic}\n` +
      (summary ? `${summary}\n` : '') +
      (url ? `Link: ${url}\n` : '') +
      (comments ? `*Opciones de comentario:*\n${comments}\n` : '')
    );
  });

  return header + blocks.join('\n');
}

/**
 * Splits a long WhatsApp message into chunks under MAX_WHATSAPP_CHARS on line boundaries.
 * @param {string} text
 * @returns {string[]}
 */
function splitMessageChunks(text) {
  if (text.length <= MAX_WHATSAPP_CHARS) return [text];

  const lines = text.split('\n');
  const chunks = [];
  let current = '';

  for (const line of lines) {
    const candidate = current ? `${current}\n${line}` : line;
    if (candidate.length > MAX_WHATSAPP_CHARS) {
      if (current) chunks.push(current);
      current = line;
    } else {
      current = candidate;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

/**
 * Sends a daily report payload to the PrensiBot WhatsApp webhook.
 * @param {object} params
 * @returns {Promise<object>}
 */
async function sendToPrensiBot({ webhookUrl, token, posts, dryRun = false }) {
  if (!webhookUrl || !webhookUrl.trim()) {
    throw new Error('Falta configurar la URL del webhook de PrensiBot.');
  }

  const now = new Date();
  const dateLabel = now.toLocaleDateString('es-AR', {
    timeZone: 'America/Argentina/Buenos_Aires',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric'
  });

  const fullMessage = formatWhatsAppReport(posts, dateLabel);
  const chunks = splitMessageChunks(fullMessage);

  const items = posts.map((p) => ({
    account: p.accountHandle || p.accountName,
    url: p.postUrl || '',
    summary: p.summary || p.caption || '',
    suggestedComments: (p.options || []).map((o) => o.text)
  }));

  if (dryRun) {
    return { ok: true, dryRun: true, chunksCount: chunks.length, preview: fullMessage };
  }

  const headers = { 'Content-Type': 'application/json' };
  if (token && token.trim()) {
    headers['Authorization'] = `Bearer ${token.trim()}`;
  }

  for (let i = 0; i < chunks.length; i++) {
    const partLabel = chunks.length > 1 ? ` (Parte ${i + 1}/${chunks.length})\n` : '';
    const payload = {
      source: 'ControlDeCuentasRRSS',
      timestamp: now.toISOString(),
      message: (i > 0 ? `*Continuación reporte*${partLabel}` : '') + chunks[i],
      items: i === 0 ? items : []
    };

    const res = await fetch(webhookUrl.trim(), {
      method: 'POST',
      headers,
      body: JSON.stringify(payload)
    });

    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`PrensiBot respondió ${res.status}: ${errBody}`);
    }
  }

  return { ok: true, chunksCount: chunks.length, itemsCount: items.length };
}

module.exports = {
  formatWhatsAppReport,
  splitMessageChunks,
  sendToPrensiBot
};
