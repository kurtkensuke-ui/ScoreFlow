import { useState } from "react";
import {
  Plus,
  Copy,
  Trash2,
  Scan,
  SquarePen,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { Btn, Modal, Select, Row, Numeric, Ok } from "./controls";
import { type Score, type Measure, uid, bar, signs, clamp } from "./model";
import type { Edit } from "./Paper";
export const unitNames = {
  "1": "四分音符",
  "0.5": "八分音符",
  "1.5": "付点四分音符",
  "2": "二分音符",
  "0.75": "付点八分音符",
};
export function Editor({
  s,
  index,
  edit,
  close,
  region,
  regenerate,
  select,
}: {
  s: Score;
  index: number;
  edit: Edit;
  close: () => void;
  region: (n: number) => void;
  regenerate: () => void;
  select: (n: number) => void;
}) {
  const t = s.tracks.find((t) => t.id === s.track)!,
    bars = t.bars;
  const [at, jump] = useState(index),
    [end, until] = useState(index);
  const b = bars[at] || bars[0],
    last = bars.length - 1;
  const [draft, set] = useState<Partial<Measure>>({}),
    [error, msg] = useState("");
  const current = { ...b, ...draft };
  const [quantity, amount] = useState(1);
  const patch = (changes: Partial<Measure>) => set({ ...draft, ...changes });
  function change(k: number) {
    jump(k);
    until(k);
    set({});
    msg("");
  }
  function update(apply: (items: Measure[]) => void) {
    edit((d) => {
      const target = d.tracks.find((t) => t.id === d.track)!;
      apply(target.bars);
      d.settings.b = clamp(d.settings.b, 1, target.bars.length);
      d.settings.a = Math.min(d.settings.b, d.settings.a);
      d.position = 0;
    });
  }
  function save() {
    const parts = current.group.split("+").map(Number);
    if (
      current.group &&
      (parts.some((g) => !Number.isInteger(g) || g <= 0) ||
        parts.reduce((a, b) => a + b, 0) !== current.n)
    ) {
      msg("グループの合計を拍子の分子に合わせてください。");
      return false;
    }
    update((xs) => {
      for (let i = at; i <= end; i++) {
        const target = xs[i];
        Object.assign(target, draft);
        if (draft.changes)
          target.changes = [...draft.changes].sort(
            (a, b) => a.positionInMeasure - b.positionInMeasure,
          );
        if (
          (draft.bpm || draft.unit || draft.to !== undefined) &&
          !draft.changes
        )
          target.changes = [];
        if (draft.n && draft.group === undefined) target.group = "";
        if (current.to > 0 && end > at) {
          const step = (current.to - current.bpm) / (end - at + 1);
          target.bpm = current.bpm + (i - at) * step;
          target.to = target.bpm + step;
        }
      }
    });
    return true;
  }
  function switchTo(id: string) {
    edit((d) => {
      d.track = id;
      d.position = 0;
      d.settings.a = 1;
      d.settings.b = d.tracks.find((t) => t.id === id)!.bars.length;
    });
    change(0);
  }
  return (
    <Modal title="テンポトラックを編集" close={close} wide>
      <div className="flex tracks">
        <Select
          label="トラック"
          value={s.track}
          options={Object.fromEntries(s.tracks.map((t) => [t.id, t.name]))}
          set={switchTo}
        />
        <Btn
          tip="トラック名を変更"
          on={() => {
            const name = prompt("トラック名", t.name);
            if (name)
              edit((d) => {
                d.tracks.find((t) => t.id === d.track)!.name = name;
              });
          }}
        >
          <SquarePen />
        </Btn>
        <Btn
          tip="トラックを複製"
          on={() => {
            const id = uid();
            edit((d) => {
              d.tracks.push({ ...t, id, name: t.name + " コピー" });
              d.track = id;
            });
          }}
        >
          <Copy />
        </Btn>
        <Btn
          tip="トラックを削除"
          disabled={s.tracks.length === 1}
          on={() => {
            if (confirm("このトラックを削除しますか？")) {
              edit((d) => {
                d.tracks = d.tracks.filter((a) => a.id !== t.id);
                d.track = d.tracks[0].id;
                d.position = 0;
                d.settings.a = 1;
                d.settings.b = d.tracks[0].bars.length;
              });
              change(0);
            }
          }}
        >
          <Trash2 />
        </Btn>
        <button
          className="mutedBtn"
          disabled={!s.pages.some((p) => p.ai)}
          onClick={regenerate}
        >
          AI結果から再生成
        </button>
      </div>
      <div className="subsection">小節の範囲</div>
      <div className="flex wrap">
        <Btn tip="前の小節へ" disabled={!at} on={() => change(at - 1)}>
          <ChevronLeft />
        </Btn>
        <Numeric
          value={at + 1}
          label="開始小節"
          max={last + 1}
          set={(n) => {
            if (n !== at + 1) change(n - 1);
          }}
        />
        〜
        <Numeric
          value={end + 1}
          label="終了小節"
          min={at + 1}
          max={last + 1}
          set={(n) => until(n - 1)}
        />
        <Btn tip="次の小節へ" disabled={at >= last} on={() => change(at + 1)}>
          <ChevronRight />
        </Btn>
        <button
          className="mutedBtn"
          onClick={() => {
            jump(0);
            until(last);
          }}
        >
          全{last + 1}小節
        </button>
        <button
          className="mutedBtn"
          onClick={() => {
            const ids = bars
              .map((m, i) => (m.page === b.page ? i : -1))
              .filter((i) => i >= 0);
            jump(ids[0]);
            until(ids.at(-1)!);
          }}
        >
          このページ
        </button>
      </div>
      <div className="split">
        <div>
          <Row label="BPM">
            <Numeric
              label="BPM"
              value={current.bpm}
              min={5}
              max={600}
              step={0.1}
              set={(n) => {
                if (n !== current.bpm) patch({ bpm: n });
              }}
            />
          </Row>
          <Row label="基準音符">
            <Select
              label="基準音符"
              value={current.unit}
              options={unitNames}
              set={(v) => patch({ unit: +v })}
            />
          </Row>
          <Row label="拍子">
            <Numeric
              value={current.n}
              label="分子"
              set={(n) => {
                if (n !== current.n) patch({ n, group: "", pickup: 0 });
              }}
            />
            /
            <Numeric value={current.d} label="分母" set={(d) => patch({ d })} />
          </Row>
          <Row label="拍のまとまり">
            <input
              aria-label="グループ"
              className="small"
              placeholder="例 2+2+3"
              value={current.group}
              onChange={(e) => patch({ group: e.target.value })}
            />
          </Row>
          <p>各グループの先頭を強拍にします。</p>
          {current.n === 7 && (
            <div className="flex wrap">
              {["2+2+3", "3+2+2", "2+3+2"].map((group) => (
                <button
                  className="mutedBtn"
                  key={group}
                  onClick={() => patch({ group })}
                >
                  {group}
                </button>
              ))}
            </div>
          )}
          <Row label="加減速の終点">
            <Numeric
              label="終点BPM"
              min={0}
              max={600}
              value={current.to}
              step={0.1}
              set={(to) => {
                if (to !== current.to) patch({ to });
              }}
            />{" "}
            BPM
          </Row>
          <p>終点が0なら一定です。設定時は選択範囲で徐々に変化します。</p>
        </div>
        <div>
          <details className="insideBar">
            <summary>
              小節内のテンポ変更（{current.changes?.length || 0}）
            </summary>
            {(current.changes || []).map((tempo, i) => (
              <div className="flex" key={i}>
                <Numeric
                  label="変更する拍"
                  min={1}
                  max={current.n}
                  value={Math.round(tempo.positionInMeasure * current.n) + 1}
                  set={(v) =>
                    patch({
                      changes: current.changes!.map((c, k) =>
                        k === i
                          ? { ...c, positionInMeasure: (v - 1) / current.n }
                          : c,
                      ),
                    })
                  }
                />
                拍目
                <Numeric
                  label="変更後のBPM"
                  min={5}
                  max={600}
                  value={tempo.bpm / current.unit}
                  set={(v) =>
                    patch({
                      changes: current.changes!.map((c, k) =>
                        k === i ? { ...c, bpm: v * current.unit } : c,
                      ),
                    })
                  }
                />
                <Btn
                  tip="変更点を削除"
                  on={() =>
                    patch({
                      changes: current.changes!.filter((_, k) => k !== i),
                    })
                  }
                >
                  <Trash2 />
                </Btn>
              </div>
            ))}
            <button
              className="mutedBtn"
              onClick={() =>
                patch({
                  changes: [
                    ...(current.changes || []),
                    {
                      measureIndex: at,
                      positionInMeasure: Math.floor(current.n / 2) / current.n,
                      bpm: current.bpm * current.unit,
                    },
                  ],
                  to: 0,
                })
              }
            >
              <Plus />
              変更点を追加
            </button>
          </details>
          <Row label="弱起の拍数">
            <Numeric
              label="弱起"
              value={current.pickup}
              min={0}
              step={0.25}
              max={current.n}
              set={(pickup) => patch({ pickup })}
            />
          </Row>
          <Row label="演奏記号">
            <Select
              label="演奏記号"
              value={
                current.startRepeat && !current.sign ? "start" : current.sign
              }
              options={signs}
              set={(v) =>
                patch({ sign: v as Measure["sign"], startRepeat: false })
              }
            />
          </Row>
          <Row label="括弧">
            <Select
              value={current.ending}
              label="括弧"
              options={{ 0: "なし", 1: "1番", 2: "2番" }}
              set={(v) => patch({ ending: +v })}
            />
          </Row>
          <Row label="反復回数">
            <Numeric
              label="反復回数"
              value={current.repeats}
              max={32}
              set={(repeats) => patch({ repeats })}
            />
          </Row>
          <Row label="ページ">
            <Select
              label="対応ページ"
              options={Object.fromEntries(
                s.pages.map((p, i) => [p.id, String(i + 1)]),
              )}
              value={current.page}
              set={(page) => patch({ page })}
            />
          </Row>
          <button
            className="mutedBtn"
            onClick={() => {
              if (save()) {
                region(at);
                close();
              }
            }}
          >
            <Scan />
            譜面で第{at + 1}小節の範囲を指定
          </button>
        </div>
      </div>
      {error && <p className="error">{error}</p>}
      <div className="flex wrap actions">
        <Numeric label="追加数" max={200} value={quantity} set={amount} />
        <button
          className="mutedBtn"
          onClick={() => {
            update((xs) => {
              const [x, y, w, h] = b.box;
              const inserts = Array.from({ length: quantity }, () => ({
                ...bar(b.page, [x, y, w, h], current.bpm),
                unmapped: true,
                n: current.n,
                d: current.d,
                group: current.group,
                unit: current.unit,
              }));
              xs.splice(end + 1, 0, ...inserts);
            });
            change(end + 1);
          }}
        >
          <Plus />
          後に追加
        </button>
        <Btn
          tip="小節を削除"
          disabled={end - at === last}
          on={() => {
            update((xs) => {
              xs.splice(at, end - at + 1);
            });
            change(Math.max(0, at - 1));
          }}
        >
          <Trash2 />
        </Btn>
        <span className="grow" />
        <Ok
          on={() => {
            if (save()) {
              select(at);
              close();
            }
          }}
        >
          変更を保存
        </Ok>
      </div>
    </Modal>
  );
}
