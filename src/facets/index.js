import { registerFacet } from './registry.js';
import { extractSchema } from './schema-extractor.js';
import { extractApi } from './api-extractor.js';
import { extractUi } from './ui-extractor.js';
import { extractDoc } from './doc-extractor.js';

registerFacet('schema', extractSchema);
registerFacet('api', extractApi);
registerFacet('ui', extractUi);
registerFacet('doc', extractDoc);
