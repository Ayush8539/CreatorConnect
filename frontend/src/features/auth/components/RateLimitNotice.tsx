import { InlineAlert } from "@/shared/components/ui/Feedback";

interface RateLimitNoticeProps {
  secondsLeft: number;
  message?: string;
}

export function RateLimitNotice({
  secondsLeft,
  message = "Too many attempts right now.",
}: RateLimitNoticeProps) {
  if (secondsLeft <= 0) return null;

  return (
    <InlineAlert
      tone="warning"
      title={message}
      description={`Please wait ${secondsLeft}s before trying again.`}
    />
  );
}
