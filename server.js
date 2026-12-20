require('dotenv').config();
const express = require('express');
const fs = require('fs');
const path = require('path');
const { readDb, writeDb, getRecentUsedComments } = require('./src/storage');
const { generateCommentOptions } = require('./src/gemini');
const { sendToPrensiBot } = require('./src/prensibot');
const { fetchInstagramPostsLast24h } = require('./src/apify');
const { isNonWorkingDayArgentina } = require('./src/holidays');

const app = express();
const PORT = process.env.PORT || 3000;
const ENV_PATH = path.join(__dirname, '.env');

/**
 * Persists a single key=value pair into local .env and process.env.
 */
function upsertEnvVar(key, value) {
  const trimmed = (value || '').trim();
  process.env[key] = trimmed;

  let envContent = fs.existsSync(ENV_PATH) ? fs.readFileSync(ENV_PATH, 'utf8') : '';
  const regex = new RegExp(`^${key}=.*$`, 'm');
  if (regex.test(envContent)) {
    envContent = envContent.replace(regex, `${key}=${trimmed}`);
  } else {
    envContent = `${envContent.trim()}${envContent.trim() ? '\n' : ''}${key}=${trimmed}\n`;
  }
  fs.writeFileSync(ENV_PATH, envContent, 'utf8');
}

app.use(express.json({ limit: '12mb' }));
app.use(express.static(path.join(__dirname, 'public')));

/**
 * Returns full dashboard state without exposing the raw API key.
 */
app.get('/api/state', (req, res) => {
  const db = readDb();
  res.json({
    hasApiKey: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim()),
    hasPrensiToken: Boolean(process.env.PRENSIBOT_TOKEN && process.env.PRENSIBOT_TOKEN.trim()),
    hasApifyToken: Boolean(process.env.APIFY_TOKEN && process.env.APIFY_TOKEN.trim()),
    automation: {
      webhookUrl: process.env.PRENSIBOT_WEBHOOK_URL || db.automation.webhookUrl,
      dailyReportEnabled: db.automation.dailyReportEnabled,
      dailyTime: db.automation.dailyTime || '13:00',
      lastDailyRunDate: db.automation.lastDailyRunDate
    },
    ownAccount: db.ownAccount,
    accounts: db.accounts,
    posts: db.posts
  });
});

/**
 * Updates own account tone guidelines.
 */
app.put('/api/settings/tone', (req, res) => {
  const { tonePrompt } = req.body || {};
  if (!tonePrompt || !tonePrompt.trim()) {
    return res.status(400).json({ error: 'El texto de directrices no puede estar vacío.' });
  }
  const db = readDb();
  db.ownAccount.tonePrompt = tonePrompt.trim();
  writeDb(db);
  res.json({ ok: true, ownAccount: db.ownAccount });
});

/**
 * Saves GEMINI_API_KEY into local .env and updates process.env in memory.
 */
app.post('/api/settings/apikey', (req, res) => {
  const { apiKey } = req.body || {};
  upsertEnvVar('GEMINI_API_KEY', apiKey);
  res.json({ ok: true, hasApiKey: Boolean((apiKey || '').trim()) });
});

/**
 * Updates PrensiBot webhook, tokens, and 13:00hs daily automation settings.
 */
app.post('/api/prensibot/config', (req, res) => {
  const { webhookUrl, token, apifyToken, dailyReportEnabled } = req.body || {};
  const db = readDb();

  if (typeof webhookUrl === 'string' && webhookUrl.trim()) {
    db.automation.webhookUrl = webhookUrl.trim();
    upsertEnvVar('PRENSIBOT_WEBHOOK_URL', webhookUrl);
  }
  if (typeof token === 'string' && token.trim()) {
    upsertEnvVar('PRENSIBOT_TOKEN', token);
  }
  if (typeof apifyToken === 'string' && apifyToken.trim()) {
    upsertEnvVar('APIFY_TOKEN', apifyToken);
  }
  if (typeof dailyReportEnabled === 'boolean') {
    db.automation.dailyReportEnabled = dailyReportEnabled;
  }

  writeDb(db);
  res.json({ ok: true });
});

/**
 * Adds a new monitored government/education account.
 */
app.post('/api/accounts', (req, res) => {
  const { handle, name, platform, category, url } = req.body || {};
  if (!handle || !url) {
    return res.status(400).json({ error: 'Usuario y URL son obligatorios.' });
  }
  const db = readDb();
  const newAccount = {
    id: `acc-${Date.now()}`,
    handle: handle.trim().startsWith('@') ? handle.trim() : `@${handle.trim()}`,
    name: (name || handle).trim(),
    platform: platform || 'Instagram',
    category: category || 'Educación / Gobierno',
    url: url.trim()
  };
  db.accounts.push(newAccount);
  writeDb(db);
  res.status(201).json(newAccount);
});

