import { useEffect, useRef, type CSSProperties } from 'react';
import type { LocalWeather } from '../features/DateWeatherCard';

export type SkyCondition = 'clear' | 'partly-cloudy' | 'overcast' | 'fog' | 'rain' | 'thunder' | 'snow';

export function skyCondition(code: number): SkyCondition {
  if (code === 0) return 'clear';
  if (code === 1 || code === 2) return 'partly-cloudy';
  if (code === 45 || code === 48) return 'fog';
  if ([71, 73, 75, 77, 85, 86].includes(code)) return 'snow';
  if ([95, 96, 99].includes(code)) return 'thunder';
  if ([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return 'rain';
  return 'overcast';
}

export const skyLabels: Record<SkyCondition, string> = {
  clear: '晴朗', 'partly-cloudy': '局部多雲', overcast: '陰天', fog: '霧', rain: '雨天', thunder: '雷雨', snow: '雪天'
};

// Deterministic, original sky artwork. No external images, traffic, or location
// data are needed to render it; the only inputs are the weather code and is_day.
function hash(x: number, y: number, seed: number) {
  const n = Math.imul(x + seed * 17, 374761393) + Math.imul(y + seed * 23, 668265263);
  const v = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((v ^ (v >>> 16)) >>> 0) / 4294967295;
}
function mix(a: number, b: number, t: number) { return a + (b - a) * t; }
function smooth(x: number) { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t); }
function noise(x: number, y: number, seed: number) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = smooth(x - ix), fy = smooth(y - iy);
  return mix(mix(hash(ix, iy, seed), hash(ix + 1, iy, seed), fx), mix(hash(ix, iy + 1, seed), hash(ix + 1, iy + 1, seed), fx), fy);
}
function fractal(x: number, y: number, seed: number) {
  let sum = 0, amplitude = .53;
  for (let i = 0; i < 5; i++) { sum += amplitude * noise(x, y, seed + i * 11); x = x * 2.07 + 7.4; y = y * 2.04 - 3.2; amplitude *= .49; }
  return sum;
}
function radial(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, stops: [number, string][]) {
  const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
  for (const [at, color] of stops) gradient.addColorStop(at, color);
  ctx.fillStyle = gradient; ctx.fillRect(x-radius, y-radius, radius*2, radius*2);
}
function paintMoon(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  radial(ctx, x, y, r*3.1, [[0,'rgba(218,231,255,.19)'],[.36,'rgba(207,224,254,.07)'],[1,'rgba(210,226,251,0)']]);
  const diameter=192, moon=document.createElement('canvas');
  moon.width=moon.height=diameter;
  const m=moon.getContext('2d'); if(!m)return;
  const image=m.createImageData(diameter,diameter);
  // Overlapping basalt plains, fine relief and softly illuminated impact craters.
  const craters=Array.from({length:55},(_,i)=>({
    x:(hash(i,2,83)-.5)*1.85,y:(hash(i,5,83)-.5)*1.85,
    r:.014+Math.pow(hash(i,8,83),2.8)*.117,
    depth:7+hash(i,9,83)*18
  })).filter(c=>c.x*c.x+c.y*c.y<.89);
  const basins=[[-.42,-.18,.39,.26],[-.28,.40,.24,.32],[.32,-.34,.25,.23],[.38,.10,.25,.27],[-.07,-.48,.17,.18]];
  for(let j=0;j<diameter;j++)for(let i=0;i<diameter;i++){
    const nx=(i+.5-diameter/2)/(diameter/2),ny=(j+.5-diameter/2)/(diameter/2),rr=nx*nx+ny*ny,k=(j*diameter+i)*4;
    if(rr>=1)continue;
    const z=Math.sqrt(1-rr), terrain=fractal(nx*5+10,ny*5+8,46),fine=fractal(nx*31+40,ny*31+28,98);
    let basalt=0;
    for(const [bx,by,rx,ry] of basins){
      const distance=((nx-bx)/rx)**2+((ny-by)/ry)**2;
      basalt=Math.max(basalt, smooth((1.25-distance+(terrain-.43)*1.6)*1.1));
    }
    let relief=0;
    for(const crater of craters){
      const dx=nx-crater.x,dy=ny-crater.y;
      if(Math.abs(dx)>crater.r*1.4||Math.abs(dy)>crater.r*1.4)continue;
      const d=Math.hypot(dx,dy)/crater.r;
      if(d>1.3)continue;
      const rim=Math.exp(-((d-.93)**2)/.021);
      const inner=Math.exp(-((d-.65)**2)/.075);
      const lit=(dx*.7+dy*.55)/(crater.r||1);
      relief+=crater.depth*(rim*(.26-lit*.62)+inner*(-.28+lit*.6));
    }
    const illumination=.77+.23*z-.13*nx-.10*ny;
    const base=(218-57*basalt+41*(terrain-.48)+32*(fine-.45)+relief)*illumination;
    image.data[k]=base*.95;image.data[k+1]=base*.98;image.data[k+2]=base*1.035;
    image.data[k+3]=Math.round(smooth((1-Math.sqrt(rr))*50)*255);
  }
  m.putImageData(image,0,0);ctx.drawImage(moon,x-r,y-r,r*2,r*2);
}

