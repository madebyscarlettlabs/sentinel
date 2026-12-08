const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const config = require('./config');
const authRoutes = require('./routes/auth');

const app = express();

app.set('trust proxy', config.trustProxy); // correct client IPs behind reverse proxies (see TRUST_PROXY)
app.use(helmet());
app.use(cors({ origin: config.clientOrigin, credentials: true }));
app.use(express.json({ limit: '10kb' }));

app.get('/api/health', (req, res) => res.json({ status: 'ok' }));
app.use('/api/auth', authRoutes);
app.use('/api/users', require('./routes/users'));
app.use('/api/logs', require('./routes/logs'));

app.use((req, res) => res.status(404).json({ error: 'Not found' }));

// Central error handler: never leak internals to the client.
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  // Client mistakes (bad JSON, body too large) are 4xx, not server errors.
  if (err.status && err.status >= 400 && err.status < 500) {
    return res.status(err.status).json({ error: err.status === 413 ? 'Request too large' : 'Invalid request' });
  }
  console.error(err);
  res.status(500).json({ error: 'Something went wrong' });
});

module.exports = app;
