import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, LayoutGroup, MotionConfig, motion, useReducedMotion } from 'motion/react';
import { Segmented } from '../ui/Form';
import { SCENARIOS, screenAt, PACE, LOOKS } from './script';
import { Stations, Sheet, Lane, Queue, Summary, Dialog, Landing, Toast } from './Scene';

/**
 * The upload animation as a mock (owner's request, Nov 25): one journey for every file, played
 * from made-up data on /upload-preview, dev builds only. Nothing here reads or writes the API;
 * once a version is chosen, its pieces move into Import.
 *
 * The player walks a scenario's beats (script.js). A beat that asks something (Unlock, Read with
 * Claude, Yes that's it, Approve all) waits for its button, or presses itself after a moment
 * when Auto-answer is on. Any line of the story can be clicked to jump there.
 */

const SPEEDS = [{ value: 0.5, label: '½×' }, { value: 1, label: '1×' }, { value: 2, label: '2×' }];

export default function UploadStudio() {
  const systemStill = useReducedMotion();
  const [scenarioId, setScenarioId] = useState(SCENARIOS[0].id);
  const [index, setIndex] = useState(-1); // beats applied so far; -1 is the idle drop zone
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [auto, setAuto] = useState(true);
  const [reduce, setReduce] = useState(Boolean(systemStill));
  const [width, setWidth] = useState('laptop');
  const [look, setLook] = useState('objects');
  const still = reduce;
  const phone = width === 'phone';

  const scenario = SCENARIOS.find((s) => s.id === scenarioId);
  const beats = scenario.beats;
  const screen = screenAt(scenario, index); // a dozen merges: cheaper than remembering them
  const current = beats[index];
  const waitingFor = current?.wait ?? null;
  const ended = index >= beats.length - 1;

  // The clock: one beat at a time; a question holds until it's answered (or Auto-answer presses it).
  useEffect(() => {
    if (!playing || ended) return undefined;
    if (waitingFor && !auto) return undefined;
    const ms = (index < 0 ? 300 : waitingFor ? PACE.ask : current.ms) / speed;
    const id = setTimeout(() => setIndex((i) => i + 1), ms);
    return () => clearTimeout(id);
  }, [playing, ended, waitingFor, auto, index, current, speed]);

  const onAction = (id) => {
    if (waitingFor === id) { setIndex((i) => i + 1); setPlaying(true); }
  };
  const pick = (id) => { setScenarioId(id); setIndex(-1); setPlaying(false); };
  const restart = () => { setIndex(-1); setPlaying(true); };

  // The story's lines, each pointing at its beat; the one on screen is lit.
  const story = beats.map((b, i) => ({ ...b, i })).filter((b) => b.say);
  const lit = [...story].reverse().find((b) => b.i <= index)?.i ?? -1;
  const storyRef = useRef(null);
  useEffect(() => {
    // Scroll the story panel only, never the page under it.
    const box = storyRef.current;
    const line = box?.querySelector('[data-lit="true"]');
    if (line) box.scrollTo({ top: line.offsetTop - box.clientHeight / 3, behavior: still ? 'auto' : 'smooth' });
  }, [lit, still]);

  return (
    <div className="apple-pane mx-auto max-w-[100rem]">
      <header className="mb-5">
        <h2 className="text-2xl font-medium tracking-tight text-ink">Upload animation · mock</h2>
        <p className="mt-1 text-sm text-muted">One journey for every file: Drop → Read (six boxes) → Open → Next step → Land. Made-up cards and rows; nothing is read or saved.</p>
      </header>

      <div className="grid gap-5 xl:grid-cols-[220px_minmax(0,1fr)] 2xl:grid-cols-[240px_minmax(0,1fr)_300px]">
        {/* The test cases */}
        <nav aria-label="Scenarios" className="space-y-1">
          {SCENARIOS.map((s, n) => (
            <button key={s.id} type="button" onClick={() => pick(s.id)} aria-pressed={s.id === scenarioId}
              className={`w-full rounded-xl px-3 py-2 text-left transition-colors ${s.id === scenarioId ? 'bg-raised shadow-sm ring-1 ring-rule' : 'hover:bg-band'}`}>
              <span className="block text-[13.5px] text-ink"><span className="tnum mr-1.5 text-faint">{n + 1}</span>{s.title}</span>
              {s.id === scenarioId && <span className="mt-0.5 block text-[12px] text-muted">{s.blurb}</span>}
            </button>
          ))}
        </nav>

        <div className="min-w-0">
          {/* The player */}
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => (ended ? restart() : setPlaying((p) => !p))}
              className="rounded-full bg-ink px-4 py-1.5 text-[13px] font-medium text-paper hover:bg-ink/90">
              {ended ? 'Replay' : playing ? 'Pause' : index < 0 ? 'Drop the file' : 'Play'}
            </button>
            <button type="button" onClick={() => { setPlaying(false); setIndex((i) => Math.max(-1, i - 1)); }} className="rounded-full bg-band px-3 py-1.5 text-[13px] text-ink" aria-label="Step back">◀︎</button>
            <button type="button" onClick={() => { setPlaying(false); setIndex((i) => Math.min(beats.length - 1, i + 1)); }} className="rounded-full bg-band px-3 py-1.5 text-[13px] text-ink" aria-label="Step forward">▶︎</button>
            <button type="button" onClick={() => { setIndex(-1); setPlaying(false); }} className="rounded-full px-3 py-1.5 text-[13px] text-muted hover:text-ink">Reset</button>
            <span className="tnum ml-1 text-[12px] text-faint">{Math.max(0, index + 1)} / {beats.length}</span>
            <span className="flex-1" />
            <Segmented size="sm" value={look} onChange={setLook} options={LOOKS} />
            <Segmented size="sm" value={speed} onChange={setSpeed} options={SPEEDS} />
            <Segmented size="sm" value={width} onChange={setWidth} options={[{ value: 'laptop', label: 'Laptop' }, { value: 'phone', label: 'Phone' }]} />
            <Toggle label="Auto-answer" on={auto} onChange={setAuto} />
            <Toggle label="Reduce Motion" on={reduce} onChange={setReduce} />
          </div>

          {/* The stage */}
          <MotionConfig reducedMotion={still ? 'always' : 'never'}>
            <div className={`relative mx-auto overflow-hidden rounded-[22px] border border-rule bg-paper ${phone ? 'h-[780px] w-[390px]' : 'min-h-[620px] w-full'}`}>
              <div className="@container h-full overflow-y-auto p-5">
                <h3 className="mb-1 text-xl font-medium tracking-tight text-ink">Import</h3>
                <p className="mb-4 text-[13px] text-muted">Drop a statement to read it free, then pick a card to see its months</p>
                <LayoutGroup>
                  <Queue queue={screen.queue} still={still} />
                  <div className="rounded-2xl border-2 border-dashed border-rule-str bg-raised px-4 py-4">
                    {screen.phase === 'read' ? (
                      <>
                        <div className={`flex ${phone ? 'items-start' : 'items-center'} gap-4`}>
                          <Sheet sheet={screen.sheet} stations={screen.stations} lane={screen.lane} still={still} />
                          <Stations stations={screen.stations} phone={phone} still={still} look={look} />
                        </div>
                        <Lane lane={screen.lane} waitingFor={waitingFor} onAction={onAction} still={still} phone={phone} />
                      </>
                    ) : (
                      <IdleDrop phone={phone} dropping={index < 0 && playing} still={still} file={scenario.files} />
                    )}
                  </div>
                  <Summary summary={screen.summary} still={still} phone={phone} />
                  {screen.phase === 'landed' && <Landing landed={screen.landed} still={still} phone={phone} />}
                  <AnimatePresence>
                    {screen.phase === 'dialog' && (
                      <Dialog key="dialog" dialog={screen.dialog} sheet={screen.sheet} file={screen.file} waitingFor={waitingFor} onAction={onAction} still={still} phone={phone} />
                    )}
                  </AnimatePresence>
                </LayoutGroup>
              </div>
              <Toast text={screen.toast} still={still} />
            </div>
          </MotionConfig>
          {waitingFor && !auto && <p className="mt-2 text-center text-[12.5px] text-info">Waiting for you: press the ringed button.</p>}

          {/* The four icon sets side by side, playing the same moment; click one to use it on the stage. */}
          <MotionConfig reducedMotion={still ? 'always' : 'never'}>
            <div className="mt-4 space-y-2" aria-label="Icon sets">
              <p className="text-[12px] text-muted">Objects · four takes · same moment · click one to put it on the stage</p>
              {LOOKS.map((l) => (
                <button key={l.value} type="button" onClick={() => setLook(l.value)} aria-pressed={look === l.value}
                  className={`@container block w-full rounded-2xl border bg-raised p-3 text-left transition-colors ${look === l.value ? 'border-info/50 ring-1 ring-info/30' : 'border-rule hover:border-rule-str'}`}>
                  <span className="mb-2 block text-[12.5px] text-ink">{l.label} <span className="text-muted">· {l.blurb}</span></span>
                  <Stations stations={screen.stations} phone={false} still={still} look={l.value} />
                </button>
              ))}
            </div>
          </MotionConfig>
        </div>

        {/* The storyboard: the written story of this scenario, beat by beat */}
        <aside aria-label="Story" ref={storyRef} className="relative max-h-[340px] space-y-1 xl:col-start-2 2xl:col-start-auto 2xl:max-h-[760px] overflow-y-auto rounded-2xl border border-rule bg-raised p-3">
          <p className="px-2 pb-1 text-[12px] text-muted">The story · click a line to jump there</p>
          {story.map((b, n) => (
            <button key={b.i} type="button" data-lit={b.i === lit} onClick={() => { setPlaying(false); setIndex(b.i); }}
              className={`flex w-full gap-2 rounded-lg px-2 py-1.5 text-left text-[12.5px] leading-snug transition-colors ${b.i === lit ? 'bg-info/10 text-ink' : b.i < index ? 'text-muted hover:bg-band' : 'text-faint hover:bg-band'}`}>
              <span className="tnum w-4 shrink-0 text-right">{n + 1}</span>
              <span>{b.wait && <span className="mr-1 text-warn">?</span>}{b.say}</span>
            </button>
          ))}
        </aside>
      </div>
    </div>
  );
}

