import { asset, basePath } from "./paths";
import { useEffect, useState, useSyncExternalStore } from "react";
import {
  CheckCircle2,
  Download,
  WifiOff,
  Share,
  MonitorDown,
} from "lucide-react";
import { Modal } from "./controls";
import { APP } from "./model";

type InstallPrompt = Event & {
  prompt(): Promise<unknown>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};
const standalone = window.matchMedia("(display-mode: standalone)");
const installed = () =>
  standalone.matches ||
  !!(navigator as Navigator & { standalone?: boolean }).standalone;
let prompt: InstallPrompt | undefined;
let state = {
  installed: installed(),
  online: navigator.onLine,
  offline: "loading",
  native: false,
};
const observers = new Set<() => void>();
function change(next: Partial<typeof state>) {
  state = { ...state, ...next };
  observers.forEach((f) => f());
}
function subscribe(f: () => void) {
  observers.add(f);
  return () => {
    observers.delete(f);
  };
}
const useAppStatus = () => useSyncExternalStore(subscribe, () => state);
window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  prompt = event as InstallPrompt;
  change({ native: true });
});
window.addEventListener("appinstalled", () => {
  prompt = undefined;
  change({ installed: true, native: false });
});
standalone.addEventListener("change", () => change({ installed: installed() }));
window.addEventListener("online", () => {
  change({ online: true });
  if (state.offline === "failed") void cacheApp();
});
window.addEventListener("offline", () => change({ online: false }));
async function cacheApp() {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) {
    change({ offline: "unavailable" });
    return;
  }
  change({ offline: "loading" });
  try {
    const reg = await navigator.serviceWorker.register(asset("/sw.js"), {
      updateViaCache: "none",
    });
    if (!reg.active && reg.installing) {
      const worker = reg.installing;
      worker.addEventListener("statechange", () => {
        if (worker.state === "redundant" && !reg.active)
          change({ offline: "failed" });
      });
    }
    const ready = await navigator.serviceWorker.ready;
    if (!ready.active || !(await caches.match(basePath))) throw Error();
    change({ offline: "ready" });
  } catch {
    change({ offline: "failed" });
  }
}
void cacheApp();

const devices = {
  iPhone: [
    "Safariでこのページを開き、共有ボタンをタップします。",
    "「ホーム画面に追加」を選びます。見当たらない場合は「アクションを編集」を確認します。",
    "「Webアプリとして開く」が表示されたらオンにして「追加」をタップします。",
  ],
  iPad: [
    "Safariのツールバーにある共有ボタンをタップします。",
    "共有メニューの「ホーム画面に追加」を選びます。",
    "「Webアプリとして開く」が表示されたらオンにして「追加」をタップします。",
  ],
  Android: [
    "Chromeでこのページを開き、右上の ⋮ をタップします。",
    "「ホーム画面に追加」から「インストール」または「アプリをインストール」を選びます。",
  ],
  macOS: [
    "Safariでは「ファイル」→「Dockに追加」を選び、「追加」をクリックします（macOS Sonoma以降）。",
    "Chromeではアドレスバー右端のインストールアイコンをクリックし、確認画面で「インストール」を選びます。",
  ],
  Windows: [
    "EdgeまたはChromeで開き、アドレスバー右端のインストールアイコンをクリックします。",
    "Edgeでは「…」→「アプリ」からもこのサイトをアプリとしてインストールできます。",
  ],
};
type Device = keyof typeof devices;
function detect(): Device {
  const ua = navigator.userAgent;
  if (/iPad/.test(ua) || (/Mac/.test(ua) && navigator.maxTouchPoints > 1))
    return "iPad";
  if (/iPhone|iPod/.test(ua)) return "iPhone";
  if (/Android/.test(ua)) return "Android";
  if (/Mac/.test(ua)) return "macOS";
  return "Windows";
}
export function Connection() {
  const s = useAppStatus();
  return s.online ? null : (
    <span className="connection flex" title="オフライン">
      <WifiOff size={16} />
      <span>オフライン</span>
    </span>
  );
}
export function Install({ compact = false }: { compact?: boolean }) {
  const [open, set] = useState(false),
    [device, pick] = useState<Device>(detect),
    [hint, show] = useState("");
  const s = useAppStatus();
  useEffect(() => {
    if (s.installed) show("");
  }, [s.installed]);
  async function request() {
    const evt = prompt;
    if (!evt) return;
    prompt = undefined;
    change({ native: false });
    try {
      await evt.prompt();
      const { outcome } = await evt.userChoice;
      if (outcome === "accepted") {
        change({ installed: true });
        void navigator.storage?.persist?.().catch(() => {});
      } else show("あとでブラウザのメニューから追加できます。");
    } catch {
      show("このブラウザのメニューから追加してください。");
    }
  }
  if (compact && s.installed && !open) return null;
  const title = s.installed
    ? "インストール済み・オフライン設定"
    : "アプリをインストール";
  return (
    <>
      <button
        className={compact ? "btn installShortcut" : "action installLink"}
        title={title}
        aria-label={title}
        onClick={() => set(true)}
      >
        {s.installed ? <CheckCircle2 /> : <MonitorDown size={19} />}
        <span>{compact ? "インストール" : title}</span>
      </button>
      {open && (
        <Modal
          title={s.installed ? "アプリの利用状況" : "アプリをインストール"}
          close={() => set(false)}
        >
          <div className="installHero flex">
            <img src={asset("/icon192.png")} alt="" width="52" height="52" />
            <div>
              <strong>{APP}</strong>
              <div>
                {s.installed
                  ? "インストール済み"
                  : "ホーム画面やデスクトップから練習を開始"}
              </div>
            </div>
          </div>
          {s.native && !s.installed && (
            <button className="primary full" onClick={request}>
              <Download size={18} />
              この端末にインストール
            </button>
          )}
          {!!hint && <p role="status">{hint}</p>}
          {!s.installed && (
            <>
              <div
                className="devices flex"
                role="group"
                aria-label="端末を選択"
              >
                {(Object.keys(devices) as Device[]).map((k) => (
                  <button
                    key={k}
                    aria-pressed={k === device}
                    onClick={() => pick(k)}
                  >
                    {k}
                  </button>
                ))}
              </div>
              <ol className="installSteps">
                {devices[device].map((line, i) => (
                  <li key={line}>
                    {!i && device.startsWith("i") && (
                      <Share size={16} aria-hidden />
                    )}{" "}
                    {line}
                  </li>
                ))}
              </ol>
            </>
          )}
          <div className="offlineState" role="status">
            <strong>
              {s.offline === "ready"
                ? "オフラインで練習できます"
                : s.offline === "loading"
                  ? "オフライン用データを準備中…"
                  : s.offline === "failed"
                    ? "オフライン用データを保存できませんでした"
                    : "この環境ではオフライン保存を利用できません"}
            </strong>
            {s.offline === "failed" && (
              <button className="action blue" onClick={cacheApp}>
                もう一度準備する
              </button>
            )}
            <p>
              追加後は通信できる状態で一度開いてください。楽譜の閲覧、書き込み、メトロノーム、自動譜めくりは端末内で動きます。新しいAI解析には通信が必要です。
            </p>
          </div>
          <p>
            ブラウザとアプリで保存領域が分かれる端末があります。楽譜は「書き出し」のバックアップで移せます。
          </p>
        </Modal>
      )}
    </>
  );
}
