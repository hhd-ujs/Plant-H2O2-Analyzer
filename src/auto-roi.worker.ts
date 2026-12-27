import { detectCircles, type DetectionImage } from './auto-roi';
self.onmessage = (event: MessageEvent<DetectionImage>) => {
  try { self.postMessage({result:detectCircles(event.data)}); }
  catch { self.postMessage({error:true}); }
};
