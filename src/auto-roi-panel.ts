import {RadiusPanel} from './radius-panel';
import type {Selection} from './fixed-radius';
import { getLanguage } from './i18n';
import { circlePixelRows } from './circle-geometry';
import { mapCandidate, type CircleCandidate, type DetectionResult } from './auto-roi';
import { openPanel } from './ui-shell';
import type { LoadedImage } from './image-loader';
import type { Circle, Point } from './types';

const words = {
  zh:{button:'自动选圆',title:'自动选圆 · 90%',close:'取消',scan:'正在寻找候选轮廓…',note:'橙线为参考外圆，绿色实线为读取圆。请核对轮廓。',guided:'点中心辅助定位',guide:'请在照片上点一下水凝胶中心',apply:'应用圆形',prev:'上一个',next:'下一个',empty:'未找到可靠圆形。可点中心辅助定位，或取消后手动选圆。',failed:'识别未完成，请重试或手动选圆。',invalid:'圆形须完整位于原图内，半径须大于零。',manual:'R 为水凝胶外圆半径，读取半径固定为 0.90 R。',ready:'候选',uncertain:'存在相近候选，需人工核对。',small:'照片太小，无法识别轮廓；请使用手动选圆。'},
  en:{button:'Auto circle',title:'Auto circle · 90%',close:'Cancel',scan:'Finding candidate contours…',note:'Orange: reference circle. Solid green: reading ROI. Check the outline.',guided:'Tap center to locate',guide:'Tap the hydrogel center in this photo',apply:'Apply circle',prev:'Previous',next:'Next',empty:'No reliable circle found. Try tapping the center, or cancel and select manually.',failed:'Detection failed. Retry or select manually.',invalid:'The whole circle must fit the original image and have a positive radius.',manual:'R is the outer radius. The reading radius is 0.90 R.',ready:'Candidate',uncertain:'Similar candidates found; check manually.',small:'Photo too small for detection; select manually.'}
};
type Word=keyof typeof words.zh;
const text=(key:Word)=>words[getLanguage()][key];
const byId=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T;

