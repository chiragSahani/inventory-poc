import { useEffect, useState } from "react";

const supported = (): boolean =>
  typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia && !!navigator.mediaDevices.enumerateDevices;

// null while unknown, then whether the device reports a camera. Labels stay hidden until permission,
// but the device kinds are listed without asking.
export function useHasCamera(): boolean | null {
  const [has, setHas] = useState<boolean | null>(() => (supported() ? null : false));
  useEffect(() => {
    if (!supported()) return;
    void navigator.mediaDevices
      .enumerateDevices()
      .then((devices) => setHas(devices.some((d) => d.kind === "videoinput")))
      .catch(() => setHas(false));
  }, []);
  return has;
}
