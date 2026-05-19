const express = require('express');
const { Pool } = require('pg');
const client = require('prom-client');

const app = express();
app.use(express.json());

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

const register = new client.Registry();
client.collectDefaultMetrics({ register });

const httpTotal = new client.Counter({
  name: 'user_http_requests_total',
  help: 'Total HTTP requests',
  labelNames: ['method', 'route', 'status_code'],
  registers: [register],
});

app.use((req, res, next) => {
  res.on('finish', () => {
    httpTotal.inc({ method: req.method, route: req.path, status_code: res.statusCode });
  });
  next();
});

async function initDB() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS user_profiles (
      id SERIAL PRIMARY KEY,
      user_id INTEGER UNIQUE NOT NULL,
      full_name VARCHAR(200),
      phone VARCHAR(30),
      address TEXT,
      avatar_url TEXT,
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW()
    )
  `);
  console.log('User DB initialized');
}

// GET user profile
app.get('/users/:user_id/profile', async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT * FROM user_profiles WHERE user_id=$1', [req.params.user_id]
    );
    if (!result.rows[0])
      return res.status(404).json({ error: 'Profile not found' });
    res.json(result.rows[0]);
  } catch { res.status(500).json({ error: 'Failed to fetch profile' }); }
});

// POST create or update profile (upsert)
app.post('/users/:user_id/profile', async (req, res) => {
  try {
    const { full_name, phone, address, avatar_url } = req.body;
    const result = await pool.query(`
      INSERT INTO user_profiles (user_id, full_name, phone, address, avatar_url)
      VALUES ($1,$2,$3,$4,$5)
      ON CONFLICT (user_id) DO UPDATE
        SET full_name=EXCLUDED.full_name,
            phone=EXCLUDED.phone,
            address=EXCLUDED.address,
            avatar_url=EXCLUDED.avatar_url,
            updated_at=NOW()
      RETURNING *`,
      [req.params.user_id, full_name, phone, address, avatar_url]
    );
    res.json(result.rows[0]);
  } catch { res.status(500).json({ error: 'Failed to update profile' }); }
});

// GET all users (admin)
app.get('/users', async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM user_profiles ORDER BY id');
    res.json(result.rows);
  } catch { res.status(500).json({ error: 'Failed to fetch users' }); }
});

app.get('/health', (req, res) => res.json({ status: 'ok', service: 'users' }));
app.get('/metrics', async (req, res) => {
  res.set('Content-Type', register.contentType);
  res.end(await register.metrics());
});

initDB().then(() => app.listen(4006, () => console.log('User Service on port 4006')));