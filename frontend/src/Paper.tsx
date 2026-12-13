import { asset } from "./paths";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as PE,
} from "react";
import { Copy, Minus, Plus, Trash2, X } from "lucide-react";
import { bounds, inside, near, composite, paint } from "./ink";
import {
  type Score,
  type ScorePage,
  type Measure,
  type Box,
  type Annotation,
  type Point,
  type Tool,
  uid,
  clamp,
} from "./model";
import { renderPage } from "./document";
import { Btn } from "./controls";
export interface Brush {
  tool: Tool;
  color: string;
  width: number;
  opacity: number;
  layer: string;
  stylus: boolean;
  hidden: boolean;
}
export type Edit = (recipe: (draft: Score) => void, remember?: boolean) => void;
const styleBox = ([x, y, w, h]: Box) => ({
  left: x * 100 + "%",
  top: y * 100 + "%",
  width: w * 100 + "%",
  height: h * 100 + "%",
});
export function Paper({
  score,
  page,
  brush,
  edit,
  current,
  bars,
  choose,
  resize,
  region,
  zoom,
  active,
  visible,
  pan,
  fail,
}: {
  score: Score;
  page: ScorePage;
  brush: Brush;
  edit: Edit;
  current: Measure;
  bars: Measure[];
  choose: (id: string) => void;
  resize: (zoom: number) => void;
  region: (r: Box) => void;
  zoom: number;
  active: boolean;
  visible: (id: string) => void;
  pan: (x: number, y: number) => void;
  fail: (s: string) => void;
}) {
  const div = useRef<HTMLDivElement>(null),
    canvas = useRef<HTMLCanvasElement>(null),
    temp = useRef<HTMLCanvasElement>(null);
  const [pict, setPict] = useState(() =>
      active &&
      page.edition &&
      !page.rotation &&
      page.crop[2] === 1 &&
      page.crop[3] === 1
        ? asset("/p" + page.edition + ".png")
        : "",
    ),
    [load, setLoad] = useState(active),
    [selected, select] = useState<string[]>([]);
  const pen = useRef<Annotation | null>(null),
    pointer = useRef(-1),
    moving = useRef<Point | null>(null);
  const touches = useRef(new Map<number, Point>()),
    pinch = useRef(0),
    penTime = useRef(-10000);
  const [size, setSize] = useState(1);
  const tool = brush.tool;
  const show = page.id === current.page && !current.unmapped;
  const mode = score.settings.highlight;
  const quality = zoom > 1.2 ? 2450 : 1500;
  useLayoutEffect(() => {
    const el = div.current!;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) setLoad(e.isIntersecting);
      },
      { rootMargin: "550px 0px" },
    );
    const viewport = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) visible(page.id);
      },
      { root: el.closest(".viewport"), rootMargin: "-12% 0px -80% 0px" },
    );
    observer.observe(el);
    viewport.observe(el);
    const measure = () =>
      setSize(
        Math.floor(
          Math.min(
            3500,
            7000 / page.ratio,
            el.clientWidth * Math.max(1.6, devicePixelRatio),
          ),
        ),
      );
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => {
      ro.disconnect();
      observer.disconnect();
      viewport.disconnect();
    };
  }, [page.id, page.ratio]);
  const needed = load || active;
  useEffect(() => {
    if (!needed) {
      setPict("");
      return;
    }
    let alive = true,
      url = "";
    if (
      page.edition &&
      page.rotation === 0 &&
      page.crop[2] === 1 &&
      page.crop[3] === 1 &&
      quality === 1500
    )
      setPict(asset("/p" + page.edition + ".png"));
    else
      renderPage(page, quality)
        .then((blob) => {
          if (alive) {
            url = URL.createObjectURL(blob);
            setPict(url);
          }
        })
        .catch(() => fail("楽譜の表示に失敗しました。"));
    return () => {
      alive = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [
    needed,
    page.source,
    page.index,
    page.rotation,
    page.crop.join(),
    quality,
  ]);
  useLayoutEffect(() => {
    if (needed && canvas.current && size > 1)
      composite(canvas.current, page, score, selected);
  }, [
    needed,
    page.ink,
    score.layers,
    size,
    selected,
    page.ratio,
    brush.hidden,
  ]);
  useEffect(() => {
    select([]);
  }, [brush.tool]);
  const pos = (e: PE | PointerEvent): Point => {
    const r = div.current!.getBoundingClientRect();
    return [
      clamp((e.clientX - r.x) / r.width, 0, 1),
      clamp((e.clientY - r.y) / r.height, 0, 1),
      e.pointerType === "pen" ? e.pressure || 0.45 : 0.5,
    ];
  };
  function clear() {
    const c = temp.current;
    if (c) c.getContext("2d")!.clearRect(0, 0, c.width, c.height);
  }
  function revise(fn: (a: Annotation[]) => Annotation[]) {
    edit((s) => {
      const p = s.pages.find((p) => p.id === page.id)!;
      p.ink = fn(p.ink);
    });
  }
  function shift(dx = 0, dy = 0, factor = 1, copy = false) {
    const items = page.ink.filter((a) => selected.includes(a.id));
    if (!items.length) return;
    const [l, t] = bounds(items.flatMap((a) => a.pts));
    const transformed = items.map((a) => ({
      ...a,
      id: copy ? uid() : a.id,
      width: clamp(a.width * factor, 0.1, 280),
      pts: a.pts.map(([x, y, p]): Point => [
        l + (x - l) * factor + dx,
        t + (y - t) * factor + dy,
        p,
      ]),
    }));
    revise((ink) => [
      ...ink.filter((a) => copy || !selected.includes(a.id)),
      ...transformed,
    ]);
    select(transformed.map((a) => a.id));
  }
  function down(e: PE) {
    if (e.button !== 0) return;
    if (e.pointerType === "pen") penTime.current = performance.now();
    if (
      e.pointerType === "touch" &&
      (performance.now() - penTime.current < 600 || e.width > 60)
    )
      return;
    div.current!.setPointerCapture(e.pointerId);
    const point = pos(e);
    touches.current.set(e.pointerId, point);
    if (touches.current.size > 1) {
      pen.current = null;
      moving.current = null;
      clear();
      pointer.current = -1;
      return;
    }
    pointer.current = e.pointerId;
    if (tool === "hand" || (brush.stylus && e.pointerType === "touch")) {
      moving.current = point;
      return;
    }
    if (tool === "lasso" && selected.length) {
      moving.current = point;
      return;
    }
    if (
      brush.hidden ||
      !score.layers.find((l) => l.id === brush.layer)?.visible
    ) {
      fail("表示中のレイヤーを選んでください。");
      return;
    }
    const a: Annotation = {
      id: uid(),
      tool,
      color: brush.color,
      opacity: brush.opacity,
      width: brush.width,
      pts: [point],
      layer: brush.layer,
    };
    if (tool === "text") {
      const text = window.prompt("テキストを入力");
      if (text) revise((ink) => [...ink, { ...a, text }]);
      return;
    }
    pen.current = a;
  }
  function move(e: PE) {
    if (!touches.current.has(e.pointerId)) return;
    const point = pos(e);
    const old = touches.current.get(e.pointerId)!;
    touches.current.set(e.pointerId, point);
    if (touches.current.size > 1) {
      const [p, q] = [...touches.current.values()];
      const dist =
        Math.hypot(p[0] - q[0], (p[1] - q[1]) * page.ratio) *
        div.current!.clientWidth;
      if (pinch.current > 12 && dist > 12)
        resize((zoom * dist) / pinch.current);
      pinch.current = dist;
      return;
    }
    if (pointer.current !== e.pointerId) return;
    if (e.pointerType === "pen") penTime.current = performance.now();
    if (moving.current) {
      if (tool === "lasso" && selected.length) {
        clear();
        for (const a of page.ink.filter((a) => selected.includes(a.id)))
          paint(
            temp.current!.getContext("2d")!,
            {
              ...a,
              pts: a.pts.map(([x, y, p]) => [
                x + point[0] - moving.current![0],
                y + point[1] - moving.current![1],
                p,
              ]),
            },
            true,
          );
      } else if (e.pointerType === "mouse" && tool === "hand" && e.buttons)
        pan(
          (old[0] - point[0]) * div.current!.clientWidth,
          (old[1] - point[1]) * div.current!.clientHeight,
        );
      return;
    }
    const a = pen.current;
    if (!a) return;
    const events = e.nativeEvent.getCoalescedEvents?.() || [];
    if (["pen", "ball", "marker", "lasso", "eraser"].includes(a.tool)) {
      a.pts.push(...(events.length ? events.map(pos) : [point]));
    } else a.pts[1] = point;
    const ctx = temp.current!.getContext("2d")!;
    if (a.tool === "pen" || a.tool === "ball") {
      paint(ctx, { ...a, pts: a.pts.slice(-Math.max(2, events.length + 1)) });
    } else {
      clear();
      paint(
        ctx,
        a.tool === "eraser"
          ? { ...a, color: "#8093ad", width: 13, opacity: 0.45 }
          : a,
      );
    }
  }
  function up(e: PE, cancel = false) {
    touches.current.delete(e.pointerId);
    pinch.current = 0;
    if (e.pointerId !== pointer.current) return;
    pointer.current = -1;
    const a = pen.current,
      m = moving.current,
      p = pos(e);
    pen.current = null;
    moving.current = null;
    clear();
    if (cancel) return;
    if (m) {
      const dx = p[0] - m[0],
        dy = p[1] - m[1];
      if (tool === "lasso" && selected.length) shift(dx, dy);
      else if (Math.hypot(dx, dy) < 0.008) {
        const b = bars.find((b) => {
          const [x, y, w, h] = b.box;
          return p[0] >= x && p[0] <= x + w && p[1] >= y && p[1] <= y + h;
        });
        if (b) choose(b.id);
      }
      return;
    }
    if (!a) return;
    if (a.tool === "area" || a.tool === "crop") {
      const r = bounds([a.pts[0], p]);
      if (r[2] > 0.025 && r[3] > 0.018) region(r);
      else fail("ドラッグして範囲を指定してください。");
    } else if (a.tool === "lasso")
      select(
        page.ink
          .filter(
            (k) =>
              k.layer === brush.layer &&
              (near(p, k) || k.pts.some((q) => inside(q, a.pts))),
          )
          .map((k) => k.id),
      );
    else if (a.tool === "eraser")
      revise((ink) =>
        ink.filter(
          (k) => k.layer !== brush.layer || !a.pts.some((q) => near(q, k)),
        ),
      );
    else revise((ink) => [...ink, a]);
  }
  const [x, y, w, h] = current.box;
  return (
    <div
      className={"sheet " + (tool === "hand" ? "hand" : "draw")}
      ref={div}
      data-page={page.id}
      style={{
        aspectRatio: 1 / page.ratio,
        touchAction: tool === "hand" || brush.stylus ? "pan-x pan-y" : "none",
      }}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={(e) => up(e)}
      onPointerCancel={(e) => up(e, true)}
    >
      {pict && (
        <img
          className="notation"
          alt={"楽譜 " + (score.pages.indexOf(page) + 1)}
          src={pict}
          draggable={false}
        />
      )}
      {show && ["both", "row"].includes(mode) && (
        <div className="rowHi" style={styleBox([0.045, y, 0.91, h])} />
      )}
      {show && ["both", "bar"].includes(mode) && (
        <div className="barHi" style={styleBox([x, y, w, h])} />
      )}
      {tool === "area" &&
        bars.map((b) => (
          <div className="guide" key={b.id} style={styleBox(b.box)} />
        ))}
      {needed && (
        <>
          <canvas
            ref={canvas}
            hidden={brush.hidden}
            width={size}
            height={Math.max(1, Math.round(size * page.ratio))}
          />
          <canvas
            ref={temp}
            width={size}
            height={Math.max(1, Math.round(size * page.ratio))}
          />
        </>
      )}
      {selected.length > 0 && (
        <div
          className="selection flex"
          style={{
            top:
              Math.max(
                0,
                Math.min(
                  90,
                  (page.ink.find((a) => selected.includes(a.id))?.pts[0][1] ??
                    0.1) *
                    100 -
                    6,
                ),
              ) + "%",
          }}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <Btn tip="縮小" on={() => shift(0, 0, 0.8)}>
            <Minus />
          </Btn>
          <Btn tip="拡大" on={() => shift(0, 0, 1.2)}>
            <Plus />
          </Btn>
          <Btn tip="複製" on={() => shift(0.02, 0.02, 1, true)}>
            <Copy />
          </Btn>
          <Btn
            tip="削除"
            on={() => {
              revise((xs) => xs.filter((a) => !selected.includes(a.id)));
              select([]);
            }}
          >
            <Trash2 />
          </Btn>
          <Btn tip="選択解除" on={() => select([])}>
            <X />
          </Btn>
        </div>
      )}
    </div>
  );
}
