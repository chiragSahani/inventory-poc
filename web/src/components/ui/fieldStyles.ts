// One look for a focused field: a single blue border and a soft halo, no outline and no gap.
// The blue is the focus colour (5:1 on white), so the field stays easy to see for everyone.
export const FIELD_FOCUS =
  "outline-none transition-[border-color,box-shadow] duration-(--motion-fast) ease-(--ease-ui) focus-visible:border-(--focus-ring) focus-visible:shadow-[0_0_0_3px_color-mix(in_srgb,var(--focus-ring)_22%,transparent)]";
