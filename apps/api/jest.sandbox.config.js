const { loadRootEnvFile } = require('@tastora/config');

// Here rather than in the test, because Jest gives tests a copy of the environment.
loadRootEnvFile();

/** Talks to Razorpay's own test mode, with the keys in the root .env. */
/** @type {import('jest').Config} */
module.exports = { preset: 'ts-jest', testEnvironment: 'node', roots: ['<rootDir>/sandbox'] };
