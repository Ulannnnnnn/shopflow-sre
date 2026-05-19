const express = require('express');
const { Pool } = require('pg');
const client = require('prom-client');

const app = express();
app.use(express.json());

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

// --- Prometheus Metrics Setup ---
const register = new client.Registry();
client.collectDefaultMetrics({ register });

const httpTotal = new client.Counter({
  name: 'product_http_requests_total',
  help: 'Total HTTP requests',
  labelNames: ['method', 'route', 'status_code'],
  registers: [register],
});

const httpDuration = new client.Histogram({
  name: 'product_http_request_duration_seconds',
  help: 'Request duration in seconds',
  labelNames: ['method', 'route', 'status_code'],
  registers: [register],
});

// Middleware for metrics
app.use((req, res, next) => {
  const end = httpDuration.startTimer();
  res.on('finish', () => {
    const labels = { method: req.method, route: req.path, status_code: res.statusCode };
    end(labels); 
    httpTotal.inc(labels);
  });
  next();
});

// --- Database Init & Seeding ---
async function initDB() {
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS products (
        id SERIAL PRIMARY KEY,
        name VARCHAR(200) NOT NULL,
        description TEXT,
        price DECIMAL(10,2) NOT NULL,
        stock INTEGER DEFAULT 0,
        category VARCHAR(100),
        created_at TIMESTAMP DEFAULT NOW()
      )
    `);

    const count = await pool.query('SELECT COUNT(*) FROM products');
    if (parseInt(count.rows[0].count) === 0) {
      await pool.query(`
        INSERT INTO products (name, description, price, stock, category) VALUES
        ('Laptop Pro', 'High performance laptop', 999.99, 50, 'Electronics'),
        ('Wireless Mouse', 'Ergonomic wireless mouse', 29.99, 200, 'Electronics'),
        ('Desk Chair', 'Comfortable office chair', 249.99, 30, 'Furniture'),
        ('Notebook', 'A5 lined notebook', 4.99, 500, 'Stationery'),
        ('Coffee Mug', 'Ceramic coffee mug 350ml', 9.99, 150, 'Kitchen')
      `);
      console.log('Database seeded with initial products');
    }
    console.log(' Product DB initialized');
  } catch (err) {
    console.error(' Product DB initialization failed:', err);
    process.exit(1);
  }
}

// --- API Routes ---

app.get('/products', async (req, res) => {
  try {
    const { category, search } = req.query;
    let query = 'SELECT * FROM products WHERE 1=1';
    const params = [];
    if (category) { params.push(category); query += ` AND category=$${params.length}`; }
    if (search)   { params.push(`%${search}%`); query += ` AND name ILIKE $${params.length}`; }
    query += ' ORDER BY id';
    const result = await pool.query(query, params);
    res.json(result.rows);
  } catch (err) {
    console.error('Fetch products error:', err);
    res.status(500).json({ error: 'Failed to fetch products' });
  }
});

app.get('/products/:id', async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM products WHERE id=$1', [req.params.id]);
    if (!result.rows[0]) return res.status(404).json({ error: 'Product not found' });
    res.json(result.rows[0]);
  } catch (err) {
    console.error('Fetch single product error:', err);
    res.status(500).json({ error: 'Failed to fetch product' });
  }
});

app.post('/products', async (req, res) => {
  try {
    const { name, description, price, stock = 0, category } = req.body;
    if (!name || !price) return res.status(400).json({ error: 'name and price required' });
    const result = await pool.query(
      'INSERT INTO products (name,description,price,stock,category) VALUES ($1,$2,$3,$4,$5) RETURNING *',
      [name, description, price, stock, category]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    console.error('Create product error:', err);
    res.status(500).json({ error: 'Failed to create product' });
  }
});

app.patch('/products/:id/stock', async (req, res) => {
  try {
    const { delta } = req.body; 
    const result = await pool.query(
      'UPDATE products SET stock = stock + $1 WHERE id=$2 AND stock + $1 >= 0 RETURNING *',
      [delta, req.params.id]
    );
    if (!result.rows[0]) return res.status(400).json({ error: 'Insufficient stock or not found' });
    res.json(result.rows[0]);
  } catch (err) {
    console.error('Update stock error:', err);
    res.status(500).json({ error: 'Failed to update stock' });
  }
});

// --- SRE: Health & Metrics ---

app.get('/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    res.status(200).json({ 
      status: 'UP', 
      service: 'product-service', 
      database: 'connected',
      timestamp: new Date() 
    });
  } catch (err) {
    res.status(503).json({ status: 'DOWN', database: 'disconnected', error: err.message });
  }
});

app.get('/metrics', async (req, res) => {
  res.set('Content-Type', register.contentType);
  res.end(await register.metrics());
});

// Start Server
const PORT = 4004;
initDB().then(() => {
  const server = app.listen(PORT, () => console.log(`🚀 Product Service live on port ${PORT}`));

  // Graceful Shutdown
  process.on('SIGTERM', () => {
    console.log('SIGTERM: cleaning up Product Service');
    server.close(() => {
      pool.end();
      console.log('Product Service resources closed');
    });
  });
});