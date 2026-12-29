import { type Company, companySchema } from "@flux/core";
import type { Database, Row } from "../database.ts";
import { assignments, decode, insertInto, pick, selectList } from "./rows.ts";

const COLUMNS = {
  id: "id",
  name: "name",
  rootPath: "root_path",
  scale: "scale",
  track: "track",
  mainBranch: "main_branch",
  hideToolInArtifacts: "hide_tool_in_artifacts",
  branchPatternEpic: "branch_pattern_epic",
  branchPatternBug: "branch_pattern_bug",
  commitPattern: "commit_pattern",
  prStandard: "pr_standard",
  bugRequiresCode: "bug_requires_code",
  githubAccount: "github_account",
  archivedAt: "archived_at",
};
const SELECT = `SELECT ${selectList(COLUMNS, "companies")} FROM companies`;
const INSERT = insertInto("companies", COLUMNS);
const UPDATE = `UPDATE companies SET ${assignments(COLUMNS, ["id"])} WHERE id = :id`;

const read = (row: Row): Company =>
  companySchema.parse(
    decode(row, { json: ["prStandard"], bool: ["hideToolInArtifacts", "bugRequiresCode"] }),
  );

export function companyRepo(db: Database) {
  return {
    list: (): Company[] => db.all(`${SELECT} ORDER BY name`).map(read),
    find: (id: string): Company | null => {
      const row = db.get(`${SELECT} WHERE id = :id`, { id });
      return row ? read(row) : null;
    },
    insert: (company: Company) => db.run(INSERT, pick(COLUMNS, company)),
    update: (company: Company) => db.run(UPDATE, pick(COLUMNS, company)),
  };
}
