import { writeFileSync } from 'node:fs';
import { typeDefs } from '../services/api-gateway/src/schema.js';
writeFileSync(new URL('../docs/schema.graphql', import.meta.url), typeDefs.trim().replace(/^ {2}/gm, '') + '\n');
