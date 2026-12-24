// Instagram module - barrel exports
// Note: service.js re-exports templates functions, so we don't export templates.js directly
export * from './service.js';
export type {
  ListingData,
  InstagramTemplateCategory,
  InstagramTemplateStyle,
  InstagramLayout,
  InstagramLayoutVariant,
  InstagramOverlayVariant,
  InstagramTemplateView,
} from './templates.js';
export { createInstagramRouter, createInstagramPublicImageRouter, type InstagramRouterDeps } from './router.js';
