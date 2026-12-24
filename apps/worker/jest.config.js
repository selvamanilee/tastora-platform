// Loaded here because Jest gives test files a copy of process.env.
require('@tastora/config').loadRootEnvFile();

/** @type {import('jest').Config} */
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/src'],
  globalSetup: '<rootDir>/src/testing/global-setup.ts',
};
