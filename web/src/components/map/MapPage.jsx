import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, animate, motion, useReducedMotion } from 'motion/react';
import { api, formatMoney, shortPersonName } from '../../api';
import { useApi, invalidate } from '../../hooks/use-api';
import { useNotify } from '../../hooks/use-notify';
import { useDesign } from '../../hooks/use-design';
import { usePrivacy } from '../../hooks/use-privacy';
import { currentMonth, monthLong } from '../../lib/app/dates';
import { US_BOX, projectMonth, stateOf, stateBox, countyLines } from '../../lib/map/geo';
import { monthPlan, frameAt, fitBox, lerpBox, CAMERA_S } from '../../lib/map/timeline';
import { carColor, carLabel } from '../../lib/map/cars';
import { PageTitle } from '../ui/Form';
import { MonthPicker } from '../ui/MonthPicker';
import { Loading } from '../ui/Loading';
import { MapCanvas } from './MapCanvas';
// The street map (D451) is large (MapLibre): loaded only when the offline map is built.
const StreetMap = lazy(() => import('./StreetMap').then((m) => ({ default: m.StreetMap })));
import { Car } from './Car';
import { Unplaced } from './Unplaced';
import { DrivingTo } from './DrivingTo';

/**
 * The Map (D446): the month's in-person purchases, driven. Start glides from the whole country
 * to home's state, then plays each day: every person's car drives from home to the towns they
 * spent in, nearest first (statements carry no times, so the order is a guess), and back; a trip
 * far from home starts and ends with a flight. Space plays and pauses, ← → change day.
 * Classic and Reduce Motion keep it still: pick a day and its route is drawn, numbered.
 */

const INTRO_S = 2.2;
// Remembered per browser (D462, frequency of use): the view, the speed and whose days.
const recall = (k, fallback) => { try { return localStorage.getItem(`cashflow.map.${k}`) ?? fallback; } catch { return fallback; } };
const keep = (k, v) => { try { if (v == null) localStorage.removeItem(`cashflow.map.${k}`); else localStorage.setItem(`cashflow.map.${k}`, String(v)); } catch { /* private window: this visit only */ } };
const SPEEDS = [0.5, 1, 2, 4];
const fmtDay = (iso, opts) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-US', opts);