/**
 * Deletes a monitored account by id.
 */
app.delete('/api/accounts/:id', (req, res) => {
  const db = readDb();
  db.accounts = db.accounts.filter((a) => a.id !== req.params.id);
  writeDb(db);
  res.json({ ok: true });
});

/**
 * Analyzes a post (text and/or screenshot) and generates 3 comment drafts.
 */
app.post('/api/posts/analyze', async (req, res) => {
  try {
    const { accountId, postUrl, caption, imageBase64, imageMimeType } = req.body || {};
    if (!caption && !imageBase64) {
      return res
        .status(400)
        .json({ error: 'Pega el texto de la publicación o adjunta una captura de pantalla.' });
    }

    const db = readDb();
    const account = db.accounts.find((a) => a.id === accountId);
    const recentComments = getRecentUsedComments(10);

    const analysis = await generateCommentOptions({
      apiKey: process.env.GEMINI_API_KEY,
      accountName: account ? account.name : 'Cuenta externa',
      accountHandle: account ? account.handle : '',
      caption: caption || '',
      imageBase64: imageBase64 || null,
      imageMimeType: imageMimeType || null,
      tonePrompt: db.ownAccount.tonePrompt,
      recentComments
    });

    const newPost = {
      id: `post-${Date.now()}`,
      accountId: account ? account.id : null,
      accountName: account ? account.name : 'Otra cuenta',
      accountHandle: account ? account.handle : '',
      postUrl: (postUrl || (account ? account.url : '')).trim(),
      caption: (caption || '').trim(),
      hasScreenshot: Boolean(imageBase64),
      mode: analysis.mode,
      relevant: analysis.relevant,
      topic: analysis.topic,
      summary: analysis.summary,
      options: analysis.options,
      selectedComment: analysis.options[0]?.text || '',
      status: 'pending',
      createdAt: new Date().toISOString(),
      completedAt: null
    };

    db.posts.unshift(newPost);
    writeDb(db);
    res.status(201).json(newPost);
  } catch (err) {
    console.error('Error analizando publicación:', err);
    res.status(500).json({ error: err.message || 'Error interno al generar sugerencias.' });
  }
});

/**
 * Updates post status or selected comment.
 */
app.patch('/api/posts/:id', (req, res) => {
  const { status, selectedComment } = req.body || {};
  const db = readDb();
  const post = db.posts.find((p) => p.id === req.params.id);
  if (!post) {
    return res.status(404).json({ error: 'Publicación no encontrada.' });
  }
  if (typeof selectedComment === 'string') {
    post.selectedComment = selectedComment;
  }
  if (status && ['pending', 'done', 'skipped'].includes(status)) {
    post.status = status;
    post.completedAt = status === 'done' ? new Date().toISOString() : null;
  }
  writeDb(db);
  res.json(post);
});

/**
 * Deletes a post entry.
 */
app.delete('/api/posts/:id', (req, res) => {
  const db = readDb();
  db.posts = db.posts.filter((p) => p.id !== req.params.id);
  writeDb(db);
  res.json({ ok: true });
});

/**
 * Exports completed/all posts as CSV for reporting to the Press supervisor.
 */
app.get('/api/posts/export.csv', (req, res) => {
  const db = readDb();
  const escapeCsv = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;
  const headers = ['Fecha', 'Cuenta', 'Tema', 'Estado', 'Enlace', 'Comentario Elegido'];
  const rows = db.posts.map((p) =>
    [
      p.createdAt,
      p.accountHandle || p.accountName,
      p.topic,
      p.status,
      p.postUrl,
      p.selectedComment
    ]
      .map(escapeCsv)
      .join(',')
  );
  const csv = [headers.join(','), ...rows].join('\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="reporte-prensa-chaco.csv"');
  res.send('\uFEFF' + csv);
});

/**
 * Collects 24h posts (if Apify is configured), filters with Gemini, and sends to PrensiBot.
 */
