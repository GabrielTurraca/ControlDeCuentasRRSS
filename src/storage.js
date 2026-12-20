const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '..', 'data');
const DB_PATH = path.join(DATA_DIR, 'db.json');

const DEFAULT_DB = {
  ownAccount: {
    name: 'Dirección Regional Educativa X-A y X-B',
    instagram: 'https://www.instagram.com/regionaleducativarcia/',
    facebook: 'https://www.facebook.com/regionaleducativarcia/',
    tonePrompt:
      'Tono institucional, positivo, cercano y profesional de la Dirección Regional Educativa X-A y X-B (Resistencia, Chaco). Destacar el trabajo articulado, el compromiso con la comunidad educativa y el fortalecimiento de las trayectorias escolares. Evitar exageraciones, hashtags excesivos y frases genéricas repetitivas.'
  },
  automation: {
    webhookUrl: 'https://prensi.macrointell.com.ar/api/webhook/prensa',
    dailyReportEnabled: true,
    dailyTime: '13:00',
    lastDailyRunDate: null,
    customHolidays: []
  },
  accounts: [
    {
      id: 'acc-chaco-educacion',
      handle: '@chaco.educacion',
      name: 'Chaco Educación (MECCyT)',
      platform: 'Instagram',
      category: 'MECCyT / Gobierno',
      url: 'https://www.instagram.com/chaco.educacion/'
    },
    {
      id: 'acc-regional-xc',
      handle: '@regional.xc',
      name: 'Regional X-C',
      platform: 'Instagram',
      category: 'Regional Educativa',
      url: 'https://www.instagram.com/regional.xc/'
    },
    {
      id: 'acc-contexto-encierro',
      handle: '@contextoencierrochaco',
      name: 'Contexto de Encierro Chaco',
      platform: 'Instagram',
      category: 'Área Educativa',
      url: 'https://www.instagram.com/contextoencierrochaco/'
    },
    {
      id: 'acc-cyt-chaco',
      handle: '@cyt_chaco',
      name: 'Ciencia y Tecnología Chaco',
      platform: 'Instagram',
      category: 'Ciencia y Educación',
      url: 'https://www.instagram.com/cyt_chaco/'
    },
    {
      id: 'acc-nivel-inicial',
      handle: '@nivelinicial_chaco',
      name: 'Nivel Inicial Chaco',
      platform: 'Instagram',
      category: 'Área Educativa',
      url: 'https://www.instagram.com/nivelinicial_chaco/'
    },
    {
      id: 'acc-gobierno-chaco',
      handle: '@gobiernodelchaco',
      name: 'Gobierno del Chaco',
      platform: 'Instagram',
      category: 'Gobierno / Educación',
      url: 'https://www.instagram.com/gobiernodelchaco/'
    }
  ],
  posts: []
};

/**
 * Ensures the data directory and database file exist with default seed data.
 */
function ensureDb() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DB_PATH)) {
    fs.writeFileSync(DB_PATH, JSON.stringify(DEFAULT_DB, null, 2), 'utf8');
  }
}

/**
 * Reads and parses the JSON database.
 * @returns {object}
 */
function readDb() {
  ensureDb();
  const raw = fs.readFileSync(DB_PATH, 'utf8');
  const parsed = JSON.parse(raw);
  if (!parsed.automation) {
    parsed.automation = { ...DEFAULT_DB.automation };
  }
  return parsed;
}

/**
 * Persists the database object to disk.
 * @param {object} db
 */
function writeDb(db) {
  ensureDb();
  fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2), 'utf8');
}

/**
 * Returns the most recent used comments to prevent repetitive phrasing.
 * @param {number} limit
 * @returns {string[]}
 */
function getRecentUsedComments(limit = 10) {
  const db = readDb();
  return db.posts
    .filter((p) => p.status === 'done' && p.selectedComment)
    .slice(0, limit)
    .map((p) => p.selectedComment);
}

module.exports = {
  readDb,
  writeDb,
  getRecentUsedComments
};
