const GEMINI_ENDPOINT =
  'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';

/**
 * Builds deterministic demo suggestions when GEMINI_API_KEY is not configured.
 * @param {object} params
 * @returns {object}
 */
function buildDemoResponse({ accountName, caption, hasImage }) {
  const topicHint = accountName ? ` de ${accountName}` : '';
  const summarySource = caption
    ? caption.trim().slice(0, 110) + (caption.length > 110 ? '...' : '')
    : hasImage
      ? 'Publicación analizada desde captura de pantalla (Modo Demo).'
      : 'Publicación institucional educativa.';

  return {
    mode: 'demo',
    relevant: true,
    topic: 'Educación Chaco / Articulación',
    summary: summarySource,
    options: [
      {
        style: 'Institucional',
        text: `Celebramos esta iniciativa${topicHint} que continúa fortaleciendo la educación en nuestra provincia. ¡Seguimos trabajando de manera articulada!`
      },
      {
        style: 'Articulación territorial',
        text: `Excelente propuesta para acompañar a nuestras comunidades educativas. Desde la Regional Educativa X-A y X-B valoramos este trabajo conjunto.`
      },
      {
        style: 'Breve y cercano',
        text: `Gran paso para seguir sumando herramientas y oportunidades en las escuelas del Chaco. ¡Felicitaciones al equipo!`
      }
    ]
  };
}

/**
 * Generates institutional comment options using Gemini 2.5 Flash (or Demo fallback).
 * @param {object} params
 * @returns {Promise<object>}
 */
async function generateCommentOptions({
  apiKey,
  accountName,
  accountHandle,
  caption,
  imageBase64,
  imageMimeType,
  tonePrompt,
  recentComments = []
}) {
  if (!apiKey || !apiKey.trim()) {
    return buildDemoResponse({
      accountName,
      caption,
      hasImage: Boolean(imageBase64)
    });
  }

  const recentBlock =
    recentComments.length > 0
      ? `Comentarios ya usados recientemente (NO repitas estas mismas frases ni estructuras):\n- ${recentComments.join('\n- ')}`
      : 'No hay comentarios previos registrados aún.';

  const prompt = `Eres el asistente de Prensa de la "Dirección Regional Educativa X-A y X-B" (Resistencia, Chaco, Argentina).
Tu tarea es analizar una publicación de una cuenta de gobierno/educación del Chaco y redactar 3 opciones de comentario positivo corto para que el equipo de Prensa elija una y la publique manualmente.

Directrices de tono:
${tonePrompt}

Cuenta de origen: ${accountName || 'Cuenta institucional'} (${accountHandle || 'sin usuario'})
Texto de la publicación:
"""
${caption ? caption.trim() : '(Sin texto pegado; analizar la imagen adjunta si existe)'}
"""

${recentBlock}

Reglas estrictas:
1. Evalúa si la publicación trata sobre educación en Chaco, MECCyT, beneficios educativos o trabajo conjunto con organismos ("relevant": true/false).
2. Cada comentario debe tener entre 1 y 2 oraciones cortas (máximo 220 caracteres).
3. Tono natural, humano, institucional y cálido. Máximo 1 emoji sutil opcional (o ninguno).
4. Las 3 opciones deben tener estilos distintos: "Institucional", "Articulación territorial" y "Breve y cercano".
5. Responde ÚNICAMENTE con JSON válido usando exactamente este esquema:
{
  "relevant": true,
  "topic": "etiqueta corta del tema",
  "summary": "resumen en 1 oración de la publicación",
  "options": [
    { "style": "Institucional", "text": "..." },
    { "style": "Articulación territorial", "text": "..." },
    { "style": "Breve y cercano", "text": "..." }
  ]
}`;

  const parts = [{ text: prompt }];
  if (imageBase64 && imageMimeType) {
    parts.push({
      inline_data: {
        mime_type: imageMimeType,
        data: imageBase64
      }
    });
  }

  const response = await fetch(`${GEMINI_ENDPOINT}?key=${encodeURIComponent(apiKey.trim())}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts }],
      generationConfig: {
        temperature: 0.7,
        responseMimeType: 'application/json'
      }
    })
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Error de Gemini API (${response.status}): ${errText}`);
  }

  const data = await response.json();
  const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawText) {
    throw new Error('Gemini no devolvió contenido en la respuesta.');
  }

  const parsed = JSON.parse(rawText);
  return {
    mode: 'gemini',
    relevant: Boolean(parsed.relevant),
    topic: parsed.topic || 'Educación Chaco',
    summary: parsed.summary || '',
    options: Array.isArray(parsed.options) ? parsed.options.slice(0, 3) : []
  };
}

module.exports = {
  generateCommentOptions
};
