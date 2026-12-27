import { createApiReader } from './api.js';
import { createStaticReader } from './static.js';

export const createReader = () => import.meta.env.VITE_READER_MODE === 'static'
  ? createStaticReader('publication/index.json')
  : createApiReader(import.meta.env.VITE_API_BASE_PATH || '/api/v1');