/** Transactional preview: existing ROI/results are unchanged until explicit Apply. */
export class AutoRoiPanel {
  private dialog:HTMLDialogElement;
  private worker:Worker|null=null;
  private timer:number|undefined;
  private generation=0;
  private image:LoadedImage|null=null;
  private candidates:CircleCandidate[]=[];
  private index=0;
  private guiding=false;
  private working=false;
  private message:Word|null=null;
  private mappedView={scale:1,x:0,y:0,sourceX:0,sourceY:0};
  private radius:RadiusPanel;
  private update(){void this.radius.update(this.image,this.edited());}
  constructor(private current:()=>LoadedImage|null,private apply:(circle:Circle,choice:Selection)=>void){
    const button=document.createElement('button');button.id='auto-roi';button.type='button';
    document.querySelector('.photo-actions')!.append(button);
    this.dialog=document.createElement('dialog');this.dialog.id='auto-roi-sheet';this.dialog.className='settings-sheet auto-roi-sheet';this.dialog.setAttribute('aria-labelledby','auto-roi-title');
    this.dialog.innerHTML=`<div class="sheet-header"><h2 id="auto-roi-title"></h2><button id="auto-roi-close" type="button" class="sheet-close"></button></div><div class="sheet-content"><p id="auto-roi-note" class="hint"></p><canvas id="auto-roi-preview" aria-label="Candidate contour preview"></canvas><p id="auto-roi-message" role="status" aria-live="polite"></p><div class="auto-candidate-controls"><button id="auto-roi-prev" type="button"></button><span id="auto-roi-count"></span><button id="auto-roi-next" type="button"></button></div><button id="auto-roi-guide" type="button"></button><div id="auto-roi-fields" class="coordinate-grid"><label>cx · px<input id="auto-cx" type="number" step="any" inputmode="decimal"></label><label>cy · px<input id="auto-cy" type="number" step="any" inputmode="decimal"></label><label>R · px<input id="auto-r" type="number" step="any" inputmode="decimal"></label></div><p id="auto-roi-manual" class="hint"></p><button id="auto-roi-apply" type="button" class="primary"></button><button id="auto-roi-exact" type="button"></button></div>`;
    document.body.append(this.dialog);this.radius=new RadiusPanel(()=>this.render());
    button.addEventListener('click',()=>{this.invalidate();this.image=this.current();if(!this.image)return;this.dialog.showModal();this.draw();this.run();});
    byId('auto-roi-close').addEventListener('click',()=>this.dialog.close());
    this.dialog.addEventListener('close',()=>{if(!this.dialog.open)this.stop();});
    byId('auto-roi-guide').addEventListener('click',()=>{this.stop();this.guiding=true;this.message='guide';this.render();});
    byId('auto-roi-preview').addEventListener('click',event=>{
      if(!this.guiding||!this.image)return;
      const rect=byId('auto-roi-preview').getBoundingClientRect(),canvas=byId<HTMLCanvasElement>('auto-roi-preview');
      const x=((event.clientX-rect.left)*canvas.width/rect.width-this.mappedView.x)/this.mappedView.scale+this.mappedView.sourceX;
      const y=((event.clientY-rect.top)*canvas.height/rect.height-this.mappedView.y)/this.mappedView.scale+this.mappedView.sourceY;
      if(x<0||y<0||x>=this.image.width||y>=this.image.height)return;
      this.run({x,y});
    });
    for(const[id,d]of [['auto-roi-prev',-1],['auto-roi-next',1]] as const)byId(id).addEventListener('click',()=>{this.index=(this.index+d+this.candidates.length)%this.candidates.length;this.select();});
    for(const id of ['auto-cx','auto-cy','auto-r'])byId(id).addEventListener('input',()=>{this.update();});
    byId('auto-roi-apply').addEventListener('click',()=>{const choice=this.radius.choice;if(!choice||!this.edited()||this.image!==this.current()||this.working||this.guiding)return;this.dialog.close();this.apply(choice.roi,choice);});
    byId('auto-roi-exact').addEventListener('click',()=>{this.dialog.close();openPanel('roi');});
    this.refresh(null,false);
  }
  refresh(image:LoadedImage|null,loading:boolean){
    byId<HTMLButtonElement>('auto-roi').disabled=!image||loading;
    byId('auto-roi').textContent=text('button');
    this.render();
  }
  invalidate(){this.stop();if(this.dialog.open)this.dialog.close();this.image=null;this.candidates=[];this.guiding=false;this.message=null;}
  private stop(){this.radius.reset();this.generation++;this.worker?.terminate();this.worker=null;window.clearTimeout(this.timer);this.working=false;}
  private run(hint?:Point){
    this.stop();const image=this.image;if(!image)return;this.guiding=false;this.candidates=[];this.index=0;this.message='scan';this.working=true;this.render();
    const token=this.generation,scale=Math.min(1,480/Math.max(image.width,image.height));
    const canvas=document.createElement('canvas');canvas.width=Math.round(image.width*scale);canvas.height=Math.round(image.height*scale);
    if(Math.min(canvas.width,canvas.height)<24){this.working=false;this.message='small';this.render();return;}
    try{
      const context=canvas.getContext('2d',{willReadFrequently:true});if(!context)throw Error();
      context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height);context.drawImage(image.canvas,0,0,canvas.width,canvas.height);
      const pixels=context.getImageData(0,0,canvas.width,canvas.height);
      const worker=new Worker(new URL('./auto-roi.worker.ts',import.meta.url),{type:'module'});this.worker=worker;
      const fail=()=>{if(token!==this.generation)return;this.stop();this.message='failed';this.render();};
      worker.onerror=fail;
      worker.onmessage=(event:MessageEvent<{result?:DetectionResult;error?:boolean}>)=>{
        if(token!==this.generation||!this.dialog.open||image!==this.current())return;
        if(event.data.error||!event.data.result){fail();return;}
        try{
          this.candidates=event.data.result.candidates.map(c=>mapCandidate(c,canvas,image)).filter(c=>{try{circlePixelRows(c.circle,image);return true;}catch{return false;}});
          this.stop();this.message=this.candidates.length?null:'empty';this.select();
        }catch{fail();}
      };
      this.timer=window.setTimeout(fail,15000);
      worker.postMessage({width:canvas.width,height:canvas.height,data:pixels.data,hint:hint?{x:hint.x*canvas.width/image.width,y:hint.y*canvas.height/image.height}:undefined},[pixels.data.buffer]);
    }catch{this.stop();this.message='failed';this.render();}
  }
  private select(){
    const circle=this.candidates[this.index]?.circle;
    for(const key of ['cx','cy','r'] as const)byId<HTMLInputElement>('auto-'+key).value=circle?String(circle[key]):'';
    this.update();
  }
  private edited():Circle|null{
    if(!this.image||!this.candidates.length)return null;
    const circle:Circle={shape:'circle',cx:byId<HTMLInputElement>('auto-cx').valueAsNumber,cy:byId<HTMLInputElement>('auto-cy').valueAsNumber,r:byId<HTMLInputElement>('auto-r').valueAsNumber};
    try{circlePixelRows(circle,this.image);return circle;}catch{return null;}
  }
  private render(){
    byId('auto-roi-title').textContent=text('title');byId('auto-roi-close').textContent=text('close');byId('auto-roi-note').textContent=text('note');byId('auto-roi-manual').textContent=text('manual');
    for(const[id,key]of [['auto-roi-guide','guided'],['auto-roi-apply','apply'],['auto-roi-prev','prev'],['auto-roi-next','next']] as const)byId(id).textContent=text(key);
    byId('auto-roi-exact').textContent=getLanguage()==='zh'?'手动精确设置':'Manual precise ROI';
    const ambiguous=this.candidates.length>1&&this.candidates[0].score-this.candidates[1].score<.06;
    const circle=this.edited();
    byId('auto-roi-message').textContent=this.message?text(this.message):this.candidates.length&&!circle?text('invalid'):ambiguous?text('uncertain'):'';
    byId('auto-roi-message').className=this.message==='failed'||this.message==='empty'||(!circle&&!!this.candidates.length)?'warning':'hint';
    byId('auto-roi-fields').hidden=!this.candidates.length||this.working||this.guiding;
    byId('auto-roi-count').textContent=this.candidates.length?`${text('ready')} ${this.index+1}/${this.candidates.length}`:'—';
    for(const id of ['auto-roi-prev','auto-roi-next'])byId<HTMLButtonElement>(id).disabled=this.working||this.guiding||this.candidates.length<2;
    byId<HTMLButtonElement>('auto-roi-apply').disabled=!this.radius.choice||!circle||this.working||this.guiding;
    byId<HTMLButtonElement>('auto-roi-guide').disabled=this.working;
    this.dialog.dataset.state=this.working?'working':this.guiding?'guiding':this.candidates.length?'candidate':'empty';
    this.draw();
  }
  private draw(){
    const canvas=byId<HTMLCanvasElement>('auto-roi-preview'),image=this.image;if(!this.dialog.open||!image)return;
    canvas.width=480;canvas.height=320;
    const candidate=this.candidates[this.index],circle=this.edited();
    const focus=!this.guiding&&!this.working&&candidate?(circle??candidate.circle):null;
    const sw=focus?Math.min(image.width,focus.r*3.5):image.width,sh=focus?Math.min(image.height,focus.r*3.5):image.height;
    const sourceX=focus?Math.max(0,Math.min(image.width-sw,focus.cx-sw/2)):0,sourceY=focus?Math.max(0,Math.min(image.height-sh,focus.cy-sh/2)):0;
    const scale=Math.min(canvas.width/sw,canvas.height/sh),x=(canvas.width-sw*scale)/2,y=(canvas.height-sh*scale)/2;
    this.mappedView={scale,x,y,sourceX,sourceY};const context=canvas.getContext('2d');if(!context)return;
    context.fillStyle='#eef3ef';context.fillRect(0,0,480,320);context.drawImage(image.canvas,sourceX,sourceY,sw,sh,x,y,sw*scale,sh*scale);
    if(this.guiding||this.working)return;
    if(!candidate)return;
    context.fillStyle='#00f090';for(const p of candidate.contour){context.beginPath();context.arc(x+(p.x-sourceX)*scale,y+(p.y-sourceY)*scale,1.4,0,Math.PI*2);context.fill();}
    if(!circle)return;
    const cx=x+(circle.cx-sourceX)*scale,cy=y+(circle.cy-sourceY)*scale;
    context.beginPath();context.arc(cx,cy,circle.r*scale,0,Math.PI*2);context.strokeStyle='#ffb020';context.lineWidth=2;context.stroke();
    const choice=this.radius.choice;
    if(choice){
      context.beginPath();context.arc(cx,cy,choice.roi.r*scale,0,Math.PI*2);
      context.strokeStyle='#fff';context.lineWidth=4;context.stroke();
      context.strokeStyle='#007658';context.lineWidth=2;context.stroke();
    }
    context.beginPath();context.moveTo(cx-4,cy);context.lineTo(cx+4,cy);context.moveTo(cx,cy-4);context.lineTo(cx,cy+4);context.stroke();
  }
}
