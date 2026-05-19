const express = require('express');
const { Pool } = require('pg');
const axios = require('axios');
const client = require('prom-client');
const amqp = require('amqplib'); // Добавлена библиотека для RabbitMQ [cite: 40]

const app = express();
app.use(express.json());

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const RABBITMQ_URL = process.env.RABBITMQ_URL || 'amqp://rabbitmq:5672';

// --- Prometheus Metrics Setup ---
const register = new client.Registry();
client.collectDefaultMetrics({ register });

const ordersCreated = new client.Counter({
  name: 'orders_created_total',
  help: 'Total orders created',
  registers: [register],
});
const ordersFailed = new client.Counter({
  name: 'orders_failed_total',
  help: 'Total failed order attempts',
  registers: [register],
});

// --- RabbitMQ Logic (Async Communication) --- 
let channel;
async function connectRabbit() {
  try {
    const connection = await amqp.connect(RABBITMQ_URL);
    channel = await connection.createChannel();
    await channel.assertQueue('order_events', { durable: true });
    console.log('✅ Connected to RabbitMQ');
  } catch (err) {
    console.error('❌ RabbitMQ connection failed, retrying in 5s...', err.message);
    setTimeout(connectRabbit, 5000);
  }
}

async function publishOrderEvent(order) {
  if (!channel) return console.error('No RabbitMQ channel available');
  channel.sendToQueue('order_events', Buffer.from(JSON.stringify(order)), {
    persistent: true
  });
  console.log(`[Message Broker] Event sent for Order #${order.id}`);
}

// --- Database Init ---
async function initDB() {
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS orders (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL,
        status VARCHAR(20) DEFAULT 'pending',
        total_amount DECIMAL(10,2) NOT NULL,
        created_at TIMESTAMP DEFAULT NOW()
      );
    `);
    console.log('📦 Order DB initialized');
  } catch (err) {
    console.error('Order DB initialization failed:', err);
    process.exit(1);
  }
}

// --- API Routes ---

app.post('/orders', async (req, res) => {
  const { user_id, items } = req.body;
  if (!user_id || !items?.length)
    return res.status(400).json({ error: 'user_id and items required' });

  try {
    let total = 0;
    // Логика проверки продуктов через axios остается прежней
    for (const item of items) {
      const { data: product } = await axios.get(`http://product-service:4004/products/${item.product_id}`, { timeout: 3000 });
      total += product.price * item.quantity;
    }

    const orderResult = await pool.query(
      'INSERT INTO orders (user_id, total_amount) VALUES ($1,$2) RETURNING *',
      [user_id, total.toFixed(2)]
    );
    const order = orderResult.rows[0];

    // ВАЖНО: Отправляем событие в очередь для Payment и Notification [cite: 32, 33, 40]
    await publishOrderEvent({
      id: order.id,
      user_id: order.user_id,
      total: order.total_amount,
      status: order.status,
      timestamp: order.created_at
    });

    ordersCreated.inc();
    res.status(201).json(order);
  } catch (err) {
    console.error('Order creation failure:', err.message);
    ordersFailed.inc();
    res.status(500).json({ error: 'Failed to create order' });
  }
});

app.get('/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    const rabbitReady = channel ? 'connected' : 'disconnected';
    res.status(200).json({ 
      status: 'UP', 
      database: 'connected',
      broker: rabbitReady,
      service: 'order-service' 
    });
  } catch (err) {
    res.status(503).json({ status: 'DOWN', reason: err.message });
  }
});

app.get('/metrics', async (req, res) => {
  res.set('Content-Type', register.contentType);
  res.end(await register.metrics());
});

// Start Server
const PORT = 4005;
initDB().then(() => {
  connectRabbit(); // Запуск подключения к брокеру [cite: 40]
  const server = app.listen(PORT, () => console.log(`🚀 Order Service active on port ${PORT}`));

  process.on('SIGTERM', () => {
    server.close(async () => {
      await pool.end();
      console.log('Resources released');
    });
  });
});