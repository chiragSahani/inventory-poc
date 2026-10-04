declare module "bwip-js" {
  interface SvgOptions {
    bcid: string;
    text: string;
    height?: number;
    includetext?: boolean;
    textxalign?: "left" | "center" | "right";
    textsize?: number;
    scale?: number;
  }
  const bwipjs: { toSVG(options: SvgOptions): string };
  export default bwipjs;
}
