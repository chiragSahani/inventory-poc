import type { ReactElement } from "react";
import logo from "../assets/Brand/accretion-industries-logo.png";

// The one place the logo file is named: swap assets/Brand/accretion-industries-logo.png
// (or this import, for an SVG) and every screen follows. Never recoloured or put on a plate.
export function BrandLogo({ className = "h-9 w-auto" }: { className?: string }): ReactElement {
  return <img src={logo} alt="Accretion Industries" className={className} />;
}

// Just the red triangle, cropped from the logo file, for the collapsed sidebar. Decorative: the link around it is named.
export function BrandMark({ className = "size-8" }: { className?: string }): ReactElement {
  return (
    <span aria-hidden="true" className={`block shrink-0 overflow-hidden ${className}`}>
      <img src={logo} alt="" className="-mt-[5px] -ml-[5px] block h-auto w-[170px] max-w-none" />
    </span>
  );
}
