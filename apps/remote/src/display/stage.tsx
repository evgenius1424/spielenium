import { useEffect, useRef, useState } from "react";

import type { Engine } from "../core/engine";
import type { Item } from "../core/types";
import { TextCard } from "./text-card";

const FADE_MS = 420;
const SPINNER_DELAY_MS = 1_200;

type Frame = {
  key: number;
  item: Item;
  url: string | null;
  backdrop: string | null;
};

export function Stage({
  engine,
  item,
  blank,
  paused,
}: {
  engine: Engine;
  item: Item | null;
  blank: boolean;
  paused: boolean;
}) {
  const { frames, isLoading } = useFrames(engine, item);
  const [loaded, setLoaded] = useState<number | null>(null);
  const current = frames.at(-1);
  useEffect(() => {
    const visible =
      !blank &&
      current &&
      current.item.id === item?.id &&
      (current.item.kind === "text" || loaded === current.key);
    engine.report({
      showing: visible ? current.item.id : null,
      ...(visible ? { failed: null } : {}),
    });
    return () => engine.report({ showing: null });
  }, [blank, current, engine, item?.id, loaded]);

  return (
    <div className="absolute inset-0">
      {frames.map((frame, index) => (
        <div
          key={frame.key}
          className="stage-frame absolute inset-0"
          data-testid={index === frames.length - 1 ? "stage" : undefined}
        >
          <FrameView
            engine={engine}
            frame={frame}
            ready={() => {
              if (index === frames.length - 1) setLoaded(frame.key);
            }}
            paused={paused || blank || index < frames.length - 1}
          />
        </div>
      ))}
      <div
        className="absolute inset-0 bg-black transition-opacity duration-300"
        style={{ opacity: blank ? 1 : 0, pointerEvents: "none" }}
        data-testid="blank"
      />
      {isLoading && !blank && (
        <div className="absolute bottom-[4vmin] left-1/2 size-[3vmin] -translate-x-1/2 animate-spin rounded-full border-[0.4vmin] border-white/20 border-t-white/90" />
      )}
    </div>
  );
}

function FrameView({
  engine,
  frame,
  paused,
  ready,
}: {
  ready: () => void;
  engine: Engine;
  frame: Frame;
  paused: boolean;
}) {
  const { item, url, backdrop } = frame;
  if (item.kind === "text") return <TextCard text={item.label} />;
  if (!url) return null;
  return (
    <div className="absolute inset-0 overflow-hidden bg-black">
      {backdrop && (
        <img
          src={backdrop}
          alt=""
          className="absolute inset-0 size-full scale-125 object-cover opacity-45 blur-3xl"
        />
      )}
      {item.kind === "video" ? (
        <VideoView
          engine={engine}
          item={item}
          url={url}
          paused={paused}
          ready={ready}
        />
      ) : (
        <img
          src={url}
          alt=""
          onLoad={ready}
          onError={() => engine.report({ failed: item.id })}
          draggable={false}
          className="absolute inset-0 size-full object-contain"
        />
      )}
    </div>
  );
}

function VideoView({
  engine,
  item,
  url,
  paused,
  ready,
}: {
  ready: () => void;
  engine: Engine;
  item: Item;
  url: string;
  paused: boolean;
}) {
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    if (paused) {
      video.pause();
      return;
    }
    const unmute = () => {
      video.muted = false;
      engine.report({ needsTap: false });
    };
    video.play().catch((error: DOMException) => {
      if (error.name !== "NotAllowedError") return;
      video.muted = true;
      engine.report({ needsTap: true });
      window.addEventListener("pointerdown", unmute, { once: true });
      void video.play().catch(() => undefined);
    });
    return () => window.removeEventListener("pointerdown", unmute);
  }, [engine, paused]);

  useEffect(() => () => engine.report({ needsTap: false }), [engine]);

  return (
    <video
      ref={ref}
      src={url}
      onLoadedData={ready}
      playsInline
      loop
      className="absolute inset-0 size-full object-contain"
      onError={() => engine.report({ failed: item.id })}
    />
  );
}

function useFrames(engine: Engine, item: Item | null) {
  const [frames, setFrames] = useState<Frame[]>([]);
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const nextKey = useRef(0);
  const urls = useRef(new Map<number, string[]>());
  const contentKey =
    item && `${item.id}:${item.kind === "text" ? item.label : ""}`;

  useEffect(() => {
    if (!item) {
      setFrames([]);
      engine.report({ showing: null, failed: null });
      return;
    }

    let cancelled = false;
    let settle: ReturnType<typeof setTimeout>;
    const created: string[] = [];
    const spinner = setTimeout(() => setLoadingId(item.id), SPINNER_DELAY_MS);

    const reveal = (url: string | null, backdrop: string | null) => {
      clearTimeout(spinner);
      setLoadingId(null);
      const key = nextKey.current++;
      urls.current.set(key, created.splice(0));
      const frame = { key, item, url, backdrop };
      setFrames((current) => [...current.slice(-1), frame]);

      settle = setTimeout(() => setFrames([frame]), FADE_MS);
    };

    const prepare = async () => {
      if (item.kind === "text") return reveal(null, null);
      const media = item.media && (await engine.getBlob(item.media.hash));
      if (cancelled || (item.media && !media)) return;
      const url = media ? objectUrl(media, created) : (item.url ?? null);
      if (!url) return;
      if (item.kind === "image") {
        const isReady = await decode(url);
        if (cancelled) return;
        if (!isReady) {
          clearTimeout(spinner);
          setLoadingId(null);
          engine.report({ failed: item.id });
          return;
        }
      }
      const thumb = item.thumb && (await engine.getBlob(item.thumb.hash));
      if (cancelled) return;
      reveal(
        url,
        thumb ? objectUrl(thumb, created) : item.kind === "image" ? url : null,
      );
    };

    const unsubscribe = item.media
      ? engine.onBlob(item.media.hash, () => void prepare())
      : undefined;
    void prepare();

    return () => {
      cancelled = true;
      clearTimeout(spinner);
      clearTimeout(settle);
      setLoadingId(null);
      unsubscribe?.();
      created.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [engine, contentKey]);

  useEffect(() => {
    const visible = new Set(frames.map((frame) => frame.key));
    for (const [key, created] of urls.current) {
      if (visible.has(key)) continue;
      created.forEach((url) => URL.revokeObjectURL(url));
      urls.current.delete(key);
    }
  }, [frames]);

  return { frames, isLoading: loadingId !== null };
}

function objectUrl(blob: Blob, created: string[]): string {
  const url = URL.createObjectURL(blob);
  created.push(url);
  return url;
}

async function decode(url: string): Promise<boolean> {
  const image = new Image();
  image.src = url;
  return image.decode().then(
    () => true,
    () => false,
  );
}
