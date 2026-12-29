require('dotenv').config();
const express = require('express');
const jwt = require('jsonwebtoken');
const path = require('path');
const fs = require('fs');
const { pool, migrate } = require('./db');

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'change-this-secret';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'changeme';

const BUSINESS_NAME = 'Twin Shots Graphics';
const PUBLIC_DIR = path.join(__dirname, 'public');
const INDEX_PATH = path.join(PUBLIC_DIR, 'index.html');
const INDEX_TEMPLATE = fs.readFileSync(INDEX_PATH, 'utf8');
const INDEX_LAST_MODIFIED = fs.statSync(INDEX_PATH).mtime.toISOString().slice(0, 10);

// Behind Render/Railway/Heroku style proxies, so req.protocol reports https correctly.
app.set('trust proxy', true);
app.use(express.json());

// ---------- SEO ----------
// The public address of the site, used for canonical links, Open Graph and the sitemap.
// Set SITE_URL (e.g. https://twinshotsgraphics.com) in production; otherwise it is worked
// out from the incoming request.
function siteUrl(req) {
  const fromEnv = (process.env.SITE_URL || '').trim();
  const base = fromEnv || `${req.protocol}://${req.get('host')}`;
  return base.replace(/\/+$/, '');
}

function escapeAttr(value) {
  return String(value).replace(/[&<>"']/g, ch => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
  ));
}

const FOUNDER_DEFAULTS = {
  founder_1_name: 'Clive Makalicha',
  founder_2_name: 'Lucky Mukubonda'
};

// Short cache so the homepage doesn't hit the database on every visit.
let seoCache = { at: 0, data: null };
async function loadSeoData() {
  if (seoCache.data && Date.now() - seoCache.at < 5 * 60 * 1000) return seoCache.data;
  try {
    const [settingsRes, servicesRes] = await Promise.all([
      pool.query('SELECT key, value FROM settings'),
      pool.query('SELECT title, subtitle, price_label FROM services ORDER BY sort_order ASC, created_at ASC')
    ]);
    const settings = {};
    settingsRes.rows.forEach(r => { settings[r.key] = r.value; });
    seoCache = { at: Date.now(), data: { settings, services: servicesRes.rows } };
  } catch (err) {
    console.error('SEO data lookup failed, using defaults:', err.message);
    seoCache = { at: Date.now(), data: seoCache.data || { settings: {}, services: [] } };
  }
  return seoCache.data;
}

// "K150 – K1500", worked out from the prices set in the admin panel
function priceRange(services) {
  const prices = services
    .map(s => String(s.price_label || '').replace(/,/g, '').match(/\d+(\.\d+)?/))
    .filter(Boolean)
    .map(m => Number(m[0]));
  if (!prices.length) return null;
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  return min === max ? `K${min}` : `K${min} – K${max}`;
}

function buildJsonLd(base, ogImage, { settings, services }) {
  const founders = [1, 2].map(n => ({
    '@type': 'Person',
    name: settings[`founder_${n}_name`] || FOUNDER_DEFAULTS[`founder_${n}_name`],
    jobTitle: settings[`founder_${n}_role`] || 'Photographer & Co-Founder'
  }));

  const business = {
    '@context': 'https://schema.org',
    '@type': 'ProfessionalService',
    '@id': `${base}/#business`,
    name: BUSINESS_NAME,
    description: 'Photography, videography and graphic design studio in Mongu, Zambia, offering party, engagement and graduation vlogs, graphic design and social media management.',
    url: `${base}/`,
    image: ogImage,
    logo: `${base}/apple-touch-icon.png`,
    telephone: '+260977750399',
    ...(priceRange(services) ? { priceRange: priceRange(services) } : {}),
    currenciesAccepted: 'ZMW',
    address: {
      '@type': 'PostalAddress',
      addressLocality: 'Mongu',
      addressRegion: 'Western Province',
      addressCountry: 'ZM'
    },
    areaServed: [
      { '@type': 'City', name: 'Mongu' },
      { '@type': 'Country', name: 'Zambia' }
    ],
    founder: founders,
    contactPoint: [
      { '@type': 'ContactPoint', telephone: '+260977750399', contactType: 'customer service', name: founders[0].name, areaServed: 'ZM' },
      { '@type': 'ContactPoint', telephone: '+260779880167', contactType: 'customer service', name: founders[1].name, areaServed: 'ZM' }
    ],
    knowsAbout: ['Photography', 'Videography', 'Event vlogs', 'Graphic design', 'Social media management']
  };

  if (services.length) {
    business.hasOfferCatalog = {
      '@type': 'OfferCatalog',
      name: 'Services',
      itemListElement: services.map(s => ({
        '@type': 'Offer',
        itemOffered: {
          '@type': 'Service',
          name: s.title.trim(),
          ...(s.subtitle ? { description: s.subtitle.trim() } : {})
        },
        ...(s.price_label ? { description: s.price_label.trim() } : {})
      }))
    };
  }

  const website = {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    '@id': `${base}/#website`,
    name: BUSINESS_NAME,
    url: `${base}/`,
    publisher: { '@id': `${base}/#business` },
    inLanguage: 'en'
  };

  // Escape "<" so nothing in the data can close the <script> tag early.
  return JSON.stringify([business, website]).replace(/</g, '\\u003c');
}

