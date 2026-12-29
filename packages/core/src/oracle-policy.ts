export const ORACLE_MODEL = "opus";
export const ORACLE_EFFORT = "high";
export const ORACLE_TIME_LIMIT_MS = 20 * 60_000;
export const MAX_ORACLE_ANALYSES = 3;

export const ORACLE_TOOLS = ["Read", "Grep", "Glob"] as const;
const ALWAYS_PRESENT_TOOLS = ["EndConversation"];

const DENIED_TOOLS = [
  "Bash",
  "PowerShell",
  "Edit",
  "Write",
  "NotebookEdit",
  "WebFetch",
  "WebSearch",
  "Agent",
  "Skill",
  "mcp__*",
];

const named = (names: readonly string[], extensions: readonly string[]): string[] =>
  names.flatMap((name) => extensions.map((extension) => `${name}.${extension}`));

export const SECRET_PATHS: readonly string[] = [
  ".env",
  ".env.*",
  "*.env",
  ".envrc",
  ...["pem", "key", "p12", "pfx", "jks", "keystore", "ppk", "kdbx"].map((name) => `*.${name}`),
  ...["rsa", "dsa", "ecdsa", "ed25519"].map((name) => `id_${name}*`),
  ...named(
    ["credentials", "*-credentials", "*_credentials", "credenciais", "secrets", "secret"],
    ["json", "yml", "yaml", "xml", "csv", "ini", "txt", "toml"],
  ),
  "service-account*.json",
  "service_account*.json",
  "auth.json",
  ".netrc",
  ".npmrc",
  ".yarnrc.yml",
  ".pypirc",
  ".pgpass",
  ".my.cnf",
  ".htpasswd",
  ".git-credentials",
  ".vault-token",
  ".mcp.json",
  ".claude.json",
  "kubeconfig*",
  "*.tfstate",
  "*.tfstate.*",
  "*.tfvars",
  ".git/**",
  ".ssh/**",
  ".gnupg/**",
  ".aws/**",
  ".azure/**",
  ".kube/**",
  ".docker/**",
  ".terraform/**",
  ".config/gcloud/**",
  ".config/gh/**",
  ".claude/settings*.json",
  ".claude/.credentials.json",
  ".claude/projects/**",
  "secrets/**",
  ".secrets/**",
];

const PANEL_FILES = ["flux.db*", "painel*", "backups/**", "rascunhos/**"];

export type OracleLaunch = {
  home: string;
  otherCompanies: readonly string[];
  instructionsPath: string;
  folders: readonly string[];
  session: { id: string; resume: boolean };
};

export const oracleSettings = (home: string, otherCompanies: readonly string[]) => ({
  disableAllHooks: true,
  autoMemoryEnabled: false,
  permissions: {
    blockReadsOutsideWorkingDirectories: true,
    blockWritesOutsideWorkingDirectories: true,
    disableBypassPermissionsMode: "disable",
    deny: [
      ...DENIED_TOOLS,
      ...SECRET_PATHS.map((path) => `Read(//**/${path})`),
      ...[
        ...PANEL_FILES,
        ...otherCompanies.flatMap((id) => [`arquivos/${id}/**`, `oraculo/${id}/**`]),
      ].map((path) => `Read(/${home}/${path})`),
    ],
  },
});

export function oracleArguments({
  home,
  otherCompanies,
  instructionsPath,
  folders,
  session,
}: OracleLaunch): string[] {
  return [
    "--print",
    ...["--output-format", "stream-json"],
    "--verbose",
    "--include-partial-messages",
    ...["--model", ORACLE_MODEL],
    ...["--effort", ORACLE_EFFORT],
    "--restricted",
    "--safe-mode",
    ...["--tools", ORACLE_TOOLS.join(",")],
    ...["--permission-mode", "dontAsk"],
    ...["--permission-prompts", "none"],
    "--strict-mcp-config",
    "--disable-slash-commands",
    "--no-chrome",
    ...["--settings", JSON.stringify(oracleSettings(home, otherCompanies))],
    ...["--system-prompt-file", instructionsPath],
    ...["--system-prompt-snapshot", "off"],
    ...["--add-dir", ...folders],
    ...[session.resume ? "--resume" : "--session-id", session.id],
  ];
}

const KEPT_VARIABLES = [
  "HOME",
  "PATH",
  "USER",
  "LOGNAME",
  "SHELL",
  "LANG",
  "LC_ALL",
  "LC_CTYPE",
  "TZ",
  "TMPDIR",
  "CLAUDE_CONFIG_DIR",
  "HTTP_PROXY",
  "HTTPS_PROXY",
  "NO_PROXY",
  "http_proxy",
  "https_proxy",
  "no_proxy",
  "NODE_EXTRA_CA_CERTS",
  "SSL_CERT_FILE",
  "SSL_CERT_DIR",
];

export function oracleEnvironment(
  env: Readonly<Record<string, string | undefined>>,
): Record<string, string> {
  const kept = KEPT_VARIABLES.flatMap((name): [string, string][] => {
    const value = env[name];
    return value === undefined ? [] : [[name, value]];
  });
  const home = env.HOME;
  const path = [env.PATH, home && `${home}/.local/bin`].filter(Boolean).join(":");
  return {
    ...Object.fromEntries(kept),
    PATH: path,
    CLAUDE_CODE_DISABLE_CLAUDE_MDS: "1",
    CLAUDE_CODE_DISABLE_AUTO_MEMORY: "1",
    DISABLE_AUTOUPDATER: "1",
  };
}

export type OracleOpening = {
  tools?: readonly string[] | undefined;
  mcp_servers?: readonly { name: string }[] | undefined;
  plugins?: readonly { name: string; path?: string }[] | undefined;
  permissionMode?: string | undefined;
};

export function excessOf({
  tools = [],
  mcp_servers: servers = [],
  plugins = [],
  permissionMode,
}: OracleOpening): string[] {
  const allowed: readonly string[] = [...ORACLE_TOOLS, ...ALWAYS_PRESENT_TOOLS];
  return [
    ...tools.filter((tool) => !allowed.includes(tool)).map((tool) => `ferramenta ${tool}`),
    ...servers.map(({ name }) => `servidor MCP ${name}`),
    ...plugins.filter(({ path }) => path !== "builtin").map(({ name }) => `plugin ${name}`),
    ...(permissionMode === "dontAsk" ? [] : [`modo de permissão ${permissionMode ?? "ausente"}`]),
  ];
}
