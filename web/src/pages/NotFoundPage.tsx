import type { ReactElement } from "react";
import { useNavigate } from "react-router-dom";
import { homeFor } from "../lib/auth";
import { Button } from "../components/ui/Button";
import { EmptyState } from "../components/ui/EmptyState";

export function NotFoundPage(): ReactElement {
  const navigate = useNavigate();
  return (
    <main id="main" tabIndex={-1} className="mx-auto w-full max-w-(--content-max) px-4 pt-6 pb-12 min-[900px]:px-6 min-[900px]:pt-8">
      <h1 className="m-0 t-title text-(--text-primary)">Page not found</h1>
      <EmptyState icon="search" title="We can't find that page" text="The link may be old or mistyped. Use the menu, or go back to where you started." primary={<Button onClick={() => navigate(homeFor())}>Go to home</Button>} />
    </main>
  );
}
