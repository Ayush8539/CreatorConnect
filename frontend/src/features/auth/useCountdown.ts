import { useEffect, useState } from "react";

export function useCountdown(initialSeconds = 0) {
  const [secondsLeft, setSecondsLeft] = useState(initialSeconds);

  useEffect(() => {
    if (secondsLeft <= 0) return;
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [secondsLeft]);

  return {
    secondsLeft,
    startCountdown: (seconds: number) => setSecondsLeft(Math.max(0, Math.ceil(seconds))),
    resetCountdown: () => setSecondsLeft(0),
  };
}
