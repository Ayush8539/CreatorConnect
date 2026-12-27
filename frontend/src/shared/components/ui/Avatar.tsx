import { cn } from "@/shared/lib/cn";

const AVATAR_GRADIENTS = [
  "from-[#C8F04D] to-[#74A11B] text-[#0B0C09]",
  "from-[#D9E8B5] to-[#5B7A27] text-[#0B0C09]",
  "from-[#DCE6F5] to-[#3B6EA8] text-[#0B0C09]",
  "from-[#F4E3C1] to-[#9A6D1F] text-[#0B0C09]",
  "from-[#E6DDF7] to-[#6B4BB0] text-[#0B0C09]",
  "from-[#E5E7DD] to-[#595D4D] text-[#0B0C09]",
];

function hashSeed(seed: string): number {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return hash;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return (parts[0] ?? "?").slice(0, 2).toUpperCase();
  const first = parts[0]?.[0] ?? "";
  const last = parts[parts.length - 1]?.[0] ?? "";
  return `${first}${last}`.toUpperCase();
}

export interface AvatarProps {
  name: string;
  src?: string | null;
  size?: "xs" | "sm" | "md" | "lg";
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps["size"]>, string> = {
  xs: "h-6 w-6 text-[10px]",
  sm: "h-8 w-8 text-xs",
  md: "h-10 w-10 text-xs",
  lg: "h-14 w-14 text-base",
};

export function Avatar({ name, src, size = "md", className }: AvatarProps) {
  const gradient = AVATAR_GRADIENTS[hashSeed(name) % AVATAR_GRADIENTS.length];

  if (src) {
    return (
      <img
        src={src}
        alt={name}
        className={cn(
          "shrink-0 rounded-full border border-border object-cover",
          SIZE_CLASSES[size],
          className,
        )}
      />
    );
  }

  return (
    <span
      role="img"
      aria-label={name}
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full border border-border bg-gradient-to-br font-mono font-semibold select-none",
        gradient,
        SIZE_CLASSES[size],
        className,
      )}
    >
      {getInitials(name)}
    </span>
  );
}

export interface AvatarItem {
  id: string;
  name: string;
  src?: string | null;
}

export function AvatarStack({
  items,
  max = 4,
  size = "sm",
}: {
  items: AvatarItem[];
  max?: number;
  size?: "xs" | "sm" | "md";
}) {
  const visible = items.slice(0, max);
  const overflow = Math.max(0, items.length - visible.length);

  return (
    <div className="flex items-center -space-x-2">
      {visible.map((item) => (
        <Avatar
          key={item.id}
          name={item.name}
          src={item.src}
          size={size}
          className="ring-2 ring-surface"
        />
      ))}
      {overflow > 0 ? (
        <span
          className={cn(
            "inline-flex items-center justify-center rounded-full border border-border bg-surface-muted font-mono font-medium text-text-secondary ring-2 ring-surface",
            SIZE_CLASSES[size],
          )}
        >
          +{overflow}
        </span>
      ) : null}
    </div>
  );
}