function paintSky(canvas: HTMLCanvasElement, condition: SkyCondition, isDay: boolean) {
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  // Bound the texture raster on large screens; retain crisp stars and moon.
  const ratio=Math.min(1.5, 1280/Math.max(rect.width,rect.height));
  const w=Math.max(1,Math.round(rect.width*ratio)), h=Math.max(1,Math.round(rect.height*ratio));
  canvas.width=w;canvas.height=h;
  const ctx=canvas.getContext('2d'); if(!ctx) return;
  const dense=condition==='overcast'||condition==='rain'||condition==='thunder'||condition==='snow'||condition==='fog';
  const dark=condition==='thunder';
  const tones=isDay?(dark?['#293744','#515866']:dense?['#405b73','#8191a0']:['#225c9a','#91c2d9']):(dark?['#111724','#2e3548']:dense?['#172334','#465468']:['#060c20','#273650']);
  const sky=ctx.createLinearGradient(0,0,w*.20,h);
  sky.addColorStop(0,tones[0]);sky.addColorStop(1,tones[1]);ctx.fillStyle=sky;ctx.fillRect(0,0,w,h);
  const lightX=w*.76,lightY=h*.13;
  if(isDay && !dense) {
    const r=Math.min(w,h)*.043;
    radial(ctx,lightX,lightY,r*7.5,[[0,'rgba(255,240,203,.76)'],[.17,'rgba(255,236,197,.32)'],[.45,'rgba(255,226,170,.09)'],[1,'rgba(255,240,200,0)']]);
    radial(ctx,lightX,lightY,r,[[0,'rgba(255,253,239,1)'],[.8,'rgba(255,249,218,.95)'],[1,'rgba(255,237,184,0)']]);
  } else if(!isDay && !dense) {
    const count=Math.min(650,Math.round(w*h/2050)+170);
    for(let i=0;i<count;i++){
      const x=hash(i,4,8)*w,y=hash(i,18,27)*h;
      const brightness=hash(i,9,51), r=.25+Math.pow(brightness,4.7)*1.18;
      const tint=hash(i,12,19)>.85?'255,226,196':'225,239,255';
      ctx.fillStyle='rgba('+tint+','+(.23+.68*brightness)*(1-.34*y/h)+')';
      ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();
      if(brightness>.965) radial(ctx,x,y,3.7,[[0,'rgba(226,240,255,.25)'],[1,'rgba(226,240,255,0)']]);
    }
    paintMoon(ctx,lightX,lightY,Math.min(w,h)*.081);
  }
}

