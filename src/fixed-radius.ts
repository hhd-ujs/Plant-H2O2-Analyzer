import type {Circle} from './types';

export interface Selection { base:Circle; roi:Circle }

// Always derive the reading circle from the supplied outer circle, never a prior ROI.
export function fixedRadius(base:Circle):Selection {
  return {base,roi:{...base,r:base.r*90/100}};
}