async function renderIndex(req, res) {
  const base = siteUrl(req);
  const ogImage = (process.env.OG_IMAGE_URL || '').trim() || `${base}/og-image.png`;
  const data = await loadSeoData();
  const html = INDEX_TEMPLATE
    .replace(/%%SITE_URL%%/g, escapeAttr(base))
    .replace(/%%OG_IMAGE%%/g, escapeAttr(ogImage))
    .replace('%%JSON_LD%%', () => buildJsonLd(base, ogImage, data));
  res.set('Cache-Control', 'no-cache');
  res.type('html').send(html);
}

app.get(['/', '/index.html'], renderIndex);

app.get('/robots.txt', (req, res) => {
  res.type('text/plain').send(
    [
      'User-agent: *',
      'Allow: /',
      'Disallow: /admin.html',
      'Disallow: /api/',
      '',
      `Sitemap: ${siteUrl(req)}/sitemap.xml`,
      ''
    ].join('\n')
  );
});

app.get('/sitemap.xml', (req, res) => {
  const base = escapeAttr(siteUrl(req));
  res.type('application/xml').send(
`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${base}/</loc>
    <lastmod>${INDEX_LAST_MODIFIED}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>1.0</priority>
  </url>
</urlset>
`);
});

// Keep the admin panel and the API out of search results.
app.use(['/admin.html', '/api'], (req, res, next) => {
  res.set('X-Robots-Tag', 'noindex, nofollow');
  next();
});

// When the admin edits founders or services, refresh the homepage's structured data.
app.use(['/api/settings', '/api/services'], (req, res, next) => {
  if (req.method !== 'GET') res.on('finish', () => { seoCache.at = 0; });
  next();
});

app.use(express.static(PUBLIC_DIR, { index: false }));

// ---------- AUTH ----------
function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Not logged in' });
  try {
    jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ error: 'Session expired, please log in again' });
  }
}

app.post('/api/admin/login', (req, res) => {
  const { password } = req.body;
  if (password !== ADMIN_PASSWORD) {
    return res.status(401).json({ error: 'Incorrect password' });
  }
  const token = jwt.sign({ role: 'admin' }, JWT_SECRET, { expiresIn: '30d' });
  res.json({ token });
});

// Public config for Cloudinary widget
app.get('/api/config', (req, res) => {
  res.json({
    cloudName: process.env.CLOUDINARY_CLOUD_NAME || '',
    uploadPreset: process.env.CLOUDINARY_UPLOAD_PRESET || ''
  });
});