function IdleDrop({ phone, dropping, still, file }) {
  return (
    <div className={`relative flex ${phone ? 'flex-col items-stretch' : 'items-center'} gap-4`}>
      <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-info/10 text-info">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 15V4M7.5 8.5L12 4l4.5 4.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /><path d="M4 15v3a2 2 0 002 2h12a2 2 0 002-2v-3" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" /></svg>
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-base text-ink">Drop statements, PDF or CSV, or click to browse</span>
        <span className="block text-sm text-muted">Read free on your computer · nothing leaves this machine · several at once is fine</span>
      </span>
      <AnimatePresence>
        {dropping && file.map((f, i) => (
          <motion.span key={f.name} initial={{ y: -90, opacity: 0, rotate: -10 + i * 8 }} animate={{ y: 0, opacity: 1, rotate: 0 }} exit={{ scale: 0.6, opacity: 0 }}
            transition={still ? { duration: 0 } : { type: 'spring', stiffness: 260, damping: 20, delay: i * 0.08 }}
            className="absolute right-6 top-0 rounded-md border border-rule bg-paper px-2 py-1 text-[11px] text-ink shadow-md" style={{ right: 24 + i * 18 }}>
            {f.name}
          </motion.span>
        ))}
      </AnimatePresence>
    </div>
  );
}

function Toggle({ label, on, onChange }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} className="flex items-center gap-1.5 rounded-full px-2 py-1 text-[12.5px] text-muted hover:text-ink">
      <span className={`relative h-4 w-7 rounded-full transition-colors ${on ? 'bg-info' : 'bg-rule'}`}>
        <span className={`absolute top-0.5 size-3 rounded-full bg-paper transition-all ${on ? 'left-3.5' : 'left-0.5'}`} />
      </span>
      {label}
    </button>
  );
}
