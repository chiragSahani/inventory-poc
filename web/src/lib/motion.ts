import gsap from "gsap";

export const EASE = {
  out: "power3.out",
  inOut: "power3.inOut",
  pop: "back.out(1.7)",
};

const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function intro(root: HTMLElement) {
  const tl = gsap.timeline({ defaults: { ease: EASE.out } });
  if (reduced()) return tl.from(root.querySelectorAll("[data-intro]"), { autoAlpha: 0, duration: 0.2 });
  tl.from(root.querySelector("[data-icon]"), {
    scale: 0.6,
    autoAlpha: 0,
    duration: 0.6,
    ease: EASE.pop,
  }).from(
    root.querySelectorAll("[data-intro]"),
    { y: 10, autoAlpha: 0, duration: 0.5, stagger: 0.06 },
    "-=0.35",
  );
  return tl;
}

export function shake(el: HTMLElement) {
  if (reduced()) return gsap.timeline();
  return gsap
    .timeline()
    .to(el, { keyframes: { x: [0, -10, 9, -7, 5, -3, 0], easeEach: "sine.inOut" }, duration: 0.5 });
}

export function revealMessage(el: HTMLElement) {
  return gsap.fromTo(
    el,
    { height: 0, autoAlpha: 0 },
    { height: "auto", autoAlpha: 1, duration: reduced() ? 0 : 0.3, ease: EASE.out },
  );
}

export function push(from: HTMLElement, to: HTMLElement, dir: 1 | -1 = 1) {
  const d = reduced() ? 0 : 0.45;
  return gsap
    .timeline({ defaults: { duration: d, ease: EASE.inOut } })
    .to(from, { x: -40 * dir, autoAlpha: 0 })
    .fromTo(to, { x: 40 * dir, autoAlpha: 0 }, { x: 0, autoAlpha: 1 }, "<0.1");
}

export function codeBoxesIn(boxes: HTMLElement[]) {
  return gsap.from(boxes, {
    y: 8,
    autoAlpha: 0,
    duration: reduced() ? 0 : 0.35,
    stagger: 0.04,
    ease: EASE.out,
  });
}
export function digitPop(box: HTMLElement) {
  if (reduced()) return gsap.timeline();
  return gsap.fromTo(box, { scale: 0.9 }, { scale: 1, duration: 0.25, ease: "back.out(3)" });
}

export function success(circle: HTMLElement, check: SVGPathElement) {
  const len = check.getTotalLength();
  gsap.set(check, { strokeDasharray: len, strokeDashoffset: len });
  if (reduced()) return gsap.set(check, { strokeDashoffset: 0 });
  return gsap
    .timeline()
    .from(circle, { scale: 0, duration: 0.45, ease: EASE.pop })
    .to(check, { strokeDashoffset: 0, duration: 0.4, ease: "power2.out" }, "-=0.1");
}
