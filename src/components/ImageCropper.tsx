import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { ZoomIn, ZoomOut } from 'lucide-react';
import { loadPicture, renderProfilePicture } from '../utils/image';
import { SkeletonBlock } from './ui/Skeleton';

interface ImageCropperProps {
  file: File;
  busy: boolean;
  onCancel: () => void;
  onConfirm: (picture: Blob) => void;
  onError: (error: unknown) => void;
}

const MIN_ZOOM = 1;
const MAX_ZOOM = 4;
const ZOOM_STEP = 0.25;
const KEY_PAN_PX = 12;

interface Point {
  x: number;
  y: number;
}

const KEY_MOVES: Record<string, Point> = {
  ArrowLeft: { x: KEY_PAN_PX, y: 0 },
  ArrowRight: { x: -KEY_PAN_PX, y: 0 },
  ArrowUp: { x: 0, y: KEY_PAN_PX },
  ArrowDown: { x: 0, y: -KEY_PAN_PX },
};

/**
 * Chooses the part of a picture to keep: drag to move it, pinch, scroll or use the slider to zoom.
 * The picture always covers the frame, so no empty edge can end up in the result.
 */
export function ImageCropper({ file, busy, onCancel, onConfirm, onError }: ImageCropperProps) {
  const frame = useRef<HTMLDivElement>(null);
  const [picture, setPicture] = useState<{ image: HTMLImageElement; url: string } | null>(null);
  const [frameSize, setFrameSize] = useState(0);
  const [{ zoom, offset }, setView] = useState({ zoom: 1, offset: { x: 0, y: 0 } });
  const [rendering, setRendering] = useState(false);
  const pointers = useRef(new Map<number, Point>());
  const pinch = useRef<{ distance: number; middle: Point } | null>(null);
  const failed = useRef(onError);
  failed.current = onError;

  useEffect(() => {
    let live = true;
    const url = URL.createObjectURL(file);
    loadPicture(file, url)
      .then((image) => live && setPicture({ image, url }))
      .catch((error: unknown) => live && failed.current(error));
    return () => {
      live = false;
      URL.revokeObjectURL(url);
    };
  }, [file]);

  useLayoutEffect(() => {
    const node = frame.current;
    if (!node) return undefined;
    const measure = () => setFrameSize(node.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const width = picture?.image.naturalWidth ?? 0;
  const height = picture?.image.naturalHeight ?? 0;
  const cover = width > 0 && frameSize > 0 ? frameSize / Math.min(width, height) : 1;
  const scale = cover * zoom;

  const clamp = useCallback(
    (next: Point, at: number): Point => ({ x: Math.min(0, Math.max(frameSize - width * at, next.x)), y: Math.min(0, Math.max(frameSize - height * at, next.y)) }),
    [frameSize, width, height],
  );
  const reset = useCallback(() => setView({ zoom: 1, offset: { x: (frameSize - width * cover) / 2, y: (frameSize - height * cover) / 2 } }), [frameSize, width, height, cover]);
  useEffect(reset, [reset]);

  const pan = (by: Point) => setView((view) => ({ zoom: view.zoom, offset: clamp({ x: view.offset.x + by.x, y: view.offset.y + by.y }, cover * view.zoom) }));

  /** Zooms while the point under `at` (the middle of the frame, or of the pinch) stays where it is. */
  const zoomBy = useCallback(
    (change: (zoom: number) => number, at?: Point) =>
      setView((view) => {
        const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, change(view.zoom)));
        const anchor = at ?? { x: frameSize / 2, y: frameSize / 2 };
        const ratio = next / view.zoom;
        return { zoom: next, offset: clamp({ x: anchor.x - (anchor.x - view.offset.x) * ratio, y: anchor.y - (anchor.y - view.offset.y) * ratio }, cover * next) };
      }),
    [clamp, cover, frameSize],
  );

  // Only a non-passive listener can keep the page from scrolling along.
  useEffect(() => {
    const node = frame.current;
    if (!node) return undefined;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      zoomBy((current) => current * (event.deltaY < 0 ? 1.1 : 1 / 1.1));
    };
    node.addEventListener('wheel', onWheel, { passive: false });
    return () => node.removeEventListener('wheel', onWheel);
  }, [zoomBy]);

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const before = pointers.current.get(event.pointerId);
    if (!before) return;
    const now = { x: event.clientX, y: event.clientY };
    pointers.current.set(event.pointerId, now);
    const [a, b] = [...pointers.current.values()];
    if (!a || !b) return pan({ x: now.x - before.x, y: now.y - before.y });
    const box = event.currentTarget.getBoundingClientRect();
    const next = { distance: Math.hypot(a.x - b.x, a.y - b.y), middle: { x: (a.x + b.x) / 2 - box.left, y: (a.y + b.y) / 2 - box.top } };
    const last = pinch.current;
    if (last && last.distance > 0) {
      zoomBy((current) => current * (next.distance / last.distance), next.middle);
      pan({ x: next.middle.x - last.middle.x, y: next.middle.y - last.middle.y });
    }
    pinch.current = next;
  };
  const onPointerEnd = (event: PointerEvent<HTMLDivElement>) => {
    pointers.current.delete(event.pointerId);
    pinch.current = null;
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const move = KEY_MOVES[event.key];
    if (move) pan(move);
    else if (event.key === '+' || event.key === '=') zoomBy((current) => current + ZOOM_STEP);
    else if (event.key === '-') zoomBy((current) => current - ZOOM_STEP);
    else return;
    event.preventDefault();
  };

  const confirm = async () => {
    if (!picture) return;
    setRendering(true);
    try {
      onConfirm(await renderProfilePicture(picture.image, { x: -offset.x / scale, y: -offset.y / scale, size: frameSize / scale }));
    } catch (error) {
      onError(error);
    } finally {
      setRendering(false);
    }
  };

  const working = busy || rendering;
  return (
    <div className="cropper">
      <div
        ref={frame}
        className="cropper__frame"
        tabIndex={0}
        role="application"
        aria-label="Picture. Drag it or use the arrow keys to move it, plus and minus to zoom."
        data-gesture=""
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
          pinch.current = null;
        }}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onKeyDown={onKeyDown}
        data-testid="crop-frame"
      >
        {picture ? (
          <img className="cropper__image" src={picture.url} alt="" draggable={false} style={{ width: width * scale, height: height * scale, transform: `translate(${offset.x}px, ${offset.y}px)` }} data-testid="crop-image" />
        ) : (
          <SkeletonBlock height={280} />
        )}
        <span className="cropper__mask" aria-hidden="true" />
      </div>
      <div className="cropper__zoom">
        <button type="button" className="icon-button" onClick={() => zoomBy((current) => current - ZOOM_STEP)} disabled={!picture || zoom <= MIN_ZOOM} aria-label="Zoom out">
          <ZoomOut size={18} aria-hidden="true" />
        </button>
        <input type="range" min={MIN_ZOOM} max={MAX_ZOOM} step={0.01} value={zoom} onChange={(event) => zoomBy(() => Number(event.target.value))} disabled={!picture} aria-label="Zoom" data-testid="crop-zoom" />
        <button type="button" className="icon-button" onClick={() => zoomBy((current) => current + ZOOM_STEP)} disabled={!picture || zoom >= MAX_ZOOM} aria-label="Zoom in">
          <ZoomIn size={18} aria-hidden="true" />
        </button>
        <button type="button" className="link-button" onClick={reset} disabled={!picture}>
          Reset
        </button>
      </div>
      <div className="modal__actions">
        <button type="button" className="button button--ghost" onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className="button button--primary" onClick={() => void confirm()} disabled={!picture || working} data-testid="crop-confirm">
          {working ? 'Saving…' : 'Use picture'}
        </button>
      </div>
    </div>
  );
}
