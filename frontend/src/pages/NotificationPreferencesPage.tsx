import { ArrowLeft, Bell, Lock, Save } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";

import {
  getNotificationPreferences,
  updateNotificationPreferences,
  type NotificationPreferenceItem,
} from "@/features/notifications";
import { Badge } from "@/shared/components/ui/Badge";
import { Button } from "@/shared/components/ui/Button";
import { Card } from "@/shared/components/ui/Card";
import { InlineAlert, Spinner } from "@/shared/components/ui/Feedback";
import { SwitchField } from "@/shared/components/ui/Inputs";
import { AppLayout } from "@/shared/layouts/AppLayout";

export function NotificationPreferencesPage() {
  const [items, setItems] = useState<NotificationPreferenceItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);

  const loadPreferences = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getNotificationPreferences();
      setItems(res.items);
      setDirty(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load notification preferences.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPreferences();
  }, [loadPreferences]);

  const grouped = useMemo(() => {
    const map = new Map<string, NotificationPreferenceItem[]>();
    for (const item of items) {
      const existing = map.get(item.category) ?? [];
      existing.push(item);
      map.set(item.category, existing);
    }
    return Array.from(map.entries());
  }, [items]);

  const updateToggle = (type: string, field: "in_app" | "email", value: boolean) => {
    setItems((prev) =>
      prev.map((item) => {
        if (item.type !== type) return item;
        if (field === "email" && item.email_locked) return item;
        return { ...item, [field]: value };
      }),
    );
    setDirty(true);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const payload = items.map((item) => ({
        type: item.type,
        in_app: item.in_app,
        email: item.email_locked ? true : item.email,
      }));
      const res = await updateNotificationPreferences(payload);
      setItems(res.items);
      setDirty(false);
      toast.success("Notification preferences saved.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save preferences.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppLayout
      title="Notification Preferences"
      description="Choose which updates appear inside CreatorConnect and which arrive by email."
      primaryAction={
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="secondary" size="sm">
            <Link to="/notifications">
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Back to inbox
            </Link>
          </Button>
          <Button
            size="sm"
            disabled={!dirty || saving || loading}
            onClick={() => void handleSave()}
          >
            <Save className="h-4 w-4" aria-hidden="true" />
            {saving ? "Saving..." : "Save preferences"}
          </Button>
        </div>
      }
    >
      {loading ? (
        <div className="flex items-center justify-center py-16">
          <Spinner size="lg" label="Loading notification preferences" />
        </div>
      ) : error ? (
        <InlineAlert tone="danger" title="Could not load preferences" description={error} />
      ) : (
        <div className="space-y-6">
          <InlineAlert
            tone="info"
            title="Mandatory security emails"
            description="Password changes, resets, and new-login alerts always send an email to protect your account. Digest workspace events are grouped into one daily email."
          />

          {grouped.map(([category, categoryItems]) => (
            <Card key={category} className="space-y-4">
              <div className="flex items-center gap-2 border-b border-border pb-3">
                <Bell className="h-4 w-4 text-accent-text" aria-hidden="true" />
                <h2 className="text-base font-semibold text-text-primary">{category}</h2>
              </div>

              <div className="divide-y divide-border">
                {categoryItems.map((item) => (
                  <div
                    key={item.type}
                    className="grid gap-4 py-4 first:pt-0 last:pb-0 md:grid-cols-[minmax(0,1fr)_180px_220px] md:items-center"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-medium text-text-primary">{item.label}</p>
                        {item.email_mode === "digest" ? (
                          <Badge tone="info">Daily digest</Badge>
                        ) : null}
                        {item.email_locked ? (
                          <Badge tone="warning">
                            <Lock className="mr-1 h-3 w-3" aria-hidden="true" />
                            Always on (security)
                          </Badge>
                        ) : null}
                      </div>
                      <p className="mt-0.5 text-xs text-text-secondary">{item.description}</p>
                    </div>

                    <div className="rounded-lg border border-border bg-surface-muted/40 px-3 py-2">
                      <SwitchField
                        label="In-app"
                        checked={item.in_app}
                        onCheckedChange={(checked) => updateToggle(item.type, "in_app", checked)}
                      />
                    </div>

                    <div className="rounded-lg border border-border bg-surface-muted/40 px-3 py-2">
                      <SwitchField
                        label={item.email_locked ? "Email (locked)" : "Email"}
                        checked={item.email_locked ? true : item.email}
                        disabled={item.email_locked}
                        onCheckedChange={(checked) => updateToggle(item.type, "email", checked)}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          ))}

          <div className="flex items-center justify-end gap-3 pb-4">
            <Button
              variant="secondary"
              size="sm"
              disabled={!dirty || saving}
              onClick={() => void loadPreferences()}
            >
              Reset changes
            </Button>
            <Button size="sm" disabled={!dirty || saving} onClick={() => void handleSave()}>
              <Save className="h-4 w-4" aria-hidden="true" />
              {saving ? "Saving..." : "Save preferences"}
            </Button>
          </div>
        </div>
      )}
    </AppLayout>
  );
}

export default NotificationPreferencesPage;
