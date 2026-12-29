const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');
const env = require('./config/env');
const apiRoutes = require('./routes');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');

const app = express();

app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(
  cors({
    origin: env.clientUrl.split(',').map((s) => s.trim()),
    credentials: true,
  })
);
app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true, limit: '5mb' }));
if (env.nodeEnv !== 'test') {
  app.use(morgan('dev'));
}

// Gentle rate limiting on auth endpoints
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  message: { success: false, message: 'Too many authentication attempts. Try again later.' },
});
app.use('/api/auth/login', authLimiter);
app.use('/api/auth/google', authLimiter);

app.use('/api', apiRoutes);

app.get('/', (_req, res) => {
  res.json({
    name: 'Kayo Business System API',
    version: '1.0.0',
    currency: 'ETB',
    database: 'MongoDB Atlas',
    health: '/api/health',
  });
});

app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
