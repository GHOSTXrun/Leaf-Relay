import { altitude, flightTime, serial } from './physics.js';

function fieldTexture(w,h,mobile) {
  const layer=document.createElement('canvas');layer.width=w;layer.height=h;
  const c=layer.getContext('2d');
  const xLead=mobile?.53:.67, yLead=mobile?.36:.55;
  // The air currents twist around the specimen. Every line has a fixed world position.
  c.lineWidth=.75;
  for(let line=0;line<70;line++){
    const v=(line-35)/35;
    c.strokeStyle='rgba(191,158,91,'+(.10+.15*(.5+.5*Math.cos(line*.31)))+')';
    c.beginPath();
    for(let pixel=0;pixel<=w+3;pixel+=3){
      const x=pixel/w;
      const shelf=Math.exp(-Math.pow((x-xLead+.09)/.25,2));
      const envelope=.36-.22*Math.exp(-Math.pow((x-xLead-.03)/.23,2));
      const yy=yLead+.22*Math.sin(x*6.4+.2)-.15*shelf+envelope*v+.064*Math.sin(x*8.2+v*2.5)+.029*Math.sin(x*14.4+v*4);
      if(!pixel)c.moveTo(pixel,yy*h);else c.lineTo(pixel,yy*h);
    }c.stroke();
  }
  // Dotted low-altitude topography makes displacement legible near touchdown.
  for(let row=0;row<46;row++){
    for(let col=0;col<205;col++){
      const x=col/204, z=row/45;
      const ridge=.54+.13*Math.sin(5.6*x-.2)+.08*Math.cos(10*x+.6)+.055*Math.sin(x*20+z*2);
      const y=ridge+(.99-ridge)*z+.03*Math.sin(x*12-z*4);
      const a=.05+.26*Math.pow(1-z,.7)*(.48+.52*Math.sin(13*x+z*9)**2);
      c.fillStyle='rgba(211,176,100,'+a+')';c.fillRect(x*w,y*h,1.1,1);
    }
  }
  const shade=c.createLinearGradient(0,0,mobile?w*.38:w*.50,0);
  shade.addColorStop(0,mobile?'rgba(25,28,21,.2)':'rgba(25,28,21,.95)');shade.addColorStop(1,'rgba(25,28,21,0)');
  c.fillStyle=shade;c.fillRect(0,0,w,h);
  if(mobile){const mask=c.createLinearGradient(0,h*.44,0,h);mask.addColorStop(0,'rgba(25,28,21,0)');mask.addColorStop(1,'rgba(25,28,21,.87)');c.fillStyle=mask;c.fillRect(0,0,w,h);}
  // Small plotting crosses rendered at grid intersections.
  c.strokeStyle='#b8b28c45';c.lineWidth=.8;
  for(let x=35;x<w;x+=108) for(let y=33;y<h;y+=108){
    c.beginPath();c.moveTo(x-2,y);c.lineTo(x+2,y);c.moveTo(x,y-2);c.lineTo(x,y+2);c.stroke();
  }
  return layer;
}
export function makeSky(scene,canvas,tracker,leaf) {
  const c=canvas.getContext('2d'),pref=matchMedia('(prefers-reduced-motion: reduce)');
  let w=0,h=0,field,last=0,mobile=false,boost=0;
  function size(){
    w=scene.clientWidth;h=scene.clientHeight;if(!w||!h)return;
    const dpr=Math.min(devicePixelRatio||1,2);
    canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);c.setTransform(dpr,0,0,dpr,0,0);
    mobile=matchMedia('(max-width:610px)').matches;field=fieldTexture(w,h,mobile);last=-1e4;
  }
  new ResizeObserver(size).observe(scene);size();
  return {
    wind(){boost=1;},
    draw(t,flight,now){
      if(!field||t-last<(pref.matches?180:32))return;
      last=t;
      const landed=flight && now>=flight.deadline;
      const s=flight?(Math.min(now,flight.deadline)-flight.started)/1000:t/1000;
      const drift=pref.matches||landed?0:Math.sin(s*.69);
      const alive=flight&&now<flight.deadline;
      const alt=flight?altitude(flight,now):48;
      const base=mobile?.54:.684;
      const x=w*(base+(pref.matches?0:.022*Math.sin(s*.47)));
      const range=mobile?.34:.61, ground=mobile?.45:.79;
      const y=h*(flight?ground-range*alt/100:(mobile?.255:.42))+drift*5;
      tracker.style.left=x+'px';tracker.style.top=y+'px';
      leaf.style.transform='rotate('+(-12+drift*7+(alive?boost*-14:0))+'deg)';
      c.clearRect(0,0,w,h);c.drawImage(field,0,0,w,h);
      c.save();c.setLineDash([2,7]);c.strokeStyle='#c0b07750';c.beginPath();c.moveTo(w*(mobile?.20:.47),h*ground);c.lineTo(w-16,h*ground);c.stroke();c.restore();
      if(!pref.matches){
        for(let i=0;i<24;i++){
          const seed=(i*.61803398)%1;
          const px=((seed*w+s*(5+i%4)+i*37)%w);
          const py=h*((i*.283+.11)%1)+Math.sin(s*.4+i)*5;
          c.fillStyle=i%5===0?'#e4b87485':'#d8c99540';c.fillRect(px,py,i%5===0?2:1,1);
        }
        if(boost>.03){
          c.beginPath();c.ellipse(x,y+18,(1-boost)*105+30,(1-boost)*45+14,-.24,0,2*Math.PI);
          c.strokeStyle='rgba(255,192,105,'+boost*.6+')';c.stroke();boost*=.955;
        }
      }
    }
  };
}
export async function drawSpecimen(canvas,flight,events) {
  const original=document.querySelector('#leaf');await original.decode();
  const c=canvas.getContext('2d'),w=canvas.width,h=canvas.height;
  c.fillStyle='#1a1e17';c.fillRect(0,0,w,h);
  c.strokeStyle='#373d2e';c.lineWidth=1;
  for(let x=24;x<w;x+=30){c.beginPath();c.moveTo(x,24);c.lineTo(x,h-24);c.stroke();}
  for(let y=24;y<h;y+=30){c.beginPath();c.moveTo(24,y);c.lineTo(w-24,y);c.stroke();}
  c.strokeStyle='#857b54';c.strokeRect(24,24,w-48,h-48);
  const ph=450,pw=ph*original.naturalWidth/original.naturalHeight;
  const paper=document.createElement('canvas');paper.width=Math.ceil(pw);paper.height=ph;
  const p=paper.getContext('2d');p.drawImage(original,0,0,pw,ph);p.globalCompositeOperation='source-atop';p.lineCap='round';
  p.strokeStyle='#e8ce85';p.lineWidth=2.4;
  p.beginPath();p.moveTo(pw*.25,ph*.96);p.quadraticCurveTo(pw*.45,ph*.7,pw*.65,ph*.06);p.stroke();
  const strands=events.slice(0,200);
  // A side vein encodes one sampled gust. Height and arrival interval set its reach and bend.
  strands.forEach((g,i)=>{
    const pos=(i+1)/(strands.length+1), side=i%2?1:-1;
    const y=.81-.6*pos, x=.38+.23*pos;
    const delay=i?(g.at-strands[i-1].at)/1000:flight.id%13;
    const reach=.13+Math.min(1,g.height/80)*.19+.025*Math.sin(flight.id+i);
    p.lineWidth=1.2+Math.min(3,delay*.15);p.strokeStyle='rgba(255,220,142,.87)';
    p.beginPath();p.moveTo(pw*x,ph*y);p.quadraticCurveTo(pw*(x+side*reach*.6),ph*(y-.035),pw*(x+side*reach),ph*(y-.07-.13*(1+Math.sin(delay))*.5));p.stroke();
  });
  c.drawImage(paper,(w-pw)/2,92);c.fillStyle='#c9c7a9';c.font='17px monospace';c.fillText('LEAF RELAY   /   HERBARIUM',55,65);
  c.textAlign='right';c.fillText('SPECIMEN '+serial(flight.id),w-55,65);c.textAlign='left';
  c.fillStyle='#f2ecd6';c.font='italic 58px Georgia';c.fillText('Flight '+serial(flight.id),55,610);
  c.font='20px monospace';c.fillStyle='#dacb98';c.fillText(flightTime(flight.deadline-flight.started)+' AIRTIME    /    '+flight.gusts+' GUST'+(flight.gusts===1?'':'S')+'    /    '+flight.pilots+' PILOT'+(flight.pilots===1?'':'S'),56,663);
  c.fillStyle='#bfc3ae';c.font='17px monospace';c.fillText('Last gust by '+flight.lastName,56,715);
  c.textAlign='right';c.fillText(new Date(flight.deadline).toISOString().slice(0,10)+' UTC',w-55,715);c.textAlign='left';
}
