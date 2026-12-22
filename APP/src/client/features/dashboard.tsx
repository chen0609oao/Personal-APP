import { GlassCard } from '../design/components';
import { useState, useEffect, useCallback, useRef } from 'react';
import { Plus, ArrowUpRight, CalendarCheck2, StickyNote, Wallet, NotebookPen, Dumbbell, Gamepad2, Trash2, Cloud, CloudSun, CloudMoon, CloudFog, CloudRain, CloudLightning, Sun, MoonStar, Snowflake, MapPin, LocateFixed, RefreshCw } from 'lucide-react';
import { useData } from '../data/context';
import { Empty, ErrorNotice, SaveControls, PageHeading, useAsk } from '../components/common';
import { useAutoRecord } from '../components/useAutoRecord';
import { PlanSections } from './plans';
import { stats, str, money, duration, type Row } from '../../shared/domain';
import type { Page } from '../app/App';
type WeatherStatus = 'idle' | 'locating' | 'loading' | 'ready' | 'error';
type LocalWeather = { temperature: number; feelsLike: number; code: number; isDay: boolean; time: string };
function describeWeather(code: number, isDay: boolean) {
  if (code === 0) return { label: isDay ? '晴天' : '晴朗', Icon: isDay ? Sun : MoonStar };
  if (code === 1 || code === 2) return { label: '晴時多雲', Icon: isDay ? CloudSun : CloudMoon };
  if (code === 3) return { label: '陰天', Icon: Cloud };
  if (code === 45 || code === 48) return { label: '起霧', Icon: CloudFog };
  if ([51, 53, 55, 56, 57].includes(code)) return { label: '毛毛雨', Icon: CloudRain };
  if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return { label: '雨天', Icon: CloudRain };
  if ([71, 73, 75, 77, 85, 86].includes(code)) return { label: '降雪', Icon: Snowflake };
  if ([95, 96, 99].includes(code)) return { label: '雷雨', Icon: CloudLightning };
  return { label: '天氣狀況未明', Icon: Cloud };
}
function DateWeatherCard({ today }: { today: string }) {
  const [status, setStatus] = useState<WeatherStatus>('idle');
  const [weather, setWeather] = useState<LocalWeather | null>(null);
  const [error, setError] = useState('');
  const requestId = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const enabled = useRef(false);
  const locate = useCallback(() => {
    const id = ++requestId.current;
    abortRef.current?.abort();
    const fail = (message: string) => {
      if (requestId.current !== id) return;
      setError(message); setStatus('error');
    };
    if (!window.isSecureContext || !navigator.geolocation) {
      fail('此瀏覽器不支援定位，請使用 HTTPS 或手機瀏覽器開啟。');
      return;
    }
    setError(''); setStatus('locating');
    navigator.geolocation.getCurrentPosition(async position => {
      if (requestId.current !== id) return;
      enabled.current = true;
      // Weather only needs an approximate location; never save GPS coordinates.
      const latitude = position.coords.latitude.toFixed(2), longitude = position.coords.longitude.toFixed(2);
      const controller = new AbortController(); abortRef.current = controller;
      const timeout = window.setTimeout(() => controller.abort(), 12000);
      setStatus('loading');
      try {
        const query = new URLSearchParams({ latitude, longitude, current: 'temperature_2m,apparent_temperature,weather_code,is_day', timezone: 'auto', temperature_unit: 'celsius', forecast_days: '1' });
        const response = await fetch('https://api.open-meteo.com/v1/forecast?' + query, { signal: controller.signal, cache: 'no-store' });
        if (!response.ok) throw new Error('weather request failed');
        const payload = await response.json();
        const current = payload.current;
        if (!current || !Number.isFinite(current.temperature_2m) || !Number.isFinite(current.apparent_temperature) || !Number.isFinite(current.weather_code)) throw new Error('invalid weather response');
        if (requestId.current !== id) return;
        setWeather({ temperature: current.temperature_2m, feelsLike: current.apparent_temperature, code: current.weather_code, isDay: current.is_day === 1, time: typeof current.time === 'string' ? current.time.slice(11,16) : '' });
        setStatus('ready');
      } catch {
        fail('暫時無法取得天氣，請確認網路後重試。');
      } finally { window.clearTimeout(timeout); }
    }, geolocationError => {
      if (geolocationError.code === 1) {
        enabled.current = false;
        fail('定位權限未開啟，請在瀏覽器設定中允許定位。');
      } else if (geolocationError.code === 3) {
        fail('定位逾時，請再試一次。');
      } else {
        fail('目前無法取得位置，請確認裝置定位功能。');
      }
    }, { enableHighAccuracy: false, timeout: 12000, maximumAge: 300000 });
  }, []);
  useEffect(() => {
    let active = true;
    // Do not prompt on first visit. Existing permission can restore weather automatically.
    if (navigator.permissions) void navigator.permissions.query({ name: 'geolocation' }).then(permission => {
      if (active && permission.state === 'granted') locate();
    }).catch(() => {});
    const timer = window.setInterval(() => {
      if (enabled.current && document.visibilityState === 'visible') locate();
    }, 15 * 60 * 1000);
    return () => {
      active = false; ++requestId.current; abortRef.current?.abort(); window.clearInterval(timer);
    };
  }, [locate]);
  const date = new Date(`${today}T12:00:00`);
  const year = date.toLocaleDateString('zh-TW', { year: 'numeric' });
  const monthDay = date.toLocaleDateString('zh-TW', { month: 'long', day: 'numeric' });
  const weekday = date.toLocaleDateString('zh-TW', { weekday: 'long' });
  const condition = weather ? describeWeather(weather.code, weather.isDay) : { label: '', Icon: Cloud };
  const WeatherIcon = condition.Icon;
  const busy = status === 'locating' || status === 'loading';
  return <GlassCard className="date-weather-card" aria-label="今天日期與當地天氣">
    <div className="date-weather-date">
      <span className="date-weather-year">{year}</span>
      <time className="date-weather-day" dateTime={today}>{monthDay}</time>
      <span className="date-weather-weekday">{weekday}</span>
    </div>
    <div className="date-weather-side">
      <div className="date-weather-location"><MapPin/><span>目前位置天氣</span><button type="button" className="date-weather-locate" disabled={busy} onClick={locate} aria-label={weather ? '重新定位並更新天氣' : '開啟定位取得當地天氣'} title={weather ? '重新定位並更新天氣' : '開啟定位'}>{weather ? <RefreshCw className={busy ? 'spin' : ''}/> : <LocateFixed/>}{weather ? '更新' : '定位'}</button></div>
      <div className="date-weather-reading" aria-live="polite">
        <WeatherIcon className="date-weather-icon" aria-hidden="true"/>
        {weather ? <div className="date-weather-conditions"><strong>{Math.round(weather.temperature)}<span>°C</span></strong><span>{condition.label} · 體感 {Math.round(weather.feelsLike)}°C</span></div> : <div className="date-weather-conditions"><strong className="date-weather-placeholder">—°C</strong><span>{status === 'locating' ? '正在定位…' : status === 'loading' ? '更新天氣中…' : '點選定位取得當地天氣'}</span></div>}
      </div>
      {error && <p className="date-weather-error" role="status">{error}{weather ? ' 仍顯示上次資料。' : ''}</p>}
      <div className="date-weather-meta">{weather?.time ? <span>資料時間 {weather.time}{busy ? ' · 更新中' : ''}</span> : <span>定位後查詢約略位置，不儲存座標。</span>}<a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">Open-Meteo</a></div>
    </div>
  </GlassCard>;
}
function MemoEditor({ id, row, onRemoveDraft }: { id: string; row?: Row; onRemoveDraft: () => void }) {
  const { saver, rowRef } = useAutoRecord('memos', id, { content: row ? str(row, 'content') : '' }, row), data = useData(), ask = useAsk(), [error, setError] = useState('');
  async function remove() { if (!await ask({ title: '刪除這則備忘？', message: '備忘內容將被移除。', confirm: '刪除', danger: true })) return; saver.dispose(); try { if (saver.running) await saver.running.catch(()=>undefined); if (rowRef.current) await data.remove('memos', rowRef.current); saver.discard(); onRemoveDraft(); } catch(e) { setError((e as Error).message); } finally { saver.disposed=false; } }
  return <div className="memo-card"><textarea aria-label="備忘內容" placeholder="隨手記下靈感、提醒，或一件小事…" value={saver.value.content} onChange={e => saver.schedule({ content: e.target.value })} autoFocus={!row}/><div className="memo-footer"><SaveControls saver={saver}/><button className="icon-button" aria-label="刪除備忘" onClick={() => void remove()}><Trash2/></button></div><ErrorNotice error={saver.error || error}/></div>;
}
export function Dashboard({ today, navigate, onPlan, onExpense }: { today: string; navigate: (page: Page, date?: string) => void; onPlan: (row?: Row) => void; onExpense: () => void }) {
  const { state } = useData(), [drafts, setDrafts] = useState<string[]>([]), daily = stats(state.tables, today, today);
  const rows = state.tables.plans.filter(r => r.date === today), memoIds = [...state.tables.memos.map(r => r.id), ...drafts.filter(id => !state.tables.memos.some(r => r.id === id))];
  const cards = [
    { page: 'expenses' as Page, icon: Wallet, title: '今日開銷', value: money(daily.expense), sub: '每一筆，都心裡有數', color: 'peach' },
    { page: 'diary' as Page, icon: NotebookPen, title: '今日心情', value: daily.diaryWritten ? '已寫日記' : '尚未寫日記', sub: daily.diaryWritten ? '回看今天的片刻' : '留下一點今天的自己', color: 'lavender' },
    { page: 'fitness' as Page, icon: Dumbbell, title: '健身打卡', value: daily.workoutDays ? '已完成打卡' : '尚未打卡', sub: daily.workoutDays ? `已記錄 ${duration(daily.workoutSeconds / 60)}` : '動一動，也照顧自己', color: 'mint' },
    { page: 'games' as Page, icon: Gamepad2, title: '遊戲娛樂', value: duration(daily.gameMinutes), sub: '留點時間，享受喜歡的事', color: 'blue' }
  ];
  return <><DateWeatherCard today={today}/><PageHeading title="首頁總覽" subtitle="今天，也照自己的步調。"><button onClick={onExpense}><Wallet/>記一筆開銷</button><button className="primary" onClick={() => onPlan()}><Plus/>新增計劃</button></PageHeading><GlassCard className="welcome-banner"><div><span className="welcome-kicker">A LITTLE SPACE FOR YOUR EVERYDAY</span><h2>{state.settings.display_name ? `${state.settings.display_name}，` : ''}把日子，過成喜歡的樣子。</h2><p>整理工作，記錄生活。把注意力留給重要的事。</p></div><div className="today-progress"><div className="progress-circle"><span>{daily.completion === null ? '—' : `${daily.completion}%`}</span></div><div><strong>今日完成進度</strong><small>{daily.completed} / {daily.plans} 項計劃已完成</small></div></div></GlassCard><div className="dashboard-grid"><GlassCard className="panel plan-panel"><div className="panel-head"><div><h2><CalendarCheck2/>今日計劃 <span className="count-badge">{rows.filter(r => !r.completed).length}</span></h2><div className="panel-note">讓重要的事情，有自己的位置。</div></div><button className="text-button" onClick={() => navigate('plans', today)}>查看全部 <ArrowUpRight/></button></div><PlanSections rows={rows} onEdit={onPlan} onAdd={() => onPlan()}/><button className="add-plan-inline" onClick={() => onPlan()}><Plus/>新增一筆計劃</button></GlassCard><GlassCard className="panel memo-panel"><div className="panel-head"><div><h2><StickyNote/>快速備忘</h2><div className="panel-note">靈感與小事，隨手記在這裡。</div></div><button className="icon-button" aria-label="新增備忘" onClick={() => setDrafts(v => [...v, crypto.randomUUID()])}><Plus/></button></div>{memoIds.length ? memoIds.map(id => <MemoEditor key={id} id={id} row={state.tables.memos.find(r => r.id === id)} onRemoveDraft={() => setDrafts(v => v.filter(x => x !== id))}/>) : <Empty title="給思緒一個暫放的地方" text="備忘會一直保留，直到你將它刪除。" action="寫一則備忘" onAction={() => setDrafts(v => [...v, crypto.randomUUID()])}/>}</GlassCard></div><div className="section-heading"><h2>生活的其他片刻</h2><span>照顧日常的每一面</span></div><div className="stat-grid summary-grid">{cards.map(({ icon: Icon, ...card }) => <GlassCard as="button" className={`summary-card ${card.color}`} key={card.page} onClick={() => navigate(card.page, today)}><div className="summary-top"><span className="summary-icon"><Icon/></span><ArrowUpRight/></div><div className="stat-label">{card.title}</div><div className="stat-value">{card.value}</div><p>{card.sub}</p></GlassCard>)}</div></>;
}