// ---------- CLIENT BOOKING ENGINE ENDPOINTS ----------
app.post('/api/bookings', async (req, res) => {
  const { client_name, client_phone, client_email, service_id, layout_label, calculated_cost, custom_notes } = req.body;
  if (!client_name || !client_phone || !service_id) {
    return res.status(400).json({ error: 'Name, contact phone, and service selection parameters are required.' });
  }
  try {
    const { rows } = await pool.query(
      `INSERT INTO bookings (client_name, client_phone, client_email, service_id, layout_label, calculated_cost, custom_notes)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
      [client_name, client_phone, client_email || '', service_id, layout_label || 'Standard Layout', calculated_cost || 'Quote Pending', custom_notes || '']
    );
    res.json(rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server database failure saving inquiry record.' });
  }
});

app.get('/api/bookings', requireAuth, async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT * FROM bookings ORDER BY created_at DESC');
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server database failure retrieving pipeline logs.' });
  }
});

app.delete('/api/bookings/:id', requireAuth, async (req, res) => {
  try {
    await pool.query('DELETE FROM bookings WHERE id = $1', [req.params.id]);
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server failed to remove client ledger slot.' });
  }
});

// ---------- SETTINGS (hero images) ----------
app.get('/api/settings', async (req, res) => {
  const { rows } = await pool.query('SELECT key, value FROM settings');
  const settings = {};
  rows.forEach(r => settings[r.key] = r.value);
  res.json(settings);
});

app.post('/api/settings', requireAuth, async (req, res) => {
  const { key, value } = req.body;
  if (!key) return res.status(400).json({ error: 'key is required' });
  await pool.query(
    `INSERT INTO settings (key, value) VALUES ($1, $2)
     ON CONFLICT (key) DO UPDATE SET value = $2`,
    [key, value]
  );
  res.json({ ok: true });
});

// ---------- GALLERY ----------
app.get('/api/gallery', async (req, res) => {
  const { rows } = await pool.query('SELECT * FROM gallery ORDER BY created_at DESC');
  res.json(rows);
});

app.post('/api/gallery', requireAuth, async (req, res) => {
  const { image_url, title, description } = req.body;
  if (!image_url) return res.status(400).json({ error: 'image_url is required' });
  const { rows } = await pool.query(
    'INSERT INTO gallery (image_url, title, description) VALUES ($1, $2, $3) RETURNING *',
    [image_url, title || '', description || '']
  );
  res.json(rows[0]);
});

app.delete('/api/gallery/:id', requireAuth, async (req, res) => {
  await pool.query('DELETE FROM gallery WHERE id = $1', [req.params.id]);
  res.json({ ok: true });
});

// ---------- TESTIMONIALS ----------
app.get('/api/testimonials', async (req, res) => {
  const { rows } = await pool.query('SELECT * FROM testimonials ORDER BY created_at DESC');
  res.json(rows);
});

app.post('/api/testimonials', requireAuth, async (req, res) => {
  const { quote, client_name, event_label } = req.body;
  if (!quote || !client_name) return res.status(400).json({ error: 'quote and client_name are required' });
  const { rows } = await pool.query(
    'INSERT INTO testimonials (quote, client_name, event_label) VALUES ($1, $2, $3) RETURNING *',
    [quote, client_name, event_label || '']
  );
  res.json(rows[0]);
});

app.delete('/api/testimonials/:id', requireAuth, async (req, res) => {
  await pool.query('DELETE FROM testimonials WHERE id = $1', [req.params.id]);
  res.json({ ok: true });
});

// ---------- PACKAGES ----------
app.get('/api/packages', async (req, res) => {
  const { rows } = await pool.query('SELECT * FROM packages ORDER BY sort_order ASC, created_at ASC');
  res.json(rows);
});

app.post('/api/packages', requireAuth, async (req, res) => {
  const { title, subtitle, price, duration, inclusions, sort_order } = req.body;
  if (!title) return res.status(400).json({ error: 'title is required' });
  const { rows } = await pool.query(
    'INSERT INTO packages (title, subtitle, price, duration, inclusions, sort_order) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *',
    [title, subtitle || '', price || '', duration || '', inclusions || '', sort_order || 0]
  );
  res.json(rows[0]);
});

app.put('/api/packages/:id', requireAuth, async (req, res) => {
  const { title, subtitle, price, duration, inclusions, sort_order } = req.body;
  const { rows } = await pool.query(
    `UPDATE packages SET title=$1, subtitle=$2, price=$3, duration=$4, inclusions=$5, sort_order=$6 WHERE id=$7 RETURNING *`,
    [title, subtitle || '', price || '', duration || '', inclusions || '', sort_order || 0, req.params.id]
  );
  res.json(rows[0]);
});

app.delete('/api/packages/:id', requireAuth, async (req, res) => {
  await pool.query('DELETE FROM packages WHERE id = $1', [req.params.id]);
  res.json({ ok: true });
});

// ---------- SERVICES ----------
app.get('/api/services', async (req, res) => {
  const { rows } = await pool.query('SELECT * FROM services ORDER BY sort_order ASC, created_at ASC');
  res.json(rows);
});

app.post('/api/services', requireAuth, async (req, res) => {
  const { title, subtitle, price_label, image_url, sort_order } = req.body;
  if (!title) return res.status(400).json({ error: 'title is required' });
  const { rows } = await pool.query(
    'INSERT INTO services (title, subtitle, price_label, image_url, sort_order) VALUES ($1,$2,$3,$4,$5) RETURNING *',
    [title, subtitle || '', price_label || '', image_url || null, sort_order || 0]
  );
  res.json(rows[0]);
});

app.put('/api/services/:id', requireAuth, async (req, res) => {
  const { title, subtitle, price_label, image_url, sort_order } = req.body;
  const { rows } = await pool.query(
    `UPDATE services SET title=$1, subtitle=$2, price_label=$3, image_url=$4, sort_order=$5 WHERE id=$6 RETURNING *`,
    [title, subtitle || '', price_label || '', image_url || null, sort_order || 0, req.params.id]
  );
  res.json(rows[0]);
});

app.delete('/api/services/:id', requireAuth, async (req, res) => {
  await pool.query('DELETE FROM services WHERE id = $1', [req.params.id]);
  res.json({ ok: true });
});

// ---------- START ----------
migrate()
  .then(() => {
    app.listen(PORT, () => console.log(`${BUSINESS_NAME} running on port ${PORT}`));
  })
  .catch((err) => {
    console.error('Failed to run migrations', err);
    process.exit(1);
  });

  
