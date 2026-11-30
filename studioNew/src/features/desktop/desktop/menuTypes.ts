/**
 * Context-menu row definition.
 *
 * Lives in its own module rather than inside the component: an SFC's `<script setup>` cannot export
 * a type, and the shell needs the same type when it builds its entry lists.
 */
export interface MenuEntry {
  id: string
  label: string
  disabled?: boolean
  danger?: boolean
  /** Renders a divider above this row. */
  divider?: boolean
  /** Renders a non-interactive group label above this row. */
  groupLabel?: string
  /** Optional right-aligned hint, e.g. `15/15`. */
  hint?: string
  /** One or more SVG path `d` values, rendered as a 14px stroke icon. */
  icon?: readonly string[]
}
