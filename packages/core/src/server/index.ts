export {
  type StreamingAppOptions,
  type StreamingHandler,
  type StreamingHandlerOptions,
  createBufferedRender,
  createStreamingHandler,
} from './handler';
export {
  type StreamingAngularRenderOptions,
  type StreamingBootstrap,
  type StreamingBootstrapFunction,
  type StreamingRootComponent,
  renderStreamingAngular,
  whenRendered,
} from './streaming-angular-renderer';
export { ChunkRenderer, type StreamFlush } from './chunk-renderer';
export { RequestTracker } from './request-tracker';
export { MANUAL_DEFER_BLOCKS, ServerDeferBlocks } from './defer-blocks';
export { nameTemplates } from '../angular/template-ids';

// For packages that put markup of their own into a streamed response. It is
// Angular's hydration format, which is private to Angular and can change with it.
export { EVENT_DISPATCH_CONTRACT_ID } from '../angular/event-contract';
export {
  ANCHOR_PREFIX,
  BLOCK_ATTRIBUTE,
  HYDRATION_ATTRIBUTE,
  NGH,
  NGH_DATA_KEY,
  NGH_DEFER_KEY,
  type SerializedDeferBlock,
  type SerializedView,
  TEXT_MARKERS,
  rootNodesOf,
} from '../angular/hydration-data';
export { isOneComponent } from '../angular/templates';
export {
  type EventTypes,
  READY_MARKUP,
  type ReadyMarkup,
  type ReadyMarkupContext,
  type ReadyMarkupSlot,
} from './ready-markup';
