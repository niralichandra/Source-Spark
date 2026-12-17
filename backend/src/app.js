const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const { env } = require('./config/env');
const { apiLimiter } = require('./middleware/rateLimits');
const originCheck = require('./middleware/originCheck');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');
const authRoutes = require('./routes/auth');
const meRoutes = require('./routes/me');
const projectRoutes = require('./routes/projects');
const statsRoutes = require('./routes/stats');
const issueRoutes = require('./routes/issues');
const recommendationRoutes = require('./routes/recommendations');
const adminRoutes = require('./routes/admin');
const roadmapRoutes = require('./routes/roadmaps');
const publicProfileRoutes = require('./routes/publicProfiles');

const createApp = () => {
  const app = express();

  // Behind a hosting proxy (Render, Railway, ...) this makes req.ip the real client IP for rate limiting.
  if (env.NODE_ENV === 'production') {
    app.set('trust proxy', 1);
  }

  app.use(helmet());
  // credentials: lets a frontend on another allowed origin send the session cookie.
  app.use(cors({ origin: env.CLIENT_ORIGINS, credentials: true }));
  app.use(cookieParser());
  app.use(express.json({ limit: '100kb' }));
  app.use(originCheck);

  app.get('/api/health', (req, res) => {
    res.json({ status: 'ok' });
  });

  app.use('/api', apiLimiter);
  app.use('/api/auth', authRoutes);
  app.use('/api/me', meRoutes);
  app.use('/api/projects', projectRoutes);
  app.use('/api/issues', issueRoutes);
  app.use('/api/recommendations', recommendationRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/roadmaps', roadmapRoutes);
  app.use('/api/u', publicProfileRoutes);
  app.use('/api/stats', statsRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
};

module.exports = createApp;
