/** How many laps of ground track a map predicts: the choices both maps offer (0 hides it), and the default. */
export const TRACK_CHOICES: readonly number[] = [0, 1, 2, 3, 5];

export const parseTrackOrbits = (raw: unknown): number => (TRACK_CHOICES.includes(raw as number) ? (raw as number) : 2);
