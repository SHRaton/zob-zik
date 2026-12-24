import { Component, createRef, type ReactNode } from 'react';
import { effects } from '../lib/effects';

interface Props {
  /** Identifiants des éléments, dans l'ordre. Chacun doit porter le sien dans l'attribut `data-key`. */
  ids: string[];
  className?: string;
  /** Liste qu'on fait défiler : ce qui change au-dessus de l'écran ne bouge pas ce qu'on est en train de lire. */
  keepPlace?: boolean;
  children: ReactNode;
}

interface Row {
  el: HTMLElement;
  /** Position dans la liste, en pixels. */
  top: number;
  onScreen: boolean;
}

interface Snapshot {
  rows: Map<string, Row>;
  height: number;
  /** Faux : la liste change sans animation. */
  animated: boolean;
}

const EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)';

/**
 * Anime une liste : ce qui arrive glisse en place, ce qui part s'efface, le reste se décale en douceur.
 * (Composant classe : seul getSnapshotBeforeUpdate permet de relever les positions juste avant la mise à jour.)
 */
export class ListMotion extends Component<Props, object, Snapshot | null> {
  private readonly box = createRef<HTMLDivElement>();

  private measure(): Map<string, Row> {
    const box = this.box.current!;
    const origin = box.getBoundingClientRect().top;
    const rows = new Map<string, Row>();
    for (const el of box.children) {
      if (!(el instanceof HTMLElement) || !el.dataset.key) continue;
      const rect = el.getBoundingClientRect();
      rows.set(el.dataset.key, { el, top: rect.top - origin, onScreen: rect.bottom > 0 && rect.top < window.innerHeight });
    }
    return rows;
  }

  /** Le haut de la liste est hors de l'écran, et tout ce qu'on voit s'est décalé d'un bloc : on défile d'autant. */
  private keepPlace(before: Map<string, Row>, after: Map<string, Row>): void {
    const visible = [...before].filter(([, row]) => row.onScreen);
    const [first] = before.values();
    if (!first || first.onScreen || visible.length === 0) return;
    const shiftOf = ([key, { top }]: [string, Row]) => top - (after.get(key)?.top ?? NaN);
    const shift = shiftOf(visible[0]!);
    if (!shift || Math.abs(shift - shiftOf(visible.at(-1)!)) > 1) return;
    this.box.current!.closest('.main')!.scrollTop -= shift;
    for (const row of before.values()) row.top -= shift;
  }

  override getSnapshotBeforeUpdate(prev: Props): Snapshot | null {
    if (prev.ids.join() === this.props.ids.join()) return null;
    const animated = !document.hidden && !effects.calm;
    if (!animated && !this.props.keepPlace) return null;
    // Titre déplacé à la main : la liste suit déjà la souris.
    if (this.box.current!.querySelector('.dragging')) return null;
    return { rows: this.measure(), height: this.box.current!.offsetHeight, animated };
  }

  override componentDidUpdate(_props: Props, _state: object, before: Snapshot | null): void {
    if (!before) return;
    const box = this.box.current!;
    for (const el of [box, ...[...before.rows.values()].map((row) => row.el)]) el.getAnimations().forEach((a) => a.cancel());
    const after = this.measure();
    if (this.props.keepPlace) this.keepPlace(before.rows, after);
    if (!before.animated) return;
    const leaving = [...before.rows].filter(([key, row]) => row.onScreen && !after.has(key));
    // Ce qui part s'efface d'abord, puis le reste prend la place : les textes ne se chevauchent pas.
    const wait = leaving.length > 0 ? 100 : 0;
    const move: KeyframeAnimationOptions = { duration: 360, easing: EASE, delay: wait, fill: 'backwards' };

    // Le cadre change de taille avec le mouvement, pas d'un coup.
    const height = box.offsetHeight;
    if (before.height > 0 && before.height !== height) {
      box.animate([{ height: `${before.height}px` }, { height: `${height}px` }], move);
    }

    let arrivals = 0;
    for (const [key, { el, top, onScreen }] of after) {
      const old = before.rows.get(key);
      if (!onScreen && !old?.onScreen) continue;
      if (!old) {
        el.animate(
          [
            { opacity: 0, transform: 'translateY(-16px) scale(0.97)' },
            { opacity: 1, transform: 'none' },
          ],
          { duration: 420, easing: EASE, delay: wait + 40 * arrivals++, fill: 'backwards' },
        );
      } else if (Math.abs(old.top - top) > 1) {
        el.animate([{ transform: `translateY(${old.top - top}px)` }, { transform: 'none' }], move);
      }
    }

    // React a déjà retiré les éléments partis : on en fait disparaître une copie, à leur ancienne place.
    for (const [, { el, top }] of leaving) {
      const ghost = el.cloneNode(true) as HTMLElement;
      delete ghost.dataset.key;
      ghost.inert = true;
      Object.assign(ghost.style, { position: 'absolute', top: `${top}px`, left: 0, right: 0, transform: 'none' });
      box.append(ghost);
      const leave = ghost.animate([{ opacity: 1 }, { opacity: 0, transform: 'translateX(-32px)' }], {
        duration: 180,
        easing: 'ease-out',
        fill: 'forwards',
      });
      leave.onfinish = () => ghost.remove();
    }
  }

  override render() {
    return (
      <div className={`list-motion ${this.props.className ?? ''}`} ref={this.box}>
        {this.props.children}
      </div>
    );
  }
}
