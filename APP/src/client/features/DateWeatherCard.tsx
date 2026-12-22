import { createContext, useContext, useState, useEffect, useCallback, useRef, type FormEvent, type ReactNode } from 'react';
import { Cloud, CloudSun, CloudMoon, CloudFog, CloudRain, CloudLightning, Sun, MoonStar, Snowflake, MapPin, LocateFixed, RefreshCw, Search } from 'lucide-react';
import { GlassCard } from '../design/components';
import { Modal } from '../components/common';

type WeatherStatus = 'idle' | 'locating' | 'loading' | 'ready' | 'error';
export type LocalWeather = { temperature: number; feelsLike: number; code: number; isDay: boolean; time: string };
type WeatherPlace = { id: string; name: string; detail: string; latitude: number; longitude: number; aliases?: string[] };
type WeatherChoice = { mode: 'gps' } | { mode: 'manual'; place: WeatherPlace } | { mode: 'skip' };
type GeoResult = { id?: string | number; name?: string; latitude?: number; longitude?: number; country?: string; country_code?: string; admin1?: string; admin2?: string };
const choiceKey = 'personal-life-weather-choice-v1';

// Representative public city centers from GeoNames (geonames.org/TW/largest-cities-in-taiwan.html).
// These are weather-search shortcuts, not a user's location or exact address.
const taiwanPlaces: WeatherPlace[] = [
  { id:'tw-kaohsiung', name:'高雄市', detail:'台灣', latitude:22.616, longitude:120.313, aliases:['高雄','Kaohsiung'] },
  { id:'tw-taoyuan', name:'桃園市', detail:'台灣', latitude:24.994, longitude:121.297, aliases:['桃園','桃园','Taoyuan'] },
  { id:'tw-taipei', name:'臺北市', detail:'台灣', latitude:25.053, longitude:121.526, aliases:['台北','臺北','Taipei'] },
  { id:'tw-newtaipei', name:'新北市', detail:'台灣', latitude:25.062, longitude:121.457, aliases:['新北','New Taipei City','New Taipei'] },
  { id:'tw-taichung', name:'臺中市', detail:'台灣', latitude:24.147, longitude:120.684, aliases:['台中','臺中','Taichung'] },
  { id:'tw-tainan', name:'臺南市', detail:'台灣', latitude:22.993, longitude:120.205, aliases:['台南','臺南','Tainan'] },
  { id:'tw-fengshan', name:'鳳山區', detail:'高雄市，台灣', latitude:22.627, longitude:120.361, aliases:['鳳山','高雄鳳山','Fengshan'] },
  { id:'tw-banqiao', name:'板橋區', detail:'新北市，台灣', latitude:25.014, longitude:121.467, aliases:['板橋','新北板橋','Banqiao'] },
  { id:'tw-hsinchu', name:'新竹市', detail:'台灣', latitude:24.804, longitude:120.969, aliases:['新竹','Hsinchu'] },
  { id:'tw-keelung', name:'基隆市', detail:'台灣', latitude:25.131, longitude:121.741, aliases:['基隆','Keelung'] },
  { id:'tw-chiayi', name:'嘉義市', detail:'台灣', latitude:23.479, longitude:120.449, aliases:['嘉義','Chiayi'] },
];
const popularPlaces = taiwanPlaces.filter(p => ['tw-kaohsiung','tw-taoyuan','tw-taipei','tw-taichung','tw-tainan'].includes(p.id));
function normalizedName(text: string) {
  return text.trim().toLowerCase().replace(/臺/g,'台').replace(/园/g,'園').replace(/[市縣區鄉鎮\s,，]/g,'');
}
function validPlace(place: unknown): place is WeatherPlace {
  if (!place || typeof place !== 'object') return false;
  const p = place as Partial<WeatherPlace>;
  return typeof p.id === 'string' && typeof p.name === 'string' && typeof p.detail === 'string'
    && typeof p.latitude === 'number' && Number.isFinite(p.latitude) && Math.abs(p.latitude) <= 90
    && typeof p.longitude === 'number' && Number.isFinite(p.longitude) && Math.abs(p.longitude) <= 180;
}
function readChoice(): WeatherChoice | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(choiceKey) || 'null');
    if (saved?.mode === 'gps' || saved?.mode === 'skip') return { mode: saved.mode };
    if (saved?.mode === 'manual' && validPlace(saved.place)) return { mode: 'manual', place: saved.place };
  } catch { /* browser storage may be disabled */ }
  return null;
}
function localMatches(term: string): WeatherPlace[] {
  const text = normalizedName(term);
  if (!text) return [];
  return taiwanPlaces.filter(p => [p.name, ...(p.aliases ?? [])].some(name => normalizedName(name).includes(text)));
}
function toPlace(result: GeoResult): WeatherPlace | null {
  const detail = [...new Set([result.admin2, result.admin1, result.country_code === 'TW' ? '台灣' : result.country].filter((value): value is string => Boolean(value && value !== result.name)))].join('，');
  const p = { id: 'geo-' + String(result.id ?? result.name), name: result.name || '', detail, latitude: result.latitude, longitude: result.longitude };
  return p.name && validPlace(p) ? p : null;
}
function mergePlaces(a: WeatherPlace[], b: WeatherPlace[]) {
  const seen = new Set<string>();
  return [...a, ...b].filter(p => {
    const key = p.latitude.toFixed(2) + ',' + p.longitude.toFixed(2);
    if (seen.has(key)) return false;
    seen.add(key); return true;
  }).slice(0, 16);
}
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

