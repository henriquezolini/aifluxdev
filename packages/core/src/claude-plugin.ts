import { z } from "zod";

export const PLUGIN_MARKETPLACE = "aiflux";
export const PLUGIN_ID = `flux@${PLUGIN_MARKETPLACE}`;

const installedPluginSchema = z.object({
  id: z.string(),
  scope: z.string(),
  version: z.string().optional(),
  enabled: z.boolean().optional(),
});

export type InstalledPlugin = z.infer<typeof installedPluginSchema>;

export function readPluginInstalls(output: string): InstalledPlugin[] | null {
  try {
    const list = z.array(installedPluginSchema).safeParse(JSON.parse(output));
    return list.success ? list.data.filter(({ id }) => id === PLUGIN_ID) : null;
  } catch {
    return null;
  }
}
