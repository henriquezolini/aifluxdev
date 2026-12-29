import { type FormEvent, useEffect, useRef, useState } from "react";
import { ApiError } from "../api/client.ts";
import { showToast } from "../ui/toast-store.ts";
import { type CompanyDraft, type DraftErrors, errorOnField, problemsOf } from "./draft.ts";

export function useCompanyForm(
  initial: CompanyDraft,
  save: (draft: CompanyDraft) => Promise<unknown>,
) {
  const [draft, setDraft] = useState(initial);
  const [errors, setErrors] = useState<DraftErrors>({});
  const [attempt, setAttempt] = useState(0);
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (attempt > 0) form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [attempt]);

  const reject = (found: DraftErrors) => {
    setErrors(found);
    setAttempt((count) => count + 1);
  };

  const change = (patch: Partial<CompanyDraft>) => {
    setDraft((current) => ({ ...current, ...patch }));
    setErrors((current) =>
      Object.fromEntries(Object.entries(current).filter(([field]) => !(field in patch))),
    );
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const problems = problemsOf(draft);
    if (Object.keys(problems).length > 0) return reject(problems);
    try {
      await save(draft);
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      const onField = errorOnField(error);
      if (onField) reject(onField);
      else showToast({ kind: "error", message: error.message, next: error.next });
    }
  };

  return { form, draft, errors, change, submit };
}
