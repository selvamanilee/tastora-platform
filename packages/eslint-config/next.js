import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTypescript from 'eslint-config-next/typescript';
import { ignores, rules } from './base.js';

export default [ignores, ...nextVitals, ...nextTypescript, rules];
