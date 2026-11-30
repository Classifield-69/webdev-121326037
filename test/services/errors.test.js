'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const errors = require('../../src/services/errors');

const { ServiceError, isServiceError, KINDS } = errors;

test('ServiceError носи вид и изречение, и е обикновен Error', () => {
  const err = new ServiceError('conflict', 'Събитието е пълно.');
  assert.ok(err instanceof Error);
  assert.equal(err.name, 'ServiceError');
  assert.equal(err.kind, 'conflict');
  assert.equal(err.message, 'Събитието е пълно.');
});

test('ServiceError не знае за HTTP: няма поле status', () => {
  const err = new ServiceError('forbidden', 'Нямаш право.');
  assert.equal('status' in err, false);
  assert.equal('statusCode' in err, false);
});

test('видовете са точно validation, unauthorized, forbidden, not_found, conflict', () => {
  assert.deepEqual([...KINDS], ['validation', 'unauthorized', 'forbidden', 'not_found', 'conflict']);
  assert.ok(Object.isFrozen(KINDS));
});

test('непознат вид -> TypeError, за да не стигне грешка без статус до клиента', () => {
  assert.throws(() => new ServiceError('teapot', 'Изречение.'), TypeError);
});

test('празно или нетекстово изречение -> TypeError', () => {
  assert.throws(() => new ServiceError('conflict', ''), TypeError);
  assert.throws(() => new ServiceError('conflict', '   '), TypeError);
  assert.throws(() => new ServiceError('conflict'), TypeError);
});

test('помощните функции правят грешка от съответния вид', () => {
  const cases = [
    [errors.validation, 'validation'],
    [errors.unauthorized, 'unauthorized'],
    [errors.forbidden, 'forbidden'],
    [errors.notFound, 'not_found'],
    [errors.conflict, 'conflict'],
  ];
  for (const [make, kind] of cases) {
    const err = make('Изречение.');
    assert.ok(err instanceof ServiceError);
    assert.equal(err.kind, kind);
    assert.equal(err.message, 'Изречение.');
  }
});

test('isServiceError различава ServiceError от други грешки', () => {
  assert.equal(isServiceError(errors.conflict('Събитието е пълно.')), true);
  assert.equal(isServiceError(new Error('x')), false);
  assert.equal(isServiceError(Object.assign(new Error('x'), { kind: 'conflict' })), false);
  assert.equal(isServiceError(null), false);
});
