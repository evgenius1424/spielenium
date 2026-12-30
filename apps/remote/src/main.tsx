import "./styles.css";

import { lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";

import { isCode, normalizeCode } from "./core/ids";
import { claimDisplayRoom, displayRoom, lastRemoteRoom } from "./core/session";
import { JoinScreen } from "./phone/join-screen";

const PHONE_QUERY = "(pointer: coarse) and (max-width: 820px)";

const DisplayApp = lazy(() => import("./display/display-app"));
const RemoteApp = lazy(() => import("./phone/remote-app"));

document.documentElement.classList.add("dark");
createRoot(document.getElementById("root")!).render(
  <Suspense fallback={null}>{resolveScreen()}</Suspense>,
);

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  void navigator.serviceWorker.register("/sw.js").catch(() => undefined);
}

function resolveScreen() {
  const [, section, param] = location.pathname.split("/");
  if (section === "r") {
    const code = normalizeCode(param ?? "");
    return isCode(code) ? <RemoteApp code={code} /> : <JoinScreen />;
  }
  if (section === "screen") {
    const code = normalizeCode(param ?? "");
    if (isCode(code)) claimDisplayRoom(code);
    return <DisplayApp />;
  }
  if (section && isCode(section) && section !== displayRoom()) {
    history.replaceState(null, "", `/r/${section}`);
    return <RemoteApp code={section} />;
  }
  const isOwnRoom = section !== undefined && isCode(section);
  const wantsRemote =
    section === "remote" ||
    (!isOwnRoom && window.matchMedia(PHONE_QUERY).matches);
  if (!wantsRemote) return <DisplayApp />;

  const code = lastRemoteRoom();
  if (!code || !isCode(code)) return <JoinScreen />;
  history.replaceState(null, "", `/r/${code}`);
  return <RemoteApp code={code} />;
}
