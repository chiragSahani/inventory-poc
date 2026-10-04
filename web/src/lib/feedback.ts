// A short beep and a brief vibration when a movement is saved. Both are best-effort.
export function confirmFeedback(): void {
  try {
    navigator.vibrate?.(50);
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    osc.frequency.value = 880;
    osc.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.08);
    osc.onended = () => void ctx.close();
  } catch {
    // No audio or vibration support: nothing to do.
  }
}
