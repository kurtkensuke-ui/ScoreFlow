import { asset } from "./paths";
import {
  useState,
  useEffect,
  useRef,
  useMemo,
  useLayoutEffect,
  type ReactNode,
} from "react";
import { produce } from "immer";
import {
  PanelLeft,
  Star,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  CloudCheck,
  Sparkles,
  Upload,
  Maximize,
  Minimize,
  Settings,
  Layers,
  Undo2,
  Redo2,
  Hand,
  PenTool,
  PenLine,
  Highlighter,
  Eraser,
  Shapes,
  Type,
  Lasso,
  Minus,
  Plus,
  ArrowUpRight,
  Square,
  Circle,
  RotateCw,
  Ellipsis,
  Trash2,
  ArrowUp,
  ArrowDown,
  Eye,
  EyeOff,
  Pencil,
  Check,
  X,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Repeat2,
  Volume2,
  VolumeX,
  ChevronUp,
  FileText,
  BookOpen,
  Files,
  LibraryBig,
  Music2,
  AudioLines,
  Archive,
  FileJson,
  FileDown,
  Crop,
  MoveHorizontal,
  SlidersHorizontal,
  Download,
  HardDrive,
} from "lucide-react";
import {
  uid,
  APP,
  clamp,
  bar,
  regenerate,
  trackSchema,
  type Box,
  type Score,
  type Preferences,
  type Tool,
  type PracticeSettings,
} from "./model";
import { Clock, compile, stamp } from "./tempo";
import { Paper, type Brush, type Edit } from "./Paper";
import {
  Btn,
  Modal,
  Toggle,
  Select,
  Row,
  Numeric,
  Metronome,
  Logo,
} from "./controls";
import { Details } from "./Library";
import { Editor } from "./Editor";
import { renderPage, exportPDF, thumbnail, readPages } from "./document";
import { backup, download } from "./storage";
import { Connection, Install } from "./Install";
import { analyze, webAI, apiHost } from "./analysis";
import { reshape } from "./ink";

type Panel =
  | ""
  | "info"
  | "layers"
  | "tools"
  | "pen"
  | "editor"
  | "ai"
  | "export"
  | "practice"
  | "settings"
  | "page"
  | "view"
  | "loop"
  | "speed"
  | "shape";