async function executePrensiBotReport({ dryRun = false, fetchFromApify = true } = {}) {
  const db = readDb();
  const apifyToken = process.env.APIFY_TOKEN;

  if (fetchFromApify && apifyToken && apifyToken.trim()) {
    const fetched = await fetchInstagramPostsLast24h({
      apifyToken,
      accounts: db.accounts
    });
    const existingUrls = new Set(db.posts.map((p) => p.postUrl).filter(Boolean));
    const recentComments = getRecentUsedComments(10);

    for (const item of fetched) {
      if (item.postUrl && existingUrls.has(item.postUrl)) continue;
      if (!item.caption) continue;

      try {
        const analysis = await generateCommentOptions({
          apiKey: process.env.GEMINI_API_KEY,
          accountName: item.accountHandle,
          accountHandle: item.accountHandle,
          caption: item.caption,
          tonePrompt: db.ownAccount.tonePrompt,
          recentComments
        });

        db.posts.unshift({
          id: `post-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          accountId: item.accountId,
          accountName: item.accountHandle,
          accountHandle: item.accountHandle,
          postUrl: item.postUrl,
          caption: item.caption,
          hasScreenshot: false,
          mode: analysis.mode,
          relevant: analysis.relevant,
          topic: analysis.topic,
          summary: analysis.summary,
          options: analysis.options,
          selectedComment: analysis.options[0]?.text || '',
          status: analysis.relevant ? 'pending' : 'skipped',
          createdAt: item.timestamp || new Date().toISOString(),
          completedAt: null
        });
      } catch (postErr) {
        console.error(`[Prensa] Error analizando post ${item.postUrl}:`, postErr.message);
      }
    }
    writeDb(db);
  }

  const cutoffMs = Date.now() - 24 * 60 * 60 * 1000;
  const freshRelevantPosts = db.posts.filter((p) => {
    const createdMs = new Date(p.createdAt).getTime();
    return p.status === 'pending' && p.relevant !== false && createdMs >= cutoffMs;
  });

  const webhookUrl = process.env.PRENSIBOT_WEBHOOK_URL || db.automation.webhookUrl;
  return sendToPrensiBot({
    webhookUrl,
    token: process.env.PRENSIBOT_TOKEN,
    posts: freshRelevantPosts,
    dryRun
  });
}

/**
 * Triggers a manual PrensiBot report or preview (dryRun).
 */
app.post('/api/prensibot/send', async (req, res) => {
  try {
    const { dryRun = false } = req.body || {};
    const result = await executePrensiBotReport({ dryRun, fetchFromApify: !dryRun });
    res.json(result);
  } catch (err) {
    console.error('Error enviando a PrensiBot:', err);
    res.status(500).json({ error: err.message });
  }
});

/**
 * Returns { datePart: 'YYYY-MM-DD', hhmm: 'HH:MM' } in Argentina timezone reliably across OS/ICU locales.
 */
function getArgentinaDateTimeParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Argentina/Buenos_Aires',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(date);

  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return {
    datePart: `${map.year}-${map.month}-${map.day}`,
    hhmm: `${map.hour}:${map.minute}`
  };
}

let dailyJobRunning = false;

/**
 * Daily 13:00hs (America/Argentina/Buenos_Aires) scheduler tick.
 */
function startDailyScheduler() {
  setInterval(async () => {
    if (dailyJobRunning) return;
    try {
      const db = readDb();
      if (!db.automation?.dailyReportEnabled) return;

      const { datePart, hhmm } = getArgentinaDateTimeParts();
      const targetTime = db.automation.dailyTime || '13:00';

      if (hhmm >= targetTime && db.automation.lastDailyRunDate !== datePart) {
        const dayCheck = await isNonWorkingDayArgentina(
          datePart,
          db.automation.customHolidays || []
        );
        if (dayCheck.skip) {
          db.automation.lastDailyRunDate = datePart;
          writeDb(db);
          console.log(`[Scheduler] Omitido (${datePart}): ${dayCheck.reason}`);
          return;
        }

        dailyJobRunning = true;
        console.log(`[Scheduler ${hhmm}] Ejecutando reporte diario a PrensiBot (${datePart})...`);
        const result = await executePrensiBotReport({ dryRun: false, fetchFromApify: true });
        const latestDb = readDb();
        latestDb.automation.lastDailyRunDate = datePart;
        latestDb.automation.lastDailyError = null;
        writeDb(latestDb);
        console.log(`[Scheduler] Reporte enviado OK:`, result);
      }
    } catch (err) {
      console.error('[Scheduler] Error en envío diario a PrensiBot:', err);
      try {
        const latestDb = readDb();
        latestDb.automation.lastDailyError = `${new Date().toISOString()}: ${err.message}`;
        writeDb(latestDb);
      } catch (_) {}
    } finally {
      dailyJobRunning = false;
    }
  }, 30 * 1000);
}

app.listen(PORT, () => {
  console.log(`Bandeja de Prensa escuchando en http://localhost:${PORT}`);
  startDailyScheduler();
});
