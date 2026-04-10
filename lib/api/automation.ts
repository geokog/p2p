import {
  getAllAutomationRuns,
  getAutomationRunEventsCount,
  getRecentAutomationRunEvents,
} from "@/lib/db";
import type { AutomationRunLogRecord, AutomationRunRecord } from "@/lib/types";

export async function listAutomationRuns(): Promise<AutomationRunRecord[]> {
  return getAllAutomationRuns();
}

export async function listRecentAutomationRunEvents(
  limit = 500,
): Promise<AutomationRunLogRecord[]> {
  return getRecentAutomationRunEvents(limit);
}

export async function getStoredAutomationLogCount(): Promise<number> {
  return getAutomationRunEventsCount();
}
