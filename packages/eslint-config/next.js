import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTypescript from 'eslint-config-next/typescript';
import { ignores, promises, rules } from './base.js';

export default [ignores, ...nextVitals, ...nextTypescript, rules, promises];
