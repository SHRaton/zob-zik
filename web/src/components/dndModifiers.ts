import type { Modifier } from '@dnd-kit/core';

/** Équivalent de @dnd-kit/modifiers restrictToVerticalAxis, sans dépendance en plus. */
export const restrictToVerticalAxis: Modifier = ({ transform }) => ({ ...transform, x: 0 });
