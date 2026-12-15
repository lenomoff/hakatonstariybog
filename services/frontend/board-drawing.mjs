// INTEGRATION: team-workspace — safe AI geometry, compiled into existing board elements.
const colors=new Set(['blue','gold','green','red']);
const bad=()=>{throw Error('Некорректный рисунок ИИ. Доска не изменена.');};
export function normalizeDrawing(drawing){
 if(!drawing||!Array.isArray(drawing.elements)||!drawing.elements.length||drawing.elements.length>24)bad();
 return {elements:drawing.elements.map(e=>{
  if(!e||!colors.has(e.color||'blue'))bad();
  const color=e.color||'blue';
  const number=key=>{const n=e[key];if(typeof n!=='number'||!Number.isFinite(n)||Math.abs(n)>4000)bad();return n;};
  if(e.type==='note'){if(typeof e.text!=='string'||!e.text.trim()||e.text.length>400)bad();return {type:'note',color,x:number('x'),y:number('y'),text:e.text};}
  if(e.type==='arrow')return {type:'arrow',color,...Object.fromEntries(['x1','y1','x2','y2'].map(k=>[k,number(k)]))};
  if(e.type==='stroke'){
   if(!Array.isArray(e.points)||e.points.length<2||e.points.length>1200||e.points.some(p=>!Array.isArray(p)||p.length!==2||p.some(n=>typeof n!=='number'||!Number.isFinite(n)||Math.abs(n)>4000)))bad();
   return {type:'stroke',color,points:e.points.map(p=>[...p])};
  }
  if(!['rectangle','ellipse','diamond'].includes(e.type))bad();
  const x=number('x'),y=number('y'),w=number('width'),h=number('height');if(w<20||h<20||w>1200||h>1200||Math.abs(x+w)>4000||Math.abs(y+h)>4000)bad();
  let points;
  if(e.type==='rectangle')points=[[x,y],[x+w,y],[x+w,y+h],[x,y+h],[x,y]];
  else if(e.type==='diamond')points=[[x+w/2,y],[x+w,y+h/2],[x+w/2,y+h],[x,y+h/2],[x+w/2,y]];
  else points=Array.from({length:49},(_,i)=>[Math.round((x+w/2+Math.cos(i*Math.PI/24)*w/2)*100)/100,Math.round((y+h/2+Math.sin(i*Math.PI/24)*h/2)*100)/100]);
  return {type:'stroke',color,points};
 })};
}
