/**
 * Fetches recent Instagram posts (last 24h) via Apify Instagram Post Scraper.
 * Never uses the official Press account credentials.
 * @param {object} params
 * @returns {Promise<Array<object>>}
 */
async function fetchInstagramPostsLast24h({ apifyToken, accounts }) {
  if (!apifyToken || !apifyToken.trim()) {
    throw new Error('APIFY_TOKEN no está configurado.');
  }

  const igAccounts = accounts.filter(
    (a) => a.platform === 'Instagram' && a.url && a.url.includes('instagram.com/')
  );
  if (igAccounts.length === 0) return [];

  const directUrls = igAccounts.map((a) => a.url.trim());
  const endpoint = `https://api.apify.com/v2/acts/apify~instagram-post-scraper/run-sync-get-dataset-items?token=${encodeURIComponent(apifyToken.trim())}`;

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username: directUrls,
      resultsLimit: 3
    })
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Error de Apify (${res.status}): ${errText}`);
  }

  const items = await res.json();
  const cutoffMs = Date.now() - 24 * 60 * 60 * 1000;

  return (Array.isArray(items) ? items : [])
    .filter((item) => {
      const ts = item.timestamp ? new Date(item.timestamp).getTime() : Date.now();
      return ts >= cutoffMs;
    })
    .map((item) => {
      const ownerUsername = (item.ownerUsername || '').toLowerCase();
      const matchedAccount = igAccounts.find((a) =>
        a.handle.toLowerCase().replace('@', '') === ownerUsername
      );
      return {
        accountId: matchedAccount ? matchedAccount.id : null,
        accountHandle: ownerUsername ? `@${ownerUsername}` : matchedAccount?.handle || '',
        postUrl: item.url || (item.shortCode ? `https://www.instagram.com/p/${item.shortCode}/` : ''),
        caption: item.caption || '',
        timestamp: item.timestamp || new Date().toISOString()
      };
    });
}

module.exports = {
  fetchInstagramPostsLast24h
};
