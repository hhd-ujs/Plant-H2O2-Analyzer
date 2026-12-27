export type ErrorCode = 'invalidRoi' | 'emptyRoi' | 'pixelRead' | 'unsupportedFormat' | 'heicDecode' | 'decodeFailed' | 'tooLarge' | 'colorUnsupported' | 'badDimensions';

export class AnalysisError extends Error {
  constructor(public readonly code: ErrorCode) {
    super(code);
    this.name = 'AnalysisError';
  }
}
export type QuantErrorCode = 'curveName' | 'curveSlope' | 'curveIntercept' | 'curveRange' | 'curveTime' | 'curveDate' | 'curveExpired' | 'curveDisabled' | 'curveUnconfirmed' | 'quantNumber' | 'quantGray' | 'copySize';
export class QuantError extends Error {
  constructor(public readonly code: QuantErrorCode) { super(code); this.name = 'QuantError'; }
}
