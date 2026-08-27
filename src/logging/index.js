const { logger, createLogger } = require('./logger');
const context = require('./context');
const http = require('./http');

module.exports = {
  logger,
  createLogger,

  // context
  runWithContext: context.runWithContext,
  getStore: context.getStore,
  getContext: context.getContext,
  getCorrelationId: context.getCorrelationId,
  setContextValue: context.setContextValue,
  setUserId: context.setUserId,
  extractCorrelationId: context.extractCorrelationId,
  sanitizeCorrelationId: context.sanitizeCorrelationId,
  CORRELATION_HEADER: context.CORRELATION_HEADER,
  INBOUND_HEADERS: context.INBOUND_HEADERS,

  // outgoing http
  correlationHeaders: http.correlationHeaders,
  correlatedFetch: http.correlatedFetch,
};
