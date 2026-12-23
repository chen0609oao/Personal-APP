import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { LayoutDashboard, CalendarCheck2, Wallet, NotebookPen, Dumbbell, Gamepad2, ChartNoAxesCombined, Sprout, MoonStar, Type, Check, CloudSun, MapPin } from 'lucide-react';
import { FloatingToolbar, GlassCard, scenes, useVisualLayout, type Scene } from '../design/components';
import { useData } from '../data/context';
import { useWeather } from '../features/DateWeatherCard';
import { WeatherBackdrop, skyCondition, skyLabels } from '../design/WeatherBackdrop';
import { useDrafts, useToday } from '../components/common';
import { PlansPage, usePlanVisibility } from '../features/plans';
import { Dashboard, FloatingMemoDock } from '../features/dashboard';
import { RecordForm, planSpec, expenseSpec, workoutSpec, gameSpec, sessionSpec } from '../components/RecordForm';
import type { Row, Entity } from '../../shared/domain';
import { ExpensesPage } from '../features/expenses';
import { DiaryPage } from '../features/diary';
import { FitnessPage } from '../features/fitness';
import { GamesPage } from '../features/games';
import { SettingsPage } from '../features/settings';
import { SyncPanel } from '../components/SyncPanel';

import {navigation, toolCatalog, fixedHome, fixedSettings, isRecordTool, type Page} from '../tools/catalog';
import {useTools} from '../tools/workspace';
import {ExtraRecordsPage} from '../tools/ExtraTools';
import {FocusPage} from '../tools/FocusPage';
import {NotesPage} from '../tools/NotesPage';
export type {Page} from '../tools/catalog';
export {navigation} from '../tools/catalog';
const fontOptions = [
  { id: 'huninn', label: '粉圓體' },
  { id: 'wenkai', label: '霞鶩文楷' },
  { id: 'serif', label: '思源宋體' },
  { id: 'chocolate', label: '朱古力黑體' }
] as const;
type AppFont = typeof fontOptions[number]['id'];
const fontPreferenceKey = 'personal-life-font';
function initialFont(): AppFont {
  try {
    const saved = localStorage.getItem(fontPreferenceKey);
    return fontOptions.find(option => option.id === saved)?.id ?? 'huninn';
  } catch { return 'huninn'; }
}

