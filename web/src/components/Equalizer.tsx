import { useSoundMotion } from '../lib/frame';
import { sound } from '../lib/sound';

/** Trois barres : les graves, les médiums et les aigus de ce qui joue vraiment. */
export function Equalizer() {
  const ref = useSoundMotion<HTMLSpanElement>((el) => {
    [sound.bass, sound.mid, sound.treble].forEach((level, i) => {
      (el.children[i] as HTMLElement).style.transform = `scaleY(${0.25 + 0.75 * level})`;
    });
  });
  return (
    <span className="eq" ref={ref}>
      <i />
      <i />
      <i />
    </span>
  );
}
