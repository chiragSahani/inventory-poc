// One look for a field: a light grey edge, a little darker on hover, and when focused a single ink border with a soft grey halo.
// The focus colour is near-black ink (14:1 on white), so the field stays easy to see for everyone.
export const FIELD_FOCUS =
  "outline-none transition-[border-color,box-shadow] duration-(--motion-fast) ease-(--ease-ui) hover:border-(--text-tertiary) focus-visible:border-(--focus-ring) focus-visible:shadow-[0_0_0_3px_var(--focus-halo)]";
