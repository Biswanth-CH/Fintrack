import { Component, createRef, type ReactNode } from 'react';
import { prefersReducedMotion } from '../../utils/motion';

interface SlideSwapProps {
  /** Where the shown content is in the row of choices: a later one comes in from the right. */
  index: number;
  children: ReactNode;
}

interface Before {
  copy: HTMLElement;
  x: number;
  y: number;
  width: number;
  height: number;
  room: number;
}

/** Calm: quick to start, long to settle. */
const SLIDE = { duration: 440, easing: 'cubic-bezier(0.3, 0.6, 0.2, 1)' };
const GAP_PX = 24;
/** Frames this close together mean the screen keeps up. */
const STEADY_MS = 26;
const LONGEST_WAIT_MS = 250;

/** An unseen, untouchable copy of what was there. */
function copyOf(node: HTMLElement): HTMLElement {
  const copy = node.cloneNode(true) as HTMLElement;
  for (const each of [copy, ...copy.querySelectorAll<HTMLElement>('[id], [data-testid], [role]')]) {
    for (const name of ['id', 'data-testid', 'role', 'aria-labelledby']) each.removeAttribute(name);
  }
  copy.setAttribute('aria-hidden', 'true');
  copy.setAttribute('inert', '');
  return copy;
}

/**
 * Content that is one of several choices. Choosing another one slides the old out and the new in, like
 * pages side by side, and what is below moves along when they are not equally tall. Chosen again before
 * it is there, it goes on from where it was.
 */
export class SlideSwap extends Component<SlideSwapProps> {
  root = createRef<HTMLDivElement>();
  running: Animation[] = [];
  copy: HTMLElement | null = null;
  frame = 0;

  stop = () => {
    cancelAnimationFrame(this.frame);
    for (const each of this.running) {
      each.onfinish = null;
      each.cancel();
    }
    this.running = [];
    this.copy?.remove();
    this.copy = null;
    this.root.current?.removeAttribute('data-sliding');
  };

  override getSnapshotBeforeUpdate(before: SlideSwapProps): Before | null {
    const root = this.root.current;
    const node = root?.firstElementChild;
    if (before.index === this.props.index || !root || !(node instanceof HTMLElement) || typeof node.animate !== 'function' || prefersReducedMotion()) return null;
    const outer = root.getBoundingClientRect();
    const box = node.getBoundingClientRect();
    return { copy: copyOf(node), x: box.left - outer.left, y: box.top - outer.top, width: box.width, height: box.height, room: outer.height };
  }

  override componentDidUpdate(before: SlideSwapProps, _state: unknown, old: Before | null) {
    if (before.index === this.props.index) return;
    this.stop();
    const root = this.root.current;
    const node = root?.firstElementChild;
    if (!old || !root || !(node instanceof HTMLElement)) return;
    const rest = node.getBoundingClientRect().left - root.getBoundingClientRect().left;
    const height = root.getBoundingClientRect().height;
    const way = this.props.index > before.index ? 1 : -1;
    const step = way * (Math.max(node.offsetWidth, old.width) + GAP_PX);
    Object.assign(old.copy.style, { position: 'absolute', margin: '0', left: `${rest}px`, top: `${old.y}px`, width: `${old.width}px`, height: `${old.height}px` });
    root.append(old.copy);
    root.setAttribute('data-sliding', '');
    this.copy = old.copy;
    const from = old.x - rest;
    const slide = node.animate([{ transform: `translate3d(${from + step}px, 0, 0)` }, { transform: 'none' }], SLIDE);
    this.running = [
      slide,
      old.copy.animate([{ transform: `translate3d(${from}px, 0, 0)` }, { transform: `translate3d(${-step}px, 0, 0)` }], { ...SLIDE, fill: 'forwards' }),
      root.animate([{ height: `${old.room}px` }, { height: `${height}px` }], SLIDE),
    ];
    slide.onfinish = this.stop;
    // Drawing the new content for the first time can take a moment, so the slide only sets off once it is there.
    for (const each of this.running) each.pause();
    const asked = performance.now();
    let last = asked;
    let steady = 0;
    const wait = () => {
      const now = performance.now();
      steady = now - last < STEADY_MS ? steady + 1 : 0;
      last = now;
      if (steady < 3 && now - asked < LONGEST_WAIT_MS) this.frame = requestAnimationFrame(wait);
      else for (const each of this.running) each.play();
    };
    this.frame = requestAnimationFrame(wait);
  }

  override componentWillUnmount() {
    this.stop();
  }

  override render() {
    return (
      <div ref={this.root} className="slide-swap">
        {this.props.children}
      </div>
    );
  }
}
