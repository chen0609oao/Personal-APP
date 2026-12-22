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
  radial(ctx, x, y, r * 3, [[0,'rgba(210,226,251,.18)'],[.36,'rgba(210,226,251,.08)'],[1,'rgba(210,226,251,0)']]);
  const diameter = 128, moon = document.createElement('canvas');
  moon.width = moon.height = diameter;
  const m = moon.getContext('2d'); if (!m) return;
  const image = m.createImageData(diameter, diameter);
  for (let j=0;j<diameter;j++) for(let i=0;i<diameter;i++){
    const nx=(i+.5-diameter/2)/(diameter/2), ny=(j+.5-diameter/2)/(diameter/2);
    const rr=nx*nx+ny*ny, k=(j*diameter+i)*4;
    if(rr>=1) continue;
    const z=Math.sqrt(1-rr);
    const terrain=fractal(nx*4+10,ny*4+8,46);
    const maria=smooth((terrain-.35)*4);
    const fine=noise(nx*26+40, ny*26+28, 98);
    const light=Math.max(.35, .75*z-.20*nx-.12*ny+.46);
    const base=(220-75*maria+18*(fine-.5))*light;
    image.data[k]=base*.95; image.data[k+1]=base*.99; image.data[k+2]=base*1.05;
    image.data[k+3]=Math.round(smooth((1-Math.sqrt(rr))*45)*255);
  }
  m.putImageData(image,0,0);ctx.drawImage(moon,x-r,y-r,r*2,r*2);
}

function paintSky(canvas: HTMLCanvasElement, condition: SkyCondition, isDay: boolean) {
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  // Bound the texture raster on large screens; retain crisp stars and moon.
  const ratio=Math.min(1.25, 1100/Math.max(rect.width,rect.height));
  const w=Math.max(1,Math.round(rect.width*ratio)), h=Math.max(1,Math.round(rect.height*ratio));
  canvas.width=w;canvas.height=h;
  const ctx=canvas.getContext('2d'); if(!ctx) return;
  const dense=condition==='overcast'||condition==='rain'||condition==='thunder'||condition==='snow'||condition==='fog';
  const dark=condition==='thunder';
  const tones=isDay?(dark?['#293744','#515866']:dense?['#405b73','#8191a0']:['#275f98','#91b9ce']):(dark?['#111724','#2e3548']:dense?['#172334','#465468']:['#090f25','#263452']);
  const sky=ctx.createLinearGradient(0,0,w*.20,h);
  sky.addColorStop(0,tones[0]);sky.addColorStop(1,tones[1]);ctx.fillStyle=sky;ctx.fillRect(0,0,w,h);
  const lightX=w*.76,lightY=h*.13;
  if(isDay && !dense) {
    const r=Math.min(w,h)*.065;
    radial(ctx,lightX,lightY,r*5.5,[[0,'rgba(255,240,203,.76)'],[.17,'rgba(255,236,197,.32)'],[.45,'rgba(255,226,170,.09)'],[1,'rgba(255,240,200,0)']]);
    radial(ctx,lightX,lightY,r,[[0,'rgba(255,253,239,1)'],[.8,'rgba(255,249,218,.95)'],[1,'rgba(255,237,184,0)']]);
  } else if(!isDay && !dense) {
    const count=Math.min(300,Math.round(w*h/5200)+85);
    for(let i=0;i<count;i++){
      const x=hash(i,4,8)*w,y=hash(i,18,27)*h;
      const brightness=hash(i,9,51), r=.35+Math.pow(brightness,6)*1.12;
      ctx.fillStyle='rgba(227,239,255,'+(.18+.56*brightness)*(1-.48*y/h)+')';
      ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();
      if(brightness>.965) radial(ctx,x,y,3.7,[[0,'rgba(226,240,255,.25)'],[1,'rgba(226,240,255,0)']]);
    }
    paintMoon(ctx,lightX,lightY,Math.min(w,h)*.066);
  }
  // Layered volumetric-looking cloud and mist texture, with light and shadow.
  if(condition!=='clear') {
    const fog=condition==='fog', partly=condition==='partly-cloudy';
    const texture=document.createElement('canvas');
    texture.width=Math.max(160,Math.round(390*Math.min(1,w/h)));
    texture.height=Math.max(180,Math.round(390*Math.min(1,h/w)));
    const cc=texture.getContext('2d'); if(cc){
      const tw=texture.width,th=texture.height,bitmap=cc.createImageData(tw,th);
      for(let j=0;j<th;j++)for(let i=0;i<tw;i++){
        const u=i/tw,v=j/th;
        const x=u*4.2*Math.max(1,w/h),y=v*5.1*Math.max(1,h/w);
        const broad=fractal(x+4.4,y+12.2,19);
        const wisps=fractal(x*1.9+33,y*.95+27,62);
        const n=broad*.77+wisps*.23;
        const band=.11*Math.sin(v*12+u*2)+.045*Math.sin(v*27-u*3);
        const threshold=partly?.45:fog?.22:dark?.25:.30;
        const thickness=smooth((n+band-threshold)*(partly?4.9:3.9));
        const light=smooth((fractal(x+.25,y-.24,19)-.25)*2.3);
        const high=isDay?(dark?120:partly?230:185):(dark?88:partly?130:141);
        const low=isDay?(dark?54:partly?110:90):(dark?31:partly?45:54);
        const luminance=mix(low,high,light);
        const k=(j*tw+i)*4;
        bitmap.data[k]=luminance*.91;bitmap.data[k+1]=luminance*.99;bitmap.data[k+2]=Math.min(255,luminance*1.11+8);
        bitmap.data[k+3]=Math.round(thickness*(fog?(.5+.5*v):partly?.78:.91)*255);
      }
      cc.putImageData(bitmap,0,0);ctx.drawImage(texture,0,0,w,h);
    }
  }
  // A low-contrast vignette preserves legible white text on the existing glass UI.
  const shade=ctx.createLinearGradient(0,0,0,h);
  shade.addColorStop(0,'rgba(7,13,30,.15)');
  shade.addColorStop(.4,'rgba(7,13,30,.25)');
  shade.addColorStop(1,'rgba(7,13,30,.46)');
  ctx.fillStyle=shade;ctx.fillRect(0,0,w,h);
}

export function WeatherBackdrop({ weather }: { weather: LocalWeather }) {
  const ref=useRef<HTMLCanvasElement>(null);
  const condition=skyCondition(weather.code),isDay=weather.isDay;
  const rainy=condition==='rain'||condition==='thunder',snowy=condition==='snow';
  useEffect(()=>{
    const canvas=ref.current;if(!canvas)return;
    let frame=0;
    const update=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>paintSky(canvas,condition,isDay));};
    update();
    const observer=typeof ResizeObserver==='undefined'?null:new ResizeObserver(update);
    observer?.observe(canvas);
    window.addEventListener('resize',update);
    return()=>{observer?.disconnect();window.removeEventListener('resize',update);cancelAnimationFrame(frame);};
  },[condition,isDay]);
  const count=condition==='thunder'?88:rainy?60:snowy?45:0;
  return <div className="background-scene live-weather-scene" data-weather-condition={condition} data-weather-day={isDay} aria-hidden="true">
    <canvas ref={ref} className="live-sky-canvas"/>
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
