// Primitives of every Makola design language (UI_UX §6). Theme tokens come from
// "@makola/ui/tokens/*.css"; the components read the --ui-* contract (UI_UX §6.1).
export { Button, IconButton } from "./components/Button";
export type { ButtonProps, ButtonSize, ButtonVariant, IconButtonProps } from "./components/Button";
export { Field, Input, Select, Textarea } from "./components/Field";
export { PasswordInput } from "./components/PasswordInput";
export type { FieldProps, InputProps, SelectProps, TextareaProps } from "./components/Field";
export { Chip, OptionGroup, OptionTile, SegmentedControl, Switch } from "./components/Choice";
export type {
  ChipProps,
  OptionGroupProps,
  OptionTileProps,
  SegmentedControlProps,
  SegmentOption,
  SwitchProps,
} from "./components/Choice";
export { ConfirmDialog, Dialog } from "./components/Dialog";
export { useHoldPageScroll } from "./lib/page-scroll";
export type { ConfirmDialogProps, DialogProps } from "./components/Dialog";
export { Menu } from "./components/Menu";
export { Reveal } from "./components/Reveal";
export { SmoothSelects } from "./components/SmoothSelects";
export { useExiting, useKept, usePresence } from "./lib/presence";
export type { MenuEntry, MenuProps } from "./components/Menu";
export { EmptyState, Notice, Spinner, ToastProvider, useToast } from "./components/Feedback";
export type { EmptyStateProps, NoticeProps, SpinnerProps, Tone } from "./components/Feedback";
export { Badge, Money, Panel, QuantityStepper, Table, Tag } from "./components/Display";
export type {
  BadgeProps,
  BadgeTone,
  MoneyProps,
  PanelProps,
  QuantityStepperProps,
  TableProps,
} from "./components/Display";
