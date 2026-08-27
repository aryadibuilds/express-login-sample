const express = require('express');
const correlationMiddleware = require('./middleware/correlation');
const requestLogger = require('./middleware/request-logger');
const authRoutes = require('./routes/auth.routes');
const { notFound, errorHandler } = require('./middleware/errorHandler');

const app = express();

// Correlation id + request context first, so everything below it (and every
// log line it produces) is tagged with the same id.
app.use(correlationMiddleware);
app.use(requestLogger);

app.use(express.json());

app.get('/health', (req, res) => res.json({ status: 'ok' }));

app.use('/api/auth', authRoutes);

app.use(notFound);
app.use(errorHandler);

module.exports = app;
