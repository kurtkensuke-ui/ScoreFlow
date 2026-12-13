import { asset } from "./paths";
import { useState } from "react";
import {
  FolderPlus,
  ArrowDown,
  ArrowUp,
  Plus,
  Star,
  Trash2,
  Copy,
  LayoutGrid,
  List,
  Search,
  ListMusic,
  SquarePen,
  ListPlus,
  Folder,
  Import,
} from "lucide-react";
import { Btn, Row, Modal, Select, Ok } from "./controls";
import { type Score, type Preferences } from "./model";
export function Details({
  s,
  close,
  save,
  prefs,
}: {
  s: Score;
  close: () => void;
  save: (title: string, artist: string, folder: string) => void;
  prefs: Preferences;
}) {
  const [title, set] = useState(s.title),
    [artist, by] = useState(s.artist),
    [folder, move] = useState(s.folder);
  return (
    <Modal title="楽譜の情報" close={close}>
      <label>
        曲名
        <input value={title} onChange={(e) => set(e.target.value)} />
      </label>
      <label>
        アーティスト・作曲者
        <input value={artist} onChange={(e) => by(e.target.value)} />
      </label>
      <Row label="フォルダ">
        <Select
          label="フォルダ"
          value={folder}
          options={{
            "": "なし",
            ...Object.fromEntries(prefs.folders.map((f) => [f, f])),
          }}
          set={move}
        />
      </Row>
      <div className="actions">
        <Ok
          on={() => {
            if (title.trim()) {
              save(title.trim(), artist, folder);
              close();
            }
          }}
        >
          保存
        </Ok>
      </div>
    </Modal>
  );
}
export function Library({
  items,
  prefs,
  set,
  close,
  open,
  modify,
  remove,
  add,
  duplicate,
}: {
  items: Score[];
  prefs: Preferences;
  set: (p: Partial<Preferences>) => void;
  close: () => void;
  open: (s: Score) => void;
  modify: (s: Score) => void;
  remove: (s: Score) => void;
  add: () => void;
  duplicate: (s: Score) => void;
}) {
  const [q, query] = useState(""),
    [kind, choose] = useState("all"),
    [details, change] = useState<Score>(),
    [assign, pick] = useState<Score>();
  const folder = kind.startsWith("f:") ? kind.slice(2) : undefined;
  const list = prefs.lists.find((v) => "l:" + v.name === kind);
  const docs = items
    .filter(
      (s) =>
        (s.title + s.artist).toLowerCase().includes(q.toLowerCase()) &&
        (!folder || s.folder === folder) &&
        (!list || list.ids.includes(s.id)) &&
        (kind !== "fav" || s.favorite),
    )
    .sort((a, b) =>
      list
        ? list.ids.indexOf(a.id) - list.ids.indexOf(b.id)
        : prefs.sort === "title"
          ? a.title.localeCompare(b.title, "ja")
          : prefs.sort === "recent"
            ? b.recent - a.recent
            : b.updated - a.updated,
    );
  function create(f: boolean) {
    const name = prompt(f ? "新しいフォルダ" : "新しいセットリスト")?.trim();
    if (!name) return;
    if (f) {
      set({ folders: [...new Set([...prefs.folders, name])] });
      choose("f:" + name);
    } else if (!prefs.lists.some((l) => l.name === name)) {
      set({ lists: [...prefs.lists, { name, ids: [] }] });
      choose("l:" + name);
    }
  }
  function reorder(id: string, delta: number) {
    if (!list) return;
    const ids = [...list.ids],
      from = ids.indexOf(id);
    if (from + delta < 0 || from + delta >= ids.length) return;
    ids.splice(from, 1);
    ids.splice(from + delta, 0, id);
    set({ lists: prefs.lists.map((v) => (v === list ? { ...v, ids } : v)) });
  }
  return (
    <Modal title="ライブラリ" wide close={close}>
      <div className="flex wrap">
        <label className="search">
          <Search />
          <input
            placeholder="曲名・作曲者で検索"
            value={q}
            onChange={(e) => query(e.target.value)}
          />
        </label>
        <Btn tip="フォルダを作成" on={() => create(true)}>
          <FolderPlus />
        </Btn>
        <Btn tip="セットリストを作成" on={() => create(false)}>
          <ListPlus />
        </Btn>
        <button className="primary" onClick={add}>
          <Import />
          楽譜を追加
        </button>
      </div>
      <div className="flex wrap libraryFilter">
        <Select
          value={kind}
          label="絞り込み"
          options={{
            all: "すべての楽譜",
            fav: "お気に入り",
            ...Object.fromEntries(
              prefs.folders.map((f) => ["f:" + f, "フォルダ / " + f]),
            ),
            ...Object.fromEntries(
              prefs.lists.map((f) => ["l:" + f.name, "セット / " + f.name]),
            ),
          }}
          set={choose}
        />
        {(folder || list) && (
          <Btn
            tip="グループを削除"
            on={() => {
              if (confirm("グループを削除しますか？ 楽譜は残ります。")) {
                if (folder)
                  items
                    .filter((s) => s.folder === folder)
                    .forEach((s) => modify({ ...s, folder: "" }));
                set({
                  lists: prefs.lists.filter((l) => l !== list),
                  folders: prefs.folders.filter((f) => f !== folder),
                });
                choose("all");
              }
            }}
          >
            <Trash2 />
          </Btn>
        )}
        <span className="grow" />
        {!list && (
          <Select
            label="並べ替え"
            value={prefs.sort}
            options={{
              recent: "最近使用した順",
              updated: "更新日時順",
              title: "名前順",
            }}
            set={(sort) => set({ sort })}
          />
        )}
        <Btn tip="グリッド" active={prefs.grid} on={() => set({ grid: true })}>
          <LayoutGrid />
        </Btn>
        <Btn tip="リスト" active={!prefs.grid} on={() => set({ grid: false })}>
          <List />
        </Btn>
      </div>
      <div className={prefs.grid ? "libGrid" : "libList"}>
        {docs.map((s) => (
          <article key={s.id}>
            <button className="openDoc" onClick={() => open(s)}>
              <img src={asset(s.pages[0].thumb)} />
              <div>
                <strong>{s.title}</strong>
                <p>
                  {s.artist || "作曲者未設定"} · {s.pages.length}ページ
                </p>
                {s.folder && (
                  <small>
                    <Folder size={12} /> {s.folder}
                  </small>
                )}
              </div>
            </button>
            <div className="flex wrap">
              <Btn
                tip="お気に入り"
                on={() => modify({ ...s, favorite: !s.favorite })}
              >
                <Star fill={s.favorite ? "currentColor" : "none"} />
              </Btn>
              <Btn tip="情報を編集" on={() => change(s)}>
                <SquarePen />
              </Btn>
              <Btn tip="セットリストへ" on={() => pick(s)}>
                <ListMusic />
              </Btn>
              <Btn tip="楽譜を複製" on={() => duplicate(s)}>
                <Copy />
              </Btn>
              <Btn tip="楽譜を削除" on={() => remove(s)}>
                <Trash2 />
              </Btn>
              {list && (
                <>
                  <Btn tip="上へ" on={() => reorder(s.id, -1)}>
                    <ArrowUp />
                  </Btn>
                  <Btn tip="下へ" on={() => reorder(s.id, 1)}>
                    <ArrowDown />
                  </Btn>
                </>
              )}
            </div>
          </article>
        ))}
      </div>
      {!docs.length && <p>楽譜がありません。</p>}
      {details && (
        <Details
          s={details}
          close={() => change(undefined)}
          prefs={prefs}
          save={(title, artist, folder) =>
            modify({ ...details, title, artist, folder })
          }
        />
      )}
      {assign && (
        <Modal title="セットリストに追加" close={() => pick(undefined)}>
          {prefs.lists.map((l) => (
            <label className="flex" key={l.name}>
              <input
                type="checkbox"
                checked={l.ids.includes(assign.id)}
                onChange={() =>
                  set({
                    lists: prefs.lists.map((x) =>
                      x !== l
                        ? x
                        : {
                            ...x,
                            ids: x.ids.includes(assign.id)
                              ? x.ids.filter((id) => id !== assign.id)
                              : [...x.ids, assign.id],
                          },
                    ),
                  })
                }
              />
              {l.name}
            </label>
          ))}
          <button className="mutedBtn" onClick={() => create(false)}>
            <Plus />
            セットリストを作成
          </button>
        </Modal>
      )}
    </Modal>
  );
}
