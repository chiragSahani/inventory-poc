import { useState, type ReactElement } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useSavedFlash } from "../../hooks/useSavedFlash";
import { HttpError } from "../../lib/http";
import { NOTIFICATIONS_KEY, NOTIFY_ROWS, saveNotifications, type DailySummary, type Notifications, type NotifyKey } from "../../lib/profile";
import type { Role } from "../../lib/auth";
import { Alert } from "../ui/Alert";
import { Badge } from "../ui/Badge";
import { Select } from "../ui/Select";
import { Switch } from "../ui/Switch";
import { SavedMark } from "./SavedMark";
import { SectionCard } from "./SectionCard";

interface NotificationsCardProps {
  role: Role;
  value: Notifications;
}

const SUMMARY: { value: DailySummary; label: string }[] = [
  { value: "off", label: "Off" },
  { value: "08:00", label: "8:00 am" },
  { value: "18:00", label: "6:00 pm" },
];

const head = "px-3 py-2 text-left t-subhead font-medium text-(--text-secondary)";

export function NotificationsCard({ role, value }: NotificationsCardProps): ReactElement {
  const client = useQueryClient();
  const [saved, flash] = useSavedFlash();
  const [problem, setProblem] = useState<string | null>(null);
  const showEmail = role === "admin";
  const rows = NOTIFY_ROWS.filter((r) => (r.roles as readonly Role[]).includes(role));

  // The switch moves at once; if the server says no, it moves back and says why.
  const save = useMutation({
    mutationFn: saveNotifications,
    onMutate: async (change) => {
      setProblem(null);
      await client.cancelQueries({ queryKey: NOTIFICATIONS_KEY });
      const before = client.getQueryData<Notifications>(NOTIFICATIONS_KEY);
      if (before) client.setQueryData<Notifications>(NOTIFICATIONS_KEY, { inApp: { ...before.inApp, ...change.inApp }, dailySummary: change.dailySummary ?? before.dailySummary });
      return { before };
    },
    onError: (err, _change, ctx) => {
      if (ctx?.before) client.setQueryData(NOTIFICATIONS_KEY, ctx.before);
      setProblem(err instanceof HttpError ? err.message : "Couldn't save that. Please try again.");
    },
    onSuccess: (_data, change) => flash(change.dailySummary ? "summary" : Object.keys(change.inApp ?? {})[0] ?? ""),
  });

  const columns = showEmail ? 4 : 3;
  return (
    <SectionCard id="notifications" title="Notifications" description="Choose what shows up in the app. Changes save as you make them.">
      {problem ? <Alert bare message={problem} /> : null}
      <div className={`overflow-x-auto ${problem ? "mt-4" : ""}`}>
        <table className="w-full min-w-[520px] border-collapse">
          <caption className="sr-only">Notification choices</caption>
          <thead>
            <tr className="border-b border-(--border-subtle)">
              <th scope="col" className={head}>
                What
              </th>
              <th scope="col" className={`${head} text-center`}>
                In app
              </th>
              <th scope="col" className={`${head} text-center`}>
                WhatsApp <Badge>Coming soon</Badge>
              </th>
              {showEmail ? (
                <th scope="col" className={`${head} text-center`}>
                  Email <Badge>Coming soon</Badge>
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key} className="border-b border-(--border-subtle) last:border-b-0">
                <th scope="row" className="px-3 py-3 text-left font-normal">
                  <span className="block t-callout font-semibold text-(--text-primary)">{r.label}</span>
                  <span className="block t-footnote text-(--text-secondary)">{r.note}</span>
                </th>
                <td className="px-3 py-3 text-center">
                  <span className="inline-flex items-center gap-2">
                    <Switch label={`${r.label}, in the app`} checked={value.inApp[r.key as NotifyKey]} onChange={(on) => save.mutate({ inApp: { [r.key]: on } })} />
                    <span className="inline-block w-14 text-left">
                      <SavedMark show={saved === r.key} />
                    </span>
                  </span>
                </td>
                <td className="px-3 py-3 text-center">
                  <Switch label={`${r.label}, on WhatsApp (not available yet)`} checked={false} disabled onChange={() => undefined} />
                </td>
                {showEmail ? (
                  <td className="px-3 py-3 text-center">
                    <Switch label={`${r.label}, by email (not available yet)`} checked={false} disabled onChange={() => undefined} />
                  </td>
                ) : null}
              </tr>
            ))}
            {rows.length === 0 ? (
              <tr>
                <td colSpan={columns} className="px-3 py-6 t-callout text-(--text-secondary)">
                  Nothing to choose for your role yet.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
      <div className="mt-4 flex flex-wrap items-end gap-3 border-t border-(--border-subtle) pt-4">
        <Select
          label="Daily summary at"
          className="w-48"
          value={value.dailySummary}
          options={SUMMARY}
          onChange={(v) => save.mutate({ dailySummary: v === "08:00" || v === "18:00" ? v : "off" })}
          hint="One message with what needs doing."
        />
        <SavedMark show={saved === "summary"} />
      </div>
    </SectionCard>
  );
}
