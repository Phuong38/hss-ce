export const CONFIDENCE = {
  SAME_FILE: 1.0,
  RESOLVED: 0.9,
  HEURISTIC: 0.7
};

export function computeEdgeConfidence(fromFile, toFile, resolution) {
  if (fromFile === toFile) return CONFIDENCE.SAME_FILE;
  if (resolution === 'resolved') return CONFIDENCE.RESOLVED;
  return CONFIDENCE.HEURISTIC;
}
