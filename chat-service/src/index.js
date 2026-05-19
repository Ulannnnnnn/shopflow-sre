const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const { Pool } = require('pg');
const client = require('prom-client');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

app.use(express.json());

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

const register = new client.Registry();
client.collectDefaultMetrics({ register });

const messagesTotal = new client.Counter({
  name: 'chat_messages_total',
  help: 'Total chat messages sent',
  registers: [register],
});
const activeConnections = new client.Gauge({
  name: 'chat_active_connections',
  help: 'Active WebSocket connections',
  registers: [register],
});

async function initDB() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS messages (
      id SERIAL PRIMARY KEY,
      from_user_id INTEGER NOT NULL,
      to_user_id INTEGER NOT NULL,
      content TEXT NOT NULL,
      read BOOLEAN DEFAULT FALSE,
      created_at TIMESTAMP DEFAULT NOW()
    )
  `);
  console.log('Chat DB initialized');
}

// REST: get message history between two users
app.get('/messages', async (req, res) => {
  try {
    const { user1, user2 } = req.query;
    if (!user1 || !user2)
      return res.status(400).json({ error: 'user1 and user2 required' });
    const result = await pool.query(`
      SELECT * FROM messages
      WHERE (from_user_id=$1 AND to_user_id=$2)
         OR (from_user_id=$2 AND to_user_id=$1)
      ORDER BY created_at ASC LIMIT 100`,
      [user1, user2]
    );
    res.json(result.rows);
  } catch { res.status(500).json({ error: 'Failed to fetch messages' }); }
});

// REST: get all conversations for a user
app.get('/conversations/:user_id', async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT DISTINCT
        CASE WHEN from_user_id=$1 THEN to_user_id ELSE from_user_id END AS other_user_id,
        MAX(created_at) AS last_message_at
      FROM messages
      WHERE from_user_id=$1 OR to_user_id=$1
      GROUP BY other_user_id
      ORDER BY last_message_at DESC`,
      [req.params.user_id]
    );
    res.json(result.rows);
  } catch { res.status(500).json({ error: 'Failed to fetch conversations' }); }
});

// REST: mark messages as read
app.patch('/messages/read', async (req, res) => {
  try {
    const { from_user_id, to_user_id } = req.body;
    await pool.query(
      'UPDATE messages SET read=TRUE WHERE from_user_id=$1 AND to_user_id=$2',
      [from_user_id, to_user_id]
    );
    res.json({ ok: true });
  } catch { res.status(500).json({ error: 'Failed to mark read' }); }
});

// WebSocket
io.on('connection', (socket) => {
  activeConnections.inc();

  socket.on('join', (userId) => {
    socket.join(`user_${userId}`);
    console.log(`User ${userId} connected`);
  });

  socket.on('send_message', async ({ from_user_id, to_user_id, content }) => {
    try {
      const result = await pool.query(
        'INSERT INTO messages (from_user_id,to_user_id,content) VALUES ($1,$2,$3) RETURNING *',
        [from_user_id, to_user_id, content]
      );
      const msg = result.rows[0];
      messagesTotal.inc();
      // Emit to both sender and receiver
      io.to(`user_${to_user_id}`).emit('new_message', msg);
      io.to(`user_${from_user_id}`).emit('new_message', msg);
    } catch (err) {
      socket.emit('error', { message: 'Failed to send message' });
    }
  });

  socket.on('disconnect', () => {
    activeConnections.dec();
  });
});

app.get('/health', (req, res) => res.json({ status: 'ok', service: 'chat' }));
app.get('/metrics', async (req, res) => {
  res.set('Content-Type', register.contentType);
  res.end(await register.metrics());
});

initDB().then(() => server.listen(4007, () => console.log('Chat Service on port 4007')));