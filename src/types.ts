export interface Point { x: number; y: number }
export interface Size { width: number; height: number }
/** Floating point coordinates in the oriented original image, never CSS pixels. */
export interface Rect { x0: number; y0: number; x1: number; y1: number }
export interface PixelBounds extends Rect, Size { pixelCount: number }
export interface MeanRgb { r: number; g: number; b: number }
export interface GrayResult extends PixelBounds { meanGray: number; meanRgb?: MeanRgb }
export interface Transform { scale: number; tx: number; ty: number }
export interface Circle { shape: 'circle'; cx: number; cy: number; r: number }
export type RoiShape = 'rectangle' | 'circle';
export type Roi = Rect | Circle;
export interface CircleGrayResult { shape: 'circle'; cx: number; cy: number; r: number; diameter: number; pixelCount: number; meanGray: number; meanRgb?: MeanRgb }
export type AnalysisResult = GrayResult | CircleGrayResult;
export const isCircle = (roi: Roi): roi is Circle => 'shape' in roi && roi.shape === 'circle';
export interface EditorSnapshot { rectangle: Rect | null; circle: Circle | null; shape: RoiShape; mode: 'roi' | 'pan'; view: Size; transform: Transform }
export type AnalysisSlot = 'single' | 'blank' | 'sample';
export interface Calibration { name: string; a: number; b: number; cMin: number; cMax: number; timeMin: number; validUntil: string | null; disabled: boolean }
export interface ConcentrationResult { value: number; log10C: number; range: 'within' | 'below' | 'above' }