// Clouds are separate transparent textures. CSS moves the layers independently,
// while the horizon, sun, moon and stars remain fixed behind them.
function paintClouds(canvas: HTMLCanvasElement, condition: SkyCondition, isDay: boolean, layer: 0|1) {
  const width=canvas.clientWidth,height=canvas.clientHeight;if(!width||!height)return;
  const far=layer===0, limit=far?315:430;
  const w=Math.max(150,Math.round(limit*Math.min(1,width/height)));
  const h=Math.max(160,Math.round(limit*Math.min(1,height/width)));
  canvas.width=w;canvas.height=h;
  const ctx=canvas.getContext('2d');if(!ctx)return;
  const fog=condition==='fog', clear=condition==='clear', partly=condition==='partly-cloudy', dark=condition==='thunder';
  const bitmap=ctx.createImageData(w,h),aspect=width/height;
  const seed=far?73:19;
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    const u=i/w,v=j/h;
    const x=u*(far?3.0:4.2)*Math.max(1,aspect),y=v*(far?6.2:5.1)*Math.max(1,1/aspect);
    const broad=fractal(x+4.4,y+12.2,seed);
    const wisps=fractal(x*1.9+33,y*.95+27,seed+43);
    const n=broad*.77+wisps*.23;
    const band=.10*Math.sin(v*12+u*2+layer*1.4)+.04*Math.sin(v*27-u*3);
    const threshold=clear?(far?.48:.53):partly?(far?.43:.46):fog?.22:dark?.24:.30;
    const thickness=smooth((n+band-threshold)*(clear?5.2:partly?4.9:3.9));
    const light=smooth((fractal(x+.25,y-.24,seed)-.25)*2.3);
    const high=isDay?(dark?120:(clear||partly)?244:185):(dark?88:(clear||partly)?136:141);
    const low=isDay?(dark?54:(clear||partly)?147:90):(dark?31:(clear||partly)?43:54);
    const luminance=mix(low,high,light);
    // Wispy cirrus on clear nights are deliberately faint so the star field and
    // lunar disk stay visible; low, thick rain clouds obscure the entire sky.
    const clearFade=clear?(.68+.32*Math.sin(v*9+u*.8)**2):1;
    const opacityScale=clear?(isDay?(far?.31:.51):(far?.18:.26)):partly?(far?.45:.81):fog?(far?.39:.65):(far?.46:.86);
    const k=(j*w+i)*4;
    bitmap.data[k]=luminance*.91;bitmap.data[k+1]=luminance*.99;bitmap.data[k+2]=Math.min(255,luminance*1.10+8);
    bitmap.data[k+3]=Math.round(thickness*opacityScale*clearFade*(fog?(.5+.5*v):1)*255);
  }
  ctx.putImageData(bitmap,0,0);
}
export function WeatherBackdrop({ weather, mode='weather' }: { weather: LocalWeather | null; mode?: 'weather'|'day'|'night' }) {
  const ref=useRef<HTMLCanvasElement>(null),farCloud=useRef<HTMLCanvasElement>(null),nearCloud=useRef<HTMLCanvasElement>(null);
  const live=mode==='weather'?weather:null;
  const condition=live?skyCondition(live.code):'clear',isDay=live?live.isDay:mode==='day';
  const rainy=condition==='rain'||condition==='thunder',snowy=condition==='snow';
  useEffect(()=>{
    const canvas=ref.current;if(!canvas)return;
    let frame=0;
    const update=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>{paintSky(canvas,condition,isDay);if(farCloud.current)paintClouds(farCloud.current,condition,isDay,0);if(nearCloud.current)paintClouds(nearCloud.current,condition,isDay,1);});};
    update();
    const observer=typeof ResizeObserver==='undefined'?null:new ResizeObserver(update);
    observer?.observe(canvas);
    window.addEventListener('resize',update);
    return()=>{observer?.disconnect();window.removeEventListener('resize',update);cancelAnimationFrame(frame);};
  },[condition,isDay]);
  const count=condition==='thunder'?88:rainy?60:snowy?45:0;
  return <div className="background-scene live-weather-scene" data-background-mode={mode} data-weather-condition={condition} data-weather-day={isDay} aria-hidden="true">
    <canvas ref={ref} className="live-sky-canvas"/>
    <canvas ref={farCloud} className="live-cloud-canvas live-cloud-far"/>
    <canvas ref={nearCloud} className="live-cloud-canvas live-cloud-near"/>
    <div className="live-sky-shade"/>
    {(rainy||snowy)&&<div className={'weather-precipitation '+(rainy?'weather-rain':'weather-snow')} key={condition}>
      {Array.from({length:count},(_,i)=><i key={i} style={{
        '--p-x':(hash(i,11,91)*110-5)+'%',
        '--p-y':(hash(i,14,23)*100)+'%',
        '--p-delay':(-hash(i,5,14)*(rainy?2.1:9))+'s',
        '--p-speed':(rainy?(condition==='thunder'?.57:1)+hash(i,3,57)*.85:5+hash(i,3,57)*8)+'s',
        '--p-length':(rainy?12+hash(i,22,31)*27:2+hash(i,22,31)*4)+'px',
        '--p-opacity':.13+hash(i,1,5)*.31
      } as CSSProperties}/>)}
    </div>}
  </div>;
}
