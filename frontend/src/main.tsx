import { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import { Upload, Camera, Import, Plus } from "lucide-react";
import { uid, create, APP, type Preferences, type Score } from "./model";
import { boot, db, restore, clean } from "./storage";
import { readPages } from "./document";
import { Modal, Logo } from "./controls";
import { Library } from "./Library";
import { Workspace } from "./Workspace";
import "./style.css";

document.title = APP;
if (import.meta.env.PROD && "serviceWorker" in navigator)
  navigator.serviceWorker.register("/sw.js").catch(console.warn);
function App() {
  const [prefs, preferences] = useState<Preferences>(),
    [items, update] = useState<Score[]>([]);
  const [library, browse] = useState(false),
    [add, importing] = useState(false),
    [files, setFiles] = useState<File[]>([]);
  const [busy, show] = useState(""),
    [toast, tell] = useState(""),
    [state, saved] = useState("保存済み"),
    [drag, dragging] = useState(false);
  const timer = useRef(0),
    input = useRef<HTMLInputElement>(null),
    camera = useRef<HTMLInputElement>(null);
  const current = items.find((x) => x.id === prefs?.current) ?? items[0];
  const latest = useRef(0);
  function notice(v: string) {
    tell(v);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => tell(""), 5500);
  }
  function fail(e: unknown) {
    saved("保存失敗");
    notice(
      "保存できません。ストレージ容量とブラウザの設定を確認してください。",
    );
    console.error(e);
  }
  function pref(v: Partial<Preferences>) {
    const next = { ...prefs!, ...v };
    preferences(next);
    db.prefs.put(next).catch(fail);
  }
  function save(s: Score) {
    update((old) =>
      old.some((a) => a.id === s.id)
        ? old.map((a) => (a.id === s.id ? s : a))
        : [s, ...old],
    );
    saved("保存中…");
    const token = ++latest.current;
    db.scores.put(s).then(() => {
      if (token === latest.current) saved("保存済み");
    }, fail);
  }
  function open(s: Score) {
    save({ ...s, recent: Date.now() });
    pref({
      current: s.id,
      folders:
        s.folder && !prefs!.folders.includes(s.folder)
          ? [...prefs!.folders, s.folder]
          : prefs!.folders,
    });
    browse(false);
  }
  async function remove(s: Score) {
    if (
      !confirm("「" + s.title + "」を削除しますか？ この操作は取り消せません。")
    )
      return;
    try {
      await db.scores.delete(s.id);
      const rest = items.filter((i) => i.id !== s.id);
      update(rest);
      pref({
        lists: prefs!.lists.map((p) => ({
          ...p,
          ids: p.ids.filter((id) => id !== s.id),
        })),
        current: current?.id === s.id ? rest[0]?.id || "" : current?.id,
      });
      if (!rest.length) browse(false);
      await clean();
    } catch (e) {
      fail(e);
    }
  }
  useEffect(() => {
    boot()
      .then(({ list, prefs }) => {
        update(list);
        preferences(prefs);
      })
      .catch(fail);
  }, []);
  useEffect(() => {
    const m = matchMedia("(prefers-color-scheme:dark)");
    function sync() {
      document.documentElement.dataset.dark = String(
        prefs?.theme === "dark" || (prefs?.theme === "system" && m.matches),
      );
    }
    sync();
    m.addEventListener("change", sync);
    return () => m.removeEventListener("change", sync);
  }, [prefs?.theme]);
  function select(files: FileList | null) {
    if (!files?.length) return;
    const list = Array.from(files);
    setFiles(list);
    importing(true);
    browse(false);
    if (list[0].name.endsWith(".scoreflow")) void receive(list);
  }
  async function receive(list: File[]) {
    show("楽譜を読み込み中");
    importing(false);
    try {
      const backup = list[0].name.endsWith(".scoreflow");
      const score = backup
        ? await restore(list[0])
        : create(
            list[0].name.replace(/\.[^.]+$/, "") || "無題",
            await readPages(list, show),
          );
      open(score);
      if (!backup) setAnalyze(score.id);
      else notice("バックアップを復元しました。");
    } catch (e) {
      notice(
        e instanceof Error && e.message.length < 125
          ? e.message
          : "ファイルの形式やパスワード保護を確認してください。",
      );
    } finally {
      show("");
      setFiles([]);
    }
  }
  const [analyze, setAnalyze] = useState("");
  const plus = () => {
    browse(false);
    setFiles([]);
    importing(true);
  };
  return (
    <div
      className="app"
      onDragOver={(e) => {
        e.preventDefault();
        dragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.relatedTarget) dragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        dragging(false);
        select(e.dataTransfer.files);
      }}
    >
      {prefs &&
        (current ? (
          <Workspace
            key={current.id}
            score={current}
            save={save}
            state={state}
            prefs={prefs}
            pref={pref}
            notice={notice}
            library={() => browse(true)}
            add={plus}
            busy={show}
            askAnalysis={analyze === current.id}
            asked={() => setAnalyze("")}
          />
        ) : (
          <div className="empty">
            <Logo />
            <h1>{APP}</h1>
            <button className="primary" onClick={plus}>
              <Plus />
              楽譜を追加
            </button>
          </div>
        ))}
      {prefs && library && (
        <Library
          items={items}
          prefs={prefs}
          set={pref}
          close={() => browse(false)}
          open={open}
          modify={(s) => save({ ...s, updated: Date.now() })}
          remove={remove}
          add={plus}
          duplicate={(s) => {
            save({
              ...s,
              title: s.title + " コピー",
              id: uid(),
              updated: Date.now(),
              recent: Date.now(),
            });
          }}
        />
      )}
      <input
        hidden
        type="file"
        multiple
        ref={input}
        accept="image/*,application/pdf,.scoreflow"
        onChange={(e) => {
          select(e.target.files);
          e.target.value = "";
        }}
      />
      <input
        hidden
        type="file"
        ref={camera}
        accept="image/*"
        capture="environment"
        onChange={(e) => {
          select(e.target.files);
          e.target.value = "";
        }}
      />
      {add && (
        <Modal title="楽譜を追加" close={() => importing(false)}>
          <button className="dropzone" onClick={() => input.current?.click()}>
            <Upload />
            <b>ファイルを選択</b>
            <span>PDF・画像・.scoreflow をドロップ</span>
          </button>
          <button
            className="mutedBtn full"
            onClick={() => camera.current?.click()}
          >
            <Camera />
            カメラで撮影
          </button>
          {!!files.length && (
            <>
              <div className="fileList">
                {files.map((f, i) => (
                  <div key={i}>
                    {i + 1}. {f.name}
                  </div>
                ))}
              </div>
              <p>
                複数のファイルを1冊の楽譜にまとめます。原本はこのブラウザに保存されます。
              </p>
              <button className="primary full" onClick={() => receive(files)}>
                <Import />
                読み込む
              </button>
            </>
          )}
        </Modal>
      )}
      {busy && (
        <div className="busy">
          <div className="spinner" />
          {busy}
        </div>
      )}
      {drag && <div className="busy">ここに楽譜をドロップ</div>}
      {toast && (
        <div className="toast" role="status" onClick={() => tell("")}>
          {toast}
        </div>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
