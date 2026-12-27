import { clamp, clampPoint, fitTransform, imageToScreen, moveRect, rectangle, resizeViewport, screenToImage, zoomAt } from './roi-geometry';
import type { LoadedImage } from './image-loader';
import { isCircle, type Circle, type EditorSnapshot, type Point, type Rect, type Roi, type RoiShape, type Size, type Transform } from './types';
import { containsPixel, maxRadius, moveCircle, resizeCircle } from './circle-geometry';

type Drag = { type: 'draw'; anchor: Point } | { type: 'move'; start: Point; roi: Rect } | { type: 'corner'; fixed: Point; offset: Point } | { type: 'circle-draw'; anchor: Point } | { type: 'circle-move'; start: Point; roi: Circle } | { type: 'radius'; circle: Circle; distance: number } | { type: 'pan'; start: Point; transform: Transform };
type Pinch = { distance: number; center: Point; transform: Transform };
const midpoint = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** ROI state always stays in oriented original pixels. Transforms affect only the view. */
export class RoiEditor {
  private image: LoadedImage | null = null;
  private roi: Rect | null = null;
  private circle: Circle | null = null;
  private shape: RoiShape = 'rectangle';
  private dragStart: Point | null = null;
  private dragActivated = false;
  private view: Size = { width: 1, height: 1 };
  private transform: Transform = { scale: 1, tx: 0, ty: 0 };
  private pointers = new Map<number, Point>();
  private drag: Drag | null = null;
  private pinch: Pinch | null = null;
  private beforeGesture: Roi | null = null;
  private mode: 'roi' | 'pan' = 'roi';
  private observer: ResizeObserver;
  private context: CanvasRenderingContext2D;
  private raf = 0;

