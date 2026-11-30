import { COMMERCE_FOUNDATION_MODULES } from './commerceProjectFoundations.mjs';
import { COMMERCE_DELIVERY_MODULES } from './commerceProjectDelivery.mjs';
import { COMMERCE_DEBUGGING_MODULE } from './commerceProjectDebugging.mjs';

export const COMMERCE_PROJECT_PATH = '/learn/commerce-platform';
export const COMMERCE_PROJECT_TITLE = 'Build a Corporate-Style Commerce Platform';
export const COMMERCE_PROJECT_MODULES = [
  ...COMMERCE_FOUNDATION_MODULES,
  ...COMMERCE_DELIVERY_MODULES.flatMap(item => item.id === 'handover-and-defend' ? [COMMERCE_DEBUGGING_MODULE, item] : [item]),
];

export function commerceProjectProgressId(moduleId) {
  return `commerce-platform-${moduleId}`;
}
