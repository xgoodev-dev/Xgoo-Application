import { useMemo } from "react";
import { ImageIcon, X } from "lucide-react";
import { resolvePublicObjectUrl, type WhatsAppTemplate } from "@shared/whatsapp";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { WhatsAppHeaderImageUpload } from "@/components/settings/WhatsAppHeaderImageUpload";

/**
 * One header image per image-header template. Meta only uses the image you attach while creating a
 * template for review; every message has to send its own image, so we keep one per template here.
 */
export function WhatsAppTemplateImages({
  templates,
  value,
  onChange,
  publicBaseUrl,
  defaultImageUrl,
}: {
  templates: WhatsAppTemplate[];
  value: Record<string, string>;
  onChange: (next: Record<string, string>) => void;
  publicBaseUrl: string;
  defaultImageUrl?: string;
}) {
  const imageTemplates = useMemo(() => {
    const seen = new Set<string>();
    return templates.filter((t) => {
      const key = t.name.toLowerCase();
      if (seen.has(key) || (t.headerFormat || "").toUpperCase() !== "IMAGE") return false;
      seen.add(key);
      return true;
    });
  }, [templates]);

  if (!imageTemplates.length) {
    return (
      <p className="rounded-lg border border-dashed p-3 text-xs text-muted-foreground">
        None of your synced templates has an image header. Sync templates after creating one in Meta.
      </p>
    );
  }

  const set = (name: string, v: string) => {
    const next = { ...value };
    const key = name.toLowerCase();
    if (v.trim()) next[key] = v.trim();
    else delete next[key];
    onChange(next);
  };

  return (
    <div className="space-y-3">
      {imageTemplates.map((t) => {
        const key = t.name.toLowerCase();
        const current = value[key] || "";
        const isUrl = current.startsWith("http");
        const preview = isUrl ? current : resolvePublicObjectUrl(current, publicBaseUrl) || "";
        return (
          <div key={key} className="grid gap-3 rounded-lg border p-3 sm:grid-cols-[96px_1fr]">
            <div className="flex h-24 w-24 items-center justify-center overflow-hidden rounded-md border bg-muted">
              {preview || defaultImageUrl ? (
                <img src={preview || defaultImageUrl} alt="" className="h-full w-full object-cover" />
              ) : (
                <ImageIcon className="h-6 w-6 text-muted-foreground" />
              )}
            </div>
            <div className="min-w-0 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="truncate font-mono text-sm font-medium">{t.name}</p>
                {current ? (
                  <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => set(t.name, "")}>
                    <X className="mr-1 h-3 w-3" /> Use default
                  </Button>
                ) : (
                  <span className="text-xs text-muted-foreground">Using the default header image</span>
                )}
              </div>
              <Input
                value={isUrl ? current : ""}
                onChange={(e) => set(t.name, e.target.value)}
                placeholder="https://… image link for this template"
                data-testid={`input-template-image-${key}`}
              />
              <WhatsAppHeaderImageUpload
                objectPath={isUrl ? "" : current}
                publicBaseUrl={publicBaseUrl}
                onPathChange={(path) => set(t.name, path)}
                label="Or upload"
                testId={`upload-template-image-${key}`}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
