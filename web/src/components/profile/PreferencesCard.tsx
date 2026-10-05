import { useState, type ReactElement, type ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useSavedFlash } from "../../hooks/useSavedFlash";
import { HttpError } from "../../lib/http";
import { PROFILE_KEY, saveProfile, type Preferences, type Profile } from "../../lib/profile";
import { Alert } from "../ui/Alert";
import { SegmentedControl } from "../ui/SegmentedControl";
import { Select } from "../ui/Select";
import { Switch } from "../ui/Switch";
import { SavedMark } from "./SavedMark";
import { SectionCard } from "./SectionCard";

interface PreferencesCardProps {
  value: Preferences;
}

function Row({ label, note, saved, children }: { label: string; note?: string; saved: boolean; children: ReactNode }): ReactElement {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-(--border-subtle) py-3 last:border-b-0">
      <div className="min-w-0 flex-1 basis-56">
        <p className="m-0 t-callout font-semibold text-(--text-primary)">{label}</p>
        {note ? <p className="m-0 t-footnote text-(--text-secondary)">{note}</p> : null}
      </div>
      <div className="flex items-center gap-2">
        {children}
        <span className="inline-block w-14">
          <SavedMark show={saved} />
        </span>
      </div>
    </div>
  );
}

export function PreferencesCard({ value }: PreferencesCardProps): ReactElement {
  const client = useQueryClient();
  const [saved, flash] = useSavedFlash();
  const [problem, setProblem] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: (change: Partial<Preferences>) => saveProfile({ preferences: change }),
    onMutate: async (change) => {
      setProblem(null);
      await client.cancelQueries({ queryKey: PROFILE_KEY });
      const before = client.getQueryData<Profile>(PROFILE_KEY);
      if (before) client.setQueryData<Profile>(PROFILE_KEY, { ...before, preferences: { ...before.preferences, ...change } });
      return { before };
    },
    onError: (err, _change, ctx) => {
      if (ctx?.before) client.setQueryData(PROFILE_KEY, ctx.before);
      setProblem(err instanceof HttpError ? err.message : "Couldn't save that. Please try again.");
    },
    onSuccess: (_data, change) => flash(Object.keys(change)[0] ?? ""),
  });
  const set = <K extends keyof Preferences>(key: K, v: Preferences[K]): void => save.mutate({ [key]: v });

  return (
    <SectionCard id="preferences" title="Preferences" description="How the app looks and behaves for you. Changes save as you make them.">
      {problem ? <Alert bare message={problem} /> : null}
      <div className={problem ? "mt-4" : ""}>
        <Row label="Language" saved={false}>
          <Select
            label="Language"
            className="w-52 [&>label]:sr-only"
            value="en"
            options={[
              { value: "en", label: "English" },
              { value: "hi", label: "Hindi (coming soon)", disabled: true },
            ]}
            onChange={() => undefined}
          />
        </Row>
        <Row label="Number format" saved={saved === "numberFormat"}>
          <Select
            label="Number format"
            className="w-52 [&>label]:sr-only"
            value={value.numberFormat}
            options={[
              { value: "indian", label: "Indian (1,24,800)" },
              { value: "international", label: "International (124,800)" },
            ]}
            onChange={(v) => set("numberFormat", v === "international" ? "international" : "indian")}
          />
        </Row>
        <Row label="Default scan mode" note="What the Scan page starts in." saved={saved === "scanMode"}>
          <SegmentedControl
            label="Default scan mode"
            value={value.scanMode}
            onChange={(v) => set("scanMode", v)}
            options={[
              { value: "issue", label: "Issue" },
              { value: "receive", label: "Receive" },
            ]}
          />
        </Row>
        <Row label="Sound on scan" saved={saved === "sound"}>
          <Switch label="Sound on scan" checked={value.sound} onChange={(on) => set("sound", on)} />
        </Row>
        <Row label="Sidebar" saved={saved === "sidebar"}>
          <Select
            label="Sidebar"
            className="w-52 [&>label]:sr-only"
            value={value.sidebar}
            options={[
              { value: "remember", label: "Remember last state" },
              { value: "expanded", label: "Always expanded" },
              { value: "collapsed", label: "Always collapsed" },
            ]}
            onChange={(v) => set("sidebar", v === "expanded" || v === "collapsed" ? v : "remember")}
          />
        </Row>
        <Row label="Table density" note="Rows are 52px tall when comfortable, 44px when compact." saved={saved === "density"}>
          <SegmentedControl
            label="Table density"
            value={value.density}
            onChange={(v) => set("density", v)}
            options={[
              { value: "comfortable", label: "Comfortable" },
              { value: "compact", label: "Compact" },
            ]}
          />
        </Row>
      </div>
    </SectionCard>
  );
}
