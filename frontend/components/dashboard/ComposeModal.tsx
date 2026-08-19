"use client";

import { useMemo, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import Papa from "papaparse";
import { UploadCloud, Users } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Input, Textarea } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { api } from "@/lib/api";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface ComposeModalProps {
  open: boolean;
  onClose: () => void;
  onScheduled: (totalRecipients: number) => void;
}

/** Recipients are one email per line/comma (no header row) — parsed with
 * papaparse so both a pasted list and an uploaded .csv/.txt file go through
 * the same path, then validated and deduped. */
function parseRecipients(text: string): string[] {
  const result = Papa.parse<string[]>(text.trim(), { skipEmptyLines: true });
  const emails = new Set<string>();
  for (const row of result.data) {
    const cell = Array.isArray(row) ? row[0] : row;
    const candidate = cell?.toString().trim().toLowerCase();
    if (candidate && EMAIL_REGEX.test(candidate)) emails.add(candidate);
  }
  return Array.from(emails);
}

export function ComposeModal({ open, onClose, onScheduled }: ComposeModalProps) {
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [recipientsText, setRecipientsText] = useState("");
  const [startTime, setStartTime] = useState("");
  const [delayBetweenEmailsMs, setDelayBetweenEmailsMs] = useState(1000);
  const [hourlyLimit, setHourlyLimit] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const recipients = useMemo(() => parseRecipients(recipientsText), [recipientsText]);

  function handleFileUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setRecipientsText(String(reader.result ?? ""));
    reader.readAsText(file);
  }

  function resetForm() {
    setSubject("");
    setBody("");
    setRecipientsText("");
    setStartTime("");
    setDelayBetweenEmailsMs(1000);
    setHourlyLimit("");
    setError(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function handleClose() {
    if (!submitting) {
      resetForm();
      onClose();
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (recipients.length === 0) {
      setError("Add at least one valid recipient email address.");
      return;
    }
    if (!startTime) {
      setError("Pick a start time.");
      return;
    }

    setSubmitting(true);
    try {
      const result = await api.scheduleEmail({
        subject,
        body,
        recipients,
        startTime: new Date(startTime).toISOString(),
        delayBetweenEmailsMs,
        hourlyLimit: hourlyLimit ? Number(hourlyLimit) : undefined,
      });
      resetForm();
      onScheduled(result.totalRecipients);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to schedule emails");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal open={open} onClose={handleClose} title="Compose new email">
      <form onSubmit={handleSubmit} className="space-y-4">
        <Input label="Subject" value={subject} onChange={(e) => setSubject(e.target.value)} required />
        <Textarea label="Body" rows={5} value={body} onChange={(e) => setBody(e.target.value)} required />

        <div>
          <label htmlFor="recipients" className="mb-1.5 block text-sm font-medium text-zinc-700">
            Recipients
          </label>
          <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-dashed border-zinc-300 bg-zinc-50/60 px-3.5 py-2.5 text-sm text-zinc-500 transition-colors hover:border-zinc-400 hover:bg-zinc-50">
            <UploadCloud className="h-4 w-4 shrink-0 text-zinc-400" strokeWidth={2} />
            <span>Upload a .csv or .txt file, or paste a list below</span>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.txt,text/csv,text/plain"
              onChange={handleFileUpload}
              className="hidden"
            />
          </label>
          <Textarea
            id="recipients"
            placeholder={"one@example.com\ntwo@example.com"}
            rows={4}
            className="mt-2"
            value={recipientsText}
            onChange={(e) => setRecipientsText(e.target.value)}
          />
          <div className="mt-1.5 flex items-center gap-1.5 text-xs text-zinc-400">
            <Users className="h-3.5 w-3.5" strokeWidth={2} />
            <span>
              {recipients.length} email address{recipients.length === 1 ? "" : "es"} detected
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <Input
            label="Start time"
            type="datetime-local"
            value={startTime}
            onChange={(e) => setStartTime(e.target.value)}
            required
          />
          <Input
            label="Delay between emails (ms)"
            type="number"
            min={0}
            value={delayBetweenEmailsMs}
            onChange={(e) => setDelayBetweenEmailsMs(Number(e.target.value))}
            required
          />
        </div>

        <Input
          label="Hourly limit (optional)"
          type="number"
          min={1}
          value={hourlyLimit}
          onChange={(e) => setHourlyLimit(e.target.value)}
          placeholder="Uses server default if left blank"
        />

        {error && <p className="text-sm font-medium text-rose-600">{error}</p>}

        <div className="flex justify-end gap-2 border-t border-zinc-100 pt-4">
          <Button type="button" variant="secondary" onClick={handleClose} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" loading={submitting}>
            Schedule{recipients.length > 0 ? ` (${recipients.length})` : ""}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
