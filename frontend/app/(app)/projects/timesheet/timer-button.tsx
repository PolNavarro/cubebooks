"use client";

// Timer control for the weekly timesheet. There is no project in context here,
// so starting one asks which project; stopping just stops whatever is running.

import { useCallback, useEffect, useState } from "react";
import { Play, Square } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { api, post, ApiError } from "@/lib/api";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { TIMER_CHANGED_EVENT } from "@/components/app/timer-widget";
import type { ProjectRow } from "../shared";

type RunningTimer = { id: string; project_name: string | null };

export function TimesheetTimerButton({ onStopped }: { onStopped?: () => void }) {
  const t = useTranslations("projects");
  const tc = useTranslations("common");
  const [timer, setTimer] = useState<RunningTimer | null>(null);
  const [projects, setProjects] = useState<ProjectRow[]>([]);
  const [picking, setPicking] = useState(false);
  const [projectId, setProjectId] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    () =>
      api<RunningTimer | null>("/projects/timer/current")
        .then(setTimer)
        .catch(() => setTimer(null)),
    [],
  );

  useEffect(() => {
    load();
    window.addEventListener(TIMER_CHANGED_EVENT, load);
    return () => window.removeEventListener(TIMER_CHANGED_EVENT, load);
  }, [load]);

  useEffect(() => {
    if (!picking) return;
    api<ProjectRow[]>("/projects")
      .then(setProjects)
      .catch(() => setProjects([]));
  }, [picking]);

  async function stop() {
    setBusy(true);
    try {
      await post("/projects/timer/stop");
      toast.success(t("timer.stopped"));
      window.dispatchEvent(new Event(TIMER_CHANGED_EVENT));
      await load();
      onStopped?.();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t("timer.stopError"));
    } finally {
      setBusy(false);
    }
  }

  async function start() {
    if (!projectId) {
      toast.error(t("chooseProject"));
      return;
    }
    setBusy(true);
    try {
      await post("/projects/timer/start", { project_id: projectId });
      toast.success(t("timer.started"));
      window.dispatchEvent(new Event(TIMER_CHANGED_EVENT));
      setPicking(false);
      await load();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t("timer.startError"));
    } finally {
      setBusy(false);
    }
  }

  if (timer) {
    return (
      <Button variant="destructive" disabled={busy} onClick={stop}>
        <Square className="size-4" />
        {t("timer.stop")}
      </Button>
    );
  }

  return (
    <>
      <Button disabled={busy} onClick={() => setPicking(true)}>
        <Play className="size-4" />
        {t("timer.start")}
      </Button>
      <Dialog open={picking} onOpenChange={setPicking}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("timer.start")}</DialogTitle>
          </DialogHeader>
          <div className="grid min-w-0 gap-2">
            <Label htmlFor="timer-project">{t("fields.project")}</Label>
            <Select value={projectId} onValueChange={setProjectId}>
              <SelectTrigger id="timer-project" className="w-full">
                <SelectValue placeholder={t("chooseProject")} />
              </SelectTrigger>
              <SelectContent>
                {projects.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPicking(false)}>
              {tc("actions.cancel")}
            </Button>
            <Button onClick={start} disabled={busy}>
              {t("timer.startShort")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
