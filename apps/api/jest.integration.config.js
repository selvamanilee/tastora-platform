/** Runs against the real PostgreSQL and Redis named by TEST_DATABASE_URL and TEST_REDIS_URL. */
/** @type {import('jest').Config} */
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/test'],
  globalSetup: '<rootDir>/test/global-setup.ts',
};