type BackgroundPreference = Scene | 'weather';
const backgroundKey = 'personal-life-background';
function initialBackground(): BackgroundPreference {
  try { const value = localStorage.getItem(backgroundKey); if (value === 'day' || value === 'night' || value === 'weather') return value; } catch { /* private storage */ }
  return 'weather';
}
export function App() {
  const { state, sync } = useData(), drafts = useDrafts(), today = useToday();
  const {layout}=useTools();
  const {visibility:planVisibility,toggleVisibility:togglePlanVisibility}=usePlanVisibility();
  const enabled=layout.filter(t=>t.enabled).map(t=>t.id);
  const visibleNavigation=[fixedHome,...enabled.map(id=>toolCatalog.find(t=>t.id===id)!),fixedSettings];
  const resolvePage=()=>visibleNavigation.find(n=>`#${n.id}`===(['#calendar','#shopping'].includes(location.hash)?'#plans':location.hash))?.id||'home';
  const [page,setPage]=useState<Page>(resolvePage);
  useEffect(()=>{if(['#calendar','#shopping'].includes(location.hash))history.replaceState(null,'',`#${page}`);},[page]);
  const [dates, setDates] = useState<Record<string, string>>({});
  const [settingsTab,setSettingsTab]=useState<'stats'|'settings'|'tools'>('stats'),[message,setMessage]=useState('');
  const [form, setForm] = useState<{ entity: Entity; row?: Row; date: string; gameId?: string } | null>(null);
  const { weather, choice, openChooser } = useWeather();
  const [scene, setScene] = useState<BackgroundPreference>(initialBackground), [scrolled, setScrolled] = useState(false);
  useEffect(() => { try { localStorage.setItem(backgroundKey, scene); } catch { /* private storage */ } }, [scene]);
  const [font, setFont] = useState<AppFont>(initialFont);
  const [appearanceMenu, setAppearanceMenu] = useState<'scene' | 'font' | null>(null);
  const appearanceRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    document.documentElement.dataset.font = font;
    try { localStorage.setItem(fontPreferenceKey, font); } catch { /* private browsing can disallow storage */ }
  }, [font]);
  useEffect(() => {
    if (!appearanceMenu) return;
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !appearanceRef.current?.contains(event.target)) setAppearanceMenu(null);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setAppearanceMenu(null);
        appearanceRef.current?.querySelector<HTMLButtonElement>(appearanceMenu === 'font' ? '#font-picker-button' : '#scene-picker-button')?.focus();
      }
    };
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [appearanceMenu]);
  useVisualLayout();
  useEffect(() => {
    const update = () => {
      const root = document.documentElement, styles = getComputedStyle(root);
      const distance = Number(styles.getPropertyValue('--header-collapse-distance'));
      const progress = Math.min(1, scrollY / distance);
      root.dataset.scrolled = String(progress === 1); setScrolled(progress === 1);
      root.style.setProperty('--heading-opacity', String(1 - progress * Number(styles.getPropertyValue('--heading-fade'))));
      root.style.setProperty('--heading-scale', String(1 - progress * Number(styles.getPropertyValue('--heading-shrink'))));
      const heroProgress = Math.min(1, scrollY / Number(styles.getPropertyValue('--hero-collapse-distance')));
      root.style.setProperty('--hero-opacity', String(1 - heroProgress));
      root.style.setProperty('--hero-scale', String(1 - heroProgress * Number(styles.getPropertyValue('--hero-shrink'))));
      const themeColor = document.querySelector('meta[name="theme-color"]');
      themeColor?.setAttribute('content', styles.getPropertyValue('--night-top').trim());
    };
    update(); window.addEventListener('scroll', update, { passive: true }); return () => window.removeEventListener('scroll', update);
  }, []);
  const selected = navigation.find(n => n.id === page)!;
  async function navigate(next: Page, date?: string, push = true) {
    if (!(await drafts.leave())) { history.replaceState(null, '', `#${page}`); return; }
    if (date) setDates(v => ({ ...v, [next]: date }));
    setPage(next); if (push) history.pushState(null, '', `#${next}`);
  }
  useEffect(() => { const pop = () => { const next = resolvePage(); void navigate(next, undefined, false); }; window.addEventListener('popstate', pop); return () => window.removeEventListener('popstate', pop); });
  async function setDate(date: string) { if (await drafts.leave()) setDates(v => ({ ...v, [page]: date })); }
  const openPlan = (row?: Row, date?:string) => setForm({ entity: 'plans', row, date: date || (page === 'home' ? today : dates.plans || today) });
  const openExpense = (row?: Row) => setForm({ entity: 'expenses', row, date: page === 'home' ? today : dates.expenses || today });
  let content;
  if (page === 'home') content = <Dashboard today={today} navigate={(next,date) => void navigate(next,date)} onPlan={openPlan} onExpense={() => openExpense()} enabled={enabled} planVisibility={planVisibility} onManage={()=>{setSettingsTab('tools');void navigate('settings');}}/>;
  else if (page === 'plans') content = <PlansPage visibility={planVisibility} toggleVisibility={togglePlanVisibility} date={dates.plans || today} setDate={date => void setDate(date)} today={today} onForm={openPlan}/>;
  else if (page === 'expenses') content = <ExpensesPage date={dates.expenses || today} setDate={date => void setDate(date)} onForm={openExpense}/>;
  else if (page === 'diary') content = <DiaryPage date={dates.diary || today} setDate={date => void setDate(date)}/>;
  else if (page === 'fitness') content = <FitnessPage date={dates.fitness || today} setDate={date => void setDate(date)} onForm={row=>setForm({entity:'workouts',row,date:dates.fitness||today})}/>;
  else if (page === 'games') content = <GamesPage date={dates.games || today} setDate={date=>void setDate(date)} initialSessions={Boolean(dates.games)} onForm={(entity,row,gameId)=>setForm({entity,row,gameId,date:dates.games||today})}/>;
  else if(page==='notes') content=<NotesPage/>;
  else if(page==='focus') content=<FocusPage today={today}/>;
  else if(isRecordTool(page)) content=<ExtraRecordsPage key={page} tool={page} today={today}/>;
  else content = <SettingsPage today={today} tab={settingsTab} onTabChange={setSettingsTab} onMessage={setMessage}/>;
  const spec = form ? form.entity==='games'?gameSpec(form.row):form.entity==='game_sessions'?sessionSpec(form.date,state.tables.games,form.row,form.gameId):(form.entity==='expenses'?expenseSpec:form.entity==='workouts'?workoutSpec:planSpec)(form.date,form.row) : null;
  return <div className="app-shell">
    <WeatherBackdrop weather={weather} mode={scene}/>
    <div className="workspace">
      <header className="topbar">
        <a className="brand" href="#home" onClick={e => { e.preventDefault(); void navigate('home'); }}><span className="brand-mark"><Sprout/></span><span>日常之間<small>{scrolled ? selected.title : '工作與生活的留白'}</small></span></a>
        <div className="topbar-right">
          <span className="offline-badge"><i/>{sync?'此裝置＋私人同步':'本機模式'}</span>
          <div className="appearance-controls" ref={appearanceRef}>
            <button id="scene-picker-button" className="appearance-trigger" type="button" aria-label="背景" title="背景" aria-expanded={appearanceMenu === 'scene'} aria-controls={appearanceMenu === 'scene' ? 'scene-menu' : undefined} onClick={() => setAppearanceMenu(menu => menu === 'scene' ? null : 'scene')}><MoonStar/><span>背景</span></button>
            <button id="font-picker-button" className="appearance-trigger" type="button" aria-label="字體" title="字體" aria-expanded={appearanceMenu === 'font'} aria-controls={appearanceMenu === 'font' ? 'font-menu' : undefined} onClick={() => setAppearanceMenu(menu => menu === 'font' ? null : 'font')}><Type/><span>字體</span></button>
            {appearanceMenu === 'scene' && <GlassCard id="scene-menu" className="scene-picker-menu" aria-label="背景選擇">
              <h2>預設背景</h2>
              <button type="button" className="live-weather-option" aria-pressed={scene === 'weather'} onClick={() => { setScene('weather'); setAppearanceMenu(null); if (!choice || choice.mode === 'skip') openChooser(); }}>
                <CloudSun/><span><strong>跟隨即時天氣</strong><small>{weather ? skyLabels[skyCondition(weather.code)] + ' · ' + (weather.isDay ? '白天' : '夜晚') : '依天氣與日夜自動變換'}</small></span>{scene === 'weather' && <Check aria-hidden="true"/>}
              </button>
              {scenes.map(({ id, label, icon: Icon }) => <button type="button" key={id} aria-pressed={scene === id} onClick={() => { setScene(id); setAppearanceMenu(null); }}><Icon/>{label}</button>)}
              <button type="button" className="weather-location-option" onClick={() => { setAppearanceMenu(null); openChooser(); }}><MapPin/><span>{choice?.mode === 'manual' ? choice.place.name : choice?.mode === 'gps' ? '目前位置' : '選擇天氣地點'}</span><small>更換</small></button>
            </GlassCard>}
            {appearanceMenu === 'font' && <GlassCard id="font-menu" className="font-picker-menu" aria-label="字體選擇">
              <h2>字體</h2>
              {fontOptions.map(({ id, label }) => <button type="button" key={id} className="font-option" data-font-preview={id} aria-pressed={font === id} onClick={() => { setFont(id); setAppearanceMenu(null); }}><span><strong>{label}</strong><small>日常之間 · 123</small></span>{font === id && <Check aria-hidden="true"/>}</button>)}
            </GlassCard>}
          </div>
          <span className="avatar">{state.settings.display_name.slice(0, 1) || '我'}</span>
        </div>
      </header>
      <main className="main-content" key={`${state.generation}-${sync?.viewEpoch || 0}`}><SyncPanel/>{message&&<div className="status-banner" role="status">{message}<button className="text-button" aria-label="關閉通知" onClick={()=>setMessage('')}>關閉</button></div>}{content}{enabled.includes('notes')&&<FloatingMemoDock/>}{form && spec && <RecordForm key={`${form.entity}-${form.row?.id || 'new'}`} entity={form.entity} row={form.row} spec={spec} onClose={() => setForm(null)}/>}</main>
      <footer className="page-footer">日子慢慢過，生活好好記。<span>{sync ? '資料保存在此裝置，連線後同步至私人電腦' : '所有資料僅儲存於本機'}</span></footer>
    </div>
    <FloatingToolbar items={visibleNavigation} active={page} onSelect={id => navigate(id as Page)}/>
  </div>;
}
