const express = require('express');
const { createProxyMiddleware } = require('http-proxy-middleware');
const cors = require('cors');
const client = require('prom-client');
const axios = require('axios'); // Добавлено для Health Check

const app = express();
app.use(cors());
app.use(express.json());

// --- Prometheus Metrics Setup ---
const register = new client.Registry();
client.collectDefaultMetrics({ register });

const httpTotal = new client.Counter({
  name: 'gateway_http_requests_total',
  help: 'Total requests through gateway',
  labelNames: ['method', 'route', 'status_code'],
  registers: [register],
});

const httpDuration = new client.Histogram({
  name: 'gateway_http_request_duration_seconds',
  help: 'Request duration in seconds',
  labelNames: ['method', 'route', 'status_code'],
  buckets: [0.05, 0.1, 0.3, 0.5, 1, 2, 5],
  registers: [register],
});

const errorTotal = new client.Counter({
  name: 'gateway_errors_total',
  help: 'Total 4xx and 5xx errors',
  labelNames: ['status_code'],
  registers: [register],
});

// Middleware для сбора метрик
app.use((req, res, next) => {
  const end = httpDuration.startTimer();
  res.on('finish', () => {
    const l = { 
      method: req.method, 
      route: req.path.split('/')[1] || 'root', 
      status_code: res.statusCode 
    };
    end(l);
    httpTotal.inc(l);
    if (res.statusCode >= 400) errorTotal.inc({ status_code: res.statusCode });
  });
  next();
});

// --- SRE: Health Check (Объединенный и исправленный) ---
app.get('/health', async (req, res) => {
  // Проверяем критические зависимости (те, что мы уже обновили)
  const services = [
    { name: 'auth',    url: 'http://auth-service:4001/health' },
    { name: 'product', url: 'http://product-service:4004/health' },
    { name: 'order',   url: 'http://order-service:4005/health' },
  ];

  try {
    const results = await Promise.allSettled(
      services.map(s => axios.get(s.url, { timeout: 1500 }))
    );

    const healthStatus = services.map((s, i) => ({
      service: s.name,
      status: results[i].status === 'fulfilled' ? 'UP' : 'DOWN',
    }));

    // Определяем, живы ли основные компоненты
    const isCriticalReady = healthStatus.every(s => s.status === 'UP');

    // Если зависимости лежат, возвращаем 503 Service Unavailable
    // Это заставит Docker помечать Gateway как Unhealthy
    res.status(isCriticalReady ? 200 : 503).json({
      status: isCriticalReady ? 'OK' : 'DEGRADED',
      gateway: 'UP',
      dependencies: healthStatus,
      timestamp: new Date()
    });
  } catch (err) {
    res.status(500).json({ status: 'ERROR', message: err.message });
  }
});

// --- Метрики для Prometheus ---
app.get('/metrics', async (req, res) => {
  res.set('Content-Type', register.contentType);
  res.end(await register.metrics());
});

// --- Прокси-маршруты (Proxy Routes) ---

app.use('/auth', createProxyMiddleware({
  target: 'http://auth-service:4001',
  changeOrigin: true,
  pathRewrite: { '^/auth': '' },
}));

app.use('/products', createProxyMiddleware({
  target: 'http://product-service:4004',
  changeOrigin: true,
}));

app.use('/orders', createProxyMiddleware({
  target: 'http://order-service:4005',
  changeOrigin: true,
}));

app.use('/users', createProxyMiddleware({
  target: 'http://user-service:4006',
  changeOrigin: true,
}));

app.use('/messages', createProxyMiddleware({
  target: 'http://chat-service:4007',
  changeOrigin: true,
}));

app.use('/conversations', createProxyMiddleware({
  target: 'http://chat-service:4007',
  changeOrigin: true,
}));

// Запуск сервера
const PORT = 4000;
app.listen(PORT, () => {
  console.log(` API Gateway active on port ${PORT}`);
});