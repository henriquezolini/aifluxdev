import { type DeployStep, deployStepSchema } from "@flux/core";
import type { Database } from "../database.ts";
import { insertInto, pick, selectList } from "./rows.ts";

const COLUMNS = {
  companyId: "company_id",
  epicKey: "epic_key",
  releaseKey: "release_key",
  taskKey: "task_key",
  kind: "kind",
  n: "n",
  title: "title",
  doneAt: "done_at",
  checkedAt: "checked_at",
  checkedBySessionId: "checked_by_session_id",
  evidence: "evidence",
};
const SELECT = `SELECT ${selectList(COLUMNS, "deploy_steps")} FROM deploy_steps`;
const INSERT = insertInto("deploy_steps", COLUMNS);

export type StepOwner = { companyId: string; column: "epic_key" | "release_key"; key: string };

export function stepRepo(db: Database) {
  const list = ({ companyId, column, key }: StepOwner): DeployStep[] =>
    db
      .all(`${SELECT} WHERE company_id = :companyId AND ${column} = :key ORDER BY kind DESC, n`, {
        companyId,
        key,
      })
      .map((row) => deployStepSchema.parse(row));
  return {
    list,
    replaceAll: ({ companyId, column, key }: StepOwner, steps: DeployStep[]) => {
      db.run(`DELETE FROM deploy_steps WHERE company_id = :companyId AND ${column} = :key`, {
        companyId,
        key,
      });
      for (const step of steps) db.run(INSERT, pick(COLUMNS, { ...step, companyId }));
    },
  };
}