  constructor(private canvas: HTMLCanvasElement, private onRoi: (roi: Rect | null) => void, private onView: (zoom: number) => void, private onCircle: (circle: Circle | null) => void = () => {}) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable');
    this.context = ctx;
    canvas.addEventListener('pointerdown', this.down);
    canvas.addEventListener('pointermove', this.move);
    canvas.addEventListener('pointerup', this.up);
    canvas.addEventListener('pointercancel', this.cancel);
    canvas.addEventListener('lostpointercapture', this.up);
    canvas.addEventListener('wheel', this.wheel, { passive: false });
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(canvas);
    this.resize();
  }

  getROI(): Rect | null { return this.roi && { ...this.roi }; }
  snapshot(): EditorSnapshot { return { rectangle: this.getROI(), circle: this.getCircleROI(), shape: this.shape, mode: this.mode, view: { ...this.view }, transform: { ...this.transform } }; }
  restore(snapshot: EditorSnapshot): void {
    this.cancelGestures(); this.roi = snapshot.rectangle && { ...snapshot.rectangle }; this.circle = snapshot.circle && { ...snapshot.circle };
    this.shape = snapshot.shape; this.mode = snapshot.mode;
    if (this.image) this.transform = resizeViewport(snapshot.transform, snapshot.view, this.view, this.image);
    this.notify(); this.render();
  }
  setROI(roi: Rect): void { this.cancelGestures(); this.commit(roi); }
  getCircleROI(): Circle | null { return this.circle && { ...this.circle }; }
  getSelection(): Roi | null { return this.shape === 'circle' ? this.getCircleROI() : this.getROI(); }
  setCircleROI(circle: Circle): void { this.cancelGestures(); this.circle = { ...circle }; this.notify(); this.render(); }
  setShape(shape: RoiShape): void { this.cancelGestures(); this.shape = shape; this.notify(); this.render(); }
  private notify(): void { if (this.shape === 'circle') this.onCircle(this.getCircleROI()); else this.onRoi(this.getROI()); }
  setImage(image: LoadedImage | null): void {
    this.cancelGestures();
    this.image = image;
    this.roi = null; this.circle = null;
    this.resetROI();
    this.fit();
  }
  setMode(mode: 'roi' | 'pan'): void { this.cancelGestures(); this.mode = mode; }
  resetROI(): void { this.cancelGestures(); if (this.shape === 'circle') this.circle = null; else this.roi = null; this.notify(); this.render(); }
  fit(): void { if (this.image) this.transform = fitTransform(this.image, this.view); this.render(); }
  zoom(factor: number): void { this.applyZoom({ x: this.view.width / 2, y: this.view.height / 2 }, this.transform.scale * factor); }

  private cancelGestures(): void {
    const ids = [...this.pointers.keys()];
    this.pointers.clear(); this.drag = null; this.pinch = null; this.dragStart = null;
    for (const id of ids) if (this.canvas.hasPointerCapture(id)) this.canvas.releasePointerCapture(id);
  }
  private local(event: PointerEvent | WheelEvent): Point {
    const r = this.canvas.getBoundingClientRect();
    return { x: (event.clientX - r.left) * this.view.width / r.width, y: (event.clientY - r.top) * this.view.height / r.height };
  }
  private imagePoint(p: Point): Point { return clampPoint(screenToImage(p, this.transform), this.image!); }
  private resize(): void {
    const r = this.canvas.getBoundingClientRect();
    const newView = { width: Math.max(1, r.width), height: Math.max(1, r.height) };
    this.cancelGestures();
    if (this.image) this.transform = resizeViewport(this.transform, this.view, newView, this.image);
    this.view = newView;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(newView.width * ratio);
    this.canvas.height = Math.round(newView.height * ratio);
    this.render();
  }
  private applyZoom(anchor: Point, scale: number): void {
    if (!this.image) return;
    const base = fitTransform(this.image, this.view).scale;
    this.transform = zoomAt(this.transform, anchor, clamp(scale, base * 0.5, base * 32));
    this.render();
  }
  private corners(roi: Rect): Point[] { return [{ x: roi.x0, y: roi.y0 }, { x: roi.x1, y: roi.y0 }, { x: roi.x1, y: roi.y1 }, { x: roi.x0, y: roi.y1 }]; }
  private commit(roi: Rect): void { this.roi = roi; this.onRoi({ ...roi }); this.render(); }
  private commitCircle(circle: Circle): void { this.circle = circle; this.onCircle({ ...circle }); this.render(); }
  private circleHandles(circle: Circle): Point[] {
    const { cx, cy, r } = circle;
    return r * this.transform.scale < 34 ? [{ x: cx + r, y: cy }] : [{ x: cx + r, y: cy }, { x: cx, y: cy + r }, { x: cx - r, y: cy }, { x: cx, y: cy - r }];
  }

  private down = (e: PointerEvent): void => {
    if (!this.image || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault();
    const p = this.local(e);
    this.pointers.set(e.pointerId, p);
    this.canvas.setPointerCapture(e.pointerId);
    if (this.pointers.size >= 2) {
      // A second finger turns the whole gesture into navigation. Undo any edit
      // begun by the first finger so pinching outside/inside ROI preserves it.
      if (JSON.stringify(this.getSelection()) !== JSON.stringify(this.beforeGesture)) {
        if (this.shape === 'circle') this.circle = this.beforeGesture && isCircle(this.beforeGesture) ? { ...this.beforeGesture } : null;
        else this.roi = this.beforeGesture && !isCircle(this.beforeGesture) ? { ...this.beforeGesture } : null;
        this.notify(); this.render();
      }
      const [a, b] = [...this.pointers.values()];
      this.pinch = { distance: Math.max(1, distance(a, b)), center: midpoint(a, b), transform: { ...this.transform } };
      this.drag = null;
      return;
    }
    this.beforeGesture = this.getSelection(); this.dragStart = p; this.dragActivated = false;
    if (this.mode === 'pan') { this.drag = { type: 'pan', start: p, transform: { ...this.transform } }; return; }
    if (this.shape === 'circle') {
      const ip = screenToImage(p, this.transform);
      if (this.circle) {
        const center = imageToScreen({ x: this.circle.cx, y: this.circle.cy }, this.transform);
        const centerTarget = Math.min(12, this.circle.r * this.transform.scale * 0.45);
        if (distance(center, p) <= centerTarget) { this.drag = { type: 'circle-move', start: ip, roi: { ...this.circle } }; return; }
        const nearest = this.circleHandles(this.circle).map(handle => distance(imageToScreen(handle, this.transform), p)).sort((a, b) => a - b)[0];
        if (nearest <= 24) { this.drag = { type: 'radius', circle: { ...this.circle }, distance: Math.hypot(ip.x - this.circle.cx, ip.y - this.circle.cy) }; return; }
        if (containsPixel(this.circle, ip.x - 0.5, ip.y - 0.5)) { this.drag = { type: 'circle-move', start: ip, roi: { ...this.circle } }; return; }
      }
      if (ip.x < 0 || ip.y < 0 || ip.x > this.image.width || ip.y > this.image.height) return;
      this.drag = { type: 'circle-draw', anchor: this.imagePoint(p) }; return;
    }
    if (this.roi) {
      const corners = this.corners(this.roi);
      const center = imageToScreen(midpoint(corners[0], corners[2]), this.transform);
      const centerTarget = Math.min(12, (this.roi.x1 - this.roi.x0) * this.transform.scale / 4, (this.roi.y1 - this.roi.y0) * this.transform.scale / 4);
      if (distance(center, p) <= centerTarget) { this.drag = { type: 'move', start: screenToImage(p, this.transform), roi: { ...this.roi } }; return; }
      // nearest corner within 24 CSS pixels: a 48px diameter touch target
      const nearest = corners.map((c, i) => ({ i, d: distance(imageToScreen(c, this.transform), p) })).sort((a, b) => a.d - b.d)[0];
      if (nearest.d <= 24) { const ip = screenToImage(p, this.transform); this.drag = { type: 'corner', fixed: corners[(nearest.i + 2) % 4], offset: { x: corners[nearest.i].x - ip.x, y: corners[nearest.i].y - ip.y } }; return; }
      const ip = screenToImage(p, this.transform);
      if (ip.x >= this.roi.x0 && ip.x <= this.roi.x1 && ip.y >= this.roi.y0 && ip.y <= this.roi.y1) {
        this.drag = { type: 'move', start: ip, roi: { ...this.roi } }; return;
      }
    }
    const raw = screenToImage(p, this.transform);
    if (raw.x < 0 || raw.y < 0 || raw.x > this.image.width || raw.y > this.image.height) return;
    const anchor = this.imagePoint(p);
    this.drag = { type: 'draw', anchor };
  };
  private move = (e: PointerEvent): void => {
    if (!this.image || !this.pointers.has(e.pointerId)) return;
    e.preventDefault();
    const p = this.local(e);
    this.pointers.set(e.pointerId, p);
    if (this.pinch && this.pointers.size >= 2) {
      const [a, b] = [...this.pointers.values()];
      const center = midpoint(a, b);
      const initial = this.pinch;
      const base = fitTransform(this.image, this.view).scale;
      const scale = clamp(initial.transform.scale * distance(a, b) / initial.distance, base * 0.5, base * 32);
      const anchor = screenToImage(initial.center, initial.transform);
      this.transform = { scale, tx: center.x - anchor.x * scale, ty: center.y - anchor.y * scale };
      this.render(); return;
    }
    if (!this.drag) return;
    if (this.drag.type !== 'pan' && !this.dragActivated && this.dragStart && distance(p, this.dragStart) < 3) return;
    this.dragActivated = true;
    switch (this.drag.type) {
      case 'pan':
        this.transform = { ...this.drag.transform, tx: this.drag.transform.tx + p.x - this.drag.start.x, ty: this.drag.transform.ty + p.y - this.drag.start.y };
        this.render(); break;
      case 'draw': this.commit(rectangle(this.drag.anchor, this.imagePoint(p))); break;
      case 'corner': { const ip = screenToImage(p, this.transform); this.commit(rectangle(this.drag.fixed, clampPoint({ x: ip.x + this.drag.offset.x, y: ip.y + this.drag.offset.y }, this.image))); break; }
      case 'circle-draw': this.commitCircle({ shape: 'circle', cx: this.drag.anchor.x, cy: this.drag.anchor.y, r: Math.min(distance(this.drag.anchor, screenToImage(p, this.transform)), maxRadius(this.drag.anchor, this.image)) }); break;
      case 'circle-move': { const ip = screenToImage(p, this.transform); this.commitCircle(moveCircle(this.drag.roi, { x: ip.x - this.drag.start.x, y: ip.y - this.drag.start.y }, this.image)); break; }
      case 'radius': { const ip = screenToImage(p, this.transform); this.commitCircle(resizeCircle(this.drag.circle, this.drag.circle.r + Math.hypot(ip.x - this.drag.circle.cx, ip.y - this.drag.circle.cy) - this.drag.distance, this.image)); break; }
      case 'move': {
        const now = screenToImage(p, this.transform);
        this.commit(moveRect(this.drag.roi, { x: now.x - this.drag.start.x, y: now.y - this.drag.start.y }, this.image)); break;
      }
    }
  };
  private up = (e: PointerEvent): void => {
    if (!this.pointers.has(e.pointerId)) return;
    this.pointers.delete(e.pointerId);
    // After pinch, lifting one finger never starts an accidental ROI edit.
    this.drag = null;
    if (this.pointers.size < 2) this.pinch = null;
    if (!this.pointers.size && this.shape === 'rectangle' && this.roi && (this.roi.x0 === this.roi.x1 || this.roi.y0 === this.roi.y1)) { this.roi = null; this.onRoi(null); this.render(); }
    if (!this.pointers.size && this.shape === 'circle' && this.circle?.r === 0) { this.circle = null; this.notify(); this.render(); }
  };
  private cancel = (e: PointerEvent): void => { this.up(e); this.cancelGestures(); };
  private wheel = (e: WheelEvent): void => {
    if (!this.image) return;
    e.preventDefault();
    this.applyZoom(this.local(e), this.transform.scale * Math.exp(-e.deltaY * 0.002));
  };
  private render(): void {
    if (this.raf) return;
    this.raf = requestAnimationFrame(() => { this.raf = 0; this.draw(); });
  }
  private draw(): void {
    const ctx = this.context;
    ctx.setTransform(this.canvas.width / this.view.width, 0, 0, this.canvas.height / this.view.height, 0, 0);
    ctx.clearRect(0, 0, this.view.width, this.view.height);
    ctx.fillStyle = '#e7eeea'; ctx.fillRect(0, 0, this.view.width, this.view.height);
    if (!this.image) return;
    ctx.save();
    ctx.translate(this.transform.tx, this.transform.ty); ctx.scale(this.transform.scale, this.transform.scale);
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, this.image.width, this.image.height);
    ctx.drawImage(this.image.canvas, 0, 0);
    ctx.restore();
    if (this.shape === 'circle' && this.circle) {
      const center = imageToScreen({ x: this.circle.cx, y: this.circle.cy }, this.transform), radius = this.circle.r * this.transform.scale;
      ctx.fillStyle = 'rgba(6, 32, 24, 0.35)'; ctx.beginPath(); ctx.rect(0, 0, this.view.width, this.view.height); ctx.moveTo(center.x + radius, center.y); ctx.arc(center.x, center.y, radius, 0, Math.PI * 2); ctx.fill('evenodd');
      ctx.beginPath(); ctx.arc(center.x, center.y, radius, 0, Math.PI * 2); ctx.strokeStyle = '#fff'; ctx.lineWidth = 4; ctx.stroke(); ctx.strokeStyle = '#14b887'; ctx.lineWidth = 2; ctx.stroke();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(center.x - 5, center.y); ctx.lineTo(center.x + 5, center.y); ctx.moveTo(center.x, center.y - 5); ctx.lineTo(center.x, center.y + 5); ctx.stroke();
      for (const handle of this.circleHandles(this.circle)) { const p = imageToScreen(handle, this.transform); ctx.beginPath(); ctx.arc(p.x, p.y, 10, 0, Math.PI * 2); ctx.fillStyle = this.drag?.type === 'radius' ? '#d2f4e5' : '#fff'; ctx.fill(); ctx.strokeStyle = '#087c5a'; ctx.lineWidth = 3; ctx.stroke(); }
    } else if (this.shape === 'rectangle' && this.roi) {
      const a = imageToScreen({ x: this.roi.x0, y: this.roi.y0 }, this.transform);
      const b = imageToScreen({ x: this.roi.x1, y: this.roi.y1 }, this.transform);
      ctx.fillStyle = 'rgba(6, 32, 24, 0.35)';
      ctx.beginPath(); ctx.rect(0, 0, this.view.width, this.view.height); ctx.rect(a.x, a.y, b.x - a.x, b.y - a.y); ctx.fill('evenodd');
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 4; ctx.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y);
      ctx.strokeStyle = '#14b887'; ctx.lineWidth = 2; ctx.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y);
      for (const corner of this.corners(this.roi)) {
        const p = imageToScreen(corner, this.transform);
        ctx.beginPath(); ctx.arc(p.x, p.y, 10, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill(); ctx.strokeStyle = '#087c5a'; ctx.lineWidth = 3; ctx.stroke();
      }
    }
    this.onView(this.transform.scale / fitTransform(this.image, this.view).scale);
  }
}