interface Props {
  score: Score;
  save: (score: Score) => void;
  state: string;
  prefs: Preferences;
  pref: (v: Partial<Preferences>) => void;
  notice: (v: string) => void;
  library: () => void;
  add: () => void;
  busy: (v: string) => void;
  askAnalysis: boolean;
  asked: () => void;
}
const colors = ["#232529", "#366ee9", "#ee5452", "#21aa81"];
const toolMap: Partial<Record<Tool, [string, ReactNode]>> = {
  hand: ["移動・選択", <Hand />],
  pen: ["ペン", <PenTool />],
  ball: ["ボールペン", <PenLine />],
  marker: ["蛍光ペン", <Highlighter />],
  eraser: ["消しゴム", <Eraser />],
  text: ["テキスト", <Type />],
  lasso: ["投げ縄", <Lasso />],
  rect: ["長方形", <Square />],
  line: ["直線", <Minus />],
  arrow: ["矢印", <ArrowUpRight />],
  oval: ["楕円", <Circle />],
};
export function Workspace({
  score: s,
  save,
  state,
  prefs,
  pref,
  notice,
  library,
  add,
  busy,
  askAnalysis,
  asked,
}: Props) {
  const [panel, pop] = useState<Panel>(""),
    close = () => pop("");
  const [rail, toggleRail] = useState(innerWidth >= 960),
    [focus, practice] = useState(false),
    [thin, collapse] = useState(false);
  const [zoom, setZoom] = useState(1),
    resize = (v: number) => setZoom(clamp(v, 0.4, 3.5));
  const [brush, update] = useState<Brush>({
    tool: "hand",
    width: 3,
    color: colors[0],
    opacity: 1,
    layer: s.layers[0].id,
    hidden: false,
    stylus: prefs.stylus,
  });
  const change = (v: Partial<Brush>) => update((prev) => ({ ...prev, ...v }));
  const latest = useRef(s),
    past = useRef<Score[]>([]),
    future = useRef<Score[]>([]);
  latest.current = s;
  const paused = useRef<{ offset: number; at: number } | undefined>(undefined),
    [clock] = useState(() => new Clock());
  const [playing, run] = useState(false),
    [count, counting] = useState(0),
    [beats, setBeat] = useState(s.position),
    cursor = useRef(s.position);
  const [job, progress] = useState<{ label: string; value: number }>(),
    controller = useRef<AbortController | null>(null);
  const [error, report] = useState(""),
    [bpm, initial] = useState(100),
    [all, scope] = useState(true),
    [cache, reuse] = useState(true);
  const [picked, pick] = useState(s.page),
    [storage, info] = useState("");
  const [target, mark] = useState(0);
  const [destination, setDestination] = useState(1);
  const [lastVolume, storeVolume] = useState(0.65);
  const [cacheInfo, stored] = useState("");
  const inputTrack = useRef<HTMLInputElement>(null);
  async function readTrack(raw: File) {
    try {
      if (raw.size > 24e6) throw Error();
      const imported = trackSchema.parse(JSON.parse(await raw.text()));
      const ids = [...new Set(imported.bars.map((b) => b.page))];
      for (const b of imported.bars) {
        if (!s.pages.some((p) => p.id === b.page)) {
          const mapped = s.pages[ids.indexOf(b.page)];
          if (!mapped) throw Error();
          b.page = mapped.id;
        }
      }
      imported.id = uid();
      edit((d) => {
        d.tracks.push(imported);
        d.track = imported.id;
        d.settings.a = 1;
        d.settings.b = imported.bars.length;
        d.position = 0;
        d.page = imported.bars[0].page;
      });
      close();
      notice("テンポトラックを読み込みました。");
    } catch {
      stored("読み込めません。JSONの形式とページ数を確認してください。");
    }
  }
  const scroll = useRef<HTMLDivElement>(null),
    thumbList = useRef<HTMLDivElement>(null),
    timeRail = useRef<HTMLDivElement>(null);
  const append = useRef<HTMLInputElement>(null),
    taps = useRef<number[]>([]);
  const { settings: opts, pages } = s;
  const pageAt = Math.max(
      0,
      pages.findIndex((p) => p.id === s.page),
    ),
    page = pages[pageAt];
  const chosen = pages.find((p) => p.id === picked) || page;
  const track = s.tracks.find((t) => t.id === s.track)!,
    bars = track.bars;
  const line = useMemo(() => compile(bars), [bars]);
  const position = clamp(beats, 0, line.beats.length - 1),
    beat = line.beats[position],
    visit = line.visits[beat.visit],
    m = visit.bar,
    index = visit.index;
  const nextChange = line.visits
    .slice(beat.visit + 1)
    .find((v) => v.bar.n !== m.n || v.bar.d !== m.d || v.bar.bpm !== m.bpm);
  const spread = opts.mode === "spread",
    continuous = opts.mode === "scroll";
  const shown = continuous
    ? pages
    : pages.slice(pageAt, pageAt + (spread ? 2 : 1));
  const edit: Edit = (recipe, remember = true) => {
    const before = latest.current;
    const next = produce(before, (d) => {
      recipe(d);
      if (remember) d.updated = Date.now();
    });
    if (before === next) return;
    if (remember) {
      past.current.push(before);
      future.current = [];
      if (past.current.length > 55) past.current.shift();
    }
    latest.current = next;
    save(next);
  };
  function history(undo: boolean) {
    stop();
    const from = undo ? past : future,
      to = undo ? future : past;
    const next = from.current.pop();
    if (next) {
      to.current.push(latest.current);
      latest.current = next;
      save(next);
      setBeat(next.position);
      cursor.current = next.position;
    }
  }
  const settings = (v: Partial<PracticeSettings>) =>
    edit((d) => {
      Object.assign(d.settings, v);
    }, false);
  function stop(reset = false) {
    paused.current =
      !reset && clock.playing
        ? { offset: cursor.current, at: clock.elapsed() }
        : undefined;
    clock.halt();
    run(false);
    counting(0);
    const pos = reset ? 0 : cursor.current;
    if (reset) {
      cursor.current = 0;
      setBeat(0);
    }
    edit((d) => {
      d.position = pos;
      if (reset) d.page = line.visits[0].bar.page;
    }, false);
  }
  function play(from = position, intro = true) {
    run(true);
    const partial =
      intro && paused.current?.offset === from
        ? Math.max(0, paused.current.at - line.beats[from].at)
        : 0;
    paused.current = undefined;
    clock
      .start(
        line,
        opts,
        from,
        intro && !partial,
        (i, c) => {
          cursor.current = i;
          setBeat(i);
          counting(c);
          const bar = line.visits[line.beats[i].visit].bar;
          if (
            !c &&
            (!line.beats[i].beat ||
              (latest.current.page !== bar.page && opts.auto && !spread))
          )
            edit((d) => {
              d.position = i;
              if (
                d.settings.auto &&
                (!spread ||
                  !d.pages
                    .slice(
                      d.pages.findIndex((p) => p.id === d.page),
                      d.pages.findIndex((p) => p.id === d.page) + 2,
                    )
                    .some((p) => p.id === bar.page))
              )
                d.page = bar.page;
            }, false);
        },
        () => stop(true),
        partial,
      )
      .catch(() => {
        stop();
        notice("音声を開始できません。ブラウザの再生許可を確認してください。");
      });
  }
  function seek(i: number, follow = true) {
    paused.current = undefined;
    const point = line.beats[i];
    if (!point) return;
    cursor.current = i;
    setBeat(i);
    edit((d) => {
      d.position = i;
      if (follow) d.page = line.visits[point.visit].bar.page;
    }, false);
    if (clock.playing) play(i, false);
  }
  function go(id: string) {
    const v = line.visits.find((v) => v.bar.id === id);
    if (v) seek(v.offset);
  }
  function jump(i: number) {
    const p = pages[i];
    if (!p) return;
    if (continuous)
      scroll.current
        ?.querySelector('[data-page="' + p.id + '"]')
        ?.scrollIntoView({ block: "start" });
    else scroll.current?.scrollTo(0, 0);
    const first = line.visits.find((v) => v.bar.page === p.id);
    if (!clock.playing && first) seek(first.offset);
    else
      edit((d) => {
        d.page = p.id;
      }, false);
    if (innerWidth < 960) toggleRail(false);
  }
  function startPanel(key: Panel) {
    if (
      ["editor", "page", "ai", "export", "info"].includes(key) &&
      clock.playing
    )
      stop();
    if (key === "editor") mark(index);
    if (key === "practice") setDestination(index + 1);
    if (key === "ai") {
      report("");
      initial(Math.round(m.bpm));
      scope(true);
      reuse(true);
    }
    pop(key);
  }
  function toggleFocus() {
    if (!focus) {
      practice(true);
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      practice(false);
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    }
  }
  useEffect(() => {
    const fs = () => {
      if (!document.fullscreenElement) practice(false);
    };
    document.addEventListener("fullscreenchange", fs);
    return () => {
      document.removeEventListener("fullscreenchange", fs);
      controller.current?.abort();
      clock.halt();
      clock.ctx?.close();
    };
  }, []);
  useEffect(() => {
    if (askAnalysis) {
      startPanel("ai");
      asked();
    }
  }, [askAnalysis]);
  useEffect(() => {
    if (panel === "settings")
      navigator.storage
        ?.estimate()
        .then((v) =>
          info(
            ((v.usage || 0) / 1048576).toFixed(1) +
              " MB / " +
              ((v.quota || 0) / 1073741824).toFixed(1) +
              " GB",
          ),
        );
  }, [panel]);
  useEffect(() => {
    if (!s.layers.some((l) => l.id === brush.layer))
      change({ layer: s.layers[0].id });
  }, [s.layers]);
  useEffect(() => {
    if (clock.playing) play(position, false);
  }, [opts.speed, opts.voice, opts.accent, opts.loop, opts.a, opts.b, line]);
  useEffect(() => {
    clock.volume(opts.volume);
  }, [opts.volume]);
  useEffect(() => {
    if (!playing && s.position !== cursor.current) {
      cursor.current = s.position;
      setBeat(s.position);
    }
  }, [s.position, playing]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        panel ||
        document.querySelector("dialog[open]") ||
        /INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement)?.tagName)
      )
        return;
      if (e.code === "Space") {
        e.preventDefault();
        playing ? stop() : play();
      }
      if (e.key === "ArrowRight") jump(pageAt + 1);
      if (e.key === "ArrowLeft") jump(pageAt - 1);
      if (e.key === "Escape") {
        if (focus) toggleFocus();
        change({ tool: "hand" });
        if (innerWidth < 960) toggleRail(false);
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        history(!e.shiftKey);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  useEffect(() => {
    if (!continuous && pages[pageAt + 1]) {
      const p = pages[pageAt + 1];
      if (!p.edition) renderPage(p).catch(() => {});
      else {
        const img = new Image();
        img.src = asset("/p" + p.edition + ".png");
        img.decode().catch(() => {});
      }
    }
  }, [page.id, continuous]);
  useLayoutEffect(() => {
    if (!continuous) scroll.current?.scrollTo(0, 0);
    else if (
      !playing &&
      scroll.current &&
      scroll.current.scrollTop === 0 &&
      pageAt > 0
    )
      scroll.current
        .querySelectorAll<HTMLElement>(".sheet")
        [pageAt]?.scrollIntoView({ block: "start" });
    const side = thumbList.current,
      el = side?.querySelector<HTMLElement>(".chosen");
    if (
      el &&
      side &&
      (el.offsetTop < side.scrollTop ||
        el.offsetTop + el.clientHeight > side.scrollTop + side.clientHeight)
    )
      side.scrollTop = el.offsetTop - 10;
  }, [page.id, rail, continuous]);
  useLayoutEffect(() => {
    const v = scroll.current,
      el = v?.querySelector<HTMLElement>('.sheet[data-page="' + m.page + '"]');
    if (
      v &&
      el &&
      (playing ? opts.auto : page.id === m.page && position !== 0)
    ) {
      const rect = el.getBoundingClientRect(),
        top = rect.top - v.getBoundingClientRect().top + m.box[1] * rect.height;
      const left =
        rect.left - v.getBoundingClientRect().left + m.box[0] * rect.width;
      if (top < 0 || top + m.box[3] * rect.height > v.clientHeight)
        v.scrollBy({ top: top - v.clientHeight * 0.18, behavior: "instant" });
      if (left < 0 || left + m.box[2] * rect.width > v.clientWidth)
        v.scrollBy({ left: left - v.clientWidth * 0.1, behavior: "instant" });
    }
    const grid = timeRail.current,
      cur = grid?.querySelector<HTMLElement>(".current");
    if (
      grid &&
      cur &&
      (cur.offsetLeft < grid.scrollLeft ||
        cur.offsetLeft + cur.clientWidth > grid.scrollLeft + grid.clientWidth)
    )
      grid.scrollLeft = cur.offsetLeft - grid.clientWidth * 0.24;
  }, [beat.visit, playing, thin, focus, opts.auto]);
  const preview =
    playing && opts.auto && opts.lead
      ? line.beats
          .slice(position + 1, position + 1 + opts.lead)
          .map((b) => line.visits[b.visit].bar)
          .find((b) => b.page !== page.id)
      : null;
  const previewPage = pages.find((p) => p.id === preview?.page);
  function selectTool(tool: Tool) {
    if (tool === brush.tool && ["pen", "ball", "marker"].includes(tool))
      pop("pen");
    else change({ tool, hidden: false });
  }
  function adjust(changeBpm: number) {
    const value = clamp(changeBpm, 5, 600);
    edit((d) => {
      for (const b of d.tracks.find((t) => t.id === d.track)!.bars) {
        b.bpm = value;
        b.to = 0;
        b.changes = [];
      }
    });
  }
  function tap() {
    const now = performance.now();
    taps.current = [...taps.current.filter((t) => now - t < 4200), now].slice(
      -6,
    );
    if (taps.current.length > 1)
      adjust(
        Math.round(
          (60000 * (taps.current.length - 1)) / (now - taps.current[0]),
        ),
      );
  }
  async function region(box: Box) {
    if (brush.tool === "crop") {
      const output = produce(latest.current, (d) => reshape(d, page.id, box));
      const img = await thumbnail(output.pages[pageAt]);
      edit((d) => {
        reshape(d, page.id, box);
        d.pages[pageAt].thumb = img;
      });
    } else
      edit((d) => {
        const b = d.tracks.find((t) => t.id === s.track)!.bars[target];
        b.page = page.id;
        b.box = box;
        b.unmapped = false;
      });
    change({ tool: "hand" });
  }
  async function pageAction(action: string) {
    const idx = pages.indexOf(chosen);
    if (action === "rotate") {
      const next = produce(s, (d) => reshape(d, chosen.id));
      const thumb = await thumbnail(next.pages[idx]);
      edit((d) => {
        reshape(d, chosen.id);
        d.pages[idx].thumb = thumb;
      });
    } else if (action === "crop") {
      jump(idx);
      change({ tool: "crop" });
      notice("残したい範囲をドラッグしてください。");
    } else if (
      action !== "delete" ||
      confirm("ページと対応する小節を削除しますか？")
    ) {
      edit((d) => {
        if (action === "delete") {
          d.pages.splice(idx, 1);
          if (d.page === chosen.id)
            d.page = d.pages[Math.min(idx, d.pages.length - 1)].id;
        } else {
          d.pages.splice(
            idx + (action === "up" ? -1 : 1),
            0,
            ...d.pages.splice(idx, 1),
          );
        }
        for (const t of d.tracks) {
          t.bars = d.pages.flatMap((p) =>
            t.bars.filter((b) => b.page === p.id),
          );
          if (!t.bars.length) t.bars = [bar(d.pages[0].id)];
        }
        d.position = 0;
        d.settings.loop = false;
        d.settings.a = 1;
        d.settings.b = d.tracks.find((t) => t.id === d.track)!.bars.length;
      });
    }
    close();
  }
  async function appendFiles(files: File[]) {
    if (!files.length) return;
    busy("ページを追加中");
    try {
      const more = await readPages(files, busy);
      if (pages.length + more.length > 800)
        throw Error("ページ数が上限を超えます。");
      edit((d) => {
        d.pages.push(...more);
        d.page = more[0].id;
        for (const t of d.tracks)
          t.bars.push(
            ...more.map((p) => ({
              ...bar(p.id, undefined, m.bpm),
              unmapped: true,
            })),
          );
      });
      notice("ページを追加しました。AI解析または手動で小節を設定できます。");
    } catch (e) {
      notice(String(e));
    } finally {
      busy("");
    }
  }
  function generate(only?: string) {
    const start = performance.now();
    edit((d) => {
      const t = regenerate(d, bpm, only);
      d.tracks.push(t);
      d.track = t.id;
      d.settings.loop = false;
      d.settings.a = 1;
      d.settings.b = t.bars.length;
      d.position = 0;
      d.page = t.bars[0].page;
    });
    performance.measure("tempo-generation", { start });
    close();
  }
  async function runAI() {
    if (
      !navigator.onLine &&
      !(cache && (all ? pages : [page]).every((p) => p.ai))
    ) {
      report("オフラインです。接続後にAI解析をお試しください。");
      return;
    }
    const ctrl = (controller.current = new AbortController());
    close();
    report("");
    try {
      let prev = bars[0];
      const targets = all ? pages : [page];
      for (const [i, p] of targets.entries()) {
        if (cache && p.ai) {
          const last = Object.values(p.ai.meters).at(-1);
          if (last) prev = { ...prev, n: last[0], d: last[1] };
          continue;
        }
        const num = pages.indexOf(p) + 1;
        const tell = (v: number, label: string) =>
          progress({
            value: Math.round(((i + v / 100) * 100) / targets.length),
            label: num + "ページ目・" + label,
          });
        tell(0, "準備中");
        const raster = await renderPage(p, 1760);
        const fingerprint = Array.from(
          new Uint8Array(
            await crypto.subtle.digest("SHA-256", await raster.arrayBuffer()),
          ),
        ).join(".");
        const previous = cache
          ? latest.current.pages.find(
              (other) => other.ai?.fingerprint === fingerprint,
            )?.ai
          : undefined;
        const ai = previous
          ? { ...previous, page: num }
          : {
              ...(await analyze(p, num, prev, ctrl.signal, (j) =>
                tell(j.progress, j.stage),
              )),
              fingerprint,
            };
        if (ctrl.signal.aborted) return;
        const last = Object.values(ai.meters).at(-1);
        if (last) prev = { ...prev, n: last[0], d: last[1] };
        edit((d) => {
          const doc = d.pages.find((q) => q.id === p.id);
          if (doc) doc.ai = ai;
        }, false);
      }
      if (ctrl.signal.aborted) return;
      stop();
      generate(all ? undefined : page.id);
      notice("テンポトラックを生成しました。拍子・小節位置をご確認ください。");
    } catch (e) {
      if (!ctrl.signal.aborted) {
        report(e instanceof Error ? e.message : String(e));
        pop("ai");
      } else notice("解析をキャンセルしました。");
    } finally {
      progress(undefined);
      controller.current = null;
    }
  }
  async function output(kind: string) {
    close();
    busy("ファイルを準備中");
    try {
      let blob: Blob,
        ext = kind;
      if (kind === "pdf" || kind === "plain") {
        blob = await exportPDF(s, kind === "pdf", busy);
        ext = "pdf";
      } else if (kind === "scoreflow") blob = await backup(s);
      else if (kind === "json")
        blob = new Blob([JSON.stringify(track, null, 2)], {
          type: "application/json",
        });
      else
        blob = await new Promise((resolve, reject) => {
          const w = new Worker(new URL("./export.worker.ts", import.meta.url), {
            type: "module",
          });
          w.onmessage = (e) => {
            w.terminate();
            if (e.data.error) reject(Error(e.data.error));
            else
              resolve(
                new Blob([e.data.buffer], {
                  type: kind === "mid" ? "audio/midi" : "audio/wav",
                }),
              );
          };
          w.onerror = () => {
            w.terminate();
            reject(Error("音声ファイルの生成に失敗しました。"));
          };
          w.postMessage({ line, s: opts, type: kind });
        });
      download(blob, s.title + (kind === "plain" ? " - 原本" : "") + "." + ext);
    } catch (e) {
      notice(String(e));
    } finally {
      busy("");
    }
  }
  const tools = (ids: Tool[]) =>
    ids.map((k) => {
      const [tip, icon] = toolMap[k]!;
      return (
        <Btn
          key={k}
          tip={tip}
          active={brush.tool === k}
          on={() => selectTool(k)}
        >
          {icon}
        </Btn>
      );
    });
  const swatches = colors.map((c) => (
    <button
      key={c}
      title={"ペン色 " + c}
      aria-label={"ペン色 " + c}
      className={"swatch " + (brush.color === c ? "picked" : "")}
      style={{ color: c }}
      onClick={() =>
        change({
          color: c,
          tool: [
            "pen",
            "ball",
            "marker",
            "rect",
            "oval",
            "arrow",
            "line",
            "text",
          ].includes(brush.tool)
            ? brush.tool
            : "pen",
        })
      }
    >
      <i />
    </button>
  ));
  const loopSettings = (
    <>
      <Row label="区間ループ">
        <Toggle
          title="区間ループ"
          value={opts.loop}
          set={(loop) => settings({ loop })}
        />
      </Row>
      <Row label="小節の範囲">
        <Numeric
          label="ループ開始"
          max={bars.length}
          value={opts.a}
          set={(a) => settings({ a, b: Math.max(a, opts.b) })}
        />{" "}
        〜{" "}
        <Numeric
          label="ループ終了"
          value={opts.b}
          min={opts.a}
          max={bars.length}
          set={(b) => settings({ b })}
        />
      </Row>
    </>
  );
  const dots = (n: number, i: number) => (
    <div
      className="dots"
      title={"第" + (index + 1) + "小節・" + (i + 1) + "拍目"}
    >
      {Array.from({ length: Math.min(13, n) }, (_, j) => (
        <i className={j === i % 13 ? "lit" : ""} key={j} />
      ))}
    </div>
  );
  const firstMeasure =
    line.visits.length > 2000 ? Math.max(0, visit.id - 60) : 0;
  return (
    <div
      className={
        "workspace " +
        (focus ? "focus " : "") +
        (rail ? "withRail " : "") +
        (thin ? "thin" : "")
      }
    >
      <header className="top">
        <button className="brand" title="ライブラリを開く" onClick={library}>
          <Logo />
          {APP}
        </button>
        <div className="headInner flex">
          <Btn tip="サイドバー" cls="sidebarBtn" on={() => toggleRail(!rail)}>
            <PanelLeft />
          </Btn>
          <i className="divider" />
          <button
            className="docTitle flex"
            title="曲名・作曲者を編集"
            onClick={() => startPanel("info")}
          >
            <span>{s.title}</span>
            <ChevronDown size={15} />
          </button>
          <Btn
            tip="お気に入り登録"
            cls="star"
            on={() =>
              edit((d) => {
                d.favorite = !d.favorite;
              })
            }
          >
            <Star
              size={18}
              fill={s.favorite ? "#ffb72f" : "none"}
              stroke={s.favorite ? "#efa31a" : "currentColor"}
            />
          </Btn>
          <span
            className={"save flex " + (state === "保存失敗" ? "error" : "")}
          >
            <CloudCheck size={17} />
            {state}
          </span>
          <span className="grow" />
          <Connection />
          <Install compact />
          <Btn
            tip="AI解析"
            cls="ai"
            disabled={!!job}
            on={() => startPanel("ai")}
          >
            <Sparkles size={17} />
            <span>{job ? job.value + "%" : "AI解析"}</span>
          </Btn>
          <Btn tip="書き出し" on={() => startPanel("export")}>
            <Upload />
          </Btn>
          <Btn tip="設定" on={() => pop("settings")}>
            <Settings />
          </Btn>
          <i className="divider" />
          <Btn tip="練習モード" cls="practiceBtn" on={toggleFocus}>
            <Maximize size={17} />
            <span>練習モード</span>
          </Btn>
        </div>
      </header>
      {rail && !focus && (
        <>
          <div className="backdrop" onClick={() => toggleRail(false)} />
          <aside>
            <button className="libraryLink flex" onClick={library}>
              <LibraryBig size={19} />
              ライブラリ
              <ChevronRight size={16} />
            </button>
            <div className="pageHead flex">
              ページ{" "}
              <small>
                {pageAt + 1} / {pages.length}
              </small>
              <span className="grow" />
              <Btn
                tip="ページを追加"
                disabled={!!job}
                on={() => append.current?.click()}
              >
                <Plus size={18} />
              </Btn>
            </div>
            <div className="thumbs" ref={thumbList}>
              {pages.map((p, i) => (
                <div
                  className={"thumb " + (p.id === page.id ? "chosen" : "")}
                  key={p.id}
                >
                  <button
                    className="thumbImg"
                    onClick={() => jump(i)}
                    title={i + 1 + "ページに移動"}
                  >
                    <img
                      src={asset(p.thumb)}
                      alt={i + 1 + "ページのサムネイル"}
                      loading="lazy"
                    />
                  </button>
                  <div className="caption">
                    {i + 1}
                    <Btn
                      tip={i + 1 + "ページの操作"}
                      disabled={!!job}
                      on={() => {
                        pick(p.id);
                        startPanel("page");
                      }}
                    >
                      <Ellipsis size={17} />
                    </Btn>
                  </div>
                </div>
              ))}
            </div>
            <div className="newDoc">
              <button onClick={add}>
                <Plus size={18} />
                楽譜を追加
              </button>
            </div>
          </aside>
        </>
      )}
      <input
        type="file"
        multiple
        hidden
        ref={append}
        accept="image/*,application/pdf"
        onChange={(e) => {
          void appendFiles(Array.from(e.target.files || []));
          e.target.value = "";
        }}
      />
      <div className="toolbar">
        <div className="flex undo">
          <Btn
            tip="元に戻す"
            disabled={!past.current.length}
            on={() => history(true)}
          >
            <Undo2 />
          </Btn>
          <Btn
            tip="やり直す"
            disabled={!future.current.length}
            on={() => history(false)}
          >
            <Redo2 />
          </Btn>
        </div>
        <div className="flex instruments">
          {tools(["hand", "pen", "marker", "eraser", "text"])}
          <Btn
            tip="図形"
            active={["arrow", "line", "oval", "rect"].includes(brush.tool)}
            on={() => pop("shape")}
          >
            <Shapes />
          </Btn>
          {tools(["lasso"])}
          <i className="divider" />
          <div className="flex colors">{swatches}</div>
          <Btn tip="ペン設定" cls="penSetting" on={() => pop("pen")}>
            <i
              style={{
                height: clamp(brush.width, 1, 10),
                background: brush.color,
              }}
            />
            <ChevronDown size={12} />
          </Btn>
          <i className="divider" />
          <Btn tip="レイヤー" on={() => pop("layers")} active={brush.hidden}>
            <Layers />
          </Btn>
        </div>
        <div className="flex view">
          <Btn tip="縮小表示" on={() => resize(zoom - 0.1)}>
            <Minus size={17} />
          </Btn>
          <button
            className="zoomNum"
            title="倍率をリセット"
            onClick={() => resize(1)}
          >
            {Math.round(zoom * 100)}%
          </button>
          <Btn tip="拡大表示" on={() => resize(zoom + 0.1)}>
            <Plus size={17} />
          </Btn>
          <i className="divider" />
          <Btn tip="表示形式" on={() => pop("view")}>
            {spread ? <BookOpen /> : continuous ? <Files /> : <FileText />}
            <ChevronDown size={12} />
          </Btn>
        </div>
      </div>
      <main>
        <div
          className="viewport"
          ref={scroll}
          onWheel={(e) => {
            if (e.ctrlKey) resize(zoom - e.deltaY * 0.003);
          }}
        >
          <div
            className={"sheets " + opts.mode}
            style={{ "--zoom": zoom } as React.CSSProperties}
          >
            {shown.map((p) => (
              <Paper
                key={p.id}
                brush={focus ? { ...brush, tool: "hand" } : brush}
                score={s}
                edit={edit}
                current={m}
                page={p}
                bars={bars.filter((b) => b.page === p.id)}
                choose={go}
                resize={resize}
                zoom={zoom}
                region={(r) => region(r).catch((e) => notice(String(e)))}
                fail={notice}
                active={p.id === page.id}
                visible={(id) => {
                  if (
                    !clock.playing &&
                    latest.current.settings.mode === "scroll" &&
                    latest.current.page !== id
                  )
                    edit((d) => {
                      d.page = id;
                    }, false);
                }}
                pan={(x, y) => scroll.current?.scrollBy(x, y)}
              />
            ))}
          </div>
        </div>
        {!continuous && (
          <>
            <Btn
              tip="前のページ"
              cls="turn left"
              disabled={!pageAt}
              on={() => jump(Math.max(0, pageAt - (spread ? 2 : 1)))}
            >
              <ChevronLeft />
            </Btn>
            <Btn
              tip="次のページ"
              cls="turn right"
              disabled={pageAt + (spread ? 2 : 1) >= pages.length}
              on={() => jump(pageAt + (spread ? 2 : 1))}
            >
              <ChevronRight />
            </Btn>
          </>
        )}
        {focus && (
          <Btn tip="練習モードを終了" cls="exit" on={toggleFocus}>
            <Minimize />
          </Btn>
        )}
        {job && (
          <div className="progress flex">
            <Sparkles size={17} />
            <span>{job.label}</span>
            <progress max={100} value={job.value} />
            {job.value}%
            <Btn tip="解析をキャンセル" on={() => controller.current?.abort()}>
              <X size={17} />
            </Btn>
          </div>
        )}
        {previewPage &&
          preview &&
          !shown.some((p) => !continuous && p.id === previewPage.id) && (
            <div
              className="peek"
              style={m.box[1] > 0.45 ? { top: 12, bottom: "auto" } : {}}
            >
              <div
                style={{
                  backgroundImage: "url(" + asset(previewPage.thumb) + ")",
                  backgroundPosition:
                    "center " +
                    Math.max(0, (preview.box[1] - 0.04) * 100) +
                    "%",
                }}
              />
              <span>次 · {pages.indexOf(previewPage) + 1} ページ</span>
            </div>
          )}
        {["area", "crop"].includes(brush.tool) && (
          <button className="helper" onClick={() => change({ tool: "hand" })}>
            {brush.tool === "area"
              ? "第" + (target + 1) + "小節"
              : "残したい部分"}
            をドラッグして指定　×
          </button>
        )}
      </main>
      <footer>
        <div className="tempo">
          <div className="flex tempoTitle">
            <AudioLines size={18} />
            <strong>テンポトラック</strong>
            <button
              className="editTrack flex"
              onClick={() => startPanel("editor")}
            >
              <Pencil size={13} />
              編集
            </button>
            {m.unmapped && (
              <button className="blue pending" onClick={() => startPanel("ai")}>
                位置未設定
              </button>
            )}
            {nextChange && (
              <span className="next">
                次は {nextChange.index + 1} 小節　{nextChange.bar.n}/
                {nextChange.bar.d}　♩{+nextChange.bar.bpm.toFixed(1)}
              </span>
            )}
            <span className="grow" />
            <span className="auto">自動譜めくり</span>
            <Toggle
              title="自動譜めくり"
              value={opts.auto}
              set={(auto) => settings({ auto })}
            />
            <Btn
              tip={thin ? "トラックを表示" : "トラックを折りたたむ"}
              on={() => collapse(!thin)}
            >
              {thin ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
            </Btn>
          </div>
          <div className="timeline" ref={timeRail}>
            {line.visits
              .slice(
                firstMeasure,
                line.visits.length > 2000 ? firstMeasure + 150 : undefined,
              )
              .map((v) => {
                const a = v.bar,
                  selected = v.id === beat.visit,
                  change =
                    v.id === 0 ||
                    line.visits[v.id - 1].bar.bpm !== a.bpm ||
                    line.visits[v.id - 1].bar.n !== a.n ||
                    line.visits[v.id - 1].bar.d !== a.d;
                return (
                  <button
                    className={
                      "measure " +
                      (selected ? "current " : "") +
                      (opts.loop &&
                      v.index + 1 >= opts.a &&
                      v.index + 1 <= opts.b
                        ? "looped"
                        : "")
                    }
                    key={v.id}
                    title={
                      "第" +
                      (v.index + 1) +
                      "小節　" +
                      a.n +
                      "/" +
                      a.d +
                      "　BPM " +
                      a.bpm
                    }
                    onClick={(e) => {
                      const r = e.currentTarget.getBoundingClientRect();
                      seek(
                        v.offset +
                          Math.floor(
                            clamp((e.clientX - r.left) / r.width, 0, 0.999) *
                              (a.pickup || a.n),
                          ),
                      );
                    }}
                    onDoubleClick={() => {
                      startPanel("editor");
                      mark(v.index);
                    }}
                  >
                    <div className="mLabel">{v.index + 1}</div>
                    <div className="mBody">
                      {change && (
                        <span>
                          {a.n}/{a.d}　♩={+a.bpm.toFixed(1)}
                        </span>
                      )}
                      {Array.from(
                        { length: Math.min(20, Math.ceil(a.pickup || a.n)) },
                        (_, k) => (
                          <i key={k} />
                        ),
                      )}
                    </div>
                    {selected && (
                      <b
                        style={{
                          left: (beat.beat / (a.pickup || a.n)) * 100 + "%",
                        }}
                      />
                    )}
                  </button>
                );
              })}
          </div>
        </div>
        <div className="player">
          <div className="playerLeft flex">
            <button
              className="speed flex"
              onClick={() => pop("speed")}
              title="テンポ設定"
            >
              <Metronome />
              <strong>{+(beat.bpm * opts.speed).toFixed(1)}</strong>
              <small>BPM</small>
              <ChevronDown size={14} />
            </button>
            <i className="divider" />
            <button
              className="meter"
              onClick={() => startPanel("editor")}
              title="拍子を編集"
            >
              {m.n}/{m.d}
            </button>
            {dots(m.n, beat.beat)}
            {count > 0 && <b className="count">{count}</b>}
          </div>
          <div className="transport flex">
            <Btn tip="区間ループ設定" active={opts.loop} on={() => pop("loop")}>
              <Repeat2 />
            </Btn>
            <Btn
              tip="前の小節"
              on={() => seek(line.visits[Math.max(0, visit.id - 1)].offset)}
            >
              <SkipBack fill="currentColor" size={18} />
            </Btn>
            <Btn
              tip={playing ? "一時停止" : "再生"}
              cls="play"
              on={() => (playing ? stop() : play())}
            >
              {playing ? <Pause fill="white" /> : <Play fill="white" />}
            </Btn>
            <Btn
              tip="次の小節"
              on={() =>
                seek(
                  line.visits[Math.min(line.visits.length - 1, visit.id + 1)]
                    .offset,
                )
              }
            >
              <SkipForward fill="currentColor" size={18} />
            </Btn>
            <Btn tip="停止" on={() => stop(true)}>
              <Square size={16} fill="currentColor" />
            </Btn>
          </div>
          <div className="playerRight flex">
            <button
              className="position"
              onClick={() => startPanel("editor")}
              title="現在の小節"
            >
              <b>{index + 1}</b>
              <span> / {bars.length} 小節</span>
            </button>
            <i className="divider" />
            <Btn
              tip="ミュート"
              on={() => {
                if (opts.volume) storeVolume(opts.volume);
                settings({ volume: opts.volume ? 0 : lastVolume });
              }}
            >
              {opts.volume ? <Volume2 /> : <VolumeX />}
            </Btn>
            <input
              type="range"
              aria-label="音量"
              min="0"
              max="1"
              step=".01"
              value={opts.volume}
              onChange={(e) => settings({ volume: +e.target.value })}
            />
            <Btn tip="練習設定" on={() => startPanel("practice")}>
              <SlidersHorizontal />
            </Btn>
          </div>
        </div>
      </footer>
      {panel === "info" && (
        <Details
          s={s}
          close={close}
          prefs={prefs}
          save={(title, artist, folder) =>
            edit((d) => {
              Object.assign(d, { title, artist, folder });
            })
          }
        />
      )}
      {panel === "editor" && (
        <Editor
          s={s}
          index={target}
          edit={edit}
          close={close}
          regenerate={() => generate()}
          region={(n) => {
            mark(n);
            const b = latest.current.tracks.find(
              (t) => t.id === latest.current.track,
            )!.bars[n];
            edit((d) => {
              d.page = b.page;
            }, false);
            change({ tool: "area" });
          }}
          select={(n) => {
            const track = latest.current.tracks.find(
              (t) => t.id === latest.current.track,
            )!;
            const v = compile(track.bars).visits.find((v) => v.index === n);
            if (v) {
              edit((d) => {
                d.position = v.offset;
                d.page = v.bar.page;
              }, false);
              cursor.current = v.offset;
              setBeat(v.offset);
            }
          }}
        />
      )}
      {panel === "shape" && (
        <Modal title="図形" close={close}>
          <div className="flex" onClick={close}>
            {tools(["line", "arrow", "rect", "oval"])}
          </div>
        </Modal>
      )}
      {panel === "pen" && (
        <Modal title="書き込みツール" close={close}>
          <div className="flex">
            <button
              className="mutedBtn"
              disabled={!past.current.length}
              onClick={() => history(true)}
            >
              <Undo2 />
              元に戻す
            </button>
            <button
              className="mutedBtn"
              disabled={!future.current.length}
              onClick={() => history(false)}
            >
              <Redo2 />
              やり直す
            </button>
          </div>
          <div className="flex wrap">
            {tools([
              "hand",
              "pen",
              "ball",
              "marker",
              "eraser",
              "text",
              "lasso",
              "line",
              "arrow",
              "rect",
              "oval",
            ])}
          </div>
          <Row label="色">
            {swatches}
            <input
              type="color"
              value={brush.color}
              aria-label="カスタムカラー"
              onChange={(e) => change({ color: e.target.value })}
            />
          </Row>
          <Row label="太さ">
            <input
              aria-label="太さ"
              type="range"
              min={1}
              max={16}
              value={brush.width}
              onChange={(e) => change({ width: +e.target.value })}
            />
            {brush.width}
          </Row>
          <Row label="不透明度">
            <input
              aria-label="不透明度"
              type="range"
              min={0.05}
              max={1}
              step={0.05}
              value={brush.opacity}
              onChange={(e) => change({ opacity: +e.target.value })}
            />
            {Math.round(brush.opacity * 100)}%
          </Row>
          <Row label="ペンのみで書き込む">
            <Toggle
              value={brush.stylus}
              title="ペンのみ"
              set={(stylus) => {
                pref({ stylus });
                change({ stylus });
              }}
            />
          </Row>
          <button className="mutedBtn" onClick={() => pop("layers")}>
            <Layers />
            レイヤー管理
          </button>
        </Modal>
      )}
      {panel === "layers" && (
        <Modal title="注釈レイヤー" close={close}>
          <Row label="書き込みを表示">
            <Toggle
              value={!brush.hidden}
              title="書き込みを表示"
              set={(v) => change({ hidden: !v })}
            />
          </Row>
          {s.layers.map((l, i) => (
            <div className="layer flex" key={l.id}>
              <button
                className={"grow flex " + (l.id === brush.layer ? "blue" : "")}
                onClick={() => change({ layer: l.id })}
              >
                {l.id === brush.layer && <Check size={16} />}
                {l.name}
              </button>
              <Btn
                tip="表示を切り替え"
                on={() =>
                  edit((d) => {
                    d.layers[i].visible = !l.visible;
                  })
                }
              >
                {l.visible ? <Eye /> : <EyeOff />}
              </Btn>
              <Btn
                tip="名前を変更"
                on={() => {
                  const n = prompt("レイヤー名", l.name);
                  if (n)
                    edit((d) => {
                      d.layers[i].name = n;
                    });
                }}
              >
                <PenLine />
              </Btn>
              <Btn
                tip="前面に移動"
                disabled={i === s.layers.length - 1}
                on={() =>
                  edit((d) => {
                    d.layers.push(...d.layers.splice(i, 1));
                  })
                }
              >
                <ArrowUp />
              </Btn>
              <Btn
                tip="レイヤーを削除"
                disabled={s.layers.length === 1}
                on={() => {
                  if (confirm("レイヤーの全ページの書き込みを削除しますか？"))
                    edit((d) => {
                      d.layers.splice(i, 1);
                      for (const p of d.pages)
                        p.ink = p.ink.filter((a) => a.layer !== l.id);
                    });
                }}
              >
                <Trash2 />
              </Btn>
            </div>
          ))}
          <button
            className="mutedBtn"
            onClick={() => {
              const id = uid();
              edit((d) => {
                d.layers.push({
                  id,
                  name: "レイヤー " + (s.layers.length + 1),
                  visible: true,
                });
              });
              change({ layer: id });
            }}
          >
            <Plus />
            レイヤーを追加
          </button>
          <button
            className="action error"
            onClick={() => {
              if (confirm("このページの全レイヤーの書き込みを削除しますか？")) {
                edit((d) => {
                  d.pages[pageAt].ink = [];
                });
                close();
              }
            }}
          >
            <Trash2 />
            このページの書き込みを削除
          </button>
        </Modal>
      )}
      {panel === "page" && (
        <Modal title={pages.indexOf(chosen) + 1 + "ページの操作"} close={close}>
          {(
            [
              ["up", "前へ移動", <ArrowUp />, chosen === pages[0]],
              ["down", "後ろへ移動", <ArrowDown />, chosen === pages.at(-1)],
              ["rotate", "右に90°回転", <RotateCw />],
              ["crop", "トリミング", <Crop />],
              ["delete", "ページを削除", <Trash2 />, pages.length === 1],
            ] as const
          ).map(([k, v, icon, disabled]) => (
            <button
              key={k}
              className={"action " + (k === "delete" ? "error" : "")}
              disabled={!!disabled}
              onClick={() => pageAction(k).catch((e) => notice(String(e)))}
            >
              {icon}
              {v}
            </button>
          ))}
          <button
            className="action"
            onClick={() => {
              jump(pages.indexOf(chosen));
              startPanel("ai");
              scope(false);
              reuse(false);
            }}
          >
            <Sparkles />
            このページを再解析
          </button>
        </Modal>
      )}
      {panel === "view" && (
        <Modal title="楽譜の表示" close={close}>
          <Row label="表示形式">
            <Select
              label="表示形式"
              value={opts.mode}
              options={{
                single: "1ページ",
                scroll: "連続スクロール",
                spread: "見開き",
              }}
              set={(v) => settings({ mode: v as PracticeSettings["mode"] })}
            />
          </Row>
          <Row label="拡大率">
            <input
              type="range"
              min=".4"
              max="3.5"
              step=".05"
              value={zoom}
              onChange={(e) => resize(+e.target.value)}
            />
            {Math.round(zoom * 100)}%
          </Row>
          <button
            className="action"
            onClick={() => {
              resize(1);
              close();
            }}
          >
            <MoveHorizontal />
            標準サイズに戻す
          </button>
        </Modal>
      )}
      {panel === "ai" && (
        <Modal title="AI楽譜解析" close={close}>
          <p>
            {webAI
              ? "オンラインでモデルを取得し、この端末で解析します。画像は送信しません。印刷譜の小節線・符頭・数字の拍子・速度を読み取ります。休符、反復や弱起などは手動で確認してください。"
              : "選択したページの画像を解析サーバー（" +
                apiHost +
                "）に送信します。処理後は画像を破棄し、学習には使用しません。"}
            解析結果から新しいテンポトラックを作成します。
          </p>
          <Row label="解析範囲">
            <Select
              label="解析範囲"
              value={all ? "all" : "one"}
              options={{
                all: "全ページ（" + pages.length + "）",
                one: "現在のページ",
              }}
              set={(v) => scope(v === "all")}
            />
          </Row>
          <Row label="記載がない場合のBPM">
            <Numeric
              label="初期BPM"
              min={5}
              max={600}
              value={bpm}
              set={initial}
            />
          </Row>
          {pages.some((p) => p.ai) && (
            <Row label="保存済みの解析結果を再利用">
              <Toggle title="結果を再利用" value={cache} set={reuse} />
            </Row>
          )}
          {page.ai && (
            <div className="analysisResult">
              <strong>{pageAt + 1}ページの解析結果</strong>
              <p>
                {page.ai.boxes.length}小節 · 五線 {page.ai.staffs.length}段 ·
                {page.ai.engine === "LiteRT Web"
                  ? "符頭 " + page.ai.notes.length
                  : "音符 " +
                    page.ai.notes.length +
                    " · 休符 " +
                    page.ai.rests.length}{" "}
                · {page.ai.seconds}秒
              </p>
              <p>
                {Object.entries(page.ai.meters)
                  .map(([n, m]) => "第" + (+n + 1) + "小節 " + m.join("/"))
                  .join("、") || "拍子は前の設定を継承"}
                　
                {page.ai.tempos.map((t) => "♩=" + t.bpm).join(", ") ||
                  "BPM未検出"}
              </p>
              <p>
                認識した拍子や音価、反復、弱起は要確認です。速度表現の変化量は推定です。
              </p>
              <details>
                <summary>認識の詳細・警告</summary>
                <pre>{JSON.stringify(page.ai, null, 2)}</pre>
              </details>
              <button className="mutedBtn" onClick={() => startPanel("editor")}>
                小節と拍子を修正
              </button>
            </div>
          )}
          {error && <p className="error">{error}</p>}
          <div className="actions flex">
            <button
              className="mutedBtn"
              onClick={() => {
                if (m.unmapped && m.bpm !== bpm) adjust(bpm);
                close();
              }}
            >
              あとで
            </button>
            <button className="primary" disabled={!!job} onClick={runAI}>
              <Sparkles />
              解析を開始
            </button>
          </div>
        </Modal>
      )}
      {panel === "export" && (
        <Modal title="書き出し" close={close}>
          {(
            [
              ["pdf", "書き込み済みPDF", <FileDown />],
              ["plain", "元のPDF", <FileText />],
              ["json", "テンポトラック JSON", <FileJson />],
              ["mid", "MIDI テンポマップ", <Music2 />],
              ["wav", "WAV クリック音", <AudioLines />],
              ["scoreflow", "バックアップ（.scoreflow）", <Archive />],
            ] as const
          ).map(([key, name, icon]) => (
            <button key={key} className="action" onClick={() => output(key)}>
              {icon}
              {name}
              <span className="grow" />
              <Download size={16} />
            </button>
          ))}
          <p>
            バックアップにはこの楽譜の原本、解析結果、書き込み、練習設定が含まれます。「楽譜を追加」から復元できます。
          </p>
        </Modal>
      )}
      {panel === "settings" && (
        <Modal title="設定" close={close}>
          <Install />
          <Row label="外観">
            <Select
              label="外観"
              value={prefs.theme}
              options={{
                light: "ライト",
                dark: "ダーク",
                system: "端末に合わせる",
              }}
              set={(v) => pref({ theme: v as Preferences["theme"] })}
            />
          </Row>
          <button className="action" onClick={() => pop("view")}>
            <BookOpen />
            楽譜の表示
          </button>
          <button className="action" onClick={() => pop("pen")}>
            <PenTool />
            書き込みツール
          </button>
          <button className="action" onClick={() => startPanel("practice")}>
            <Metronome />
            練習設定
          </button>
          <button
            className="action"
            onClick={() => {
              close();
              add();
            }}
          >
            <Archive />
            楽譜の追加・復元
          </button>
          <button
            className="action"
            onClick={() => inputTrack.current?.click()}
          >
            <FileJson />
            テンポトラック JSON を読み込む
          </button>
          <input
            hidden
            ref={inputTrack}
            type="file"
            accept=".json"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void readTrack(f);
              e.target.value = "";
            }}
          />
          {cacheInfo && <p className="error">{cacheInfo}</p>}
          {import.meta.env.VITE_CLOUD_SOURCE === "yes" && (
            <a
              className="action blue"
              download="ScoreFlow.zip"
              href={asset("/ScoreFlow.zip")}
            >
              <Download />
              ソースコード・マニュアル一式（ZIP）
            </a>
          )}
          <div className="subsection flex">
            <HardDrive size={16} />
            ブラウザ内の保存容量　{storage}
          </div>
          <p>
            ブラウザのデータを消去すると保存した楽譜も失われます。定期的に書き出して保管してください。
          </p>
          <p>
            Space で再生・一時停止、左右キーで譜めくり、Ctrl / ⌘ + Z
            で元に戻します。
          </p>
        </Modal>
      )}
      {(panel === "practice" || panel === "speed" || panel === "loop") && (
        <Modal
          title={
            panel === "practice"
              ? "練習設定"
              : panel === "loop"
                ? "区間ループ"
                : "テンポ設定"
          }
          close={close}
        >
          {panel !== "loop" && (
            <>
              <Row label="テンポ倍率">
                <input
                  aria-label="テンポ倍率"
                  type="range"
                  min=".25"
                  max="2"
                  step=".05"
                  value={opts.speed}
                  onChange={(e) => settings({ speed: +e.target.value })}
                />
                {Math.round(opts.speed * 100)}%
              </Row>
              <div className="flex wrap">
                {[0.5, 0.75, 1, 1.25, 1.5].map((n) => (
                  <button
                    key={n}
                    className={"mutedBtn " + (n === opts.speed ? "blue" : "")}
                    onClick={() => settings({ speed: n })}
                  >
                    {n * 100}%
                  </button>
                ))}
              </div>
              <p>
                {stamp(beat.at / opts.speed)} /{" "}
                {stamp(line.duration / opts.speed)}　 第{index + 1}小節　
                {beat.beat + 1}拍目　{track.name}
              </p>
              <Row label="全小節を一定BPMに設定">
                <Numeric
                  value={m.bpm}
                  label="全体BPM"
                  min={5}
                  max={600}
                  step={0.1}
                  set={(v) => {
                    if (v !== m.bpm) adjust(v);
                  }}
                />
                <button className="mutedBtn" onClick={tap}>
                  タップ
                </button>
              </Row>
              <p>
                一定BPMに設定すると個別のテンポ変更が解除されます。拍子や速度変化はトラック編集から調整できます。
              </p>
            </>
          )}
          {panel === "practice" && (
            <>
              <Row label="小節に移動">
                <Numeric
                  label="移動先"
                  value={destination}
                  max={bars.length}
                  set={setDestination}
                />
                <button
                  className="mutedBtn"
                  onClick={() => {
                    go(bars[destination - 1].id);
                    close();
                  }}
                >
                  移動
                </button>
              </Row>
              <Row label="カウントイン">
                <Select
                  label="カウントイン"
                  options={{ 0: "なし", 1: "1小節", 2: "2小節", 4: "4小節" }}
                  value={opts.count}
                  set={(v) => settings({ count: +v })}
                />
              </Row>
              <Row label="クリック音">
                <Select
                  label="クリック音"
                  value={opts.voice}
                  options={{ wood: "ウッド", bell: "ベル", electro: "電子音" }}
                  set={(v) =>
                    settings({ voice: v as PracticeSettings["voice"] })
                  }
                />
              </Row>
              <Row label="アクセント">
                <Toggle
                  title="アクセント"
                  value={opts.accent}
                  set={(accent) => settings({ accent })}
                />
              </Row>
              <Row label="音量">
                <input
                  type="range"
                  min={0}
                  max={1}
                  step=".01"
                  value={opts.volume}
                  onChange={(e) => settings({ volume: +e.target.value })}
                />
              </Row>
              <Row label="ハイライト">
                <Select
                  label="ハイライト"
                  value={opts.highlight}
                  options={{
                    bar: "小節",
                    row: "段",
                    both: "小節と段",
                    none: "なし",
                  }}
                  set={(v) =>
                    settings({ highlight: v as PracticeSettings["highlight"] })
                  }
                />
              </Row>
              <Row label="次ページの先行表示">
                <Numeric
                  label="先行表示"
                  min={0}
                  max={32}
                  value={opts.lead}
                  set={(lead) => settings({ lead })}
                />
                拍前
              </Row>
            </>
          )}
          {panel !== "speed" && loopSettings}
          <div className="actions">
            <button className="primary" onClick={close}>
              完了
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
