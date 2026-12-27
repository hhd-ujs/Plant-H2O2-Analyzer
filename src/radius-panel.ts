import {getLanguage} from './i18n';
import {type LoadedImage} from './image-loader';
import {analyzeRoi} from './analysis';
import {formatMeanGray} from './gray-math';
import {fixedRadius,type Selection} from './fixed-radius';
import type {Circle} from './types';

const tr=(zh:string,en:string)=>getLanguage()==='zh'?zh:en;
export class RadiusPanel {
  private root=document.createElement('section');
  private summary=document.createElement('div');
  private token=0;
  choice?:Selection;
  constructor(private render:()=>void){
    this.root.id='radius-controls';
    this.summary.id='radius-summary';
    this.summary.setAttribute('role','status');
    this.root.append(this.summary,document.getElementById("auto-roi-apply")!);
    document.getElementById('auto-roi-preview')!.after(this.root);
    this.reset();
  }
  reset(){
    this.token++;
    this.choice=undefined;
    this.root.hidden=true;
  }
  async update(image:LoadedImage|null,base:Circle|null){
    this.reset();
    if(!image||!base){this.render();return;}
    const token=this.token, stale=()=>this.token!==token;
    this.root.hidden=false;
    this.summary.textContent=tr('正在读取…','Reading…');
    this.render();
    try{
      const choice=fixedRadius(base);
      const result=await analyzeRoi(image,choice.roi,stale);
      if(stale()||!result)return;
      this.choice=choice;
      this.summary.textContent=tr('读取半径 ','Radius ')+choice.roi.r.toFixed(2)+' px · '+tr('灰度 ','Gray ')+formatMeanGray(result.meanGray);
      this.render();
    }catch{
      if(!stale())this.summary.textContent=tr('读取失败，请检查外圆。','Check the outer circle and retry.');
    }
  }
}
