import type { ReactElement } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUUpLeft,
  ArrowUp,
  Barcode,
  Bell,
  Camera,
  CaretRight,
  Check,
  ClipboardText,
  ClockCounterClockwise,
  Command,
  Copy,
  DotsThree,
  DownloadSimple,
  Envelope,
  FileText,
  Keyboard,
  Lightning,
  List,
  MagnifyingGlass,
  Minus,
  Package,
  PencilSimple,
  Plus,
  Printer,
  Question,
  Receipt,
  SidebarSimple,
  SignOut,
  SlidersHorizontal,
  SquaresFour,
  Storefront,
  Table,
  ChartBar,
  Trash,
  UploadSimple,
  User,
  UsersThree,
  Warning,
  WarningDiamond,
  X,
  type Icon as PhosphorIcon,
  ShoppingCartSimple,
  ShareNetwork,
} from "@phosphor-icons/react";

// Phosphor, regular weight; the current page's icon uses the fill weight. Names stay ours so a screen
// never mentions the library, and swapping the set means editing this one table.
const icons = {
  dashboard: SquaresFour,
  scan: Barcode,
  requests: ClipboardText,
  parts: Package,
  lowStock: WarningDiamond,
  invoices: Receipt,
  users: UsersThree,
  plus: Plus,
  check: Check,
  alert: Warning,
  arrowRight: ArrowRight,
  arrowUp: ArrowUp,
  arrowDown: ArrowDown,
  arrowLeft: ArrowLeft,
  signOut: SignOut,
  close: X,
  minus: Minus,
  camera: Camera,
  keyboard: Keyboard,
  flash: Lightning,
  undo: ArrowUUpLeft,
  copy: Copy,
  search: MagnifyingGlass,
  account: User,
  mail: Envelope,
  sidebar: SidebarSimple,
  menu: List,
  vendors: Storefront,
  orders: ShoppingCartSimple,
  share: ShareNetwork,
  printer: Printer,
  upload: UploadSimple,
  download: DownloadSimple,
  more: DotsThree,
  chevronRight: CaretRight,
  file: FileText,
  trash: Trash,
  edit: PencilSimple,
  history: ClockCounterClockwise,
  sliders: SlidersHorizontal,
  bell: Bell,
  help: Question,
  command: Command,
  table: Table,
  chart: ChartBar,
} as const satisfies Record<string, PhosphorIcon>;

export type IconName = keyof typeof icons;

interface IconProps {
  name: IconName;
  size?: number;
  className?: string;
  /** The fill weight, for the current page. */
  filled?: boolean;
}

export function Icon({ name, size = 24, className, filled = false }: IconProps): ReactElement {
  const Glyph = icons[name];
  return <Glyph size={size} weight={filled ? "fill" : "regular"} aria-hidden="true" className={`shrink-0 ${className ?? ""}`} />;
}