type WeatherContextValue = { choice: WeatherChoice | null; weather: LocalWeather | null; status: WeatherStatus; error: string; openChooser: () => void; refreshWeather: () => void };
const WeatherContext = createContext<WeatherContextValue | null>(null);
export function useWeather() { const value = useContext(WeatherContext); if (!value) throw new Error('WeatherProvider is missing'); return value; }

export function WeatherProvider({ children }: { children: ReactNode }) {
  const [choice, setChoice] = useState<WeatherChoice | null>(readChoice);
  const choiceRef = useRef<WeatherChoice | null>(choice);
  const [chooserOpen, setChooserOpen] = useState(() => !readChoice());
  const [status, setStatus] = useState<WeatherStatus>('idle');
  const [weather, setWeather] = useState<LocalWeather | null>(null);
  const [error, setError] = useState('');
  const requestId = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const [searchText, setSearchText] = useState('');
  const [results, setResults] = useState<WeatherPlace[]>([]);
  const [searchStatus, setSearchStatus] = useState<'idle'|'loading'|'done'|'error'>('idle');
  const [searchNotice, setSearchNotice] = useState('');
  const searchId = useRef(0);
  const searchAbort = useRef<AbortController | null>(null);

  const remember = useCallback((next: WeatherChoice) => {
    choiceRef.current = next;
    setChoice(next);
    // Only the mode or the public, manually selected city is saved during this session.
    // Actual GPS coordinates are never written to storage.
    try { sessionStorage.setItem(choiceKey, JSON.stringify(next)); } catch { /* keep it in memory */ }
  }, []);

  const fetchWeather = useCallback(async (id: number, latitude: string, longitude: string) => {
    const controller = new AbortController();
    abortRef.current = controller;
    const timeout = window.setTimeout(() => controller.abort(), 12000);
    setStatus('loading'); setError('');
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
      if (requestId.current !== id) return;
      setError('暫時無法取得天氣，請確認網路後重試。'); setStatus('error');
    } finally { window.clearTimeout(timeout); }
  }, []);

  const loadPlace = useCallback((place: WeatherPlace) => {
    const id = ++requestId.current;
    abortRef.current?.abort();
    void fetchWeather(id, place.latitude.toFixed(3), place.longitude.toFixed(3));
  }, [fetchWeather]);

  const locate = useCallback(() => {
    const id = ++requestId.current;
    abortRef.current?.abort();
    const fail = (message: string, offerManual = false) => {
      if (requestId.current !== id) return;
      setError(message); setStatus('error');
      if (offerManual) {
        setWeather(null);
        remember({ mode: 'skip' });
        setSearchNotice(message + ' 你也可以直接搜尋城市。');
        setChooserOpen(true);
      }
    };
    if (!window.isSecureContext || !navigator.geolocation) {
      fail('此瀏覽器不支援定位。', true); return;
    }
    setError(''); setStatus('locating');
    // Only called after explicit opt-in (or an existing GPS choice in this browser session).
    navigator.geolocation.getCurrentPosition(position => {
      if (requestId.current !== id) return;
      // Weather needs only an approximate location; GPS coordinates are not saved.
      void fetchWeather(id, position.coords.latitude.toFixed(2), position.coords.longitude.toFixed(2));
    }, locationError => {
      if (locationError.code === 1) fail('定位權限未允許。', true);
      else if (locationError.code === 3) fail('定位逾時，請重試或手動搜尋地點。');
      else fail('目前無法取得位置，請重試或手動搜尋地點。');
    }, { enableHighAccuracy: false, timeout: 12000, maximumAge: 300000 });
  }, [fetchWeather, remember]);

  useEffect(() => {
    const refresh = () => {
      const saved = choiceRef.current;
      if (saved?.mode === 'gps') locate();
      if (saved?.mode === 'manual') loadPlace(saved.place);
    };
    // A fresh session has no preferred mode and opens the chooser, without requesting GPS.
    refresh();
    const onVisible = () => { if (document.visibilityState === 'visible') refresh(); };
    document.addEventListener('visibilitychange', onVisible);
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') refresh();
    }, 15 * 60 * 1000);
    return () => {
      ++requestId.current; abortRef.current?.abort();
      ++searchId.current; searchAbort.current?.abort();
      window.clearInterval(timer); document.removeEventListener('visibilitychange', onVisible);
    };
  }, [locate, loadPlace]);

  function closeChooser() {
    ++searchId.current; searchAbort.current?.abort();
    if (!choiceRef.current) remember({ mode: 'skip' });
    setChooserOpen(false);
    if (searchStatus === 'loading') setSearchStatus('idle');
  }
  function openChooser() {
    setSearchNotice(''); setChooserOpen(true);
  }
  function chooseGPS() {
    closeChooser(); setWeather(null); setError('');
    remember({ mode: 'gps' });
    locate();
  }
  function chooseManual(place: WeatherPlace) {
    closeChooser(); setWeather(null); setError('');
    remember({ mode: 'manual', place });
    loadPlace(place);
  }
  function refreshWeather() {
    if (choiceRef.current?.mode === 'gps') locate();
    else if (choiceRef.current?.mode === 'manual') loadPlace(choiceRef.current.place);
    else openChooser();
  }

  async function searchPlaces(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const term = searchText.trim();
    const id = ++searchId.current;
    searchAbort.current?.abort();
    const local = localMatches(term);
    setResults(local); setSearchNotice('');
    if (!term || (Array.from(term).length < 2 && !local.length)) {
      setSearchStatus('done'); setSearchNotice('請輸入至少兩個字元，例如高雄、東京。'); return;
    }
    if (Array.from(term).length < 2) { setSearchStatus('done'); return; }
    const controller = new AbortController(); searchAbort.current = controller;
    const timer = window.setTimeout(() => controller.abort(), 12000);
    setSearchStatus('loading');
    try {
      async function lookup(name: string) {
        const params = new URLSearchParams({ name, count: '20', language: 'zh', format: 'json' });
        const response = await fetch('https://geocoding-api.open-meteo.com/v1/search?' + params, { signal: controller.signal });
        if (!response.ok) throw new Error('location search failed');
        const data = await response.json();
        return (Array.isArray(data.results) ? data.results : []).map((result: GeoResult) => toPlace(result)).filter((place: WeatherPlace | null): place is WeatherPlace => place !== null) as WeatherPlace[];
      }
      let remote = await lookup(term);
      const shorter = term.replace(/[市區縣鄉鎮]$/, '');
      if (!remote.length && !local.length && shorter !== term && Array.from(shorter).length >= 2) remote = await lookup(shorter);
      if (searchId.current !== id) return;
      const places = mergePlaces(local, remote);
      setResults(places); setSearchStatus('done');
      if (!places.length) setSearchNotice('找不到符合的地點，試試較短的名稱或英文城市名。');
    } catch {
      if (searchId.current !== id) return;
      setSearchStatus('error');
      setSearchNotice(local.length ? '網路搜尋暫時無法使用，仍可選取下方地點。' : '暫時無法搜尋，請確認網路或選擇常用地點。');
    } finally { window.clearTimeout(timer); }
  }

  const chosen = choice?.mode === 'gps' || choice?.mode === 'manual';
  return <WeatherContext.Provider value={{ choice, weather, status, error, openChooser, refreshWeather }}>
    {children}
    {chooserOpen && <Modal title="選擇天氣位置" onClose={closeChooser}>
      <div className="modal-body weather-picker">
        <p>使用目前定位，或手動搜尋你想查看天氣的地點。</p>
        <button type="button" className="primary weather-gps-button" onClick={chooseGPS}><LocateFixed/>使用目前定位（GPS）</button>
        <span className="subtle">僅將約略座標提供給 Open-Meteo 查詢天氣，不儲存 GPS 座標。</span>
        <form className="weather-search-form" onSubmit={searchPlaces}>
          <label className="field">手動搜尋城市或行政區
            <input type="search" aria-label="搜尋城市或行政區" value={searchText} onChange={e=>setSearchText(e.target.value)} maxLength={80} placeholder="例如高雄、桃園、東京" autoComplete="off"/>
          </label>
          <button type="submit" disabled={searchStatus === 'loading'}><Search/>{searchStatus === 'loading' ? '搜尋中…' : '搜尋'}</button>
        </form>
        <span className="subtle">輸入城市或行政區即可，不需要填寫完整住址。</span>
        {searchNotice && <p className="weather-search-notice" role="status">{searchNotice}</p>}
        {results.length > 0 && <div className="weather-location-results" aria-label="搜尋結果">{results.map(place => <button type="button" key={place.id} className="weather-location-result" onClick={()=>chooseManual(place)}><MapPin/><span><strong>{place.name}</strong>{place.detail && <small>{place.detail}</small>}</span></button>)}</div>}
        {(searchStatus === 'idle' || searchStatus === 'error') && <div className="weather-popular">
          <span className="subtle">常用地點</span>
          <div>{popularPlaces.map(place => <button type="button" key={place.id} onClick={()=>chooseManual(place)}>{place.name}</button>)}</div>
        </div>}
        <span className="subtle weather-source">地點資料：<a href="https://www.geonames.org/" target="_blank" rel="noopener noreferrer">GeoNames</a> · <a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">Open-Meteo</a></span>
      </div>
      <div className="modal-actions"><button type="button" onClick={closeChooser}>{chosen ? '取消' : '稍後設定'}</button></div>
    </Modal>}
  </WeatherContext.Provider>;
}


