import { promises } from './fs.js';

export const { readFile, writeFile, mkdtemp, mkdir, rm, stat, readdir } = promises;
export default promises;