export function MapPage() {
  const { design, theme } = useDesign();
  const reduceMotion = useReducedMotion();
  const still = design === 'classic' || Boolean(reduceMotion);
  const { privacyMode } = usePrivacy();
  const [month, setMonth] = useState(currentMonth);
  const req = useApi(`map:${month}`, () => api.map.month(month), { tags: ['map', 'transactions'] });
  const basemap = useApi('map-basemap', () => api.map.basemap(), { tags: ['map'] });
  const notify = useNotify();
  // A home dragged onto the house (D464): saved for everyone at that address, with Undo back to where it was.
  const moveHome = async (pin) => {
    const was = (req.data?.places ?? []).find((q) => q.key === pin.key);
    await api.map.setHomePin(pin);
    invalidate('map');
    const name = privacyMode ? 'Home' : was?.label ?? 'Home';
    notify(name, { name: 'home.pin', duration: 5000, ...(was ? { action: { label: 'Undo', onClick: async () => { await api.map.setHomePin({ key: pin.key, lat_e6: was.lat_e6, lng_e6: was.lng_e6 }); invalidate('map'); } } } : {}) });
  };
  // Flat, tilted with buildings, or riding behind a car (D451); Classic and Reduce Motion stay flat.
  const [view, setViewState] = useState(() => (['flat', '3d', 'follow'].includes(recall('view')) ? recall('view') : '3d'));
  const setView = (v) => { setViewState(v); keep('view', v); };
  const streets = Boolean(basemap.data);
  // One person (D447): only their days, home and trips; Everyone is null.
  const [whoState, setWhoState] = useState(() => (recall('who') ? Number(recall('who')) : null));
  const setWho = (id) => { setWhoState(id); keep('who', id); };
  const all = useMemo(() => (req.data ? projectMonth(req.data) : null), [req.data]);
  // A remembered person who's no longer in the household: everyone.
  const who = all && whoState != null && !all.people.some((x) => x.id === whoState) ? null : whoState;
  const data = useMemo(() => (all && who != null ? onlyPerson(all, who) : all), [all, who]);
  const plans = useMemo(() => (data ? monthPlan(data) : []), [data]);

  // Where the camera starts the first day: the first home's state.
  const startState = useMemo(() => (data ? stateOf(data.homes[0]) : null), [data]);
  const stateCam = useMemo(() => {
    if (!startState) return US_BOX;
    const b = stateBox(startState);
    return fitBox([{ x: b.x, y: b.y }, { x: b.x + b.w, y: b.y + b.h }], { pad: 0.05 });
  }, [startState]);
  // A person picked: the map rests on their home town instead of the whole country.
  const restBox = useMemo(() => {
    const home = who != null ? data?.homes[0]?.pt : null;
    return home ? fitBox([home], { min: 10 }) : US_BOX;
  }, [data, who]);

  // County lines for the states people live in and travel to, loaded after the map.
  const [counties, setCounties] = useState({ key: null, d: null });
  useEffect(() => {
    if (!data) return undefined;
    const ids = [...new Set([...data.homes, ...data.trips.map((t) => t.base)].map((p) => stateOf(p)?.id).filter(Boolean))];
    let live = true;
    countyLines(ids).then((d) => live && setCounties({ key: month, d }));
    return () => { live = false; };
  }, [data, month]);

  // The player: idle (the country), intro (to home's state), day i at t seconds, done (the summary).
  const [play, setPlay] = useState(() => ({ month: null, who: null, phase: 'idle', i: 0, t: 0, from: US_BOX, playing: false, speed: [0.5, 1, 2, 4].includes(Number(recall('speed'))) ? Number(recall('speed')) : 1 }));
  const p = play.month === month && play.who === who ? play : { month, who, phase: 'idle', i: 0, t: 0, from: restBox, playing: false, speed: play.speed };
  const set = (next) => setPlay({ ...p, ...next, month, who });
  const [pick, setPick] = useState(null); // a stop clicked: { person_id, i }
  const [asking, setAsking] = useState(false);

  const day = p.phase === 'day' ? plans[p.i] : null;
  const t = still && day ? day.length : p.t;
  const frame = day ? frameAt(day, t, p.from) : null;
  // The car the camera follows, and the leg it's driving (D466: "Driving to …").
  const drivingLeg = day?.legs.find((l) => l.person_id === (who ?? day.legs[0]?.person_id)) ?? null;
  const drivingCar = frame?.cars.find((c) => c.person_id === drivingLeg?.person_id) ?? null;
  const doneBox = useMemo(() => fitBox(plans.flatMap((d) => d.legs.flatMap((l) => [l.start, ...l.stops, l.end]))) ?? US_BOX, [plans]);
  const box = p.phase === 'intro' ? lerpBox(restBox, who != null ? restBox : stateCam, Math.min(1, p.t / (INTRO_S * 0.7)))
    : day ? frame.box : p.phase === 'done' ? doneBox : restBox;

  // The clock: requestAnimationFrame while playing, never in Classic or under Reduce Motion.
  // Each frame advances the state it's given; pausing (or the last day ending) stops the loop.
  useEffect(() => {
    if (still || !p.playing) return undefined;
    let raf, last = performance.now();
    const tick = (now) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      setPlay((cur) => {
        // A flight plays at no more than 2× (D461), so at 4× it's still seen; the day runs at its speed.
        const flying = cur.phase === 'day' && plans[cur.i]?.legs.some((l) => l.pieces.some((pc) => pc.kind === 'fly' && pc.start <= cur.t && cur.t < pc.end));
        let next = { ...cur, t: cur.t + dt * (flying ? Math.min(cur.speed, 2) : cur.speed) };
        if (cur.phase === 'intro' && next.t >= INTRO_S) next = { ...next, phase: 'day', i: 0, t: 0, from: cur.who != null ? restBox : stateCam };
        else if (cur.phase === 'day' && next.t >= plans[cur.i].length) {
          next = cur.i + 1 < plans.length ? { ...next, i: cur.i + 1, t: 0, from: plans[cur.i].box } : { ...next, phase: 'done', playing: false, t: 0 };
        }
        return next;
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [still, p.playing, plans, stateCam, restBox]);

  const start = () => (still ? set({ phase: 'day', i: 0, t: 0, from: box }) : set({ phase: 'intro', t: 0, playing: true }));
  // Picking a day plays it if playing (or starting); paused, the camera is already there, cars at home.
  const goDay = (i) => {
    setPick(null);
    const playOn = !still && (p.playing || p.phase !== 'day');
    set({ phase: 'day', i, t: playOn ? 0 : CAMERA_S, from: box, playing: playOn });
  };
  const toggle = () => {
    if (p.phase === 'idle' || p.phase === 'done') return start();
    if (!still) set({ playing: !p.playing });
  };

  // Keys: Space plays or pauses, ← → change day, Esc goes back to the country.
  useEffect(() => {
    const onKey = (e) => {
      if (e.target.closest?.('input, textarea, [role="listbox"], [contenteditable]')) return;
      // The buttons on screen are the state: the keys press them.
      const i = Number(document.querySelector('[data-day-i][aria-pressed="true"]')?.dataset.dayI ?? -1);
      if (e.key === ' ') { e.preventDefault(); document.getElementById('map-play')?.click(); }
      else if (e.key === 'ArrowRight' && i >= 0) document.querySelector(`[data-day-i="${i + 1}"]`)?.click();
      else if (e.key === 'ArrowLeft' && i > 0) document.querySelector(`[data-day-i="${i - 1}"]`)?.click();
      else if (e.key === 'Escape') document.getElementById('map-reset')?.click();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const people = data?.people ?? [];
  const onDate = day?.date ?? `${month}-01`;
  const homesNow = (data?.homes ?? []).filter((h) => h.from <= onDate && onDate <= h.to)
    .map((h) => ({ ...h, label: privacyMode ? 'Home' : h.city }));
  const upto = p.phase === 'done' || p.phase === 'idle' ? plans.length : p.phase === 'day' ? p.i : 0;
  const trail = useMemo(() => plans.slice(0, upto).flatMap((d) => d.legs.flatMap((l) => l.stops.map((s, i) => ({ key: `${d.date}-${l.person_id}-${i}`, x: s.x, y: s.y })))), [plans, upto]);
  // The month so far, kept on the street map in each person's colour (D456, D457): earlier days' drives and places.
  // Faint while the month plays; in full colour once it's done, or on the whole month (D457).
  const history = useMemo(() => ({
    bright: p.phase === 'done' || p.phase === 'idle',
    lines: plans.slice(0, upto).flatMap((d) => d.legs.flatMap((l) => l.pieces.filter((pc) => pc.kind === 'drive').map((pc) => ({ pts: pc.way.pts, person_id: l.person_id })))),
    stops: plans.slice(0, upto).flatMap((d) => d.legs.flatMap((l) => l.stops.map((st) => ({ ...st, person_id: l.person_id })))),
  }), [plans, upto, p.phase]);
  // The place pins (D458): one person's, or everyone's; in privacy mode homes say only "Home".
  const pins = useMemo(() => (data?.places ?? [])
    .filter((q) => who == null || q.person_id == null || q.person_id === who)
    .map((q) => (privacyMode && (q.kind === 'home' || q.kind === 'old_home') ? { ...q, label: q.kind === 'home' ? 'Home' : 'Before' } : q)), [data, who, privacyMode]);
  // Where the street map's camera goes for each scene (it flies there itself, D456).
  const goal = p.phase === 'intro' ? (who != null ? restBox : stateCam) : day ? day.box : p.phase === 'done' ? doneBox : restBox;

  const playing = !still && p.playing;
  // The first time Follow plays, a word on how to bring the camera in or out (D462); once, then not again.
  const [hint, setHint] = useState(() => recall('hint-follow') !== 'seen');
  const hinting = hint && streets && view === 'follow' && playing;
  useEffect(() => {
    if (!hinting) return undefined;
    const timer = setTimeout(() => { setHint(false); keep('hint-follow', 'seen'); }, 5000);
    return () => clearTimeout(timer);
  }, [hinting]);
  const label = p.phase === 'idle' || p.phase === 'done' ? (p.phase === 'done' ? 'Play again' : still ? 'Day by day' : 'Start') : playing ? 'Pause' : 'Play';

  return (
    <div className="apple-pane">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <PageTitle className="text-2xl font-medium tracking-tight text-ink" emoji="🗺️" tint="bg-vivid-teal/15">Map</PageTitle>
          <p className="mt-1 text-sm text-muted">Where the month's money was spent, day by day</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {/* Who (D447): everyone, or one person's days only, the map resting on their town. */}
          {(all?.people.length ?? 0) > 1 && (
            <div className="flex rounded-full bg-band p-0.5" role="radiogroup" aria-label="Whose days">
              {[{ id: null, label: 'Everyone' }, ...all.people.map((x) => ({ id: x.id, label: shortPersonName(x.name, x.nickname), person: x }))].map((o) => (
                <button key={o.id ?? 'all'} type="button" role="radio" aria-checked={who === o.id} onClick={() => { setWho(o.id); setPick(null); }}
                  className={`flex h-8 items-center gap-1.5 rounded-full px-3 text-[13px] ${who === o.id ? 'bg-raised font-semibold text-ink shadow-sm' : 'text-muted hover:text-ink'}`}>
                  {o.person && <span className="size-2 rounded-full" style={{ background: carColor(o.person) }} aria-hidden="true" />}
                  {o.label}
                </button>
              ))}
            </div>
          )}
          <MonthPicker value={month} onChange={(m) => { setMonth(m); setPick(null); }} />
        </div>
      </header>

      {req.error && <p className="mb-4 text-[13px] text-spend">{req.error}</p>}
      {!data && !req.error && <Loading />}

      {data && (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <section className="min-w-0 overflow-hidden rounded-[20px] border border-rule bg-raised">
            <div className="relative">
              {streets ? (
                <div className="relative w-full" style={{ aspectRatio: '975 / 610', minHeight: 320 }}>
                  <Suspense fallback={<div className="absolute inset-0 grid place-items-center"><Loading /></div>}>
                    <div className="absolute inset-0">
                      <StreetMap goal={goal} day={day} frame={frame} t={t} people={people} places={pins} scenes={req.data?.scenes} history={history} theme={theme} speed={p.speed} onMoveHome={moveHome}
                        still={still} view={still ? 'flat' : view} followId={who ?? day?.legs[0]?.person_id ?? null} playing={playing}
                        onStop={(person_id, i) => { setPick({ person_id, i }); if (playing) set({ playing: false }); }} />
                    </div>
                  </Suspense>
                </div>
              ) : (
                <MapCanvas box={box} day={day} frame={frame} people={people} homes={homesNow} trail={trail}
                counties={counties.key === month ? counties.d : null} still={still}
                onStop={(person_id, i) => { setPick({ person_id, i }); if (playing) set({ playing: false }); }} />
              )}
              <AnimatePresence>
                {hinting && (
                  <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }} transition={{ duration: 0.25 }}
                    className="pointer-events-none absolute inset-x-0 bottom-10 z-10 mx-auto w-fit rounded-full border border-rule bg-raised/95 px-4 py-2 text-[13px] text-ink shadow-md backdrop-blur">
                    Scroll, or + and −, to bring the camera in or out
                  </motion.div>
                )}
              </AnimatePresence>
              {day && (
                <div className="pointer-events-none absolute top-3 left-3 flex items-center gap-2">
                  <div className="rounded-xl border border-rule bg-raised/90 px-3 py-1.5 text-[13px] font-medium text-ink shadow-sm backdrop-blur tnum">
                    {fmtDay(day.date, { weekday: 'short', month: 'short', day: 'numeric' })}
                  </div>
                  {/* Where the followed car is heading, and which of the chain's stores (D466). */}
                  {!still && <DrivingTo leg={drivingLeg} visited={drivingCar?.visited ?? 0} />}
                </div>
              )}
              {plans.length === 0 && (
                <p className="absolute inset-x-0 bottom-6 text-center text-[15px] text-muted">Nothing to drive in {monthLong(month)}.</p>
              )}
            </div>

            {/* Controls and the days of the month. */}
            <div className="flex flex-wrap items-center gap-2 border-t border-rule px-3 py-2.5">
              {/* Classic and Reduce Motion don't play: the button only opens day one. */}
              {!(still && p.phase === 'day') && <button id="map-play" type="button" onClick={toggle} disabled={!plans.length}
                className="flex h-9 items-center gap-2 rounded-full bg-info px-4 text-[14px] font-semibold text-white transition-transform active:scale-95 disabled:opacity-40">
                <PlayIcon playing={playing} />{label}
              </button>}
              {p.phase !== 'idle' && (
                <button id="map-reset" type="button" onClick={() => { setPick(null); set({ phase: 'idle', playing: false, t: 0 }); }}
                  className="h-9 rounded-full px-3 text-[13px] text-muted hover:bg-band hover:text-ink">Whole month</button>
              )}
              {streets && !still && (
                <div className="ml-auto flex rounded-full bg-band p-0.5" role="radiogroup" aria-label="View">
                  {[['flat', 'Flat'], ['3d', '3D'], ['follow', 'Follow']].map(([k, l]) => (
                    <button key={k} type="button" role="radio" aria-checked={view === k} onClick={() => setView(k)}
                      className={`h-8 rounded-full px-3 text-[13px] ${view === k ? 'bg-raised font-semibold text-ink shadow-sm' : 'text-muted'}`}>{l}</button>
                  ))}
                </div>
              )}
              {!still && (
                <div className={`${streets ? '' : 'ml-auto '}flex rounded-full bg-band p-0.5`} role="radiogroup" aria-label="Speed">
                  {SPEEDS.map((s) => (
                    <button key={s} type="button" role="radio" aria-checked={p.speed === s} onClick={() => { set({ speed: s }); keep('speed', s); }}
                      className={`h-8 min-w-10 rounded-full px-2 text-[13px] tnum ${p.speed === s ? 'bg-raised font-semibold text-ink shadow-sm' : 'text-muted'}`}>{s}×</button>
                  ))}
                </div>
              )}
              <div className="flex w-full gap-1 overflow-x-auto pb-0.5" role="group" aria-label="Days">
                {plans.map((d, i) => (
                  <button key={d.date} type="button" data-day-i={i} onClick={() => goDay(i)} aria-pressed={day?.date === d.date}
                    className={`relative h-8 min-w-8 shrink-0 rounded-lg text-[12px] tnum transition-colors ${day?.date === d.date ? 'bg-info text-white' : (p.phase === 'day' && i < p.i) || p.phase === 'done' ? 'bg-band text-ink' : 'text-muted hover:bg-band'}`}>
                    {Number(d.date.slice(8))}
                    {d.legs.some((l) => l.away) && <span className="absolute top-0.5 right-0.5 size-1.5 rounded-full bg-muted" aria-label="away" />}
                  </button>
                ))}
              </div>
            </div>
          </section>

          <aside className="min-w-0 rounded-[20px] border border-rule bg-raised p-4">
            {asking ? (
              <Unplaced month={month} people={people} onClose={() => setAsking(false)} />
            ) : (
              <AnimatePresence mode="wait" initial={false}>
                <motion.div key={day ? day.date : p.phase} initial={still ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={still ? { opacity: 0 } : { opacity: 0, y: -6 }} transition={{ duration: 0.2 }}>
                  {day ? <DayCard day={day} frame={frame} still={still} people={people} data={data} pick={pick} />
                    : <MonthCard data={data} plans={plans} people={people} month={month} done={p.phase === 'done'} privacyMode={privacyMode} />}
                </motion.div>
              </AnimatePresence>
            )}
            {!asking && (data.unplaced > 0 || data.far_alone > 0) && (
              <div className="mt-4 border-t border-rule pt-3 text-[13px] text-muted">
                {data.unplaced > 0 && (
                  <button type="button" onClick={() => setAsking(true)} className="text-left text-info hover:underline">
                    {data.unplaced} {data.unplaced === 1 ? 'purchase has' : 'purchases have'} no town · Where was this?
                  </button>
                )}
                {data.far_alone > 0 && <p className="mt-1">{data.far_alone} far-off {data.far_alone === 1 ? 'charge' : 'charges'} on {data.far_alone === 1 ? 'its' : 'their'} own left off (likely online).</p>}
              </div>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}

/** The month for one person: their days, home and trips only. */
function onlyPerson(m, id) {
  return {
    ...m,
    homes: m.homes.filter((h) => h.person_id === id),
    trips: m.trips.filter((t) => t.person_id === id),
    days: m.days.map((d) => ({ ...d, legs: d.legs.filter((l) => l.person_id === id) })).filter((d) => d.legs.length),
  };
}

/** A stop's name on the map and in the list: where the money went, not the town (D447). */
const stopName = (s) => (s.merchants[0] ?? s.city) + (s.merchants.length > 1 ? ` +${s.merchants.length - 1}` : '');

/** Money that counts on from what it showed to what it is now (D462), never back from zero. */
function RollingMoney({ cents, still, className = '' }) {
  const [shown, setShown] = useState(cents);
  const from = useRef(cents);
  useEffect(() => {
    if (still) { from.current = cents; return undefined; }
    const run = animate(from.current, cents, { duration: 0.6, ease: [0.16, 1, 0.3, 1], onUpdate: (v) => { from.current = v; setShown(Math.round(v)); } });
    return () => run.stop();
  }, [cents, still]);
  return <span className={className}>{formatMoney(still ? cents : shown)}</span>;
}

function PlayIcon({ playing }) {
  return playing
    ? <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><rect x="2" y="1.5" width="3" height="9" rx="1" fill="currentColor" /><rect x="7" y="1.5" width="3" height="9" rx="1" fill="currentColor" /></svg>
    : <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M3 1.8v8.4a.6.6 0 0 0 .9.5l6.6-4.2a.6.6 0 0 0 0-1L3.9 1.3a.6.6 0 0 0-.9.5Z" fill="currentColor" /></svg>;
}

function PersonLine({ person, children }) {
  return (
    <p className="flex items-center gap-2 text-[14px] font-medium text-ink">
      <Car shape={person?.car_shape ?? 'suv'} color={carColor(person)} size={22} />
      <span className="shrink-0">{person?.nickname || person?.name?.split(' ')[0]}</span>
      <span className="ml-auto min-w-0 truncate text-[12px] font-normal text-muted" title={typeof children === 'string' ? children : undefined}>{children}</span>
    </p>
  );
}

/** The day being driven: each person's stops in order, ticked as the car reaches them. */
function DayCard({ day, frame, still, people, data, pick }) {
  const person = (id) => people.find((x) => x.id === id);
  const spent = day.legs.reduce((n, l) => n + l.stops.reduce((m, s) => m + s.cents, 0), 0);
  const soFar = day.legs.reduce((n, l) => n + l.stops.slice(0, frame?.cars.find((c) => c.person_id === l.person_id)?.visited ?? 0).reduce((m, s) => m + s.cents, 0), 0);
  const miles = day.legs.reduce((n, l) => n + (data.days.find((d) => d.date === day.date)?.legs.find((x) => x.person_id === l.person_id)?.miles ?? 0), 0);
  return (
    <div>
      <p className="text-[13px] text-muted">{fmtDay(day.date, { weekday: 'long' })}</p>
      <h3 className="text-[19px] font-semibold text-ink">{fmtDay(day.date, { month: 'long', day: 'numeric' })}</h3>
      <p className="mt-1 text-[13px] text-muted tnum">
        {/* Counts on as each stop is reached (D462); the day's total once it's driven, or still. */}
        <RollingMoney cents={still ? spent : soFar} still={still} className="text-ink" />{!still && soFar < spent ? <> of {formatMoney(spent)}</> : null} spent · about {miles.toLocaleString()} mi
      </p>
      <div className="mt-4 space-y-4">
        {day.legs.map((leg) => {
          const car = frame?.cars.find((c) => c.person_id === leg.person_id);
          const trip = data.trips.find((t) => t.person_id === leg.person_id && t.from <= day.date && day.date <= t.to);
          return (
            <div key={leg.person_id}>
              <PersonLine person={person(leg.person_id)}>{car?.flying ? `Flying to ${trip?.base.city}` : trip?.hotel ? `Staying at ${trip.hotel.name}` : trip ? `Away · ${trip.base.city}, ${trip.base.state}` : carLabel(person(leg.person_id))}</PersonLine>
              <ol className="mt-2 space-y-1.5">
                {leg.stops.map((s, i) => {
                  const seen = still || (car?.visited ?? 0) > i;
                  const picked = pick?.person_id === leg.person_id && pick.i === i;
                  return (
                    <li key={i} className={`rounded-xl px-2 py-1.5 text-[13px] transition-colors ${picked ? 'bg-info/10 ring-1 ring-info' : seen ? '' : 'opacity-50'}`}>
                      <div className="flex items-center gap-2">
                        <span className="flex size-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold text-white tnum" style={{ background: carColor(person(leg.person_id)) }}>{i + 1}</span>
                        <span className="min-w-0 flex-1 truncate text-ink">{stopName(s)}</span>
                        <span className="text-ink tnum">{formatMoney(s.cents)}</span>
                      </div>
                      <p className="mt-0.5 truncate pl-7 text-[12px] text-muted" title={s.store ? `${s.store.name} · ${s.store.address ?? ''}` : undefined}>{s.store?.address ? `${s.store.address} · ` : ''}{s.city}, {s.state}{s.merchants.length > 1 ? ` · ${s.merchants.slice(1, 3).join(' · ')}` : ''}</p>
                      {picked && (
                        <Link to={`/transactions?txn=${s.txn_ids[0]}`} className="mt-1 block pl-7 text-[12px] text-info hover:underline">
                          {s.txn_ids.length === 1 ? 'Open it in Transactions' : `Open the first of ${s.txn_ids.length} in Transactions`}
                        </Link>
                      )}
                    </li>
                  );
                })}
              </ol>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** The month before playing, and the summary after: miles, towns, the town visited most, trips. */
function MonthCard({ data, plans, people, month, done, privacyMode }) {
  const legs = data.days.flatMap((d) => d.legs.map((l) => ({ ...l, date: d.date })));
  const miles = legs.reduce((n, l) => n + l.miles, 0);
  const spent = legs.reduce((n, l) => n + l.stops.reduce((m, s) => m + s.cents, 0), 0);
  const towns = new Map();
  for (const l of legs) for (const s of l.stops) {
    const k = `${s.city}, ${s.state}`;
    const v = towns.get(k) ?? { days: new Set(), cents: 0 };
    v.days.add(l.date);
    v.cents += s.cents;
    towns.set(k, v);
  }
  const top = [...towns].sort((a, b) => b[1].days.size - a[1].days.size || b[1].cents - a[1].cents).slice(0, 3);
  const person = (id) => people.find((x) => x.id === id);
  return (
    <div>
      <p className="text-[13px] text-muted">{done ? 'The month, driven' : 'This month'}</p>
      <h3 className="text-[19px] font-semibold text-ink">{monthLong(month)}</h3>
      <dl className="mt-3 grid grid-cols-2 gap-3">
        {[
          ['Days out', plans.length.toLocaleString()],
          ['Towns', towns.size.toLocaleString()],
          ['Driven', `${miles.toLocaleString()} mi`],
          ['Spent', formatMoney(spent)],
        ].map(([k, v]) => (
          <div key={k} className="rounded-xl bg-band px-3 py-2">
            <dt className="text-[12px] text-muted">{k}</dt>
            <dd className="text-[17px] font-semibold text-ink tnum">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-4 space-y-2">
        {people.filter((x) => legs.some((l) => l.person_id === x.id)).map((x) => {
          const home = data.homes.find((h) => h.person_id === x.id);
          return (
            <PersonLine key={x.id} person={x}>
              {home ? `${privacyMode ? 'Home' : `${home.city}, ${home.state}`}${home.source === 'spending' ? ' · by spending' : home.source === 'household' ? ` · with ${people.find((o) => o.id === home.with)?.name.split(' ')[0] ?? 'household'}` : ''}` : 'No home on file'}
            </PersonLine>
          );
        })}
      </div>
      {top.length > 0 && (
        <div className="mt-4">
          <p className="mb-1.5 text-[13px] text-muted">Most visited</p>
          <ul className="space-y-1">
            {top.map(([k, v]) => (
              <li key={k} className="flex justify-between gap-2 text-[13px]"><span className="truncate text-ink">{k}</span><span className="shrink-0 text-muted tnum">{v.days.size} {v.days.size === 1 ? 'day' : 'days'} · {formatMoney(v.cents)}</span></li>
            ))}
          </ul>
        </div>
      )}
      {data.trips.length > 0 && (
        <div className="mt-4">
          <p className="mb-1.5 text-[13px] text-muted">Trips</p>
          <ul className="space-y-1">
            {data.trips.map((t) => (
              <li key={`${t.person_id}-${t.from}`} className="flex items-center gap-2 text-[13px]">
                <span className="size-2 shrink-0 rounded-full" style={{ background: carColor(person(t.person_id)) }} />
                <span className="min-w-0 flex-1 truncate text-ink" title={t.hotel ? `${t.hotel.name}${t.hotel.address ? ` · ${t.hotel.address}` : ''}` : undefined}>{t.mode === 'fly' ? 'Flew' : 'Drove'} to {t.base.city}, {t.base.state}{t.hotel && <span className="text-muted"> · {t.hotel.name}</span>}</span>
                <span className="shrink-0 text-muted tnum">{fmtDay(t.from, { month: 'short', day: 'numeric' })}{t.to !== t.from ? `–${Number(t.to.slice(8))}` : ''}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="mt-4 text-[12px] text-faint">Statements have no times, so each day's order is nearest first. Miles follow real roads where the map has them, straight lines elsewhere.</p>
    </div>
  );
}