export function DateWeatherCard({ today }: { today: string }) {
  const { choice, weather, status, error, openChooser, refreshWeather } = useWeather();
  const date = new Date(`${today}T12:00:00`);
  const year = date.toLocaleDateString('zh-TW', { year: 'numeric' });
  const monthDay = date.toLocaleDateString('zh-TW', { month: 'long', day: 'numeric' });
  const weekday = date.toLocaleDateString('zh-TW', { weekday: 'long' });
  const condition = weather ? describeWeather(weather.code, weather.isDay) : { label: '', Icon: Cloud };
  const WeatherIcon = condition.Icon;
  const busy = status === 'locating' || status === 'loading';
  const chosen = choice?.mode === 'gps' || choice?.mode === 'manual';
  const locationName = choice?.mode === 'manual' ? choice.place.name : choice?.mode === 'gps' ? '目前位置' : '尚未選擇地點';
  return (
    <GlassCard className="date-weather-card" aria-label="今天日期與天氣">
      <div className="date-weather-date">
        <span className="date-weather-year">{year}</span>
        <div className="date-weather-date-line">
          <time className="date-weather-day" dateTime={today}>{monthDay}</time>
          <span className="date-weather-weekday">{weekday}</span>
        </div>
      </div>
      <div className="date-weather-side">
        <div className="date-weather-location">
          <MapPin/><span title={choice?.mode === 'manual' ? choice.place.detail : undefined}>{locationName}</span>
          <div className="date-weather-actions">
            <button type="button" className="date-weather-locate" onClick={openChooser} aria-label="更換天氣地點"><Search/>{chosen ? '更換' : '選擇地點'}</button>
            {chosen && <button type="button" className="date-weather-locate" disabled={busy} onClick={refreshWeather} aria-label="更新天氣" title="更新天氣"><RefreshCw className={busy ? 'spin' : ''}/>更新</button>}
          </div>
        </div>
        <div className="date-weather-reading" aria-live="polite">
          <WeatherIcon className="date-weather-icon" aria-hidden="true"/>
          {weather ? <div className="date-weather-conditions"><strong>{Math.round(weather.temperature)}<span>°C</span></strong><span>{condition.label} · 體感 {Math.round(weather.feelsLike)}°C</span></div> : <div className="date-weather-conditions"><strong className="date-weather-placeholder">—°C</strong><span>{status === 'locating' ? '正在定位…' : status === 'loading' ? '更新天氣中…' : '選擇地點查看天氣'}</span></div>}
        </div>
        {error && <p className="date-weather-error" role="status">{error}{weather ? ' 仍顯示上次資料。' : ''}</p>}
        <div className="date-weather-meta">{weather?.time ? <span>資料時間 {weather.time}（地點當地）{busy ? ' · 更新中' : ''}</span> : choice?.mode === 'manual' ? <span>{choice.place.detail}</span> : <span>可使用定位或手動搜尋城市。</span>}<a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">Open-Meteo</a></div>
      </div>
    </GlassCard>
  );
}
