import type { Route } from "../http/route.ts";
import { companyRoutes } from "./companies.ts";
import { documentRoutes } from "./documents.ts";
import { epicRoutes } from "./epics.ts";
import { oracleRoutes } from "./oracle.ts";
import { pullRequestRoutes } from "./pull-requests.ts";
import { releaseRoutes } from "./releases.ts";
import { systemRoutes } from "./system.ts";
import { taskRoutes } from "./tasks.ts";

export const ROUTES: readonly Route[] = [
  ...systemRoutes,
  ...companyRoutes,
  ...epicRoutes,
  ...documentRoutes,
  ...taskRoutes,
  ...pullRequestRoutes,
  ...releaseRoutes,
  ...oracleRoutes,
];
