import type { ReactElement } from "react";
import logo from "../assets/Brand/accretion-industries-logo.png";

// The one place the logo file is named: swap assets/Brand/accretion-industries-logo.png
// (or this import, for an SVG) and every screen follows. Never recoloured or put on a plate.
export function BrandLogo({ className = "h-9 w-auto" }: { className?: string }): ReactElement {
  return <img src={logo} alt="Accretion Industries" className={className} />;
}
