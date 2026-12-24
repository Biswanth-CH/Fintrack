import type { ComponentProps } from 'react';
import { Segmented } from '../motion/PillBar';

/** A switch with one small word above it. Screen readers get its fuller `label` instead. */
export function LabelledSwitch<T extends string>({ caption, ...rest }: { caption: string } & ComponentProps<typeof Segmented<T>>) {
  return (
    <span className="labelled">
      <span className="labelled__caption" aria-hidden="true">
        {caption}
      </span>
      <Segmented {...rest} />
    </span>
  );
}
