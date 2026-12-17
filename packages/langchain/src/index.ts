/**
 * `@sproutsdata.ai/langchain`: the SproutsData tools and search as LangChain
 * tools and a retriever.
 *
 * ```ts
 * import { sproutsDataTools } from '@sproutsdata.ai/langchain';
 *
 * const tools = sproutsDataTools(); // reads SPROUTSDATA_API_KEY
 * ```
 *
 * A thin layer over the `sproutsdata` SDK. The tools (`sprouts_search`,
 * `sprouts_similar`, `sprouts_entity_lookup`) are `sproutsdata/tools`, with
 * the SproutsData MCP server's input schemas and result shape (it serves them as
 * `sproutsdata_search`, `sproutsdata_similar_companies` and
 * `sproutsdata_record_lookup`); this
 * package adds only what LangChain needs to call them. Transport, retries,
 * validation, result shaping and the error policy all live in the SDK.
 */

export type { ConnectionOptions as SproutsDataConnection } from 'sproutsdata/tools';
export type { SproutsDataDocumentMetadata } from './document.js';
export { SproutsDataRetriever, type SproutsDataRetrieverFields } from './retriever.js';
export { sproutsDataTools, type SproutsDataToolsOptions } from './toolkit.js';
export {
  SproutsDataEntityLookup,
  SproutsDataFindSimilar,
  SproutsDataSearchResults,
  SproutsDataTool,
  type SproutsDataToolFields,
} from './tools.js';
export { VERSION } from './version.js';
