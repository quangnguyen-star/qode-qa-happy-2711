import {
  AlertCircle,
  AlertTriangle,
  ArrowLeftRight,
  Bell,
  Bold,
  Check,
  CheckCheck,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  CircleHelp,
  Copy,
  Flag,
  Image as ImageGlyph,
  Info,
  Italic,
  Link,
  List,
  ListChecks,
  Lock,
  LogOut,
  Maximize2,
  Menu,
  Minimize2,
  MoreHorizontal,
  Network,
  Palette,
  Pencil,
  Plus,
  Search,
  Send,
  Share2,
  Shield,
  Trash2,
  TrendingUp,
  Upload,
  User,
  Users,
  X,
  createLucideIcon,
  type LucideIcon,
  type LucideProps,
} from "lucide-react";
import { cn } from "@/lib/utils";

// Board and Timeline are drawn with the shapes the rail already uses for them rather than a named lucide glyph.
const ViewKanban = createLucideIcon("view-kanban", [
  ["rect", { x: "3", y: "4", width: "5", height: "16", rx: "1.5", key: "left" }],
  ["rect", { x: "10", y: "4", width: "5", height: "11", rx: "1.5", key: "middle" }],
  ["rect", { x: "17", y: "4", width: "4", height: "7", rx: "1.5", key: "right" }],
]);
const ViewTimeline = createLucideIcon("view-timeline", [["path", { d: "M4 6h9M8 12h12M4 18h7", key: "bars" }]]);

// The design draws its icons with the Material Symbols font; this is that glyph list (gap report section 0) mapped
// to lucide, so a screen ported from the design keeps the glyph name it was drawn with.
const GLYPHS = {
  done_all: CheckCheck,
  menu: Menu,
  close: X,
  checklist: ListChecks,
  view_kanban: ViewKanban,
  view_timeline: ViewTimeline,
  trending_up: TrendingUp,
  group: Users,
  hub: Network,
  help: CircleHelp,
  palette: Palette,
  notifications: Bell,
  logout: LogOut,
  keyboard_arrow_up: ChevronUp,
  keyboard_arrow_down: ChevronDown,
  more_horiz: MoreHorizontal,
  edit: Pencil,
  share: Share2,
  delete: Trash2,
  add: Plus,
  check: Check,
  flag: Flag,
  swap_horiz: ArrowLeftRight,
  chevron_left: ChevronLeft,
  chevron_right: ChevronRight,
  search: Search,
  person: User,
  shield: Shield,
  lock: Lock,
  warning: AlertTriangle,
  content_copy: Copy,
  upload: Upload,
  image: ImageGlyph,
  send: Send,
  check_circle: CheckCircle2,
  error: AlertCircle,
  info: Info,
  format_bold: Bold,
  format_italic: Italic,
  link: Link,
  format_list_bulleted: List,
  open_in_full: Maximize2,
  close_fullscreen: Minimize2,
} as const satisfies Record<string, LucideIcon>;

export type IconName = keyof typeof GLYPHS;
export const ICON_NAMES = Object.keys(GLYPHS) as IconName[];

// Only glyphs that are one closed shape read as the design's FILL 1 when painted. Strokes drawn inside a filled
// circle (info, help, check_circle) or open polylines (checklist, done_all) would blur, so those get a heavier
// stroke instead.
const PAINTABLE: ReadonlySet<IconName> = new Set<IconName>(["flag", "notifications", "person", "shield"]);

export interface IconProps extends Omit<LucideProps, "ref" | "name" | "size"> {
  name: IconName;
  /** The design's FILL 1 state: the active rail item, a set priority flag. */
  filled?: boolean;
  size?: number;
}

// Decorative by default: the control that holds the icon carries the accessible name.
export function Icon({ name, filled = false, size = 20, strokeWidth, className, ...props }: IconProps) {
  const Glyph = GLYPHS[name];
  const painted = filled && PAINTABLE.has(name);
  return (
    <Glyph
      aria-hidden="true"
      focusable="false"
      data-icon={name}
      size={size}
      fill={painted ? "currentColor" : "none"}
      strokeWidth={strokeWidth ?? (filled && !painted ? 2.5 : 2)}
      className={cn("shrink-0", className)}
      {...props}
    />
  );
}
