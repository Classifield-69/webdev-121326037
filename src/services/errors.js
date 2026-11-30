'use strict';
// Грешките, с които сервизите отказват. Сервизът не знае за HTTP или MCP:
// казва само какъв е отказът (kind) и с какво изречение да се покаже.
// HTTP слоят превежда kind в статус (src/middleware/errors.js);
// MCP показва същото изречение с isError: true (AC-13).

const KINDS = Object.freeze(['validation', 'unauthorized', 'forbidden', 'not_found', 'conflict']);

class ServiceError extends Error {
  constructor(kind, message) {
    if (!KINDS.includes(kind)) throw new TypeError(`Непознат вид грешка: ${kind}`);
    if (typeof message !== 'string' || message.trim() === '') {
      throw new TypeError('ServiceError изисква изречение за потребителя.');
    }
    super(message);
    this.name = 'ServiceError';
    this.kind = kind;
  }
}

const isServiceError = (err) => err instanceof ServiceError;

module.exports = {
  KINDS,
  ServiceError,
  isServiceError,
  validation: (message) => new ServiceError('validation', message),
  unauthorized: (message) => new ServiceError('unauthorized', message),
  forbidden: (message) => new ServiceError('forbidden', message),
  notFound: (message) => new ServiceError('not_found', message),
  conflict: (message) => new ServiceError('conflict', message),
};
